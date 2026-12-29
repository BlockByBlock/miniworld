// Experience, levels, points, and what may be learned when.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { planRun } from '../src/game/crypt-plan.js';
import {
  growthAt, resolveKit, skillText, styleText,
} from '../src/game/heroes.js';
import {
  canLearnMore, experienceFrom, highestLevel, isAsleep, learnBlock, levelsUpTo, nextCost, nextEntries, normalizeLearned, pathTo, pointsIn, pointsLeft,
  pointsSpent, pointsToOpen, progressFrom, progressOf, ROW_POINTS, styleBranch, VERSION_LEVEL, versionOf, withoutSkill,
} from '../src/game/skill-tree.js';
import { journeyOf } from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';
import {
  arena, foe, heroes, upTo,
} from './support/arena.mjs';

const { berserker, knight } = heroes.roster;
const block = (learned, points, entry, hero = knight) => learnBlock(hero, { learned, points }, entry);
const everySkill = Object.entries(heroes.roster).flatMap(([heroId, hero]) => hero.tree.flatMap(({ skills }) => skills.map((skill) => ({ heroId, hero, skill }))));

test('kills give experience, and levels give points, vitality, and strength', () => {
  const enemies = [foe(0, 2, { hp: 1 }), foe(0, 3, { hp: 1 }), foe(0, 3.2, { hp: 1, calledBy: 'somebody' }), foe(4, 4)];
  const fight = arena({ heroId: 'knight' }, enemies, { playerHp: 50 });
  const before = fight.kit.abilities.attack.damage;
  fight.use('attack', enemies[0]);
  fight.state.actionCooldowns.attack = 0;
  assert.equal(fight.state.level, 1);
  fight.use('attack', enemies[1]);
  const { growth } = heroes;
  assert.equal(fight.state.level, 2);
  assert.equal(fight.state.playerMaxHp, Math.round(knight.maxHp * (1 + growth.vitality)));
  assert.ok(fight.state.playerHp > 50 + fight.state.playerMaxHp * 0.25 && fight.state.playerHp < fight.state.playerMaxHp);
  assert.equal(fight.kit.abilities.attack.damage, before * (1 + growth.damage), 'at once');
  assert.deepEqual(fight.events.filter(({ type }) => type === 'level-up').map(({ level }) => level), [2]);

  const worth = (difficulty) => experienceFrom(enemies.map((enemy) => ({ ...enemy, dead: true })), { ...WORLD_DATA, difficulty });
  assert.deepEqual([worth('standard'), worth('heroic')], [30, 45], 'whoever was called up teaches nothing');

  const steps = { levels: [10, 30], pointsPerLevel: 2 };
  assert.deepEqual(progressFrom(steps, 20), {
    experience: 20, level: 2, points: 2, champions: 0, share: 0.5, next: 30,
  });
  assert.deepEqual([progressFrom(steps, 99).share, progressFrom(steps, 99).next], [1, null]);
  const { points, next } = progressFrom(steps, 20, 2);
  assert.deepEqual([points, next], [4, 30], 'a champion is worth a point, but no level');
});

test('everything a hero does grows with their level, whatever it comes from', () => {
  const [low, high] = [1, 30].map((level) => resolveKit(heroes, { ...upTo('berserker', 'axe_frenzy'), level }));
  const factor = growthAt(heroes, 30).damage;
  assert.ok(factor > 2);
  const blows = ({ abilities, chain }) => [abilities.interrupt.damage, abilities.interrupt.wardenDamage, abilities.skill2.home.damage, ...chain.map(({ damage }) => damage)];
  blows(low).forEach((damage, index) => assert.ok(Math.abs(blows(high)[index] - damage * factor) < 1e-6));
  const wolf = (level) => resolveKit(heroes, { heroId: 'beastmaster', level }).companions.wolf;
  assert.ok(wolf(30).maxHp > wolf(1).maxHp * 2 && wolf(30).damage > wolf(1).damage * 2, 'beasts, too');
  // The words say what the ability does now.
  const { damage, description } = resolveKit(heroes, { heroId: 'mage', level: 30 }).abilities.attack;
  assert.match(description, new RegExp(`\\b${Math.round(damage)}\\b`));
});

test('the first skill of a branch opens the others, one by one', () => {
  assert.equal(block([], 1, 'cleaving_edge'), null);
  assert.equal(block([], 99, 'blade_rush'), 'needs-root');
  assert.equal(block(['cleaving_edge'], 99, 'blade_rush'), 'needs-root', 'one level is not enough');
  const two = ['cleaving_edge', 'cleaving_edge'];
  assert.equal(block(two, 3, 'blade_rush'), null);
  assert.equal(block(two, 2, 'blade_rush'), 'no-points');
  assert.equal(block(two, 99, 'crushing_blow'), 'needs-root', 'nor the second skill');
  const three = [...two, 'cleaving_edge.bleeding_cuts'];
  assert.deepEqual([block(three, 99, 'crushing_blow'), block(three, 99, 'endless_whirlwind')], [null, 'needs-root']);
  // The last one needs nothing but the first.
  assert.equal(block([...three, 'cleaving_edge'], 99, 'endless_whirlwind'), null);
  assert.equal(block([], 99, 'nonsense'), 'unknown-skill');
  for (const { hero, skill } of everySkill) {
    const branch = hero.tree.find(({ skills }) => skills.includes(skill));
    const path = pathTo(hero, skill.id, highestLevel(skill));
    assert.deepEqual(normalizeLearned(hero, path), path, skill.id);
    if (!branch.style && skill !== branch.skills[0]) assert.equal(block([], 99, skill.id, hero), 'needs-root', skill.id);
  }
});

