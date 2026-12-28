// Experience, levels, and what may be learned next. No THREE, no DOM.
//
// Experience is never stored: it follows from which enemies are dead, so a saved
// run, the rendered game, and the headless core always agree on it.

import { difficultyMultipliers } from './world-rules.js';

const nodesOf = (hero) => hero.tree.flatMap(({ skills }) => skills);
const costOf = (skill) => skill.cost ?? 1;

export function experienceFrom(enemies, { enemyProfiles, difficulties, difficulty }) {
  const { xpMult } = difficultyMultipliers(difficulty, difficulties);
  const earned = enemies
    // The Warden's thralls are called up by magic and teach nothing.
    .filter(({ dead, wardenThrallId }) => dead && !wardenThrallId)
    .reduce((sum, { profileKey }) => sum + enemyProfiles[profileKey].xp, 0);
  return Math.round(earned * xpMult);
}

// `levels` lists the experience each new level needs. Every level is one point.
export function progressFrom(levels, experience) {
  const points = levels.filter((needed) => experience >= needed).length;
  const from = levels[points - 1] ?? 0;
  const to = levels[points] ?? null;
  return {
    experience,
    level: points + 1,
    points,
    // How far along the current level is, from 0 to 1.
    share: to === null ? 1 : (experience - from) / (to - from),
  };
}

export function findSkill(hero, skillId) {
  return nodesOf(hero).find(({ id }) => id === skillId) ?? null;
}

export function pointsSpent(hero, learned) {
  return learned.reduce((sum, id) => sum + costOf(findSkill(hero, id)), 0);
}

// Keeps what this hero can really have learned: known skills, once each, and
// each one only after those above it.
export function normalizeLearned(hero, learned) {
  const wanted = new Set(Array.isArray(learned) ? learned : []);
  const allowed = new Set();
  for (const { skills } of hero.tree) {
    for (const { id } of skills) {
      if (!wanted.has(id)) break;
      allowed.add(id);
    }
  }
  return [...wanted].filter((id) => allowed.has(id));
}

// A single talent from before the trees, with what now comes before it.
export function learnedFromTalent(hero, talentId) {
  for (const { skills } of hero.tree) {
    const depth = skills.findIndex(({ id }) => id === talentId);
    if (depth >= 0) return skills.slice(0, depth + 1).map(({ id }) => id);
  }
  return [];
}

// Why a skill cannot be learned now, or null when it can.
export function learnBlock(hero, { learned, points }, skillId) {
  const branch = hero.tree.find(({ skills }) => skills.some(({ id }) => id === skillId));
  if (!branch) return 'unknown-skill';
  if (learned.includes(skillId)) return 'already-learned';
  const depth = branch.skills.findIndex(({ id }) => id === skillId);
  if (depth > 0 && !learned.includes(branch.skills[depth - 1].id)) return 'needs-previous';
  return points - pointsSpent(hero, learned) < costOf(branch.skills[depth]) ? 'no-points' : null;
}

// What is lost along with a skill: itself and everything below it.
export function withoutSkill(hero, learned, skillId) {
  const branch = hero.tree.find(({ skills }) => skills.some(({ id }) => id === skillId));
  if (!branch) return learned;
  const depth = branch.skills.findIndex(({ id }) => id === skillId);
  const gone = new Set(branch.skills.slice(depth).map(({ id }) => id));
  return learned.filter((id) => !gone.has(id));
}
