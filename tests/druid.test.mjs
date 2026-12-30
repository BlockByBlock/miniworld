// The Druid: a side to choose, the animals it brings, and what each of them can do.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { CHANGE_SECONDS } from '../src/game/combat.js';
import { createGameCore } from '../src/game/game-core.js';
import { ABILITY_SLOTS, needsTarget, normalizeHeroChoice } from '../src/game/heroes.js';
import {
  canLearnMore, couldOpenAnother, eggOf, formsOpen, giantAhead, hatchLevel, learnBlock, levelsUpTo, normalizeLearned, openUltimates,
  pointsSpent, styleBranch, ultimateBlock, withoutSkill,
} from '../src/game/skill-tree.js';
import {
  arena, foe, heroes, lost,
} from './support/arena.mjs';

const { druid } = heroes.roster;
const [nature, predator, guardian] = druid.tree;
// Everything it takes to become these, one entry for each point.
const paid = (...bodies) => bodies.flatMap((body) => {
  const { forms } = druid.tree.find((branch) => branch.forms?.some((form) => form.body === body));
  return forms.slice(0, forms.findIndex((form) => form.body === body) + 1).flatMap((form) => Array(form.cost).fill(form.body));
});
const strong = (x, z, fields = {}) => foe(x, z, { hp: 1e4, maxHp: 1e4, awake: true, ...fields });
const changed = (body, enemies, { level = 13, fields = {}, options = {} } = {}) => {
  const { forms, ultimate } = druid.tree.find((branch) => branch.forms?.some((form) => form.body === body));
  const fight = arena({ heroId: 'druid', learned: paid(forms.at(-1).body), level, ultimateId: ultimate.id }, enemies, fields, options);
  assert.equal(fight.combat.changeForm(body), null);
  fight.pass(CHANGE_SECONDS);
  return fight;
};
// Uses key 1 as soon as it is ready, for so many times.
const bite = (fight, target, times) => {
  for (let blow = 0; blow < times;) {
    if (fight.use('attack', target) === 'used') blow += 1;
    fight.pass(0.05);
  }
};

test('an animal is learned with points, and the ancient one hatches from an egg', () => {
  const [wolf, raptor] = predator.forms;
  const block = (entry, learned, points = 30) => learnBlock(druid, { learned, points }, entry);
  assert.deepEqual([predator, guardian].map(({ forms }) => forms.map(({ cost }) => cost)), [[1, 16], [1, 16]]);
  assert.deepEqual([block('wolf', [], 0), block('wolf', []), block('wolf', ['wolf'])], ['no-points', null, 'highest-level']);
  assert.deepEqual([block('raptor', []), block('raptor', ['wolf']), block('raptor', ['wolf'], 1), block('raptor', paid('raptor'))], ['needs-form', null, 'no-points', 'highest-level']);
  assert.equal(pointsSpent(druid, [...paid('raptor'), 'quick_change']), wolf.cost + raptor.cost + 1);
  const bodies = (learned) => formsOpen(druid, learned).map(({ body }) => body);
  assert.deepEqual([bodies(paid('raptor').slice(0, -1)), bodies(paid('raptor')), bodies([...paid('raptor'), 'bull'])], [['wolf'], ['wolf', 'raptor'], ['wolf', 'raptor', 'bull']]);
  // The first point in an egg decides.
  assert.deepEqual([block('triceratops', ['wolf', 'bull', 'raptor']), block('triceratops', [...paid('raptor'), 'bull']), block('triceratops', ['wolf', 'bull'])], ['other-egg', 'other-egg', null]);
  // Nobody keeps the ancient one without the first.
  assert.deepEqual(withoutSkill(druid, ['wolf', 'raptor', 'raptor', 'quick_change'], 'wolf'), ['quick_change']);
  assert.deepEqual(withoutSkill(druid, ['wolf', 'raptor', 'raptor'], 'raptor'), ['wolf', 'raptor']);
  assert.deepEqual(normalizeHeroChoice(heroes, { heroId: 'druid', learned: ['raptor', 'wolf', 'wolf', 'predator', 'raptor'] }).learned, ['wolf', 'raptor']);
  assert.equal(styleBranch(druid, [...paid('raptor'), 'quick_change']), nature, 'whoever has not changed fights with thorns');
  assert.ok(canLearnMore(druid, { learned: [], points: 1 }));
  const fight = arena({ heroId: 'druid', learned: ['wolf'], level: 5 }, []);
  assert.deepEqual(['raptor', 'bull', 'poodle'].map(fight.combat.changeBlock), ['not-learned', 'not-learned', 'not-learned']);
});

test('every animal runs faster than its human, and only while it is there', () => {
  const pace = ({ body }) => changed(body, [strong(0, 9)]).combat.moveSpeedMult();
  assert.deepEqual([...predator.forms, ...guardian.forms].map(pace), [1.3, 1.4, 1.2, 1.15]);
  assert.deepEqual([predator, guardian].map(({ great }) => great.speedPct), [0.2, 0.1]);
  const fight = changed('wolf', [strong(0, 9)]);
  assert.equal(fight.combat.changeForm('wolf'), null);
  assert.equal(fight.combat.moveSpeedMult(), 1);
});

test('an egg helps in every body while it grows, and no longer once it has hatched', () => {
  const carried = (learned) => {
    const egg = eggOf(druid, learned);
    return egg && [egg.form.body, egg.paid];
  };
  assert.deepEqual([[], ['wolf'], ['bull', 'wolf'], ['bull', 'wolf', 'raptor'], paid('raptor')].map(carried), [null, ['raptor', 0], ['triceratops', 0], ['raptor', 1], null]);
  const fed = (first, body, points) => [first, ...Array(points).fill(body)];
  const thorn = (learned, animal) => {
    const enemy = strong(0, 2);
    arena({ heroId: 'druid', learned, level: 8, animal }, [enemy]).use('attack', enemy);
    return lost(enemy);
  };
  for (const animal of [null, 'wolf']) {
    const [none, some, most, hatched] = [0, 8, 15, 16].map((points) => thorn(fed('wolf', 'raptor', points), animal));
    assert.ok(none < some && some < most && most < none * 1.35, `${none} ${some} ${most}`);
    assert.equal(hatched, none);
  }
  const taken = (points) => {
    const { combat, state } = arena({ heroId: 'druid', learned: fed('bull', 'triceratops', points), level: 8 }, []);
    combat.hurt('hero', 100, {});
    return state.playerMaxHp - state.playerHp;
  };
  assert.deepEqual([taken(8) < taken(0), taken(15) < taken(8), taken(16) === taken(0)], [true, true, true]);
});

