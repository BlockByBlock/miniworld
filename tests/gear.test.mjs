import { strict as assert } from 'node:assert';
import { readdirSync } from 'node:fs';
import test from 'node:test';

import { planRun } from '../src/game/crypt-plan.js';
import {
  DRAFT_HEAL_PCT, GEAR_KINDS, MOST_DRAFTS, RARITIES, STAGES, emptyGear, findIn, isOfUse, itemText, itemsIn, pieceNumber, pieceText, pullOf, resolveGear, takeOff, takeUp,
  verdictOn,
} from '../src/game/gear.js';
import { resolveKit } from '../src/game/heroes.js';
import { itemPicture, showItem } from '../src/ui/item-pictures.js';
import { WORLD_DATA } from '../src/world-data.js';
import {
  arena, foe, heroes, lost, upTo,
} from './support/arena.mjs';

const { items, enemyProfiles } = WORLD_DATA;
const kits = Object.keys(heroes.roster).map((heroId) => resolveKit(heroes, { heroId }));
const of = (itemId, value) => ({ itemId, value });

// Clears every room in the order of the map, and lists what each of them held.
function clearAll(seed, kit) {
  const enemies = planRun(WORLD_DATA, seed).map(({ id, profileKey, roomId, calledBy = null }) => ({
    id, profileKey, roomId, calledBy, boss: enemyProfiles[profileKey].boss === true, dead: false,
  }));
  return WORLD_DATA.rooms.filter(({ id }) => WORLD_DATA.encounters[id] && id !== WORLD_DATA.bell.roomId).map(({ id: roomId }) => {
    for (const enemy of enemies) if (enemy.roomId === roomId) enemy.dead = true;
    return { roomId, find: findIn(WORLD_DATA, { seed, roomId, enemies, kit }) };
  });
}

test('every cleared room holds one piece, and the first three are one of each', () => {
  const orders = new Set();
  for (let seed = 1; seed <= 60; seed += 1) {
    for (const kit of kits) {
      const finds = clearAll(seed, kit);
      assert.equal(finds.at(-1).find, null, 'nobody is left to use the last one on');
      for (const { roomId, find } of finds.slice(0, -1)) {
        const { min, max } = items[find.itemId];
        assert.ok(find.value >= min && find.value <= max, `${roomId}: ${JSON.stringify(find)}`);
        assert.ok(isOfUse(items[find.itemId], kit), `${kit.heroId} has no use for the ${find.itemId}`);
      }
      const kinds = finds.slice(0, 3).map(({ find }) => items[find.itemId].kind);
      assert.deepEqual([...kinds].sort(), [...GEAR_KINDS].sort());
      orders.add(kinds.join());
      assert.deepEqual(clearAll(seed, kit), finds, 'the same run holds the same');
    }
  }
  assert.equal(orders.size, 6, 'in any order');

  // The lesson at the bell holds the same poor blade for everyone, and changes no other find.
  const enemies = planRun(WORLD_DATA, 1).map((spawn) => ({ ...spawn, dead: spawn.roomId === 'hub' }));
  for (const kit of kits) {
    const blade = findIn(WORLD_DATA, { seed: 1, roomId: 'hub', enemies, kit });
    assert.equal(blade.itemId, 'rustedBlade');
    assert.ok(isOfUse(items.rustedBlade, kit), `${kit.heroId} can use it`);
    const weapons = Object.entries(items).filter(([itemId, { kind }]) => kind === 'weapon' && itemId !== 'rustedBlade');
    for (const [itemId, { min }] of weapons) assert.equal(verdictOn({ itemId, value: min }, { gear: { ...emptyGear(), weapon: blade }, drafts: 1 }, items), 'take', `any ${itemId} is better`);
  }
  for (const enemy of enemies) if (enemy.roomId === 'westGate') enemy.dead = true;
  assert.deepEqual(findIn(WORLD_DATA, { seed: 1, roomId: 'westGate', enemies, kit: kits[0] }), clearAll(1, kits[0])[0].find);
});

test('bosses give up their treasure, and never the poor end of it', () => {
  for (const { roomId, find } of clearAll(5, resolveKit(heroes, upTo('knight', 'sanctuary')))) {
    const [boss] = planRun(WORLD_DATA, 5).filter((spawn) => spawn.roomId === roomId && enemyProfiles[spawn.profileKey].boss);
    const treasure = boss && enemyProfiles[boss.profileKey].treasure;
    if (!treasure) continue;
    const { min, max } = items[treasure];
    assert.equal(find.itemId, treasure);
    assert.ok(find.value >= min + (max - min) * 0.69, `${treasure} of ${find.value}`);
  }
});

