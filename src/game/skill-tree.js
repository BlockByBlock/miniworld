// Experience, levels, and what may be learned next. No THREE, no DOM.
//
// Experience is never stored: it follows from which enemies are dead, so a saved
// run, the rendered game, and the headless core always agree on it.
//
// What a hero has learned is a list with one entry for every level, in the order
// they were learned. An entry is the id of the skill. At VERSION_LEVEL a skill
// turns into one of two versions, and that entry names it too:
// ['firestarter', 'firestarter', 'firestarter.smoulder', 'firestarter'].

import { difficultyMultipliers } from './world-rules.js';

export const VERSION_LEVEL = 3;
// What each level of a skill costs.
const LEVEL_COSTS = Object.freeze([1, 1, 2, 2, 3]);
export const SKILL_LEVELS = LEVEL_COSTS.length;

const skillsOf = (hero) => hero.tree.flatMap(({ skills }) => skills);
const branchOf = (hero, skillId) => hero.tree.find(({ skills }) => skills.some(({ id }) => id === skillId));

const skillIdOf = (entry) => String(entry).split('.')[0];
const versionIdOf = (entry) => String(entry).split('.')[1] ?? null;
// Without cutting the entry apart, because everything here asks it again and again.
const isOf = (entry, skillId) => entry === skillId || (entry[skillId.length] === '.' && entry.startsWith(skillId));
export const entryFor = (skillId, version = null) => (version ? `${skillId}.${version.id}` : skillId);

export function findSkill(hero, entry) {
  const skillId = skillIdOf(entry);
  return skillsOf(hero).find(({ id }) => id === skillId) ?? null;
}
export const skillLevel = (learned, skillId) => learned.reduce((level, entry) => (isOf(entry, skillId) ? level + 1 : level), 0);
export const isMastered = (learned, { id }) => skillLevel(learned, id) === SKILL_LEVELS;

// The version of a skill the hero has chosen, or null before that.
export function versionOf(learned, skill) {
  const entry = learned.find((candidate) => isOf(candidate, skill.id) && versionIdOf(candidate));
  return entry ? skill.versions.find(({ id }) => id === versionIdOf(entry)) ?? null : null;
}

// What each level up to this one changes about the hero.
export const effectsOf = (skill, level, version) => [...skill.levels, ...version?.levels ?? []].slice(0, level);
// The words for it, still without their numbers. See fillText() in heroes.js.
export const textOf = (skill, level, version) => (level >= VERSION_LEVEL && version ? version.text : skill.text);

// What the next level of a skill costs, or null when it has no more.
export const nextCost = (learned, skill) => LEVEL_COSTS[skillLevel(learned, skill.id)] ?? null;

export function experienceFrom(enemies, { enemyProfiles, difficulties, difficulty }) {
  const { xpMult } = difficultyMultipliers(difficulty, difficulties);
  const earned = enemies
    // What was called up by magic teaches nothing.
    .filter(({ dead, calledBy }) => dead && !calledBy)
    .reduce((sum, { profileKey }) => sum + enemyProfiles[profileKey].xp, 0);
  return Math.round(earned * xpMult);
}

// `levels` lists the experience each new level needs. Every level is worth a few
// points, and every fallen champion one more.
export function progressFrom({ levels, pointsPerLevel }, experience, champions = 0) {
  const gained = levels.filter((needed) => experience >= needed).length;
  const from = levels[gained - 1] ?? 0;
  const to = levels[gained] ?? null;
  return {
    experience,
    level: gained + 1,
    points: gained * pointsPerLevel + champions,
    champions,
    // How far along the current level is, from 0 to 1.
    share: to === null ? 1 : (experience - from) / (to - from),
    // The experience it takes to reach the next one, or null at the top.
    next: to,
  };
}

// Everything a run has taught so far.
export function progressOf(enemies, world, difficulty) {
  return progressFrom(
    world.heroes,
    experienceFrom(enemies, { ...world, difficulty }),
    enemies.filter(({ dead, champion }) => dead && champion).length,
  );
}

export const pointsIn = ({ skills }, learned) => skills.flatMap(({ id }) => LEVEL_COSTS.slice(0, skillLevel(learned, id)))
  .reduce((sum, cost) => sum + cost, 0);
export const pointsSpent = ({ tree }, learned) => tree.reduce((sum, branch) => sum + pointsIn(branch, learned), 0);
export const pointsLeft = (hero, learned, points) => points - pointsSpent(hero, learned);

// The skills this one shuts out, and is shut out by: those that want the same key.
export const rivalsOf = (hero, skill) => skillsOf(hero)
  .filter((other) => other !== skill && skill.claims && other.claims === skill.claims);