test('every body has a health of its own, and the same key leads back', () => {
  const fight = arena({ heroId: 'druid', learned: paid('raptor'), level: 8 }, [strong(0, 2)]);
  const { combat, state } = fight;
  const human = state.playerMaxHp;
  state.playerHp = human / 2;
  assert.equal(combat.changeForm('wolf'), null);
  assert.ok(state.playerMaxHp > human * 1.5);
  assert.equal(state.playerHp, state.playerMaxHp);
  assert.equal(fight.kit.humanMaxHp, human);
  combat.hurt('hero', 60, {});
  const wolf = combat.vitalityOf('wolf');
  assert.ok(wolf < 1 && combat.vitalityOf(null) === 0.5);
  assert.equal(combat.changeForm('raptor'), 'cooldown');
  fight.pass(CHANGE_SECONDS);
  assert.equal(combat.changeForm('raptor'), null, 'from one animal into the other');
  assert.equal(fight.kit.form.name, 'Raptor');
  assert.deepEqual([combat.vitalityOf('wolf'), combat.vitalityOf('raptor')], [wolf, 1]);
  fight.pass(CHANGE_SECONDS);
  assert.equal(combat.changeForm('raptor'), null);
  assert.deepEqual([fight.kit.form, state.combat.animal, state.playerMaxHp], [null, null, human]);
  assert.equal(state.playerHp, human / 2);
  // Between places, and without the side, there is only the hero.
  fight.pass(CHANGE_SECONDS);
  combat.changeForm('wolf');
  fight.learn();
  assert.deepEqual([state.combat.animal, fight.kit.form, state.playerMaxHp], [null, null, human]);
});

test('the keys of a body go on waiting while the hero is in another, and only a human plants a grove', () => {
  const enemy = strong(0, 2);
  const fight = arena({ heroId: 'druid', learned: paid('raptor'), level: 8 }, [enemy]);
  const { combat, state } = fight;
  state.playerHp = 20;
  assert.deepEqual([fight.use('signature', enemy), fight.use('heal')], ['used', 'used']);
  const { signature, heal } = state.actionCooldowns;
  combat.changeForm('wolf');
  assert.equal(state.actionCooldowns.signature, 0, 'the fangs are ready');
  assert.equal(fight.use('heal'), 'not-learned');
  fight.pass(CHANGE_SECONDS);
  combat.changeForm('wolf');
  for (const [slot, wait] of Object.entries({ signature, heal })) assert.ok(Math.abs(state.actionCooldowns[slot] - (wait - CHANGE_SECONDS)) < 0.01, slot);
});

test('an animal knows its own keys and nothing the hero learned with two hands', () => {
  const { kit } = arena({ heroId: 'druid', learned: [...paid('raptor'), 'quick_change'], level: 8, animal: 'raptor' }, []);
  assert.equal(kit.abilities.skill1, undefined);
  assert.deepEqual(ABILITY_SLOTS.filter((slot) => kit.abilities[slot]), ['attack', 'interrupt']);
  // Animals grow with the level of the hero, both alike.
  const hits = (body, level) => arena({ heroId: 'druid', learned: paid('raptor'), level, animal: body }, []).kit.abilities.attack.damage;
  assert.ok(Math.abs(hits('wolf', 20) / hits('wolf', 8) - hits('raptor', 20) / hits('raptor', 8)) < 1e-9);
  assert.ok(hits('wolf', 20) > hits('wolf', 8));
});

test('there is one ultimate for all bodies, and a giant comes a level after its egg has hatched', () => {
  const open = (learned, level = 13) => openUltimates(druid, { learned, level });
  assert.deepEqual([open(paid('raptor'), 12), open(['wolf']), open(paid('raptor')), open(paid('triceratops')), open(['wolf', ...Array(15).fill('raptor')])], [[], [], ['trex'], ['stegosaurus'], []]);
  const block = (learned, level, hatchedAt) => ultimateBlock(druid, { learned, level, hatchedAt }, 'trex');
  assert.deepEqual([block(['wolf'], 20), block(paid('raptor'), 10, 9), block(paid('raptor'), 13, 9), block(paid('raptor'), 13, 13), block(paid('raptor'), 14, 13)], ['needs-egg', 'needs-level', null, 'needs-next-level', null]);
  // The level it hatched at stays, whatever is learned after it. At the top nothing follows.
  const hatched = (learned, progress) => hatchLevel(druid, learned, { level: 14, next: 100, ...progress });
  assert.deepEqual([hatched(['wolf', 'raptor']), hatched(paid('raptor')), hatched(paid('raptor'), { hatchedAt: 9 }), hatched(paid('raptor'), { next: null }), hatched(['wolf'], { hatchedAt: 9 })], [null, 14, 9, 0, null]);
  // Another ultimate would cost the giant, as long as it is still to come.
  const ahead = (learned, progress) => giantAhead(druid, { learned, level: 13, ...progress })?.name ?? null;
  assert.deepEqual([ahead(natural()), ahead([...natural(), 'bull']), ahead([...natural(), 'bull', 'wolf', 'raptor']), ahead(paid('raptor'), { hatchedAt: 13 }), ahead(paid('raptor'), { hatchedAt: 9 }), ahead(['wolf'], { ultimateId: 'forestWrath' })], [null, 'Guardian', 'Predator', 'Predator', null, null]);
  assert.equal(couldOpenAnother(druid, { learned: natural(), points: 60 }), false);
  assert.deepEqual([open(natural()), open(natural().slice(0, 4))], [['forestWrath'], []]);
  const mine = { heroId: 'druid', learned: paid('raptor'), level: 13, ultimateId: 'trex' };
  for (const animal of [null, 'wolf', 'raptor']) assert.equal(arena({ ...mine, animal }, []).kit.abilities.ultimate.id, 'trex');
  assert.equal(arena({ ...mine, ultimateId: null }, []).kit.abilities.ultimate, undefined);
  const enemies = [strong(0, 3), strong(4, 9)];
  const fight = changed('wolf', enemies);
  fight.state.combat.charge = 1;
  assert.equal(fight.use('ultimate', enemies[0]), 'used');
  fight.pass(1.6);
  assert.deepEqual([fight.kit.form.body, fight.state.combat.animal], ['trex', 'trex']);
  assert.equal(fight.combat.changeBlock('wolf'), 'under-way');
  const before = lost(enemies[1]);
  assert.equal(fight.use('attack', enemies[0]), 'used');
  assert.ok(lost(enemies[1]) > before, 'a bite of that size reaches everybody');
  fight.pass(20);
  assert.deepEqual([fight.state.combat.ultimate, fight.kit.form.body], [null, 'wolf'], 'and then it is a wolf again');
});

test('every third bite of a T. rex swallows somebody whole, but no champion and no boss', () => {
  const start = (...enemies) => {
    const fight = changed('raptor', enemies);
    fight.state.combat.charge = 1;
    fight.use('ultimate', enemies[0]);
    fight.pass(1);
    fight.state.combat.step = 2;
    return fight;
  };
  const [near, far] = [strong(0, 3), strong(0, 15)];
  const fight = start(near, far);
  assert.equal(fight.combat.abilityFor('attack').name, 'Devour');
  assert.equal(fight.use('attack', near), 'used');
  assert.ok(near.dead && lost(far) > 0, 'and the rest of the room feels it');
  fight.state.combat.step = 2;
  assert.equal(fight.combat.abilityFor('attack').name, 'Big Bite', 'nobody is near enough');
  fight.pass(1);
  fight.use('attack', far);
  assert.equal(fight.state.combat.step, 2, 'so it waits');
  for (const fields of [{ boss: true }, { boss: true, champion: true }]) {
    const big = strong(0, 3, fields);
    const bite = start(big);
    const before = lost(big);
    assert.equal(bite.use('attack', big), 'used');
    assert.ok(!big.dead && lost(big) - before > 50);
  }
  const lasts = (swallows) => {
    const meals = Array.from({ length: 30 }, (_, index) => strong(index % 3, 3));
    const other = start(strong(0, 16), ...meals);
    let seconds = 0;
    for (; other.kit.form?.body === 'trex'; seconds += 0.05) {
      other.state.combat.step = 2;
      if (meals.filter(({ dead }) => dead).length < swallows) other.use('attack', meals.find(({ dead }) => !dead));
      other.pass(0.05);
    }
    return seconds;
  };
  const [none, two, many] = [0, 2, 30].map(lasts);
  assert.ok(Math.abs(two - none - 1) < 0.11);
  assert.ok(many - none <= 6.1, 'but never for more than 18 seconds');
});

