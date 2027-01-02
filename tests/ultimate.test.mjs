// The ultimate: who unlocks one, the bar that fills, what refuses it, and what it
// does to a room.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { ultimateText } from '../src/game/heroes.js';
import {
  ULTIMATE_LEVEL, ULTIMATE_POINTS, couldOpenAnother, openUltimates, pointsIn, ultimateBlock, withoutSkill,
} from '../src/game/skill-tree.js';
import { POSE_SECONDS, SAFE_SECONDS, secondsOf, timelineOf } from '../src/game/ultimate.js';
import {
  arena, foe, heroes, lost, upTo,
} from './support/arena.mjs';

const EVERY = Object.entries(heroes.roster).flatMap(([heroId, hero]) => hero.tree.map(({ ultimate }) => ({ heroId, ultimate })));
const having = (heroId, ultimateId) => ({ heroId, learned: [], ultimateId });

// A room with ordinary enemies, a tough one, and a boss, and the bar full.
function room(heroId, ultimateId, fields = {}) {
  const enemies = {
    front: foe(0, 6), back: foe(1, -12), tough: foe(4, 8, { hp: 1e4, maxHp: 1e4, tough: true }), boss: foe(-4, 9, { hp: 1e5, maxHp: 1e5, boss: true, tough: true }),
  };
  const fight = arena(having(heroId, ultimateId), Object.values(enemies), fields);
  fight.state.combat.charge = 1;
  return { ...fight, enemies, ability: fight.kit.abilities.ultimate };
}
// Swings all the while, which is what the ones that change the hero are about.
function play(fight, seconds) {
  for (let step = 0; step < seconds * 20; step += 1) {
    const target = fight.combat.pickTarget('attack');
    if (target && fight.state.actionCooldowns.attack <= 0 && fight.combat.form()) fight.use('attack', target);
    fight.pass(0.05);
  }
}

test('there are eighteen ultimates, no two alike, and a hero starts without one', () => {
  assert.equal(new Set(EVERY.map(({ ultimate }) => ultimate.id)).size, 18);
  assert.equal(new Set(EVERY.map(({ ultimate }) => ultimate.name)).size, 18);
  for (const { heroId, ultimate } of EVERY) {
    assert.equal(arena({ heroId, learned: [] }, []).kit.abilities.ultimate, undefined);
    assert.equal(arena(having(heroId, ultimate.id), []).kit.abilities.ultimate.name, ultimate.name);
    assert.doesNotMatch(ultimateText(heroes, ultimate, 1), /[{}]|NaN|undefined/);
  }
  assert.equal(arena(having('knight', 'bloodMoon'), []).kit.abilities.ultimate, undefined, 'nobody can have the one of another hero');
});

// The first two skills of a branch at their second level, and two others just learned.
const eightPoints = ({ skills: [first, second, ...others] }) => [first, first, second, second, others[0], others[1]].map(({ id }) => id);

test('one of the three unlocks at level 13, in a branch with 8 points, and it stays', () => {
  const { beastmaster: hunter } = heroes.roster;
  const [pack, forest] = hunter.tree;
  const learned = eightPoints(pack);
  const at = (progress, id = pack.ultimate.id) => ultimateBlock(hunter, { learned, level: 13, ultimateId: null, ...progress }, id);
  assert.deepEqual([ULTIMATE_LEVEL, ULTIMATE_POINTS, pointsIn(pack, learned)], [13, 8, 8]);
  assert.deepEqual([at({}), at({}, 'bloodMoon'), at({}, forest.ultimate.id), at({ level: 12 })], [null, 'unknown-ultimate', 'needs-points', 'needs-level']);
  assert.equal(at({ learned: learned.slice(0, -1) }), 'needs-points');
  assert.deepEqual([at({ ultimateId: pack.ultimate.id }), at({ ultimateId: forest.ultimate.id })], ['already-unlocked', 'already-unlocked']);
  // Taking levels back does not lead to a second one.
  const { kit } = arena({ heroId: 'beastmaster', learned: withoutSkill(hunter, learned, pack.skills[0].id), ultimateId: pack.ultimate.id }, []);
  assert.equal(kit.abilities.ultimate.id, pack.ultimate.id);
});