export const closedBy = (hero, learned, skill) => rivalsOf(hero, skill).find(({ id }) => skillLevel(learned, id) > 0) ?? null;

// Why the next level of a skill cannot be learned now, or null when it can. A
// skill opens once the first one of its branch has reached the level it needs, and
// one that improves what another skill brings waits for that one, too.
export function learnBlock(hero, { learned, points }, entry) {
  const skill = findSkill(hero, entry);
  if (!skill) return 'unknown-skill';
  const versionId = versionIdOf(entry);
  const next = skillLevel(learned, skill.id) + 1;
  if (next > SKILL_LEVELS) return 'highest-level';
  if (versionId && (next !== VERSION_LEVEL || !skill.versions.some(({ id }) => id === versionId))) return 'unknown-version';
  if (next === 1) {
    if (skillLevel(learned, branchOf(hero, skill.id).skills[0].id) < (skill.needs ?? 0)) return 'needs-root';
    if (skill.improves && skillLevel(learned, skill.improves) === 0) return 'needs-skill';
    if (closedBy(hero, learned, skill)) return 'closed';
  }
  if (next === VERSION_LEVEL && !versionId) return 'needs-version';
  // Nobody has to count points that never run out.
  return points !== Infinity && pointsLeft(hero, learned, points) < nextCost(learned, skill) ? 'no-points' : null;
}

// What can be asked for next: the skill itself, or each of its two versions.
export const nextEntries = (learned, skill) => (skillLevel(learned, skill.id) + 1 === VERSION_LEVEL
  ? skill.versions.map((version) => entryFor(skill.id, version))
  : [skill.id]);

// Whether the points left are enough for anything at all.
export const canLearnMore = (hero, progress) => skillsOf(hero)
  .some((skill) => nextEntries(progress.learned, skill).some((entry) => learnBlock(hero, progress, entry) === null));

// Keeps what this hero can really have learned: known skills, no higher than they
// go, and each one only after what it needs.
export function normalizeLearned(hero, learned) {
  const kept = [];
  for (const entry of Array.isArray(learned) ? learned : []) {
    if (typeof entry === 'string' && learnBlock(hero, { learned: kept, points: Infinity }, entry) === null) kept.push(entry);
  }
  return kept;
}

// What is left without the last level of a skill, and without whatever needed it.
export function withoutSkill(hero, learned, entry) {
  const last = learned.findLastIndex((other) => skillIdOf(other) === skillIdOf(entry));
  return normalizeLearned(hero, learned.filter((_, index) => index !== last));
}

// One entry for every level of a skill up to this one.
export const levelsUpTo = (skill, level, version = skill.versions[0]) => Array.from(
  { length: level }, (_, index) => entryFor(skill.id, index + 1 === VERSION_LEVEL ? version : null),
);

// The shortest way to a level of a skill, as a list of what to learn in turn.
export function pathTo(hero, skillId, level = 1, version = undefined) {
  const [root] = branchOf(hero, skillId).skills;
  const skill = findSkill(hero, skillId);
  return [
    ...skill === root ? [] : levelsUpTo(root, skill.needs),
    ...skill.improves ? levelsUpTo(findSkill(hero, skill.improves), 1) : [],
    ...levelsUpTo(skill, level, version),
  ];
}

// --- the ultimate ---------------------------------------------------------------

// Every branch ends in an ultimate. A hero of this level unlocks one of them, for
// free and for the rest of the run: one out of three.
export const ULTIMATE_LEVEL = 13;
// Only a branch the hero really uses unlocks its own: one with this many points in
// it. By that level there are enough for all three.
export const ULTIMATE_POINTS = 8;

export const findUltimate = (hero, id) => hero.tree.find(({ ultimate }) => ultimate.id === id)?.ultimate ?? null;

// Why an ultimate cannot be unlocked now, or null when it can.
export function ultimateBlock(hero, { learned, level, ultimateId }, id) {
  if (!findUltimate(hero, id)) return 'unknown-ultimate';
  if (ultimateId) return 'already-unlocked';
  if (level < ULTIMATE_LEVEL) return 'needs-level';
  return pointsIn(hero.tree.find(({ ultimate }) => ultimate.id === id), learned) < ULTIMATE_POINTS ? 'needs-points' : null;
}

// The ultimates that could be unlocked right now.
export const openUltimates = (hero, progress) => hero.tree.map(({ ultimate }) => ultimate.id)
  .filter((id) => ultimateBlock(hero, progress, id) === null);

// Whether the points a hero has not spent yet could open another one.
export function couldOpenAnother(hero, { learned, points }) {
  const left = pointsLeft(hero, learned, points);
  return hero.tree.some((branch) => {
    const missing = ULTIMATE_POINTS - pointsIn(branch, learned);
    return missing > 0 && missing <= left;
  });
}
