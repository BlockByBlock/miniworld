// What skills of the third row do while another way to fight leads. The numbers come from
// data/heroes, so tuning one never needs a change here.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { skillText } from '../src/game/heroes.js';
import { findSkill, isAsleep, normalizeLearned, pathTo, skillAs, styleBranch } from '../src/game/skill-tree.js';
import {
  arena, foe, heroes, lost,
} from './support/arena.mjs';

const tank = (x, z, fields) => foe(x, z, { hp: 1e6, maxHp: 1e6, awake: true, ...fields });
const near = (value, wanted, message) => assert.ok(Math.abs(value - wanted) <= 1, `${message ?? 'got'} ${value} instead of ${wanted}`);

// Enough in one way to fight that it leads, without much that changes a blow.
const LEAD = {
  Blood: ['thick_blood', 'fed', 'faster'], Thrower: ['strong_catch', 'iron_arm', 'quick_hands'], Earthshaker: ['rock_hard', 'skull_bash', 'rubble'],
  Duelist: ['parry', 'duel', 'riposte', 'perfect_defense'], Bastion: ['thick_plates', 'shield_up', 'reinforcement'],
};
function led(heroId, name, entry) {
  const hero = heroes.roster[heroId];
  const reach = (id) => {
    const [skillId, versionId] = id.split('.');
    return pathTo(hero, skillId, versionId ? 3 : 1, findSkill(hero, skillId).versions.find((version) => version.id === versionId));
  };
  const first = (id) => pathTo(hero, id, 3, findSkill(hero, id).versions[0]);
  const learned = normalizeLearned(hero, [...LEAD[name].flatMap(first), ...entry ? reach(entry) : []]);
  assert.equal(styleBranch(hero, learned).name, name, `${name} with ${entry}`);
  return { heroId, learned };
}
function press(fight, target, id) {
  const { chain } = fight.kit;
  Object.assign(fight.state.combat, { step: chain.findIndex((move) => move.id === id), isFresh: false });
  fight.state.actionCooldowns.attack = 0;
  assert.equal(fight.use('attack', target), 'used');
}

test('every way to fight finds something useful in the third row of any other', () => {
  for (const { tree } of Object.values(heroes.roster)) {
    for (const branch of tree.filter(({ skills }) => skills.length > 0)) {
      const third = branch.skills.filter(({ row }) => row === 2);
      for (const leading of tree) {
        if (leading === branch) continue;
        // Some work with an ability that any of them can have.
        assert.ok(third.some((skill) => !skill.onlyWith || skill.onlyWith.length > 0 || Boolean(skillAs(skill, leading).leads)), `${branch.name} in ${leading.name}`);
      }
    }
  }
});

test('what helps elsewhere is awake there, and says something new at each level', () => {
  for (const [heroId, id, names] of [
    ['berserker', 'last_throw', ['Blood', 'Earthshaker']], ['berserker', 'earthquake', ['Blood', 'Thrower']], ['knight', 'verdict', ['Duelist', 'Bastion']],
  ]) {
    const hero = heroes.roster[heroId];
    const skill = findSkill(hero, id);
    for (const name of names) {
      assert.equal(isAsleep(hero, led(heroId, name, id).learned, skill), false, `${id} in ${name}`);
      const there = skillAs(skill, hero.tree.find((branch) => branch.name === name));
      const texts = [1, 2].map((level) => skillText(heroes, hero, there, { level }))
        .concat(there.versions.map((version) => skillText(heroes, hero, there, { level: 3, version })));
      assert.equal(new Set(texts).size, 4, texts.join(' | '));
    }
  }
});

test('Last Throw: a Bloodfeast and a Jump hurl an axe at whoever is hurt worst, and it is gone after that', () => {
  for (const [name, third, other] of [['Blood', 'bloodfeast', 'cut1'], ['Earthshaker', 'jump', 'bash1']]) {
    // The axe of a Skull Splitter goes for the farthest.
    const [target, wounded, farthest, outside] = [tank(0, 2), tank(0, -8, { hp: 4e5 }), tank(8.9, 0), tank(0, 30, { hp: 10 })];
    const fight = arena(led('berserker', name, 'last_throw'), [target, wounded, farthest, outside]);
    const { last } = fight.kit.style.comesAlong;
    press(fight, target, other);
    fight.pass(1);
    assert.equal(fight.count('comes-along'), 0, 'only with the third press');
    const before = wounded.hp;
    press(fight, target, third);
    assert.equal(wounded.hp, before, 'not at once');
    fight.pass(1);
    assert.equal(fight.count('comes-along'), 1);
    assert.ok(before - wounded.hp >= Math.floor(last.damage), `${before - wounded.hp}`);
    assert.equal(outside.hp, 10, 'nobody too far away');
    assert.deepEqual([fight.state.combat.axes.length, fight.count('axe-gone'), fight.count('axe-landed')], [0, 1 + fight.kit.passives.hurl.axes, 0]);
    assert.ok(fight.kit.chain.every(({ id }) => id !== 'last'), 'the chain is as long as before');
  }
});