test('two branches can be open at once, and points that nobody has spent yet may open another', () => {
  const { beastmaster: hunter } = heroes.roster;
  const [pack, forest, hunt] = hunter.tree;
  const points = (ULTIMATE_LEVEL - 1) * heroes.pointsPerLevel;
  const progress = (learned) => ({ learned, level: ULTIMATE_LEVEL, points, ultimateId: null });
  assert.deepEqual(openUltimates(hunter, progress([])), []);
  assert.deepEqual(openUltimates(hunter, progress([...eightPoints(pack), ...eightPoints(forest)])), [pack.ultimate.id, forest.ultimate.id]);
  const all = [pack, forest, hunt].flatMap(eightPoints);
  assert.equal(openUltimates(hunter, progress(all)).length, 3, 'the points of that level are enough for all three');
  assert.deepEqual([couldOpenAnother(hunter, progress(eightPoints(pack))), couldOpenAnother(hunter, progress(all))], [true, false]);
  assert.equal(couldOpenAnother(hunter, { ...progress(eightPoints(pack)), points: 15 }), false, 'seven are one too few');
});

test('for show it hits nobody, costs nothing, and stops when somebody comes', () => {
  for (const { heroId, ultimate } of EVERY) {
    const far = foe(0, 5, { roomId: 'elsewhere' });
    const fight = arena(having(heroId, ultimate.id), [far], {}, { canReach: ({ roomId }) => roomId === 'room' });
    // The wolf would bite, whoever is in reach.
    fight.state.companions.length = 0;
    fight.state.combat.charge = 1;
    fight.combat.rehearse(0);
    fight.state.playerHp = 10;
    assert.equal(fight.use('ultimate'), 'under-way');
    fight.pass(1.6);
    assert.ok(fight.state.combat.ultimate, `${ultimate.id} is under way`);
    play(fight, 9);
    assert.deepEqual([fight.state.combat.ultimate, fight.state.combat.charge, lost(far)], [null, 1, 0], ultimate.id);
    assert.ok(fight.count('ultimate-blow') >= 1 && fight.count('ultimate-over') === 1, ultimate.id);
    assert.ok(fight.state.playerHp < 20, `${ultimate.id} heals nobody`);
    fight.combat.rehearse(0);
    fight.pass(0.2);
    far.roomId = 'room';
    fight.pass(0.05);
    assert.deepEqual([fight.state.combat.ultimate, lost(far)], [null, 0], ultimate.id);
  }
});

test('fighting fills the bar, about once in three rooms, and nothing else does', () => {
  const pack = Array.from({ length: 6 }, (_, index) => foe(index - 3, 2, { hp: 1 }));
  const { combat, count, state, use } = arena(having('mage', 'skyFalls'), [...pack, foe(0, 9)]);
  assert.deepEqual([state.combat.charge, use('ultimate')], [0, 'not-charged']);
  state.playerHp -= 1;
  assert.equal(use('extra'), 'used');
  assert.equal(state.combat.charge, 0);
  combat.tick(30);
  assert.equal(state.combat.charge, 0, 'waiting does not help');
  combat.hurt('hero', state.playerMaxHp / 4);
  assert.ok(Math.abs(state.combat.charge - heroes.charge.hurt / 4) < 0.01, 'being hurt does');
  const before = state.combat.charge;
  pack[3].hp = pack[3].maxHp;
  for (let blow = 0; !pack[3].dead && blow < 40; blow += 1) {
    state.actionCooldowns.attack = 0;
    use('attack', pack[3]);
  }
  assert.ok(Math.abs(state.combat.charge - before - heroes.charge.foe) < 0.01, 'a whole enemy is worth a fixed share');
  state.combat.charge = 0.99;
  const tough = foe(0, 2, { hp: 1e5, maxHp: 1e5, boss: true });
  const last = arena(having('mage', 'skyFalls'), [tough]);
  last.state.combat.charge = 0.999;
  for (let blow = 0; blow < 200; blow += 1) {
    last.state.actionCooldowns.attack = 0;
    last.use('attack', tough);
  }
  assert.deepEqual([last.state.combat.charge, last.count('ultimate-ready')], [1, 1], 'it says so once');
  assert.equal(count('ultimate-ready'), 0);
});

