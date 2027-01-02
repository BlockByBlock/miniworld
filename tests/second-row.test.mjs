// What skills of the second row do while another way to fight leads. The numbers come from
// data/heroes, so tuning one never needs a change here.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { isAsleep, normalizeLearned, pathTo, skillAs, styleBranch } from '../src/game/skill-tree.js';
import {
  arena, foe, heroes, lost,
} from './support/arena.mjs';

const tank = (x, z, fields) => foe(x, z, { hp: 1e6, maxHp: 1e6, awake: true, ...fields });
const near = (value, wanted, message) => assert.ok(Math.abs(value - wanted) <= 1, `${message ?? 'got'} ${value} instead of ${wanted}`);

// Enough in one way to fight that it leads, without much that changes a blow.
const LEAD = {
  Fire: ['too_hot', 'white_hot'], Frost: ['ice_armor', 'frostbite'], Time: ['slow_world', 'stolen_time'],
  Duelist: ['parry', 'duel'], Bastion: ['thick_plates', 'coiled_spring'], Paladin: ['blinding', 'wide_pillar'],
  Blood: ['thick_blood', 'heavy_cuts'], Thrower: ['strong_catch', 'iron_arm'], Earthshaker: ['skull_bash'],
};
function led(heroId, name, entry) {
  const hero = heroes.roster[heroId];
  const branch = hero.tree.find((one) => one.name === name);
  const reach = (id, level = 3) => {
    const [skillId, versionId] = id.split('.');
    const skill = hero.tree.flatMap(({ skills }) => skills).find((one) => one.id === skillId);
    const version = versionId ? skill.versions.find((one) => one.id === versionId) : skill.versions[0];
    return pathTo(hero, skillId, level, level === 3 ? version : undefined);
  };
  const own = LEAD[name].filter((id) => branch.skills.some((skill) => skill.id === id));
  const learned = normalizeLearned(hero, [...own.flatMap((id) => reach(id)), ...entry ? reach(entry, entry.includes('.') ? 3 : 1) : []]);
  assert.equal(styleBranch(hero, learned).name, name, `${name} with ${entry}`);
  return { heroId, learned };
}
function swing(fight, target, times = 1) {
  for (let index = 0; index < times; index += 1) {
    fight.state.actionCooldowns.attack = 0;
    assert.equal(fight.use('attack', target), 'used');
  }
}

test('whatever the third row is, every way to fight finds something useful in the second of any other', () => {
  // Some work with an ability that any of them can have.
  for (const { tree } of Object.values(heroes.roster).filter((hero) => !hero.forms)) {
    for (const branch of tree) {
      const second = branch.skills.filter(({ row }) => row === 1);
      for (const leading of tree) {
        if (leading === branch) continue;
        const helps = (skill) => !skill.onlyWith || skill.onlyWith.length > 0 || Boolean(skillAs(skill, leading).leads);
        for (const skill of second.filter(({ levels }) => levels[0].abilities)) assert.ok(helps(skill), `${skill.name} in ${leading.name}`);
        assert.ok(second.some((skill) => !skill.levels[0].abilities && helps(skill)), `${branch.name} in ${leading.name}`);
      }
    }
  }
});

test('Borrowed Time: every Fireball and every Ice Spear makes the other keys ready sooner', () => {
  for (const name of ['Fire', 'Frost']) {
    for (const entry of ['borrowed_time', 'borrowed_time.stolen_years']) {
      const target = tank(0, 5);
      const fight = arena(led('mage', name, entry), [target], { playerHp: 10 });
      const { seconds, healPct = 0 } = fight.kit.passives.borrowed;
      fight.state.actionCooldowns.signature = 9;
      swing(fight, target, 2);
      assert.equal(fight.state.actionCooldowns.signature, 9, 'not with the first two');
      const before = fight.state.playerHp;
      swing(fight, target);
      assert.equal(fight.state.actionCooldowns.signature, 9 - seconds);
      assert.ok(fight.state.actionCooldowns.attack > 0);
      assert.ok(fight.state.playerHp - before >= Math.floor(fight.kit.maxHp * healPct));
    }
  }
});

test('Borrowed Time: the blows of a jump ahead count for every key but that of the jump', () => {
  const target = tank(0, 5);
  const fight = arena({ heroId: 'mage', learned: [...led('mage', 'Time', 'tomorrow').learned, 'borrowed_time'] }, [target]);
  const { skill3 } = fight.kit.abilities;
  fight.state.actionCooldowns.signature = 30;
  assert.equal(fight.use('skill3', target), 'used');
  fight.pass(0.6);
  near(fight.state.actionCooldowns.signature, 30 - 0.6 - skill3.times * fight.kit.passives.borrowed.seconds);
  near(fight.state.actionCooldowns.skill3, skill3.cooldown - 0.6);
});