test('a skill has five levels, and the third is a choice that stands', () => {
  const two = ['iron_skin', 'iron_skin'];
  const [stance, blood] = ['iron_skin.stone_stance', 'iron_skin.thick_blood'];
  const skill = knight.tree[1].skills[0];
  assert.deepEqual([highestLevel(skill), VERSION_LEVEL], [5, 3]);
  assert.deepEqual([nextEntries(['iron_skin'], skill), nextEntries(two, skill)], [['iron_skin'], [stance, blood]]);
  assert.equal(block(two, 99, 'iron_skin'), 'needs-version');
  assert.equal(block(two, 99, 'iron_skin.nonsense'), 'unknown-version');
  assert.equal(block(['iron_skin'], 99, stance), 'unknown-version', 'too early');
  assert.equal(block(two, 99, stance), null);
  assert.equal(block([...two, stance], 99, blood), 'unknown-version', 'too late');
  assert.equal(versionOf([...two, stance, 'iron_skin'], skill).id, 'stone_stance');
  const full = [...two, stance, 'iron_skin', 'iron_skin'];
  assert.deepEqual([block(full, 99, 'iron_skin'), nextCost(full, skill)], ['highest-level', null]);
  assert.deepEqual(normalizeLearned(knight, [...two, 'iron_skin', blood, stance, 'iron_skin']), [...two, blood, 'iron_skin']);
});

test('the last skills of two branches go together, but only one spell fits on key 5', () => {
  const { mage } = heroes.roster;
  const [first, second] = knight.tree.map(({ skills }) => skills.at(-1).id);
  assert.equal(block([...pathTo(knight, first), ...pathTo(knight, second).slice(0, -1)], 99, second), null);
  const fire = pathTo(mage, 'pyroclasm');
  assert.equal(block([...fire, 'shatter'], 99, 'glacial_nova', mage), 'closed');
  assert.equal(block([...fire, 'clear_mind'], 99, 'gravity_well', mage), 'closed', 'it would change nothing');
});

test('in a branch with a style, points in it open the next row', () => {
  const [blood] = berserker.tree;
  const rows = ROW_POINTS.map((_, row) => blood.skills.filter((skill) => skill.row === row).map(({ id }) => id));
  assert.deepEqual(rows.map(({ length }) => length), [3, 3, 3]);
  const may = (learned, entry, points = 99) => block(learned, points, entry, berserker);
  for (const id of rows[0]) assert.equal(may([], id), null, 'whatever they like first');
  for (const id of [...rows[1], ...rows[2]]) assert.equal(may([], id), 'needs-row', id);
  // Levels cost 1, 2, and 3.
  const [first, second] = rows[0];
  assert.deepEqual([[], [first], [first, first]].map((learned) => nextCost(learned, blood.skills[0])), [1, 2, 3]);
  assert.equal(pointsToOpen(blood, [first, first], 1), ROW_POINTS[1] - 3);
  assert.equal(may([first, first], rows[1][0]), 'needs-row');
  const four = [first, first, second];
  assert.deepEqual([may(four, rows[1][0]), may(four, rows[2][0]), may(four, rows[1][0], 4)], [null, 'needs-row', 'no-points']);
  // Points of another branch do not count, and nor does a last level too many.
  assert.equal(may(['iron_arm', 'iron_arm', 'skull_splitter', first], rows[1][0]), 'needs-row');
  const version = `${first}.${blood.skills[0].versions[0].id}`;
  assert.equal(may([first, first, version], first), 'highest-level');
  // Taking one back closes the row again, unless something else keeps it open.
  assert.deepEqual(withoutSkill(berserker, [...four, rows[1][0]], second), [first, first]);
  assert.deepEqual(withoutSkill(berserker, [first, first, second, rows[1][0], second], second), [first, first, second, rows[1][0]]);
  // Points learned after the row was open keep it open, too.
  assert.deepEqual(withoutSkill(berserker, [first, first, second, rows[1][0], version], second), [first, first, version, rows[1][0]]);
});