test('an ultimate refuses when nobody is there, or while one is under way, and never needs a target', () => {
  const alone = arena(having('knight', 'angel'), []);
  alone.state.combat.charge = 1;
  assert.deepEqual([alone.use('ultimate'), alone.state.combat.charge], ['nobody-here', 1], 'the bar stays full');
  const { state, use } = room('knight', 'angel');
  assert.equal(use('ultimate'), 'used');
  assert.equal(state.combat.charge, 0);
  state.combat.charge = 1;
  assert.equal(use('ultimate'), 'under-way');
});

for (const { heroId, ultimate } of EVERY) {
  const { id, name } = ultimate;
  test(`${name} empties a room, and takes what it says from whoever is too big`, () => {
    const fight = room(heroId, id);
    const { ability, enemies, state } = fight;
    const { x } = fight.hero;
    assert.equal(fight.use('ultimate'), 'used');
    assert.deepEqual([lost(enemies.front), lost(enemies.tough)], [0, 0], 'first the pose');
    play(fight, secondsOf(ability) + 0.1);
    // Some last longer for whoever is swallowed.
    play(fight, state.combat.ultimate?.extra ?? 0);
    assert.equal(state.combat.ultimate, null, 'over');
    assert.ok(fight.count('ultimate-over') === 1 && Math.abs(fight.hero.x - x) < 1e-9);
    // One that goes for a single enemy at a time reaches the others only with its last act.
    const all = ability.form?.single ? ability.again.pct : 1;
    // One is made for bosses, and leaves the ordinary ones a little.
    const isFelling = all === 1 && ability.share.foe >= 1;
    assert.deepEqual([enemies.front.dead, enemies.back.dead], [isFelling, isFelling], 'the ordinary ones');
    if (all === 1 && !isFelling) assert.ok(lost(enemies.front) / enemies.front.maxHp > 0.5);
    // Wounds, and a hero who keeps swinging, take a little more.
    const { great } = heroes.roster[heroId].tree.find((branch) => branch.ultimate === ultimate);
    const kings = great?.traits?.find(({ passives }) => passives.apexPredator)?.passives.apexPredator.pct ?? 0;
    for (const kind of ['tough', 'boss']) {
      // Some bite bosses harder with every swing.
      const share = lost(enemies[kind]) / enemies[kind].maxHp / (kind === 'boss' && all === 1 ? 1 + kings * (1 - (ability.again?.pct ?? 0)) : 1);
      const said = ability.share[kind] * all;
      assert.ok(share >= said * 0.9 && share <= said * 1.25, `a ${kind} one lost ${share} instead of ${said}`);
    }
  });

  test(`${name} adds up, and its last act comes too late for whoever is ordinary`, () => {
    const blows = timelineOf(ultimate);
    const whole = blows.reduce((sum, { pct }) => sum + pct, 0) + (ultimate.form ? 1 - ultimate.again.pct : 0);
    assert.ok(Math.abs(whole - 1) < 1e-9, `all of it together is ${whole}`);
    assert.equal(blows.at(-1).part, ultimate.again ? 'again' : 'finale');
    // Where the greatest blow comes last, somebody big was worth the wait.
    if (!ultimate.again) assert.ok(ultimate.stop || ultimate.spares);
    // But for the arrow, which is meant for bosses, and the shark, which is there to swallow them.
    if (id === 'perfectShot') assert.ok(ultimate.share.foe < 1 && ultimate.share.boss > 0.3);
    else assert.ok(ultimate.share.foe * (id === 'jawsOfTheStorm' ? 1 : 1 - (ultimate.again?.pct ?? 0)) >= 1);
  });
}

test('nothing touches the hero until the first great blow, and the world holds its breath', () => {
  const fight = room('mage', 'skyFalls');
  fight.use('ultimate');
  assert.ok(fight.combat.foePace() < 0.2, 'nearly still');
  fight.combat.hurt('hero', 50);
  fight.pass(POSE_SECONDS + 0.1);
  assert.equal(fight.combat.foePace(), 1);
  fight.combat.hurt('hero', 50);
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp);
  fight.pass(SAFE_SECONDS - POSE_SECONDS);
  fight.combat.hurt('hero', 50);
  assert.ok(fight.state.playerHp < fight.state.playerMaxHp);
});