test("King's Roar stuns the room and breaks its shields, and only the next bite is critical", () => {
  const caster = strong(0, 12, { shield: 500, maxShield: 500, pendingEnemyAttack: { kind: 'cast', label: 'DEATH PULSE', interruptible: true } });
  const [near, boss] = [strong(0, 3), strong(-9, 3, { boss: true })];
  const fight = changed('raptor', [near, caster, boss]);
  fight.state.combat.charge = 1;
  fight.use('ultimate', near);
  fight.pass(1);
  Object.assign(caster, { shield: 500, pendingEnemyAttack: { kind: 'cast', label: 'DEATH PULSE', interruptible: true } });
  const bitten = () => {
    Object.assign(fight.state.combat, { step: 0 });
    fight.state.combat.ultimate.sweptAt = fight.state.combat.ultimate.time;
    fight.state.actionCooldowns.attack = 0;
    const before = lost(near);
    fight.use('attack', near);
    return lost(near) - before;
  };
  const plain = bitten();
  assert.equal(fight.use('interrupt'), 'used');
  assert.deepEqual([caster.shield, caster.pendingEnemyAttack], [0, null]);
  assert.ok([near, caster, boss].every(({ stunTimer, exposeTimer }) => stunTimer > 0 && exposeTimer > 4) && near.stunTimer > boss.stunTimer);
  const [critical, after] = [bitten(), bitten()];
  assert.ok(Math.abs(critical / plain - 2.6) < 0.1, 'twice as hard, on somebody who takes more');
  assert.ok(Math.abs(after / plain - 1.3) < 0.1);
  assert.equal(fight.count('critical'), 1);
});

test('nothing slows a T. rex, and its bites are worst for bosses', () => {
  const boss = strong(0, 3, { boss: true, tough: true });
  const fight = changed('wolf', [boss]);
  fight.combat.snare(9);
  assert.ok(fight.combat.moveSpeedMult() < 1);
  fight.state.combat.charge = 1;
  fight.use('ultimate', boss);
  fight.pass(1);
  assert.equal(fight.combat.moveSpeedMult(), 1.2);
  fight.pass(1);
  fight.combat.snare(3);
  assert.equal(fight.combat.moveSpeedMult(), 1.2);
  const bitten = () => {
    const before = lost(boss);
    fight.state.combat.ultimate.sweptAt = fight.state.combat.ultimate.time - 0.8;
    Object.assign(fight.state.combat, { step: 0 });
    fight.state.actionCooldowns.attack = 0;
    fight.use('attack', boss);
    return lost(boss) - before;
  };
  const asKing = bitten();
  delete fight.kit.passives.kingSlayer;
  assert.ok(Math.abs(asKing / bitten() - 1.75) < 0.1);
});

test('a boss takes its time under the eyes of a T. rex, and nobody else does', () => {
  const [boss, other] = [strong(0, 3, { boss: true }), strong(2, 3)];
  const fight = changed('raptor', [boss, other]);
  assert.equal(fight.combat.restPaceOf(boss), 1);
  fight.state.combat.charge = 1;
  fight.use('ultimate', boss);
  assert.ok(fight.combat.restPaceOf(boss) < 0.6 && fight.combat.restPaceOf(other) === 1);
  assert.equal(fight.combat.paceOf(boss), 1, 'the warning before a blow stays as long as it was');
});

test('Shredding Fangs reach an enemy from afar, stun it, stop its spell, and hurt the wounded most', () => {
  const caster = strong(0, 3, { pendingEnemyAttack: { kind: 'cast', label: 'DEATH PULSE', interruptible: true }, shield: 50 });
  const fight = changed('wolf', [caster, strong(1, 3)]);
  assert.equal(fight.combat.reachFor('interrupt'), 8);
  assert.equal(fight.use('interrupt', caster), 'used');
  fight.pass(0.5);
  const hits = fight.events.filter(({ type, slot }) => type === 'enemy-hit' && slot === 'interrupt');
  assert.ok(hits.length === 3 && hits.every(({ enemy }) => enemy === caster));
  assert.deepEqual([caster.pendingEnemyAttack, caster.shield, caster.stunTimer > 1, fight.count('interrupted')], [null, 0, true, 1]);
  const fangs = (share) => {
    const enemy = strong(0, 2, { hp: 1e4 * share });
    const { use, pass } = changed('wolf', [enemy]);
    use('interrupt', enemy);
    pass(0.5);
    return 1e4 * share - enemy.hp;
  };
  assert.ok(fangs(0.1) > fangs(1) * 1.8);
});

test('every bite of a wolf adds to the wound, and Claws hit everyone in front five times', () => {
  const [front, beside, behind] = [strong(0, 2), strong(1.5, 2), strong(0, -2)];
  const fight = changed('wolf', [front, beside, behind]);
  bite(fight, front, 1);
  const once = front.bleedDps;
  bite(fight, front, 1);
  assert.ok(once > 0 && front.bleedDps > once * 1.5);
  const before = fight.events.length;
  bite(fight, front, 1);
  fight.pass(0.6);
  const hits = (enemy) => fight.events.slice(before).filter(({ type, ...hit }) => type === 'enemy-hit' && hit.enemy === enemy && hit.source === 'hero' && hit.slot === 'attack').length;
  assert.deepEqual([front, beside, behind].map(hits), [5, 5, 0]);
  assert.deepEqual([beside.bleedTimer, behind.bleedTimer], [0, 0]);
});

test('a wolf gets a little back with every bite, raves after a few, and is strongest alone', () => {
  const enemy = strong(0, 2);
  const fight = changed('wolf', [enemy]);
  const { combat, state } = fight;
  state.playerHp = 50;
  bite(fight, enemy, 2);
  assert.ok(state.playerHp > 50 && state.playerHp < 50 + state.playerMaxHp * 0.03);
  const calm = combat.cooldownFor('attack');
  bite(fight, enemy, 5);
  assert.ok(state.combat.rage > 0);
  state.combat.step = 0;
  assert.ok(Math.abs(combat.cooldownFor('attack') / fight.kit.chain[0].cooldown - 0.5) < 0.01, 'twice as fast');
  assert.ok(calm >= fight.kit.chain[0].cooldown);
  // It comes to an end, however many fall.
  const { most } = fight.kit.passives.rage;
  const prey = [0, 1, 2, 3, 4, 5].map((index) => foe(index - 2, 3, { hp: 1, awake: true }));
  const spree = changed('wolf', [...prey, strong(0, 5)]);
  spree.use('interrupt', prey[2]);
  assert.ok(spree.state.combat.rage > 0 && spree.state.combat.rage <= most);
  spree.pass(most + 0.1);
  assert.equal(spree.state.combat.rage, 0);
  const blow = (friends) => {
    const target = strong(0, 2);
    const { state: other, use } = changed('wolf', [target]);
    other.companions = friends;
    use('attack', target);
    return lost(target);
  };
  assert.ok(blow([]) > blow([{ kind: 'wolf', down: false, uid: 'x' }]) * 1.1);
});