test('the branch with the most points is the way to fight, and the skills of the others sleep', () => {
  const [blood, thrower] = berserker.tree;
  const skill = (id) => berserker.tree.flatMap(({ skills }) => skills).find((candidate) => candidate.id === id);
  assert.equal(styleBranch(berserker, []), null);
  assert.equal(styleBranch(knight, ['cleaving_edge']), null, 'not every hero has one yet');
  assert.equal(styleBranch(berserker, ['fed', 'iron_arm']), blood);
  assert.equal(styleBranch(berserker, ['iron_arm', 'fed']), thrower);
  assert.equal(styleBranch(berserker, ['fed', 'iron_arm', 'iron_arm']), thrower);
  const learned = ['fed', 'fed', 'iron_arm'];
  assert.deepEqual([isAsleep(berserker, learned, skill('iron_arm')), isAsleep(berserker, learned, skill('fed'))], [true, false]);
  assert.equal(isAsleep(berserker, [...learned, 'axe_frenzy'], skill('iron_arm')), false, 'the button needs it');
  // Whatever sleeps changes nothing at all.
  const kits = [learned.slice(0, 2), learned].map((choice) => {
    const { learned: _, ...kit } = resolveKit(heroes, { heroId: 'berserker', learned: choice });
    return kit;
  });
  assert.deepEqual(kits[1], kits[0]);
  for (const owner of [berserker, ...berserker.tree]) assert.doesNotMatch(styleText(heroes, owner, 30), /[{}]|NaN|undefined/);
});

test('a skill that improves another one waits for it', () => {
  const root = pathTo(knight, 'executioners_march', 4);
  assert.equal(block(root, 99, 'hammer_of_dawn'), 'needs-skill');
  assert.equal(block([...root, 'war_banner'], 99, 'hammer_of_dawn'), null);
});

test('taking one level back takes whatever needed it, and nothing else', () => {
  const learned = [...pathTo(knight, 'crushing_blow'), 'iron_skin'];
  const left = withoutSkill(knight, learned, 'cleaving_edge');
  assert.deepEqual(left, ['cleaving_edge', 'cleaving_edge', 'iron_skin'], 'the version goes, and what needed the third level');
  assert.deepEqual(withoutSkill(knight, learned, 'iron_skin'), learned.slice(0, -1));
  assert.deepEqual(normalizeLearned(knight, ['blade_rush', 'riposte', 'iron_skin', 'nonsense']), ['iron_skin']);
  assert.deepEqual([normalizeLearned(knight, null), normalizeLearned(knight, [null, 3])], [[], []]);
});

test('every level of every skill changes what the hero can do, and says so', () => {
  for (const { heroId, hero, skill } of everySkill) {
    for (const version of skill.versions) {
      const sheets = [];
      const words = [];
      const most = highestLevel(skill);
      for (let level = 1; level <= most; level += 1) {
        const { learned, hero: _, ...sheet } = resolveKit(heroes, { heroId, learned: pathTo(hero, skill.id, level, version) });
        sheets.push(JSON.stringify(sheet));
        words.push(skillText(heroes, hero, skill, { level, version }));
      }
      assert.equal(new Set(sheets).size, most, `${skill.id} has a level that changes nothing`);
      assert.equal(new Set(words).size, most, `${skill.id} has a level that sounds like another: ${words.join(' | ')}`);
      for (const text of words) assert.doesNotMatch(text, /[{}]|NaN|undefined/, skill.id);
    }
  }
});

test('a run pays for a last skill early on, and never for everything', () => {
  const after = (difficulty, { champions, journeys }) => progressOf(planRun(WORLD_DATA, 1).map(({ roomId, profileKey, calledBy }) => {
    const champion = WORLD_DATA.enemyProfiles[profileKey].champion === true;
    const met = journeys.includes(journeyOf(WORLD_DATA.roomBranch, roomId));
    return {
      profileKey, calledBy, champion, dead: met && (champions || !champion),
    };
  }), WORLD_DATA, difficulty);
  const crypt = after('standard', { champions: false, journeys: ['crypt'] });
  const shore = after('standard', { champions: false, journeys: ['crypt', 'shore'] });
  const all = ['crypt', 'shore', 'ravenrest'];
  const least = after('standard', { champions: false, journeys: all });
  const most = after('heroic', { champions: true, journeys: all });
  assert.equal(least.level, heroes.levels.length + 1);
  assert.ok(crypt.level < shore.level && shore.level < least.level, 'the last level comes among the dead in Ravenrest, not before');
  assert.ok(after('heroic', { champions: true, journeys: ['crypt'] }).points > crypt.points);
  assert.ok(most.points > least.points);
  for (const [heroId, hero] of Object.entries(heroes.roster)) {
    const whole = hero.tree.map(({ skills }) => normalizeLearned(hero, skills.flatMap((skill) => levelsUpTo(skill, highestLevel(skill)))));
    const [first, second] = whole.map((learned) => pointsSpent(hero, learned)).sort((one, other) => one - other);
    assert.ok(first <= least.points, `${heroId} can finish one branch`);
    assert.ok(first + second > most.points, `${heroId} cannot finish two`);
    for (const { skills } of hero.tree) assert.ok(pointsSpent(hero, pathTo(hero, skills.at(-1).id)) <= crypt.points / 2, `${heroId} has it long before the first Warden`);
    assert.equal(pointsLeft(hero, [], most.points), most.points);
  }
  assert.equal(canLearnMore(knight, { learned: [], points: 0 }), false);
  assert.equal(canLearnMore(knight, { learned: [], points: 1 }), true);
  assert.equal(canLearnMore(knight, { learned: pathTo(knight, 'iron_skin', 2), points: 4 }), true, 'a version is something to learn, too');
});