test('Time Stop: nobody moves, nothing waits, and all of it lands at once', () => {
  const target = foe(0, 5, { hp: 1e6, maxHp: 1e6, boss: true });
  const fight = arena(having('mage', 'timeStop'), [target]);
  fight.state.combat.charge = 1;
  fight.state.actionCooldowns.signature = 9;
  fight.use('ultimate');
  fight.pass(0.7);
  assert.equal(fight.combat.foePace(), 0);
  let spells = 0;
  for (let cast = 0; cast < 10; cast += 1) {
    for (const slot of ['signature', 'attack']) if (fight.use(slot, target) === 'used') spells += 1;
    fight.pass(0.05);
  }
  assert.ok(spells >= 18, `${spells} spells, though key 5 was cooling down`);
  assert.equal(lost(target), 0);
  const { held } = target;
  assert.ok(held > 0);
  fight.pass(secondsOf(fight.kit.abilities.ultimate));
  const ability = fight.kit.abilities.ultimate;
  const { share, stop } = ability;
  assert.ok(lost(target) >= held * (1 + stop.pct) + 1e6 * share.boss * 0.99);
  assert.equal(target.held, 0);

  // Whatever makes an enemy weaker counts once for a blow that waited.
  const weak = foe(0, 5, { hp: 1e6, maxHp: 1e6, boss: true, exposePct: 0.35, exposeTimer: 99 });
  const again = arena(having('mage', 'timeStop'), [weak]);
  again.state.combat.charge = 1;
  again.use('ultimate');
  again.pass(0.7);
  again.use('attack', weak);
  again.pass(0.05);
  const { held: waiting } = weak;
  assert.ok(waiting > 0);
  again.pass(secondsOf(ability));
  const blow = 1e6 * share.boss * 1.35;
  assert.ok(Math.abs(lost(weak) - blow - waiting * (1 + stop.pct)) <= 3, `${lost(weak)}`);
});

test('some ultimates heal, and two of them do not let the hero die', () => {
  for (const [heroId, id] of [['knight', 'heavenHammer'], ['berserker', 'bloodMoon']]) {
    const fight = room(heroId, id, { playerHp: 10 });
    fight.use('ultimate');
    play(fight, 5);
    assert.ok(fight.state.playerHp > 20, `${id}: ${fight.state.playerHp}`);
  }
  for (const [heroId, id] of [['knight', 'angel'], ['berserker', 'bloodMoon']]) {
    const fight = room(heroId, id);
    fight.use('ultimate');
    fight.pass(3);
    fight.combat.hurt('hero', 9999);
    fight.combat.hurt('hero', 9999);
    assert.deepEqual([fight.state.playerHp >= 1, fight.count('hero-down')], [true, 0], id);
  }
});

test('Jaws of the Storm drags everyone to the boss, or else into the middle between them', () => {
  const [left, right] = [foe(-7, 6, { hp: 1e6, maxHp: 1e6, tough: true }), foe(7, 6, { hp: 1e6, maxHp: 1e6, tough: true })];
  const boss = foe(3, 8, { hp: 1e6, maxHp: 1e6, boss: true });
  const drag = (enemies) => {
    const fight = arena(having('beastmaster', 'jawsOfTheStorm'), enemies);
    fight.state.combat.charge = 1;
    fight.use('ultimate');
    play(fight, 3);
    return fight;
  };
  drag([left, right]);
  for (const { x, z } of [left, right]) assert.ok(Math.hypot(x, z - 6) < 2.1, `${x}, ${z}`);
  // A boss is too heavy, so the storm goes to them, and after them.
  Object.assign(left, { x: -7, z: 6 });
  Object.assign(boss, { x: 3, z: 4 });
  const { count, events, hero, kit, pass, state } = drag([left, boss]);
  assert.deepEqual([boss.x, boss.z], [3, 4]);
  assert.deepEqual(events.find(({ type }) => type === 'ultimate').middle, { x: 3, z: 4 });
  assert.ok(Math.hypot(left.x - 3, left.z - 4) < 2.1);
  const middle = () => state.combat.ultimate.middle;
  boss.x = -3;
  pass(1);
  assert.ok(Math.hypot(middle().x + 3, middle().z - 4) < 0.1);
  // But never out of sight.
  boss.x = -30;
  pass(1);
  assert.ok(Math.abs(Math.hypot(middle().x - hero.x, middle().z - hero.z) - 6) < 0.1);
  assert.equal(count('ultimate-over'), 0);
  assert.ok(kit.abilities.ultimate.again, 'and then the jaws close');
});