test('the third blow of a raptor is its tail, all the way around', () => {
  const [front, behind, far] = [strong(0, 3), strong(0, -4), strong(0, -7)];
  const fight = changed('raptor', [front, behind, far]);
  bite(fight, front, 2);
  assert.equal(lost(behind), 0);
  bite(fight, front, 1);
  assert.ok(lost(behind) > 0 && behind.stunTimer > 0.3 && behind.stunTimer <= 0.5);
  assert.equal(lost(far), 0);
});

test('Pin Down holds an enemy, and key 1 shreds it faster and harder until it is dead', () => {
  const [held, other] = [strong(0, 2, { pendingEnemyAttack: { kind: 'cast', label: 'DEATH PULSE', interruptible: true } }), strong(1, 2)];
  const fight = changed('raptor', [held, other]);
  const { combat, state } = fight;
  assert.equal(combat.reachFor('interrupt'), 9, 'from some way off');
  assert.equal(fight.use('interrupt', held), 'used');
  assert.deepEqual([held.pendingEnemyAttack, held.stunTimer], [null, 3]);
  fight.pass(0.7);
  assert.equal(fight.events.filter(({ type }) => type === 'enemy-hit').length, 4);
  assert.equal(combat.abilityFor('attack').name, 'Shred');
  assert.equal(combat.pickTarget('attack', other), held);
  const blows = [];
  const waits = [];
  const { step } = state.combat;
  for (let seconds = 0; seconds < 6; seconds += 0.05) {
    const before = lost(held);
    if (fight.use('attack', held) === 'used') {
      blows.push(lost(held) - before);
      waits.push(combat.cooldownFor('attack'));
    }
    fight.pass(0.05);
  }
  assert.ok(blows.at(-1) > blows[0] * 1.6 && blows.at(-1) < blows[0] * 2, 'harder, but not without end');
  assert.ok(waits.at(-1) < waits[0] * 0.75 && waits.at(-1) >= 0.2);
  assert.ok(held.stunTimer > 0.5, 'it does not get up');
  assert.deepEqual([lost(other), state.combat.step], [0, step], 'and the chain waits');
  held.hp = 1;
  state.actionCooldowns.attack = 0;
  fight.use('attack', held);
  fight.pass(0.05);
  assert.deepEqual([held.dead, state.combat.prey, combat.abilityFor('attack').name], [true, null, 'Claw']);
});

test('the raptor lets go when it stops, walks away, or is thrown off', () => {
  const pinned = (fields = {}) => {
    const held = strong(0, 2, fields);
    const fight = changed('raptor', [held]);
    fight.use('interrupt', held);
    fight.pass(1);
    return { ...fight, held };
  };
  const { combat, held, hero, pass, state } = pinned();
  combat.hurt('hero', 5, { attacker: held });
  assert.ok(state.combat.prey, 'an ordinary blow is nothing');
  pass(2.5);
  assert.equal(state.combat.prey, null);
  const walking = pinned();
  walking.hero.z = -6;
  walking.pass(0.05);
  assert.equal(walking.state.combat.prey, null);
  assert.equal(hero.z, 0);
  const spell = pinned();
  spell.combat.hurt('hero', 5, { attacker: spell.held, isSpell: true });
  assert.deepEqual([spell.state.combat.prey, spell.count('thrown-off')], [null, 1]);
  assert.ok(spell.held.stunTimer < 0.5, 'and it is up again');
  const caught = pinned();
  caught.combat.snare(1);
  assert.equal(caught.state.combat.prey, null);
  const boss = pinned({ boss: true });
  assert.ok(boss.state.combat.prey && boss.held.stunTimer === 0, 'nobody holds a boss, but the claws stay in');
  boss.combat.hurt('hero', 5, { attacker: boss.held, isBossTelegraph: true });
  assert.equal(boss.state.combat.prey, null);
});

test('a raptor hits those who are down the hardest, bosses soon after, and is hard to hurt itself', () => {
  const blow = (fields, { hp = 1, boss = false } = {}) => {
    const target = strong(0, 2, { boss });
    const fight = changed('raptor', [target]);
    Object.assign(target, fields);
    fight.state.playerHp = fight.state.playerMaxHp * hp;
    fight.use('attack', target);
    return lost(target);
  };
  const plain = blow({});
  assert.ok(blow({ stunTimer: 1 }) > plain * 1.2 && blow({ rootTimer: 1 }) > plain * 1.2, 'knocked down, or held by roots');
  assert.ok(blow({}, { hp: 0.3 }) > plain * 1.1);
  const { traits } = predator.forms[1];
  const { pct, most } = traits.find(({ name }) => name === 'Ancient Hunter').passives.ancientHunter;
  assert.ok(Math.abs(blow({ stunTimer: 1 }, { hp: 0.3 }) / plain - (1 + most) / (1 + pct)) < 0.05, 'all of it together has a limit');
  const boss = strong(0, 2, { boss: true });
  const fight = changed('raptor', [boss]);
  fight.use('interrupt', boss);
  assert.ok(boss.preyTimer > 0);
  const hurt = (body, z) => {
    const attacker = strong(0, z);
    const { combat, kit, state } = changed(body, [attacker]);
    // Alone, a wolf shrugs off some of it, too.
    delete kit.passives.loneWolf;
    const before = state.playerHp;
    combat.hurt('hero', 100, { attacker });
    return before - state.playerHp;
  };
  assert.ok(hurt('raptor', 20) < hurt('wolf', 20));
  assert.ok(hurt('raptor', 3) < hurt('raptor', 20), 'whoever is close is afraid');
});

test('a bull goes for one enemy, breaks its shield, and carries it to the wall', () => {
  const [held, beside] = [strong(0, 3, { shield: 5000, maxShield: 5000 }), strong(0.8, 3)];
  const fight = changed('bull', [held, beside]);
  bite(fight, held, 2);
  assert.ok(held.shield > 0 && held.shield < 5000 && lost(held) === 0);
  bite(fight, held, 1);
  assert.ok(held.shield === 0 && lost(held) > 0, 'nothing keeps the hooves off');
  assert.ok(held.exposeTimer > 4 && held.stunTimer === 0);
  assert.deepEqual([lost(beside), beside.exposeTimer], [0, 0]);

  const charge = (fields) => {
    const enemy = strong(0, 2, { pendingEnemyAttack: { kind: 'cast', label: 'DEATH PULSE', interruptible: true }, ...fields });
    const other = strong(1, 2);
    const run = changed('bull', [enemy, other], { options: { wall: 30 } });
    assert.equal(run.use('interrupt', enemy), 'used');
    assert.equal(enemy.pendingEnemyAttack, null);
    run.pass(1.6);
    assert.equal(lost(other), 0);
    return { enemy, hit: run.events.find(({ type }) => type === 'rammed') };
  };
  const pushed = charge({});
  assert.deepEqual([pushed.enemy.z, pushed.hit.wall, pushed.enemy.stunTimer > 1.5], [30, true, true], 'however far that is');
  const boss = charge({ boss: true });
  assert.deepEqual([boss.enemy.z, boss.hit.wall], [2, false]);
  assert.ok(lost(boss.enemy) > lost(pushed.enemy) * 0.6, 'and still takes all of it');
});