test('by the shore no room holds anything worse than what the hero wears, and one ordinary room in four holds a treasure', () => {
  const rarityOf = (piece) => RARITIES.indexOf(items[piece.itemId].rarity);
  const [ordinary, lucky] = [[], []];
  for (let seed = 1; seed <= 60; seed += 1) {
    for (const kit of kits) {
      const carrier = { gear: emptyGear(), drafts: 0 };
      const enemies = planRun(WORLD_DATA, seed).map((spawn) => ({ ...spawn, boss: enemyProfiles[spawn.profileKey].boss === true, dead: false }));
      for (const { id: roomId } of WORLD_DATA.rooms.filter(({ id }) => WORLD_DATA.encounters[id])) {
        for (const enemy of enemies) if (enemy.roomId === roomId) enemy.dead = true;
        const context = { seed, roomId, enemies, kit, gear: carrier.gear };
        const find = findIn(WORLD_DATA, context);
        if (!find) continue;
        const worn = carrier.gear[items[find.itemId].kind];
        const verdict = verdictOn(find, carrier, items);
        if (WORLD_DATA.roomBranch[roomId] === 'shore') {
          assert.ok(verdict === 'take' || (verdict === 'ask' && rarityOf(find) >= rarityOf(worn)), `${roomId}: ${JSON.stringify([worn, find])}`);
          assert.ok(find.value >= items[find.itemId].min && find.value <= items[find.itemId].max && isOfUse(items[find.itemId], kit), JSON.stringify(find));
          assert.deepEqual(findIn(WORLD_DATA, context), find, 'the same hero finds the same');
          if (!enemies.some((enemy) => enemy.roomId === roomId && enemy.boss)) (rarityOf(find) >= RARITIES.indexOf('epic') ? lucky : ordinary).push(find);
        } else assert.deepEqual(findIn(WORLD_DATA, { ...context, gear: undefined }), find, 'gear changes nothing anywhere else');
        if (verdict === 'take' || (verdict === 'ask' && rarityOf(find) >= rarityOf(worn))) takeUp(carrier, find, items);
      }
    }
  }
  const share = lucky.length / (lucky.length + ordinary.length);
  assert.ok(share > 0.18 && share < 0.33, `${share} of the ordinary rooms`);
});

test('each kind gets better from one part of the run to the next, and pieces differ', () => {
  const values = Object.fromEntries(['weapon', 'armour'].map((kind) => [kind, STAGES.map(() => [])]));
  for (let seed = 1; seed <= 200; seed += 1) {
    for (const { roomId, find } of clearAll(seed, kits[0])) {
      const { kind, found } = items[find?.itemId] ?? {};
      if (values[kind] && found) values[kind][Math.max(0, STAGES.indexOf(WORLD_DATA.roomBranch[roomId]))].push(find.value);
    }
  }
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
  for (const stages of Object.values(values)) {
    const means = stages.map(mean);
    assert.deepEqual([...means].sort((first, second) => first - second), means);
    assert.ok(stages.every((list) => new Set(list).size > 20));
  }
});

test('every treasure and every other item can be found, and says what it does', () => {
  const treasures = Object.values(enemyProfiles).flatMap(({ treasure }) => treasure ?? []);
  assert.equal(new Set(treasures).size, treasures.length, 'no two bosses carry the same');
  for (const [id, item] of Object.entries(items)) {
    if (item.kind === 'draft') continue;
    assert.ok(item.found ? !treasures.includes(id) : treasures.includes(id), `${id} has one way to turn up`);
    assert.doesNotMatch(pieceText(item, item.max) + itemText(item), /[{}]/, id);
  }
  for (const stage of ['west', 'north', 'forest', 'shore', 'ravenrest']) assert.ok(itemsIn(items, stage).length >= 5, stage);
  assert.equal(pieceText(items.ossuaryEdge, 0.124), 'Main attack damage +12.4%.');
  assert.equal(itemText(items.ossuaryEdge), 'Main attack damage +8–20%.');
  assert.match(pieceText(items.fourthKnell, 1), /^Every fourth main attack/);
  assert.deepEqual(
    [pieceNumber(items.ossuaryEdge, 0.124), pieceNumber(items.burialShroud, 0.05), pieceNumber(items.galePlume, 2.4), pieceNumber(items.fourthKnell, 1.1)],
    ['+12.4%', '−5%', '2.4m', '110%'],
  );
});