test('nobody falls in the storm before the shark comes, and it takes no less for that', () => {
  const enemies = [foe(-3, 6, { hp: 5, maxHp: 100 }), foe(3, 6, { hp: 100, maxHp: 100 }), foe(0, 9, { hp: 1e4, maxHp: 1e4, boss: true })];
  const [weak, , boss] = enemies;
  const fight = arena(having('beastmaster', 'jawsOfTheStorm'), enemies);
  // Only the storm this time.
  for (const companion of fight.state.companions) companion.down = true;
  fight.state.combat.charge = 1;
  fight.use('ultimate');
  const ability = fight.kit.abilities.ultimate;
  fight.pass(ability.first + (ability.count - 1) * ability.every + ability.again.after - 0.2);
  assert.equal(weak.hp, 1, 'with the last bit of life');
  fight.pass(0.4);
  assert.deepEqual(enemies.map(({ dead }) => Boolean(dead)), [true, true, false]);
  // All of its share, however little was left of them.
  const all = fight.events.filter(({ type, enemy }) => type === 'enemy-hit' && enemy === weak).reduce((sum, hit) => sum + hit.amount, 0);
  assert.ok(Math.abs(all - ability.share.foe * 100) < 5, `${all}`);
  assert.ok(Math.abs(1e4 - boss.hp - ability.share.boss * 1e4) < 10);
});

test('nor does anything else that fights for the hero fell them before the shark', () => {
  // The wolf bites in every one of them.
  for (const name of ['the wolf', 'stun_ray', 'dolphin_dive', 'dolphin_dive.second_dive', 'ray_guard', 'ray_guard.three_rays', 'overload', 'overload.blackout', 'megalodon.swallowed_whole', 'thunder_trident']) {
    const learned = name === 'the wolf' ? [] : upTo('beastmaster', name).learned;
    const enemies = [[-2, 3], [2, 3], [0, 4], [1, 2]].map(([x, z]) => foe(x, z, { hp: 3, maxHp: 100, awake: true }));
    const fight = arena({ ...having('beastmaster', 'jawsOfTheStorm'), learned }, enemies);
    fight.state.combat.charge = 1;
    assert.equal(fight.use('ultimate'), 'used');
    const ability = fight.kit.abilities.ultimate;
    const bite = ability.first + (ability.count - 1) * ability.every + ability.again.after;
    for (let time = 0; time < bite - 0.2; time += 0.05) {
      // And the hero goes on with key 1.
      if (fight.state.actionCooldowns.attack <= 0) fight.use('attack', enemies[0]);
      fight.pass(0.05);
      assert.ok(enemies.every(({ dead }) => !dead), `${name} felled somebody after ${time.toFixed(2)} seconds`);
    }
    fight.pass(0.4);
    assert.ok(enemies.every(({ dead }) => dead), `${name}: and the shark takes them all`);
    assert.ok(fight.events.filter(({ type }) => type === 'enemy-killed').every(({ slot }) => slot === 'ultimate'));
  }
});

test('an ultimate ends with the room, and goes on when a skill is learned meanwhile', () => {
  const fight = room('knight', 'swordStorm');
  fight.use('ultimate');
  fight.pass(1.2);
  fight.learn('parry');
  fight.pass(0.1);
  assert.ok(fight.state.combat.ultimate);
  fight.combat.leaveBehind();
  assert.equal(fight.state.combat.ultimate, null);
});