test('Wildfire: the third press lights one enemy, and the fire runs on ring by ring', () => {
  for (const name of ['Frost', 'Time']) {
    for (const entry of ['wildfire', 'wildfire.everything_burns']) {
      // Each is only within reach of the one before, and the last one of nobody.
      const row = [0, 1, 2, 3].map((index) => tank(index * 4.5, 5));
      const alone = tank(-30, 5);
      const fight = arena(led('mage', name, entry), [...row, alone]);
      const {
        every, beats, least, most,
      } = fight.kit.passives.wildfire;
      const alight = () => row.map(({ ablaze }) => ablaze);
      swing(fight, row[0], 2);
      assert.deepEqual(alight(), [0, 0, 0, 0]);
      swing(fight, row[0]);
      assert.deepEqual([alight(), fight.count('set-ablaze')], [[beats, 0, 0, 0], 1]);
      // Without the echo of a Rewind.
      fight.state.combat.pending = [];
      const before = row.map(lost);
      const spared = lost(alone);
      const burns = [[], [], [], []];
      const wanted = [[2, 3, 0, 0], [1, 2, 3, 0], [0, 1, 2, 3], [0, 0, 1, 2], [0, 0, 0, 1], [0, 0, 0, 0]];
      for (const [index, left] of wanted.entries()) {
        fight.pass(every);
        assert.deepEqual(alight(), left, `${name}, beat ${index + 1}`);
        row.forEach((enemy, at) => {
          if (lost(enemy) > before[at]) burns[at].push(lost(enemy) - before[at]);
          before[at] = lost(enemy);
        });
      }
      assert.deepEqual(burns.map(({ length }) => length), [beats, beats, beats, beats], 'nobody burns twice in one fire');
      const all = burns.flat();
      assert.ok(Math.min(...all) >= Math.round(least.damage) && Math.max(...all) <= Math.round(most.damage) && new Set(all).size > 3, `${all}`);
      assert.deepEqual([fight.state.combat.fires, lost(alone)], [[], spared]);
      // The next third press can light them again.
      swing(fight, row[0], 3);
      assert.equal(row[0].ablaze, beats);
    }
  }
});

test('Wildfire: somebody who burns is not lit twice, and it goes out with the skill or on the stairs', () => {
  const [target, beside] = [tank(0, 5), tank(3, 5)];
  const fight = arena(led('mage', 'Frost', 'wildfire'), [target, beside]);
  swing(fight, target, 3);
  fight.pass(fight.kit.passives.wildfire.every);
  const left = target.ablaze;
  swing(fight, target, 3);
  assert.deepEqual([target.ablaze, fight.state.combat.fires.length], [left, 1]);
  fight.learn(...led('mage', 'Frost').learned);
  assert.deepEqual([target.ablaze, beside.ablaze, fight.state.combat.fires], [0, 0, []]);
});

test('Wildfire: two fires do not hand a crowd back and forth', () => {
  // Where they used to go on for ever.
  const crowd = [[4, 7], [-2, 3], [1, 3], [-2, 3]].map(([x, z]) => tank(x, z));
  const fight = arena(led('mage', 'Frost', 'wildfire'), crowd);
  const { every, beats } = fight.kit.passives.wildfire;
  swing(fight, crowd[0], 3);
  fight.pass(every);
  swing(fight, crowd[3], 3);
  assert.equal(fight.state.combat.fires.length, 2);
  fight.pass(every * 2 * crowd.length * beats);
  assert.deepEqual([crowd.map(({ ablaze }) => ablaze), fight.state.combat.fires], [[0, 0, 0, 0], []]);
});

test('Wildfire: when the third press kills, whoever stood closest burns instead', () => {
  for (const name of ['Frost', 'Time']) {
    const [weak, close, farther] = [tank(0, 5), tank(2, 5), tank(4, 5)];
    const fight = arena(led('mage', name, 'wildfire'), [farther, close, weak]);
    swing(fight, weak, 2);
    weak.hp = 1;
    swing(fight, weak);
    assert.deepEqual([weak.dead, close.ablaze, farther.ablaze], [true, fight.kit.passives.wildfire.beats, 0], name);
  }
});

test('Wildfire: a Rewind remembers what has burnt, whatever comes next', () => {
  for (const before of [0, 2]) {
    const target = tank(0, 5);
    const fight = arena(led('mage', 'Time', 'wildfire'), [target]);
    swing(fight, target, 3);
    swing(fight, target, before);
    fight.state.combat.pending = [];
    target.past = [];
    const already = lost(target);
    fight.pass(fight.kit.passives.wildfire.every);
    assert.ok(lost(target) > already);
    near(target.past.reduce((sum, { amount }) => sum + amount, 0), lost(target) - already, `after ${before} pulses`);
  }
});