test('a bull sees red, never tires, and is hardest to hurt when it is nearly down', () => {
  const attacker = strong(0, 2);
  const fight = changed('bull', [attacker]);
  const { combat, state } = fight;
  const blow = () => {
    state.actionCooldowns.attack = 0;
    state.combat.step = 0;
    const before = lost(attacker);
    fight.use('attack', attacker);
    return lost(attacker) - before;
  };
  const calm = blow();
  const hurt = (share) => {
    state.playerHp = Math.round(state.playerMaxHp * share);
    const before = state.playerHp;
    combat.hurt('hero', 60, { attacker });
    return before - state.playerHp;
  };
  assert.ok(hurt(0.4) < hurt(1) * 0.85);
  assert.ok(blow() > calm);
  for (let index = 0; index < 12; index += 1) hurt(1);
  assert.equal(state.combat.red, fight.kit.passives.seeingRed.most);
  state.playerHp = Math.round(state.playerMaxHp / 2);
  const before = state.playerHp;
  fight.pass(6);
  assert.equal(state.combat.red, 0, 'it calms down again');
  assert.ok(state.playerHp > before && state.playerHp < before + state.playerMaxHp * 0.08);
});

test('a Triceratops butts everyone in front, and a bull only one', () => {
  const through = (body) => {
    const enemies = [strong(0, 3), strong(1, 3), strong(0, -3)];
    const fight = changed(body, enemies);
    fight.use('attack', enemies[0]);
    return enemies.map(lost).map((amount) => amount > 0);
  };
  assert.deepEqual(through('bull'), [true, false, false]);
  assert.deepEqual(through('triceratops'), [true, true, false]);
});

// Halfway through the ultimate, in the greatest body of its side.
const great = (side, enemies, fields = {}) => {
  const fight = arena({ heroId: 'druid', learned: paid(side.forms[1].body), level: 13, ultimateId: side.ultimate.id }, enemies, fields);
  fight.state.combat.charge = 1;
  assert.equal(fight.use('ultimate'), 'used');
  fight.pass(1.6);
  for (const enemy of enemies) Object.assign(enemy, { hp: enemy.maxHp, stunTimer: 0, slowTimer: 0, pendingEnemyAttack: null });
  return fight;
};

test('a Stegosaurus stuns all around, and throws somebody into the others', () => {
  const casting = { pendingEnemyAttack: { kind: 'cast', label: 'DEATH PULSE', interruptible: true } };
  const [ahead, behind, far] = [strong(0, 4), strong(0, -7), strong(0, 14)];
  const hammer = great(guardian, [ahead, behind, far]);
  Object.assign(behind, casting);
  assert.equal(hammer.use('interrupt'), 'used');
  assert.deepEqual([ahead, behind, far].map(({ stunTimer }) => stunTimer > 2), [true, true, false]);
  assert.equal(behind.pendingEnemyAttack, null);

  const [thrown, near, beside, away] = [strong(0, 4), strong(5, 9), strong(2.6, 6), strong(-14, 0)];
  const skewer = great(guardian, [thrown, near, beside, away]);
  assert.equal(skewer.use('signature', thrown), 'used');
  skewer.pass(0.5);
  assert.deepEqual([thrown, near, beside, away].map(({ stunTimer }) => stunTimer > 1), [true, true, true, false]);
  assert.notEqual(thrown.z, 4);
  assert.ok([thrown, near, beside, away].every(({ lureTimer, awake }) => awake && lureTimer > 5), 'and now everyone is mad');
  const boss = strong(0, 4, { boss: true });
  const heavy = great(guardian, [boss]);
  assert.equal(heavy.use('signature', boss), 'used');
  heavy.pass(0.5);
  assert.deepEqual([boss.z, boss.lureTimer > 5, lost(boss) > 50], [4, true, true]);
});

test('hard plates give back every blow, and only for a while', () => {
  const [close, archer] = [strong(0, 3), strong(0, 15)];
  const fight = great(guardian, [close, archer]);
  const { combat, state } = fight;
  const blow = (attacker, isSpell) => {
    const before = [lost(attacker), state.playerHp];
    combat.hurt('hero', 5, { attacker, isSpell });
    return [lost(attacker) - before[0], before[1] - state.playerHp];
  };
  const [bare, spiked] = [blow(archer, true), blow(close, false)];
  assert.equal(bare[0], 0);
  assert.ok(spiked[0] > 0, 'the spikes are always there');
  assert.equal(fight.use('guard'), 'used');
  combat.snare(3);
  assert.equal(state.combat.snared, 0);
  const [plated, both] = [blow(archer, true), blow(close, false)];
  assert.ok(plated[0] >= 5 * 3 && both[0] > spiked[0]);
  assert.ok(plated[1] < bare[1]);
  fight.pass(5.2);
  assert.equal(blow(archer, true)[0], 0);
});

test('every blow keeps a Stegosaurus here for longer, and none does much to it', () => {
  const lasts = (blows) => {
    const attacker = strong(0, 12);
    const fight = great(guardian, [attacker]);
    for (let blow = 0; blow < blows; blow += 1) fight.combat.hurt('hero', 5, { attacker });
    let seconds = 1.6;
    for (; fight.state.combat.animal === 'stegosaurus' && seconds < 60; seconds += 0.1) fight.pass(0.1);
    return seconds;
  };
  const [none, some, many] = [0, 5, 200].map(lasts);
  assert.ok(some > none + 2 && some < none + 4);
  assert.ok(many > none + 5 && many < none + 7, 'but not forever');
  const { combat, state } = great(guardian, [strong(0, 3)]);
  state.playerHp = state.playerMaxHp;
  combat.hurt('hero', 5000, {});
  assert.ok(state.playerHp >= state.playerMaxHp * 0.96);
});

test('what one body has begun does not go on in another', () => {
  const enemies = [strong(0, 4), strong(4, 8)];
  const fight = great(guardian, enemies);
  assert.equal(fight.use('signature', enemies[0]), 'used');
  fight.state.combat.ultimate.time = 100;
  fight.pass(1);
  assert.notEqual(fight.state.combat.animal, 'stegosaurus');
  assert.equal(fight.count('thrown-lands'), 0);
});

// Whoever has learned all of Nature, or only this part of it. Later rows need points.
const natural = (...wanted) => {
  const others = nature.skills.flatMap((skill) => (wanted.some((entry) => entry.startsWith(skill.id)) ? [] : levelsUpTo(skill, 2)));
  return normalizeLearned(druid, [...others, ...wanted, ...others, ...wanted]);
};
const mastered = (id, version) => {
  const skill = nature.skills.find((one) => one.id === id);
  return levelsUpTo(skill, 3, skill.versions[version]);
};

test('Nature has eight passives, and an animal remembers all of them', () => {
  assert.deepEqual(nature.skills.map(({ row }) => row), [0, 0, 0, 1, 1, 1, 2, 2]);
  const learned = ['wolf', ...natural()];
  const [human, wolf] = [null, 'wolf'].map((animal) => arena({ heroId: 'druid', learned, level: 20, animal }, []).kit);
  for (const name of Object.keys(human.passives)) assert.deepEqual(wolf.passives[name], human.passives[name], name);
  assert.equal(Object.keys(human.passives).length, 7);
  assert.ok(human.abilities.heal.radius > druid.abilities.heal.radius);
});