test('better weapons and armour go on by themselves, and relics wait for the player', () => {
  const carrier = { gear: emptyGear(), drafts: MOST_DRAFTS - 1 };
  const verdict = (itemId, value) => verdictOn(of(itemId, value), carrier, items);
  for (const id of ['ossuaryEdge', 'burialShroud', 'frostRune', 'healingDraft']) {
    assert.equal(verdict(id, 0.1), 'take', id);
    assert.equal(takeUp(carrier, of(id, 0.1), items), null);
  }
  assert.deepEqual([verdict('ossuaryEdge', 0.1), verdict('thornGlaive', 0.101), verdict('burialShroud', 0.09)], ['worse', 'take', 'worse']);
  assert.equal(verdict('healingDraft', 0), 'full');
  // Another copy of the same relic is no choice at all.
  assert.deepEqual([verdict('frostRune', 0.09), verdict('frostRune', 0.2), verdict('emberCharm', 0.2)], ['worse', 'take', 'ask']);
  assert.equal(takeUp(carrier, of('frostRune', 0.2), items), null, 'nobody needs the weaker copy');
  assert.deepEqual(takeUp(carrier, of('emberCharm', 0.2), items), of('frostRune', 0.2));
  const pull = (itemId, value, discarded) => pullOf({ ...of(itemId, value), discarded }, carrier, items);
  assert.deepEqual([pull('frostRune', 0.2, false), pull('frostRune', 0.2, true), pull('ossuaryEdge', 0.05, false)], [2, 1, 0]);
});

test('what the hero puts down stays on the floor until they ask for it', () => {
  const carrier = { gear: { ...emptyGear(), relic: of('frostRune', 0.2) }, drafts: 0 };
  assert.deepEqual(takeOff(carrier, 'relic'), of('frostRune', 0.2));
  assert.equal(carrier.gear.relic, null);
  assert.equal(takeOff(carrier, 'relic'), null, 'there is nothing left to put down');
  const down = { ...of('frostRune', 0.2), discarded: true };
  assert.equal(verdictOn(down, carrier, items), 'ask');
  assert.equal(pullOf(down, carrier, items), 1, 'a gate comes first');
  assert.equal(verdictOn(of('emberCharm', 0.1), carrier, items), 'take', 'there is room for another');
  // Not even when they wear something weaker by then.
  carrier.gear.weapon = of('ossuaryEdge', 0.1);
  assert.equal(verdictOn({ ...of('ossuaryEdge', 0.12), discarded: true }, carrier, items), 'ask');
  assert.equal(verdictOn({ ...of('ossuaryEdge', 0.05), discarded: true }, carrier, items), 'worse');
});

test('weapon, armour, and relic add up', () => {
  const both = resolveGear({ weapon: of('ossuaryEdge', 0.2), armour: of('burialShroud', 0.1), relic: of('wardenRelic', 0.1) }, items);
  assert.ok(Math.abs(both.damage.attack - 1.32) < 1e-9);
  assert.ok(Math.abs(both.damage.skill1 - 1.1) < 1e-9);
  assert.deepEqual([both.shelterPct, both.cooldown, both.twist], [0.1, {}, null]);

  const hitWith = (gear) => {
    const enemy = foe(1.5, 0, { hp: 1000, maxHp: 1000 });
    const fight = arena({ heroId: 'knight' }, [enemy], {}, { gear });
    fight.use('attack', enemy);
    fight.combat.hurt('hero', 50);
    return { dealt: lost(enemy), taken: fight.state.playerMaxHp - fight.state.playerHp, wait: fight.combat.cooldownFor('interrupt') };
  };
  const [bare, armed] = [hitWith({}), hitWith({ weapon: of('ossuaryEdge', 0.2), armour: of('burialShroud', 0.1), relic: of('frostRune', 0.25) })];
  assert.equal(armed.dealt, Math.round(bare.dealt * 1.2));
  assert.equal(armed.taken, Math.round(bare.taken * 0.9));
  assert.equal(armed.wait, bare.wait * 0.75);
});