test('Judgement, Bastion: bashes and whoever hits the hero leave marks, and the Slam sets them off', () => {
  for (const entry of ['judgement', 'judgement.final_judgement']) {
    const [target, other] = [tank(0, 2), tank(0, -2)];
    const dealt = [true, false].map((isMarked) => {
      const fight = arena(led('knight', 'Bastion', entry), [target, other]);
      Object.assign(target, { guilt: 0, hp: 1e6 });
      Object.assign(other, { guilt: 0, hp: 1e6 });
      swing(fight, target, 2);
      fight.combat.hurt('hero', 1, { attacker: other });
      const marks = [target.guilt, other.guilt];
      if (!isMarked) Object.assign(target, { guilt: 0 });
      const before = lost(target);
      fight.state.combat.force = 1;
      swing(fight, target);
      return { marks, slam: lost(target) - before, fight };
    });
    const { judgement } = dealt[0].fight.kit.style;
    assert.deepEqual(dealt[0].marks, [2, 1]);
    assert.ok(Math.abs(dealt[0].slam - dealt[1].slam - 2 * judgement.damage) <= 2, `${dealt[0].slam} and ${dealt[1].slam}`);
    assert.equal(dealt[0].fight.count('judged'), 2);
    assert.deepEqual([target.guilt, other.guilt], [0, 0]);
    for (let blow = 0; blow < 9; blow += 1) dealt[0].fight.combat.hurt('hero', 1, { attacker: other });
    dealt[0].fight.state.playerHp = 1;
    assert.ok(other.guilt <= judgement.most);
  }
});

test('Judgement, Duelist: stabs and a good parry leave marks, and the Perfect Blow sets them off', () => {
  const [target, close] = [tank(0, 2), tank(9, 9)];
  const fight = arena(led('knight', 'Duelist', 'judgement.shared_guilt'), [target, close]);
  const { judgement } = fight.kit.style;
  swing(fight, target, 2);
  assert.equal(target.guilt, 2);
  assert.equal(fight.use('interrupt', target), 'used');
  for (let blow = 0; blow < 2; blow += 1) fight.combat.hurt('hero', 20, { attacker: target });
  assert.equal(target.guilt, 2 + judgement.parry, 'two blows against one raised sword are one good parry');
  Object.assign(close, { x: 2, z: 3 });
  swing(fight, target);
  assert.deepEqual([target.guilt, fight.events.find(({ type }) => type === 'judged').count], [0, 2 + judgement.parry]);
  near(lost(close), (2 + judgement.parry) * judgement.damage * judgement.splash.pct);
});

test('Thrice: a second cut or throw is followed by a third that costs nothing, while an Earthshaker has one more bash', () => {
  for (const entry of ['third_bash', 'third_bash.both_fists', 'third_bash.lift_off']) {
    for (const name of ['Blood', 'Thrower']) {
      const target = tank(0, 2);
      const fight = arena(led('berserker', name, entry), [target]);
      const { times, stun } = fight.kit.passives.thrice;
      // Without the leap that opens a fight.
      fight.state.combat.isFresh = false;
      swing(fight, target);
      fight.pass(0.5);
      assert.equal(fight.count('third-blow'), 0);
      const first = lost(target);
      const { playerHp } = fight.state;
      swing(fight, target);
      const [paid, second] = [playerHp - fight.state.playerHp, name === 'Blood' ? lost(target) - first : first];
      fight.pass(0.6);
      assert.equal(fight.count('third-blow'), 1);
      assert.equal(fight.state.playerHp, playerHp - paid, 'free of charge');
      near(lost(target) - first - second, second * times, entry);
      assert.equal(fight.kit.chain[fight.state.combat.step].id, name === 'Blood' ? 'bloodfeast' : 'recall', 'and the third press is next');
      if (name === 'Thrower') assert.equal(fight.state.combat.axes.length, 3);
      assert.equal(target.dazeTimer > 0, Boolean(stun));
    }
    const { chain, passives } = arena(led('berserker', 'Earthshaker', entry), []).kit;
    assert.deepEqual([chain.map(({ id }) => id), passives.thrice], [['bash1', 'bash2', 'bash3', 'jump'], undefined]);
  }
  // Somebody else gets it when the first has fallen.
  const [weak, next] = [tank(0, 2, { hp: 30, maxHp: 30 }), tank(-1, -2)];
  const fight = arena(led('berserker', 'Blood', 'third_bash'), [weak, next]);
  fight.state.combat.isFresh = false;
  swing(fight, weak, 2);
  assert.ok(weak.dead && lost(next) === 0);
  fight.pass(0.3);
  assert.ok(lost(next) > 0);
});

test('a skill that helps elsewhere is never said to sleep there', () => {
  for (const [heroId, id, name] of [['mage', 'tomorrow', 'Fire'], ['mage', 'wildfire', 'Time'], ['knight', 'judgement', 'Bastion'], ['berserker', 'third_bash', 'Blood']]) {
    const hero = heroes.roster[heroId];
    const { learned } = led(heroId, name, id);
    assert.equal(isAsleep(hero, learned, hero.tree.flatMap(({ skills }) => skills).find((skill) => skill.id === id)), false, id);
  }
});