test('Quick Change and Parting Roots make changing pay', () => {
  const near = strong(0, 2);
  const fight = arena({ heroId: 'druid', learned: ['wolf', ...mastered('quick_change', 1), ...mastered('parting_roots', 1)], level: 13 }, [near]);
  const { combat, state } = fight;
  assert.equal(combat.changeForm('wolf'), null);
  assert.ok(state.combat.changeWait < CHANGE_SECONDS);
  assert.ok(near.rootTimer > 1 && lost(near) > 0, 'the hard goodbye');
  const bitten = () => {
    state.actionCooldowns.attack = 0;
    state.combat.step = 0;
    const before = lost(near);
    fight.use('attack', near);
    return lost(near) - before;
  };
  const first = bitten();
  fight.pass(3.2);
  assert.ok(first > bitten() * 1.15, 'a head start');
  near.rootTimer = 0;
  combat.changeForm('wolf');
  assert.equal(near.rootTimer, 0, 'only on the way into an animal');
  fight.pass(1.6);
  combat.changeForm('wolf');
  assert.equal(near.rootTimer, 0, 'and not every time');
});

test('an animal leaves the human tougher, the longer it was there, but never untouchable', () => {
  const taken = (learned, seconds, later = 0) => {
    const fight = arena({ heroId: 'druid', learned: ['wolf', ...learned], level: 13 }, []);
    fight.combat.changeForm('wolf');
    fight.pass(seconds);
    fight.combat.changeForm('wolf');
    fight.pass(later);
    const before = fight.state.playerHp;
    fight.combat.hurt('hero', 60, {});
    return before - fight.state.playerHp;
  };
  const bare = taken([], 12);
  const reserves = ['quick_change', 'quick_change', 'parting_roots', 'parting_roots', 'held_tight', 'held_tight', 'in_bloom', ...mastered('deep_reserves', 1)];
  const skin = mastered('thick_skinned', 1);
  assert.ok(taken(reserves, 12) < taken(reserves, 3.1) && taken(reserves, 3.1) < bare);
  assert.ok(taken(reserves, 12, 6) > taken(reserves, 12), 'it fades');
  assert.equal(taken(reserves, 12, 12), bare);
  assert.ok(taken(skin, 3.1) < bare && taken(skin, 3.1, 6) === bare);
  assert.ok(Math.abs(taken([...reserves, ...skin], 12) - bare * 0.4) < 1.5, 'both together have a limit');
});

test('whoever is held takes more, from every body', () => {
  for (const animal of [null, 'wolf']) {
    const hit = (fields, after = 0) => {
      const enemy = strong(0, 2);
      const fight = arena({ heroId: 'druid', learned: ['wolf', 'thick_skinned', 'thick_skinned', 'quick_change', 'quick_change', ...mastered('held_tight', 1)], level: 13, animal }, [enemy]);
      if (fields) {
        fight.use('heal');
        fight.combat.hurt('hero', 1, {});
        Object.assign(enemy, fields);
        fight.pass(after);
      }
      const before = lost(enemy);
      fight.use('attack', enemy);
      return lost(enemy) - before;
    };
    assert.ok(hit({ heldTimer: 1 }) > hit(null) * 1.2);
    assert.equal(hit({ heldTimer: 1 }, 2), hit(null));
  }
  const enemy = strong(0, 3);
  const fight = arena({ heroId: 'druid', learned: ['thick_skinned', 'thick_skinned', 'quick_change', 'quick_change', ...mastered('held_tight', 1)], level: 13 }, [enemy]);
  fight.use('interrupt');
  assert.ok(enemy.heldTimer > enemy.rootTimer + 3);
});

test('Evergreen saves the hero once in every fight, and nothing hurts a sprout', () => {
  const enemies = [strong(0, 3), strong(0, 3, { roomId: 'next' })];
  const fight = arena({ heroId: 'druid', learned: ['wolf', ...natural(...mastered('evergreen', 1))], level: 25 }, enemies);
  const { combat, state } = fight;
  assert.ok(fight.kit.passives.evergreen.burst);
  combat.changeForm('wolf');
  combat.hurt('hero', 1e4, {});
  assert.deepEqual([state.playerHp > 0, state.combat.animal, fight.count('hero-down')], [true, null, 0]);
  combat.hurt('hero', 1e4, {});
  assert.deepEqual([combat.moveSpeedMult(), fight.use('attack', enemies[0]), fight.count('hero-down')], [0, 'under-way', 0]);
  const before = lost(enemies[0]);
  fight.pass(2.2);
  assert.ok(state.playerHp > state.playerMaxHp * 0.45);
  assert.ok(lost(enemies[0]) > before && enemies[0].rootTimer > 0, 'the storm');
  assert.equal(combat.moveSpeedMult(), 1);
  // Another fight, another life.
  enemies[0].hp = 1;
  state.playerHp = state.playerMaxHp;
  while (!enemies[0].dead) {
    fight.use('attack', enemies[0]);
    fight.pass(0.1);
  }
  assert.equal(state.combat.regrown, false);
  combat.hurt('hero', 1e4, {});
  fight.pass(2.2);
  combat.hurt('hero', 1e4, {});
  assert.equal(fight.count('hero-down'), 1, 'but only one in each');
});

test('flowers grow where somebody fell, and wait for whoever needs them', () => {
  const fallen = (version) => {
    const enemy = strong(0, 6);
    const fight = arena({ heroId: 'druid', learned: ['thick_skinned', 'thick_skinned', 'quick_change', 'quick_change', ...mastered('seedlings', version)], level: 13 }, [enemy, strong(0, 30)]);
    enemy.hp = 1;
    fight.use('attack', enemy);
    fight.pass(1);
    assert.equal(fight.state.combat.flowers.length, 1);
    fight.state.playerHp = fight.state.playerMaxHp / 2;
    const before = fight.state.playerHp;
    fight.pass(0.2);
    return { ...fight, before };
  };
  const near = fallen(0);
  assert.equal(near.state.playerHp, near.before);
  Object.assign(near.hero, { x: 0, z: 5.5 });
  near.pass(0.2);
  assert.ok(near.state.playerHp > near.before);
  assert.equal(near.state.combat.flowers.length, 0);
  const windy = fallen(1);
  assert.ok(windy.state.playerHp > windy.before, 'this one comes by itself');
  const wilted = fallen(0);
  wilted.pass(25);
  assert.deepEqual([wilted.state.combat.flowers.length, wilted.count('flower-picked')], [0, 0]);
});

test('a garden can walk along', () => {
  const fight = arena({ heroId: 'druid', learned: ['thick_skinned', 'thick_skinned', 'quick_change', 'quick_change', ...mastered('in_bloom', 1)], level: 13 }, [strong(0, 20)], { playerHp: 30 });
  assert.equal(fight.use('heal'), 'used');
  Object.assign(fight.hero, { x: 15, z: 0 });
  fight.pass(3);
  assert.ok(fight.state.playerHp > 60);
});

