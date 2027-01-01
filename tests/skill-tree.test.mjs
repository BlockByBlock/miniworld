// Experience, levels, points, and what may be learned when.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { planRun } from '../src/game/crypt-plan.js';
import {
  growthAt, resolveKit, skillText, styleText,
} from '../src/game/heroes.js';
import {
  canLearnMore, experienceFrom, isAsleep, learnBlock, levelsUpTo, nextCost, nextEntries, normalizeLearned, pathTo, pointsLeft, skillAs,
  pointsSpent, pointsToOpen, progressFrom, progressOf, ROW_POINTS, styleBranch, VERSION_LEVEL, versionOf, withoutSkill,
} from '../src/game/skill-tree.js';
import { journeyOf } from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';
import {
  arena, foe, heroes, upTo,
} from './support/arena.mjs';

const { beastmaster: hunter, berserker, knight } = heroes.roster;
const block = (learned, points, entry, hero = hunter) => learnBlock(hero, { learned, points }, entry);
const everySkill = Object.entries(heroes.roster).flatMap(([heroId, hero]) => hero.tree.flatMap(({ skills }) => skills.map((skill) => ({ heroId, hero, skill }))));

test('kills give experience, and levels give points, vitality, and strength', () => {
  const enemies = [foe(0, 2, { hp: 1 }), foe(0, -2, { hp: 1 }), foe(0, -3, { hp: 1, calledBy: 'somebody' }), foe(4, 4)];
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
  const { points, next } = progressFrom(steps, 20, { champions: 2 });
  assert.deepEqual([points, next], [4, 30], 'a champion is worth a point, but no level');
  assert.equal(progressFrom(steps, 20, { champions: 2, lessons: 1 }).points, 5, 'and so is the first lesson');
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

test('every skill can be reached, and its last level is a choice that stands', () => {
  for (const { hero, skill } of everySkill) {
    const path = pathTo(hero, skill.id, VERSION_LEVEL);
    assert.deepEqual(normalizeLearned(hero, path), path, skill.id);
  }
  const two = ['overload', 'overload'];
  const before = pathTo(hunter, 'overload').slice(0, -1);
  const [short, blackout] = ['overload.short_fuse', 'overload.blackout'];
  const skill = hunter.tree[1].skills.find(({ id }) => id === 'overload');
  assert.deepEqual([nextEntries(['overload'], skill), nextEntries(two, skill)], [['overload'], [short, blackout]]);
  const known = [...before, ...two];
  assert.equal(block([], 99, 'nonsense'), 'unknown-skill');
  assert.equal(block(known, 99, 'overload'), 'needs-version');
  assert.equal(block(known, 99, 'overload.nonsense'), 'unknown-version');
  assert.equal(block([...before, 'overload'], 99, short), 'unknown-version', 'too early');
  assert.equal(block(known, 99, short), null);
  const full = [...known, short];
  assert.equal(versionOf(full, skill).id, 'short_fuse');
  assert.deepEqual([block(full, 99, blackout), block(full, 99, 'overload'), nextCost(full, skill)], ['highest-level', 'highest-level', null]);
  assert.deepEqual(normalizeLearned(hunter, [...known, 'overload', blackout, short]), [...known, blackout]);
});

test('the last skills of two branches go together', () => {
  const [first, second] = hunter.tree.map(({ skills }) => skills.at(-1).id);
  assert.equal(block([...pathTo(hunter, first), ...pathTo(hunter, second).slice(0, -1)], 99, second), null);
});

test('points in a branch open its next row', () => {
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
  assert.equal(styleBranch(berserker, ['fed', 'iron_arm']), blood);
  assert.equal(styleBranch(berserker, ['iron_arm', 'fed']), thrower);
  assert.equal(styleBranch(berserker, ['fed', 'iron_arm', 'iron_arm']), thrower);
  const learned = ['fed', 'fed', 'fed.never_full', 'iron_arm', 'iron_arm', 'strong_catch', 'quick_hands'];
  assert.deepEqual([isAsleep(berserker, learned, skill('quick_hands')), isAsleep(berserker, learned, skill('fed'))], [true, false]);
  // Whoever can do something for another way to fight stays awake.
  assert.equal(isAsleep(berserker, learned, skill('iron_arm')), false);
  // Whatever sleeps changes nothing at all.
  const kits = [learned.slice(0, -1), learned].map((choice) => {
    const { learned: _, ...kit } = resolveKit(heroes, { heroId: 'berserker', learned: choice });
    return kit;
  });
  assert.deepEqual(kits[1], kits[0]);
  for (const owner of [berserker, ...berserker.tree]) assert.doesNotMatch(styleText(heroes, owner, 30), /[{}]|NaN|undefined/);
});

test('an entry with a dot too many, or nothing after it, is no skill', () => {
  for (const entry of ['parry.', 'parry.bad.extra']) assert.equal(learnBlock(heroes.roster.knight, { learned: [], points: Infinity }, entry), 'unknown-version', entry);
});

test('a skill that improves another one waits for it', () => {
  const lastRow = [...pathTo(knight, 'radiance'), 'consecrate'].filter((entry) => entry !== 'judgement');
  assert.equal(block(lastRow, 99, 'verdict', knight), 'needs-skill');
  assert.equal(block([...lastRow, 'judgement'], 99, 'verdict', knight), null);
  const path = pathTo(knight, 'verdict');
  assert.ok(path.indexOf('judgement') >= 0 && path.indexOf('judgement') < path.indexOf('verdict'), 'the way to it leads past the other');
});

test('taking one level back takes whatever needed it, and nothing else', () => {
  const learned = ['second_wolf', 'second_wolf', 'up_again', 'the_bull', 'stun_ray'];
  const left = withoutSkill(hunter, learned, 'second_wolf');
  assert.deepEqual(left, ['second_wolf', 'up_again', 'stun_ray'], 'the level goes, and what needed the row');
  assert.deepEqual(withoutSkill(hunter, learned, 'stun_ray'), learned.slice(0, -1));
  assert.deepEqual(normalizeLearned(hunter, ['the_bull', 'stampede', 'stun_ray', 'nonsense']), ['stun_ray']);
  assert.deepEqual([normalizeLearned(hunter, null), normalizeLearned(hunter, [null, 3])], [[], []]);
});

test('every level of every skill changes what the hero can do, and says so', () => {
  for (const { heroId, hero, skill } of everySkill) {
    for (const version of skill.versions) {
      const sheets = [];
      const words = [];
      for (let level = 1; level <= VERSION_LEVEL; level += 1) {
        const { learned, hero: _, ...sheet } = resolveKit(heroes, { heroId, learned: pathTo(hero, skill.id, level, version) });
        sheets.push(JSON.stringify(sheet));
        words.push(skillText(heroes, hero, skill, { level, version }));
      }
      assert.equal(new Set(sheets).size, VERSION_LEVEL, `${skill.id} has a level that changes nothing`);
      assert.equal(new Set(words).size, VERSION_LEVEL, `${skill.id} has a level that sounds like another: ${words.join(' | ')}`);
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
    // A hero who becomes animals has only one branch of skills, and pays for the animals too.
    if (hero.forms) {
      const nature = hero.tree.flatMap(({ skills }) => skills.flatMap((skill) => levelsUpTo(skill, VERSION_LEVEL)));
      const animals = hero.tree.flatMap(({ forms = [] }) => forms).filter((form, _, all) => !form.egg || form === all.find(({ egg }) => egg)).flatMap(({ body, cost }) => Array(cost).fill(body));
      const [skills, everything] = [nature, [...animals, ...nature]].map((learned) => pointsSpent(hero, normalizeLearned(hero, learned)));
      assert.ok(skills <= least.points && everything > least.points, `${heroId} needs ${skills}, and ${everything} with the animals`);
      continue;
    }
    const whole = hero.tree.map(({ skills }) => normalizeLearned(hero, skills.flatMap((skill) => levelsUpTo(skill, VERSION_LEVEL))));
    const [first, second] = whole.map((learned) => pointsSpent(hero, learned)).sort((one, other) => one - other);
    assert.ok(first <= least.points, `${heroId} can finish one branch`);
    assert.ok(first + second > most.points, `${heroId} cannot finish two`);
    for (const { skills } of hero.tree) assert.ok(pointsSpent(hero, pathTo(hero, skills.at(-1).id)) <= crypt.points / 2, `${heroId} has it long before the first Warden`);
    assert.equal(pointsLeft(hero, [], most.points), most.points);
  }
  assert.equal(canLearnMore(hunter, { learned: [], points: 0 }), false);
  assert.equal(canLearnMore(hunter, { learned: [], points: 1 }), true);
  const almost = levelsUpTo(hunter.tree[0].skills[0], 2);
  assert.deepEqual([5, 6].map((points) => canLearnMore(hunter, { learned: almost, points })), [true, true], 'a version is something to learn, too');
});

test('a skill can do something else for another way to fight, in words and in the kit', () => {
  const changed = structuredClone(heroes);
  const hero = changed.roster.berserker;
  const [blood, thrower] = hero.tree;
  const level = (pct) => ({ passives: { maxHpPct: pct }, style: { hastePct: pct } });
  const arm = thrower.skills.find(({ id }) => id === 'iron_arm');
  arm.elsewhere = [{
    paths: ['Blood'], text: 'You have {maxHpPct%} more health.', levels: [level(0.1), level(0.2)], versions: [{ text: 'You have {maxHpPct%} more health.', levels: [level(0.4)] }, { text: 'You have {maxHpPct%} more.', levels: [level(0.3)] }],
  }];
  const kit = (...learned) => resolveKit(changed, { heroId: 'berserker', learned });
  assert.equal(isAsleep(hero, ['fed', 'iron_arm'], arm), false);
  const away = kit('fed', 'iron_arm');
  assert.deepEqual([away.style.name, away.passives.maxHpPct, away.style.hastePct, away.passives.axes], ['Blood', 0.1, 0.1, undefined]);
  const home = kit('iron_arm', 'fed');
  assert.deepEqual([home.style.name, home.passives.maxHpPct, home.passives.opening.damagePct > 0], ['Thrower', undefined, true]);
  assert.equal(skillText(changed, hero, skillAs(arm, blood), { level: 2 }), 'You have 20% more health.');
  assert.equal(skillAs(arm, thrower), arm);
  assert.equal(skillAs(arm, hero.tree[2]), arm);
});

test('every skill of a first row does something, whichever branch leads', () => {
  for (const [heroId, hero] of Object.entries(heroes.roster)) {
    for (const leading of hero.tree.filter(({ skills }) => skills.length > 0)) {
      const lead = levelsUpTo(leading.skills[0], 2);
      const without = resolveKit(heroes, { heroId, learned: lead });
      for (const skill of hero.tree.filter((branch) => branch !== leading).flatMap(({ skills }) => skills).filter(({ row }) => row === 0)) {
        const learned = [...lead, skill.id];
        assert.equal(styleBranch(hero, learned), leading);
        assert.equal(isAsleep(hero, learned, skill), false, `${skill.name} sleeps for ${leading.name}`);
        const { passives, style, companions, maxHp, chain, abilities } = resolveKit(heroes, { heroId, learned });
        assert.notDeepEqual({ passives, style, companions, maxHp, chain, abilities }, {
          passives: without.passives, style: without.style, companions: without.companions, maxHp: without.maxHp, chain: without.chain, abilities: without.abilities,
        }, `${skill.name} changes nothing for ${leading.name}`);
      }
    }
  }
});