test('Last Throw: one version ends whoever is nearly beaten, the other goes through everyone', () => {
  const thrownAt = (entry, hp) => {
    const [target, wounded, behind, farthest] = [tank(0, 2), tank(0, -5, { hp }), tank(0, -8), tank(8.9, 0)];
    const fight = arena(led('berserker', 'Earthshaker', entry), [target, wounded, behind, farthest]);
    press(fight, target, 'jump');
    const before = [wounded.hp, behind.hp];
    fight.pass(1);
    return { hits: [before[0] - wounded.hp, before[1] - behind.hp], last: fight.kit.style.comesAlong.last };
  };
  const [healthy, weak] = [thrownAt('last_throw.executioner', 9e5), thrownAt('last_throw.executioner', 2e5)];
  assert.ok(weak.hits[0] > healthy.hits[0]);
  near(weak.hits[0], healthy.last.damage * (1 + healthy.last.execute.pct));
  assert.deepEqual([healthy.hits[1], weak.hits[1]], [0, 0]);
  const through = thrownAt('last_throw.through_all', 9e5);
  near(through.hits[0], through.last.damage);
  near(through.hits[1], through.last.damage);
});

test('Earthquake: the floor shakes around a hero of Blood, and under the enemy of a Thrower', () => {
  const quake = (name, third, entry) => {
    const [target, beside, behind] = [tank(0, name === 'Blood' ? 3 : 8), tank(name === 'Blood' ? -3 : 2, name === 'Blood' ? 0 : 8), tank(0, name === 'Blood' ? 8 : 0.5)];
    const fight = arena(led('berserker', name, entry), [target, beside, behind]);
    press(fight, target, third);
    fight.pass(0.3);
    const [zone] = fight.state.combat.zones;
    const before = [beside, behind].map(lost);
    const placed = { x: zone.x, z: zone.z };
    fight.pass(4);
    assert.equal(fight.state.combat.zones.length, 0, 'and comes to an end');
    return { placed, hits: [lost(beside) - before[0], lost(behind) - before[1]], rules: fight.kit.style.comesAlong.earthquake };
  };
  for (const [name, third, spot] of [['Blood', 'bloodfeast', { x: 0, z: 0 }], ['Thrower', 'recall', { x: 0, z: 8 }]]) {
    const { placed, hits: [beside, behind], rules } = quake(name, third, 'earthquake');
    assert.deepEqual(placed, spot, name);
    assert.ok(beside >= Math.floor(rules.damage) * (rules.seconds / rules.every - 1), `${name}: ${beside}`);
    assert.equal(behind, 0, 'only within its reach');
    assert.ok(quake(name, third, 'earthquake.twice_as_far').rules.radius > rules.radius);
    assert.ok(quake(name, third, 'earthquake.long_quake').hits[0] > beside);
  }
});

test('Earthquake: it slows with one version, and goes with the skill', () => {
  const target = tank(0, 3);
  const fight = arena(led('berserker', 'Blood', 'earthquake.long_quake'), [target]);
  press(fight, target, 'bloodfeast');
  fight.pass(1);
  assert.ok(target.slowTimer > 0);
  assert.equal(fight.state.combat.zones.length, 1);
  press(fight, target, 'bloodfeast');
  fight.learn(...led('berserker', 'Blood').learned);
  assert.deepEqual([fight.state.combat.zones, fight.state.combat.pending.filter(({ type }) => type === 'comes-along')], [[], []]);
});

test('at home, both still do what they always did, and nothing comes along', () => {
  const hero = heroes.roster.berserker;
  for (const [id, name] of [['last_throw', 'Thrower'], ['earthquake', 'Earthshaker']]) {
    const { kit } = arena({ heroId: 'berserker', learned: pathTo(hero, id) }, []);
    assert.deepEqual([kit.style.name, kit.style.comesAlong], [name, undefined]);
    assert.ok(id === 'last_throw' ? kit.chain.some((move) => move.id === 'last') : kit.style.wider > 0);
  }
});

test('Verdict: the marks of a Duelist and a Bastion hit bosses harder, and nobody else', () => {
  for (const [name, mark, third] of [['Duelist', 'stab', 'perfect'], ['Bastion', 'bash1', 'slam']]) {
    const judged = (entry, boss, guilt) => {
      const target = tank(0, 2, { boss });
      const fight = arena(led('knight', name, entry), [target]);
      target.guilt = guilt;
      if (third === 'slam') fight.state.combat.force = 1;
      press(fight, target, third);
      return { amount: lost(target), judgement: fight.kit.style.judgement };
    };
    const added = (entry, boss) => judged(entry, boss, 4).amount - judged(entry, boss, 0).amount;
    const { judgement } = judged('verdict.no_mercy', true, 0);
    near(added('verdict.no_mercy', true) / 4, judgement.wardenDamage * (1 + judgement.bossPct), name);
    near(added('verdict.no_mercy', false) / 4, judgement.damage, name);

    for (const [entry, boss, wanted] of [['verdict', true, 1], ['verdict.double_guilt', true, 2], ['verdict.double_guilt', false, 1]]) {
      const target = tank(0, 2, { boss });
      press(arena(led('knight', name, entry), [target]), target, mark);
      assert.equal(target.guilt, wanted, `${name} ${entry}`);
    }
  }
});