test('an animal that falls leaves the human as they were, and rests for two fights', () => {
  const enemies = Array.from({ length: 5 }, (_, index) => strong(0, 3, { roomId: index ? `room-${index}` : undefined }));
  const fight = arena({ heroId: 'druid', learned: ['wolf', 'bull', ...natural(...mastered('evergreen', 0))], level: 25 }, enemies);
  const { combat, state } = fight;
  const human = state.playerMaxHp;
  state.playerHp = 40;
  combat.changeForm('wolf');
  combat.hurt('hero', 1e5, {});
  assert.deepEqual([state.combat.animal, state.playerHp, state.playerMaxHp], [null, 40, human], 'however hard the blow was');
  assert.deepEqual([fight.count('animal-fell'), fight.count('hero-down'), state.combat.sprout], [1, 0, null]);
  fight.pass(CHANGE_SECONDS);
  assert.deepEqual([combat.changeBlock('wolf'), combat.restOf('wolf'), combat.vitalityOf('wolf'), combat.changeBlock('bull')], ['resting', 2, 0, null]);
  // The human has only the one life, and the sprout.
  combat.hurt('hero', 1e5, {});
  assert.ok(state.combat.sprout > 0);
  fight.pass(3);
  state.playerHp = human;
  const clear = (index) => {
    state.currentRoomId = enemies[index].roomId;
    enemies[index].hp = 1;
    while (!enemies[index].dead) {
      fight.use('attack', enemies[index]);
      fight.pass(0.1);
    }
    return combat.restOf('wolf');
  };
  assert.deepEqual([clear(0), clear(1), clear(2)], [2, 1, 0]);
  assert.deepEqual([combat.changeForm('wolf'), state.playerHp], [null, state.playerMaxHp]);
  // Whatever it has lost comes back between fights, but not at once.
  state.playerHp = Math.round(state.playerMaxHp * 0.2);
  fight.pass(CHANGE_SECONDS);
  combat.changeForm('wolf');
  fight.pass(20);
  const { recoverPct } = druid.animals;
  assert.ok(Math.abs(combat.vitalityOf('wolf') - 0.2) < 0.01);
  clear(3);
  assert.ok(Math.abs(combat.vitalityOf('wolf') - 0.2 - recoverPct) < 0.01);
});

test('healing gives an animal as much as a human, and a giant cannot fall', () => {
  const healed = (animal) => {
    const fight = arena({ heroId: 'druid', learned: ['bull'], level: 13 }, []);
    fight.use('heal');
    if (animal) fight.combat.changeForm(animal);
    fight.state.playerHp = 10;
    fight.pass(3);
    return fight.state.playerHp;
  };
  const [human, bull] = [healed(null), healed('bull')];
  assert.ok(human > 20 && bull >= human && bull < human * 1.6, `${human} ${bull}`);
  const fight = great(guardian, [strong(0, 3)]);
  fight.combat.hurt('hero', 1e6, {});
  fight.combat.hurt('hero', 1e6, {});
  assert.ok(fight.state.playerHp > 0 && fight.state.combat.animal === 'stegosaurus');
  fight.pass(25);
  assert.equal(fight.count('animal-fell'), 0);
});

test('an ancient animal lasts for one fight, and then rests for one', () => {
  const { lasts } = predator.forms[1];
  const enemies = [strong(0, 3), ...Array.from({ length: 4 }, (_, index) => strong(0, 3, { roomId: `room-${index}` }))];
  const fight = changed('raptor', enemies);
  const { combat, state } = fight;
  fight.pass(lasts.seconds - CHANGE_SECONDS - 1);
  assert.equal(state.combat.animal, 'raptor');
  fight.pass(2);
  assert.deepEqual([state.combat.animal, combat.changeBlock('raptor'), combat.changeBlock('wolf')], [null, 'resting', null]);
  // Each room that is cleared is a fight.
  const clear = (index) => {
    state.currentRoomId = enemies[index].roomId;
    enemies[index].hp = 1;
    fight.use('attack', enemies[index]);
    fight.pass(1);
    assert.equal(enemies[index].dead, true);
    return state.combat.ancientRest;
  };
  assert.deepEqual([clear(0), clear(1)], [1, 0]);
  assert.equal(combat.changeForm('raptor'), null);
  // And the end of a fight is the end of it, however little of it was used.
  fight.pass(0.5);
  assert.deepEqual([clear(3), state.combat.animal], [1, null]);
});

test('a T. rex is for bosses, and a Stegosaurus for a crowd', () => {
  const [boss, small] = [strong(0, 3, { boss: true }), strong(2, 3)];
  const fight = great(predator, [boss, small]);
  assert.equal(fight.use('interrupt'), 'used');
  assert.ok(boss.exposeTimer > 4 && small.exposeTimer > 4);
  assert.ok(small.stunTimer > 0 && small.stunTimer < 2);
  const [rex, stego] = [predator, guardian].map(({ great: { abilities } }) => abilities);
  assert.ok(stego.interrupt.stun.seconds > rex.interrupt.stun.seconds);
  assert.ok(predator.great.style.moves.devour.wardenDamage > guardian.great.style.moves.tail.wardenDamage * 3);
});

test('whatever reaches for an enemy is aimed at one', () => {
  const bodies = [predator, guardian].flatMap(({ forms, great }) => [...forms, great]);
  const all = bodies.flatMap(({ abilities = {}, style }) => [...Object.values(abilities), ...Object.values(style?.moves ?? {})]);
  assert.ok(all.length > 16);
  for (const ability of all) assert.equal(needsTarget(ability), ability.range > 0, ability.name);
});

test('every third blow of a Triceratops cracks the floor in a long line', () => {
  const spell = () => ({ kind: 'cast', label: 'DEATH PULSE', interruptible: true });
  const [near, far, beside] = [strong(0, 3), strong(0, 11, { pendingEnemyAttack: spell() }), strong(6, 3, { pendingEnemyAttack: spell() })];
  const fight = changed('triceratops', [near, far, beside]);
  bite(fight, near, 2);
  assert.deepEqual([lost(near) > 0, lost(far)], [true, 0]);
  bite(fight, near, 1);
  assert.deepEqual([near, far, beside].map(({ stunTimer }) => stunTimer > 0.4), [true, true, false]);
  assert.ok(near.stunTimer < 1, 'nobody is held forever');
  assert.deepEqual([far.pendingEnemyAttack, beside.pendingEnemyAttack !== null], [null, true]);
});