test('a relic that nobody has a use for is not offered', () => {
  const [knight, , berserker] = kits;
  assert.equal(isOfUse(items.emberCharm, knight), true);
  assert.equal(isOfUse(items.emberCharm, berserker), false, 'a frenzy does not hit anyone');
  assert.equal(isOfUse(items.slagHeart, knight), false, 'nothing learned yet');
  assert.equal(isOfUse(items.slagHeart, resolveKit(heroes, upTo('knight', 'perfect_moment'))), true);
  assert.equal(isOfUse(items.twinClapper, knight), true);
  const quake = { ...knight.abilities.interrupt, kind: 'area' };
  assert.equal(isOfUse(items.twinClapper, { abilities: { ...knight.abilities, interrupt: quake } }), false, 'it strikes everyone already');
});

test('Winter Phial: some who hit the hero freeze', () => {
  const enemy = foe(1.5, 0, { hp: 1e5, maxHp: 1e5 });
  const fight = arena({ heroId: 'knight' }, [enemy], {}, { gear: { relic: of('winterPhial', 0.25) } });
  let frozen = 0;
  for (let blow = 0; blow < 20; blow += 1) {
    Object.assign(enemy, { frozenTimer: 0 });
    fight.state.playerHp = fight.state.playerMaxHp;
    fight.combat.hurt('hero', 5, { attacker: enemy });
    if (enemy.frozenTimer > 0) frozen += 1;
  }
  assert.equal(frozen, 5, 'one in four');
});

test('Winter Phial freezes as many of those who get past a Parry', () => {
  for (const entry of [null, 'parry', 'parry.every_other_hit', 'parry.not_even_close']) {
    const enemy = foe(1.5, 0, { hp: 1e6, maxHp: 1e6 });
    const choice = entry ? upTo('knight', entry) : { heroId: 'knight' };
    const fight = arena(choice, [enemy], {}, { gear: { relic: of('winterPhial', 0.28) } });
    let [landed, frozen] = [0, 0];
    for (let blow = 0; blow < 600; blow += 1) {
      enemy.frozenTimer = 0;
      fight.state.playerHp = fight.state.playerMaxHp;
      fight.combat.hurt('hero', 5, { attacker: enemy });
      if (fight.state.playerHp < fight.state.playerMaxHp) landed += 1;
      if (enemy.frozenTimer > 0) frozen += 1;
    }
    assert.ok(entry ? landed < 550 : landed === 600, `${entry}: ${landed} landed`);
    assert.ok(Math.abs(frozen / landed - 0.28) < 0.02, `${entry}: ${frozen} of ${landed}`);
  }
});

test("Brood Fang feeds on whoever falls, and Barnacle's Shell takes the first blow", () => {
  const enemy = foe(1.5, 0, { hp: 1 });
  const fed = arena({ heroId: 'knight' }, [enemy, foe(0, 20)], { playerHp: 50 }, { gear: { relic: of('broodFang', 0.04) } });
  fed.use('attack', enemy);
  assert.deepEqual([enemy.dead, fed.state.playerHp], [true, 50 + Math.round(fed.state.playerMaxHp * 0.04)]);

  const attacker = foe(1.5, 0);
  const { combat, pass, state } = arena({ heroId: 'mage' }, [attacker], {}, { gear: { relic: of('barnacleShell', 3) } });
  const hurtBy = () => {
    const before = state.playerHp;
    combat.hurt('hero', 10, { attacker });
    return before - state.playerHp;
  };
  assert.equal(hurtBy(), 0);
  assert.ok(hurtBy() > 0, 'but not the second one');
  pass(20);
  assert.equal(hurtBy(), 0, 'three times a minute');
});

test('Twin Bell Clapper: the interrupt strikes one more, and stops them too', () => {
  const casting = () => ({ pendingEnemyAttack: { kind: 'cast', label: 'PULSE', interruptible: true, remaining: 1 } });
  const [first, second, third] = [foe(1.5, 0, casting()), foe(3, 0, casting()), foe(4, 0, casting())];
  const fight = arena({ heroId: 'knight' }, [first, second, third], {}, { gear: { relic: of('twinClapper', 0.5) } });
  fight.use('interrupt', first);
  assert.ok(lost(first) > 0 && Math.abs(lost(second) - lost(first) / 2) <= 1);
  assert.deepEqual([first, second, third].map(({ pendingEnemyAttack }) => pendingEnemyAttack === null), [true, true, false]);
  assert.equal(lost(third), 0);
});

