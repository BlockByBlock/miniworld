// Experience, levels, and what may be learned next. No THREE, no DOM.
//
// Experience is never stored: it follows from which enemies are dead, so a saved
// run, the rendered game, and the headless core always agree on it.
//
// Every skill has levels of its own. What a hero has learned is a list of skill
// ids in the order they were learned, and an id that is there twice is a skill at
// its second level.

import { difficultyMultipliers } from './world-rules.js';

const nodesOf = (hero) => hero.tree.flatMap(({ skills }) => skills);
const costOf = (skill, level) => skill.levels[level - 1].cost ?? 1;
const branchOf = (hero, skillId) => hero.tree.find(({ skills }) => skills.some(({ id }) => id === skillId));

export const skillLevel = (learned, skillId) => learned.filter((id) => id === skillId).length;
export const isMastered = (learned, { id, levels }) => skillLevel(learned, id) === levels.length;
// What the next level of a skill costs, or null when it has no more.
export const nextCost = (learned, skill) => (isMastered(learned, skill) ? null : costOf(skill, skillLevel(learned, skill.id) + 1));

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

export function findSkill(hero, skillId) {
  return nodesOf(hero).find(({ id }) => id === skillId) ?? null;
}

export function pointsSpent(hero, learned) {
  return nodesOf(hero).reduce((sum, skill) => {
    for (let level = skillLevel(learned, skill.id); level > 0; level -= 1) sum += costOf(skill, level);
    return sum;
  }, 0);
}

export const pointsLeft = (hero, learned, points) => points - pointsSpent(hero, learned);

// Why the next level of a skill cannot be learned now, or null when it can. A
// skill opens once the one above it is known. The last one of a branch wants all
// of the others at their highest level, which nobody can afford in every branch.
export function learnBlock(hero, { learned, points }, skillId) {
  const branch = branchOf(hero, skillId);
  if (!branch) return 'unknown-skill';
  const depth = branch.skills.findIndex(({ id }) => id === skillId);
  const skill = branch.skills[depth];
  if (isMastered(learned, skill)) return 'highest-level';
  if (depth > 0 && !learned.includes(branch.skills[depth - 1].id)) return 'needs-previous';
  if (depth === branch.skills.length - 1 && !branch.skills.slice(0, depth).every((other) => isMastered(learned, other))) return 'needs-mastery';
  return pointsLeft(hero, learned, points) < nextCost(learned, skill) ? 'no-points' : null;
}

// Whether the points left are enough for anything at all.
export const canLearnMore = (hero, progress) => nodesOf(hero).some(({ id }) => learnBlock(hero, progress, id) === null);

// Keeps what this hero can really have learned: known skills, no higher than they
// go, and each one only after what it needs.
export function normalizeLearned(hero, learned) {
  const kept = [];
  for (const id of Array.isArray(learned) ? learned : []) {
    if (learnBlock(hero, { learned: kept, points: Infinity }, id) === null) kept.push(id);
  }
  return kept;
}

// What is left without the last level of a skill, and without whatever needed it.
export function withoutSkill(hero, learned, skillId) {
  const last = learned.lastIndexOf(skillId);
  return normalizeLearned(hero, learned.filter((_, index) => index !== last));
}

// The shortest way to a skill, as a list of what to learn in turn.
export function pathTo(hero, skillId, level = 1) {
  const { skills } = branchOf(hero, skillId);
  const depth = skills.findIndex(({ id }) => id === skillId);
  const isLast = depth === skills.length - 1;
  return [
    ...skills.slice(0, depth).flatMap(({ id, levels }) => Array(isLast ? levels.length : 1).fill(id)),
    ...Array(level).fill(skillId),
  ];
}