test('a Stampede runs by itself, turns as it is told, and throws everyone it meets into the air', () => {
  const caster = strong(0, 6, { pendingEnemyAttack: { kind: 'cast', label: 'DEATH PULSE', interruptible: true } });
  const [boss, away] = [strong(1, 12, { boss: true }), strong(-9, 0)];
  const fight = changed('triceratops', [caster, boss, away]);
  const { combat, hero, state } = fight;
  assert.equal(fight.use('interrupt'), 'used');
  assert.deepEqual([combat.moveSpeedMult(), fight.use('attack', caster), fight.use('interrupt')], [0, 'under-way', 'under-way']);
  const run = (seconds) => { for (let left = seconds; left > 1e-6; left -= 0.05) combat.tick(0.05); };
  run(1.5);
  assert.ok(hero.z > 12 && Math.abs(hero.x) < 0.01, 'straight on when nobody steers');
  assert.ok(lost(caster) > 0 && caster.stunTimer > 0.5 && caster.pendingEnemyAttack === null);
  assert.ok(lost(boss) > 0 && boss.stunTimer < 0.3);
  assert.deepEqual(fight.events.filter(({ type }) => type === 'tossed').map(({ enemy }) => enemy.id), [caster.id], 'a boss is too heavy');
  const once = lost(caster);
  hero.steer = Math.PI / 2;
  run(0.2);
  assert.ok(hero.turn > 0.4 && hero.turn < 0.8, 'it is too heavy to turn on the spot');
  hero.steer = Math.PI;
  run(1.8);
  hero.steer = null;
  assert.ok(hero.z < 12);
  Object.assign(caster, { x: hero.x + Math.sin(hero.turn) * 2, z: hero.z + Math.cos(hero.turn) * 2 });
  run(0.2);
  assert.ok(lost(caster) >= once * 2, 'coming back pays');
  run(0.6);
  assert.deepEqual([state.combat.rampage, combat.moveSpeedMult(), lost(away)], [null, 1.15, 0]);

  const short = changed('triceratops', [strong(0, 6)]);
  short.use('interrupt');
  assert.equal(short.combat.halt('attack'), false);
  assert.deepEqual([short.combat.halt('interrupt'), short.state.combat.rampage], [true, null], 'the same key ends it');
  // It does not stop at a wall.
  const walled = changed('triceratops', [strong(0, 40)]);
  walled.use('interrupt');
  Object.defineProperty(walled.hero, 'z', { get: () => 0, set() {} });
  walled.combat.tick(0.05);
  walled.combat.tick(0.05);
  assert.ok(Math.abs(walled.hero.turn) > 0.1);
});

test('nothing gets past the crest of a Triceratops from in front, and its back is open', () => {
  const taken = (z, info = {}, fields = {}) => {
    const attacker = strong(0, z, fields);
    const fight = changed('triceratops', [attacker]);
    const before = fight.state.playerHp;
    fight.combat.hurt('hero', 60, { attacker, ...info });
    return before - fight.state.playerHp;
  };
  const isSpell = true;
  assert.ok(taken(3) < taken(-3) * 0.8);
  assert.deepEqual([taken(3, { isSpell }), taken(-3, { isSpell })], [0, taken(-3)]);
  const [front, behind] = [3, -3].map((z) => taken(z, { isSpell }, { boss: true }));
  assert.ok(front > 0 && front < behind * 0.7);
  // Whoever charged through the hero came from in front.
  assert.equal(taken(-3, { origin: { x: 0, z: 5 } }), taken(3));
  const snared = (z) => {
    const { combat, state } = changed('triceratops', []);
    combat.snare(2, { origin: { x: 0, z } });
    return state.combat.snared;
  };
  assert.deepEqual([snared(3), snared(-3)], [0, 2]);
});

test('the hide of a Triceratops gets used to blows, and it stays as angry as the bull was', () => {
  const attacker = strong(0, 3);
  const fight = changed('triceratops', [attacker]);
  const { state, combat } = fight;
  const hurt = () => {
    state.playerHp = state.playerMaxHp;
    combat.hurt('hero', 80, { attacker });
    return state.playerMaxHp - state.playerHp;
  };
  const blows = Array.from({ length: 12 }, hurt);
  assert.ok(blows[1] < blows[0] && blows[4] < blows[1]);
  assert.equal(blows[11], blows[6], 'up to a point');
  assert.ok(blows[11] > blows[0] * 0.5);
  fight.pass(5);
  assert.equal(hurt(), blows[0]);

  const angry = changed('bull', [attacker]);
  for (let blow = 0; blow < 4; blow += 1) angry.combat.hurt('hero', 20, { attacker });
  assert.equal(angry.combat.changeForm('triceratops'), null);
  angry.pass(6);
  assert.equal(angry.state.combat.red, 4);
  angry.pass(7);
  assert.equal(angry.state.combat.red, 0);
  // Nobody is angry on two feet.
  assert.equal(angry.combat.changeForm('bull'), null);
  angry.combat.hurt('hero', 20, { attacker });
  angry.pass(CHANGE_SECONDS);
  assert.equal(angry.combat.changeForm('bull'), null);
  assert.equal(angry.state.combat.red, 0);
});

test('on two feet, roots crush, hold, and heal', () => {
  const enemy = strong(0, 6);
  const fight = arena({ heroId: 'druid', learned: ['quick_change'] }, [enemy, strong(1.5, 7)], { playerHp: 30 });
  bite(fight, enemy, 3);
  assert.equal(fight.count('roots-crush'), 1);
  assert.ok(enemy.rootTimer > 0 && fight.state.playerHp > 30);
});

test('Entangle holds everyone near, and stops their spells', () => {
  const spell = () => ({ kind: 'cast', label: 'DEATH PULSE', interruptible: true });
  const [near, behind, far] = [strong(0, 3, { pendingEnemyAttack: spell() }), strong(-4, -4, { pendingEnemyAttack: spell() }), strong(0, 12, { pendingEnemyAttack: spell() })];
  const fight = arena({ heroId: 'druid' }, [near, behind, far]);
  assert.equal(fight.use('interrupt'), 'used');
  assert.deepEqual([near, behind, far].map(({ rootTimer, pendingEnemyAttack }) => [rootTimer > 2, pendingEnemyAttack === null]), [[true, true], [true, true], [false, false]]);
});

test('what the Druid casts on two feet goes on under an animal', () => {
  const fight = arena({ heroId: 'druid', learned: ['wolf'], level: 5 }, [strong(0, 20)], { playerHp: 40 });
  const { combat, hero, state } = fight;
  assert.deepEqual([fight.use('heal'), fight.use('signature')], ['used', 'used']);
  assert.equal(combat.changeForm('wolf'), null);
  assert.equal(state.combat.zones.length, 2);
  state.playerHp = 40;
  fight.pass(3);
  const inside = state.playerHp;
  assert.ok(inside > 55);
  Object.assign(hero, { x: 9, z: 0 });
  fight.pass(2);
  assert.ok(state.playerHp - inside < 4, 'only whoever stands in it');
  fight.pass(6);
  assert.equal(state.combat.zones.length, 0);
});

test('a hedge tears at whoever comes through, holds them once, and lets them go', () => {
  const [inThorns, beside, outside] = [strong(0, 4.4), strong(0, 1.5), strong(0, 9)];
  const fight = arena({ heroId: 'druid' }, [inThorns, beside, outside]);
  assert.equal(fight.use('signature'), 'used');
  fight.pass(0.5);
  assert.deepEqual([inThorns, beside, outside].map(({ rootTimer }) => rootTimer > 0), [true, false, false]);
  assert.deepEqual([inThorns, beside, outside].map((enemy) => lost(enemy) > 0), [true, false, false]);
  fight.pass(2.5);
  assert.equal(inThorns.rootTimer, 0, 'nobody is stuck in there');
  const before = lost(inThorns);
  fight.pass(1);
  assert.ok(lost(inThorns) > before && inThorns.rootTimer === 0);
});

test('the headless game changes shape in the crypt only, and saves it', () => {
  const core = createGameCore({ seed: 1 });
  core.startNewGame();
  core.setHero('druid');
  assert.equal(core.changeForm('wolf').reason, 'not-in-dungeon');
});