test('The Fourth Knell: every fourth main attack strikes twice', () => {
  const blowsWith = (gear) => {
    const enemy = foe(1.5, 0, { hp: 5000, maxHp: 5000 });
    const fight = arena({ heroId: 'knight' }, [enemy], {}, { gear });
    return Array.from({ length: 8 }, () => {
      const before = enemy.hp;
      fight.use('attack', enemy);
      fight.pass(1);
      return before - enemy.hp;
    });
  };
  // The cuts of a style differ, so each is held against itself.
  const bare = blowsWith({});
  const belled = blowsWith({ relic: of('fourthKnell', 1) });
  assert.deepEqual(belled.map((amount, index) => Math.round(amount / bare[index])), [1, 1, 1, 2, 1, 1, 1, 2]);
});

test('Gale Plume: a hard blow throws everyone back, but no boss', () => {
  const [near, far, boss] = [foe(2, 0), foe(9, 0), foe(0, 2, { boss: true })];
  const fight = arena({ heroId: 'berserker' }, [near, far, boss], {}, { gear: { relic: of('galePlume', 3) } });
  fight.combat.hurt('hero', 2, { attacker: near });
  assert.equal(near.x, 2, 'not a scratch');
  fight.combat.hurt('hero', fight.state.playerMaxHp / 4, { attacker: near });
  assert.deepEqual([near.x, far.x, boss.z], [5, 9, 2]);
});

test("Gulper's Gullet: Old Gulper leaves it, and drafts give back more", () => {
  assert.equal(enemyProfiles.gulper.treasure, 'gulperGullet');
  const drunk = (gear) => {
    const fight = arena({ heroId: 'knight' }, [], { drafts: 1, playerHp: 10 }, { gear });
    fight.combat.drinkDraft('Draft');
    return fight.state.playerHp - 10;
  };
  assert.ok(Math.abs(drunk({ relic: of('gulperGullet', 0.4) }) / drunk({}) - 1.4) < 0.03);
});

test("Runner's Flask: a draft makes the hero faster for a while", () => {
  const fight = arena({ heroId: 'knight' }, [], { drafts: 2 }, { gear: { relic: of('runnersFlask', 0.4) } });
  assert.equal(fight.combat.drinkDraft('Draft'), 'hp-full');
  fight.state.playerHp = 20;
  assert.equal(fight.combat.drinkDraft('Draft'), null);
  assert.deepEqual([fight.state.playerHp, fight.state.drafts, fight.combat.moveSpeedMult()], [Math.floor(20 + fight.state.playerMaxHp * DRAFT_HEAL_PCT), 1, 1.4]);
  fight.pass(6);
  assert.equal(fight.combat.moveSpeedMult(), 1);
  fight.combat.drinkDraft('Draft');
  assert.equal(fight.combat.drinkDraft('Draft'), 'no-drafts');
});

test('every item has a picture, and those that share one differ in color', () => {
  const folder = new URL('../public/assets/images/items/', import.meta.url);
  const ids = Object.keys(items);
  assert.deepEqual([...new Set(ids.map((itemId) => itemPicture(itemId).split('/').at(-1)))].sort(), readdirSync(folder).sort());
  const looks = ids.map((itemId) => itemPicture(itemId) + items[itemId].color);
  assert.equal(new Set(looks).size, ids.length);
});

test('a slot keeps its outline until the picture is there, and never shows an old one', (t) => {
  const made = [];
  t.after(() => { delete globalThis.Image; });
  globalThis.Image = class extends EventTarget {
    complete = false;

    constructor() {
      super();
      made.push(this);
    }
  };
  const node = { dataset: {}, innerHTML: '', shown: null, replaceChildren(picture) { this.shown = picture; } };
  showItem(node, 'tidecutter', 'weapon');
  assert.match(node.innerHTML, /^<svg/);
  showItem(node, 'thornGlaive', 'weapon');
  made[0].dispatchEvent(new Event('load'));
  assert.equal(node.shown, null, 'that one is gone again');
  made[1].dispatchEvent(new Event('load'));
  assert.equal(node.shown.src, '/assets/images/items/glaive.webp');
  showItem(node, null, 'weapon');
  assert.ok(node.innerHTML.startsWith('<svg') && !node.dataset.item);
});
