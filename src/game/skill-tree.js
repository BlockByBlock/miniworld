// Experience, levels, and what may be learned next. No THREE, no DOM.
//
// Experience is never stored: it follows from which enemies are dead, so a saved
// run, the rendered game, and the headless core always agree on it.
//
// What a hero has learned is a list with one entry for every level, in the order
// they were learned. An entry is the id of the skill. The last level of a skill turns
// it into one of two versions, and that entry names it too:
// ['good_dog', 'good_dog', 'good_dog.best_dog'].
//
// Every branch changes how the hero fights. Its skills are in rows, and a row opens
// once enough points are in the branch.

import { difficultyMultipliers } from './world-rules.js';

// What each level of a skill costs. The last one is the choice between its versions.
const LEVEL_COSTS = Object.freeze([1, 2, 3]);
export const VERSION_LEVEL = LEVEL_COSTS.length;
// How many points a branch needs in it before each of its rows opens.
export const ROW_POINTS = Object.freeze([0, 4, 10]);

const skillsOf = (hero) => hero.tree.flatMap(({ skills }) => skills);
const branchOf = (hero, skillId) => hero.tree.find(({ skills }) => skills.some(({ id }) => id === skillId));

// A branch can have animals to turn into instead of skills, one after the other. Each is
// learned by the name of its body, with an entry for every point that was put into it,
// and is there once all of it is paid. See formsOpen().
const formsOf = (hero) => hero.tree.flatMap(({ forms = [] }) => forms);
export const formOf = (hero, entry) => formsOf(hero).find(({ body }) => body === entry) ?? null;
export const hasForm = (learned, { body, cost }) => skillLevel(learned, body) >= cost;
// Whichever has to be there before this one, or null.
export const formBefore = (hero, form) => {
  const { forms } = hero.tree.find((branch) => branch.forms?.includes(form));
  return forms[forms.indexOf(form) - 1] ?? null;
};
export const formsOpen = (hero, learned) => formsOf(hero).filter((form) => hasForm(learned, form));

// An ancient animal comes out of an egg, and grows in it with every point. The hero has
// one as soon as the animal before it is there. The first point in it decides, because
// nobody can raise two of them in one run.
const begunEgg = (hero, learned) => formsOf(hero).find(({ body, egg }) => egg && skillLevel(learned, body) > 0) ?? null;

// The egg of this hero, and how many points are in it, or null without one.
export function eggOf(hero, learned) {
  const begun = begunEgg(hero, learned);
  const form = begun ?? formsOf(hero).filter((one) => one.egg && formBefore(hero, one))
    .map((one) => ({ one, since: learned.indexOf(formBefore(hero, one).body) }))
    .filter(({ since }) => since >= 0)
    .sort((first, second) => first.since - second.since)[0]?.one;
  return form && !hasForm(learned, form) ? { form, paid: skillLevel(learned, form.body) } : null;
}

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
export const isMastered = (learned, skill) => skillLevel(learned, skill.id) === VERSION_LEVEL;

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
// points. Every fallen champion is worth one more, and so is every lesson at the bell.
export function progressFrom({ levels, pointsPerLevel }, experience, { champions = 0, lessons = 0 } = {}) {
  const gained = levels.filter((needed) => experience >= needed).length;
  const from = levels[gained - 1] ?? 0;
  const to = levels[gained] ?? null;
  return {
    experience,
    level: gained + 1,
    points: gained * pointsPerLevel + champions + lessons,
    champions,
    // How far along the current level is, from 0 to 1.
    share: to === null ? 1 : (experience - from) / (to - from),
    // The experience it takes to reach the next one, or null at the top.
    next: to,
  };
}

// How many lessons at the bell are over. Each is a wave of those who teach, and takes all
// of them.
export function lessonsIn(enemies, profiles) {
  const waves = new Map();
  for (const { profileKey, wave = 1, dead } of enemies) if (profiles[profileKey].teaches) waves.set(wave, (waves.get(wave) ?? true) && dead);
  return [...waves.values()].filter(Boolean).length;
}

// Everything a run has taught so far.
export function progressOf(enemies, world, difficulty) {
  return progressFrom(
    world.heroes,
    experienceFrom(enemies, { ...world, difficulty }),
    {
      champions: enemies.filter(({ dead, champion }) => dead && champion).length,
      lessons: lessonsIn(enemies, world.enemyProfiles),
    },
  );
}

export const pointsIn = ({ skills, forms = [] }, learned) => skills.flatMap((skill) => LEVEL_COSTS.slice(0, skillLevel(learned, skill.id)))
  .reduce((sum, cost) => sum + cost, 0) + forms.reduce((sum, { body }) => sum + skillLevel(learned, body), 0);
export const pointsSpent = ({ tree }, learned) => tree.reduce((sum, branch) => sum + pointsIn(branch, learned), 0);
export const pointsLeft = (hero, learned, points) => points - pointsSpent(hero, learned);

// How many points a branch still needs before this row of it opens.
export const pointsToOpen = (branch, learned, row) => Math.max(0, ROW_POINTS[row] - pointsIn(branch, learned));

// The skills one of which has to be there before this one is any good.
export const basisOf = (hero, { improves = [] }) => skillsOf(hero).filter(({ id }) => [improves].flat().includes(id));

// The branch that decides how the hero fights: the one with the most points in it, or
// null. Whichever got there first keeps it when they are even.
export function styleBranch(hero, learned) {
  const points = new Map();
  let first = null;
  learned.forEach((entry, index) => {
    const skillId = skillIdOf(entry);
    const branch = branchOf(hero, skillId);
    if (!branch) return;
    points.set(branch, (points.get(branch) ?? 0) + LEVEL_COSTS[skillLevel(learned.slice(0, index), skillId)]);
    if (first === null || points.get(branch) > points.get(first)) first = branch;
  });
  return first;
}

// The skill as it is while this branch leads. What changes its own way to fight can do
// something else for the others, see `elsewhere` in the data: the same ids and names, with
// other words and levels, and `leads` says for whom.
export function skillAs(skill, leading) {
  const part = skill.elsewhere?.find(({ paths }) => paths.includes(leading?.name));
  if (!part) return skill;
  const { elsewhere, onlyWith, ...rest } = skill;
  return {
    ...rest, text: part.text, levels: part.levels, versions: skill.versions.map((version, index) => ({ ...version, ...part.versions[index] })), leads: leading,
  };
}

// Whether what a skill does for its own way to fight works now. Some also work with an
// ability that any hero of this kind can have.
export const isAtHome = (hero, learned, { id, onlyWith }) => !onlyWith || styleBranch(hero, learned) === branchOf(hero, id)
  || onlyWith.some((other) => skillLevel(learned, other) > 0);

// Whether a skill does nothing for now, because it belongs to another way to fight.
export const isAsleep = (hero, learned, skill) => !isAtHome(hero, learned, skill) && !skillAs(skill, styleBranch(hero, learned)).leads;

// Why the next level of a skill cannot be learned now, or null when it can. A skill
// waits for its row, and one that improves what another brings waits for that one, too.
export function learnBlock(hero, { learned, points }, entry) {
  const form = formOf(hero, entry);
  if (form) {
    if (hasForm(learned, form)) return 'highest-level';
    const before = formBefore(hero, form);
    if (before && !hasForm(learned, before)) return 'needs-form';
    if (form.egg && (begunEgg(hero, learned) ?? form) !== form) return 'other-egg';
    return points !== Infinity && pointsLeft(hero, learned, points) < 1 ? 'no-points' : null;
  }
  const skill = findSkill(hero, entry);
  if (!skill) return 'unknown-skill';
  const versionId = versionIdOf(entry);
  // An old or edited save may say anything.
  if (versionId === '' || String(entry).split('.').length > 2) return 'unknown-version';
  const next = skillLevel(learned, skill.id) + 1;
  if (next > VERSION_LEVEL) return 'highest-level';
  if (versionId && (next !== VERSION_LEVEL || !skill.versions.some(({ id }) => id === versionId))) return 'unknown-version';
  if (next === 1) {
    if (pointsToOpen(branchOf(hero, skill.id), learned, skill.row) > 0) return 'needs-row';
    if (skill.improves && !basisOf(hero, skill).some(({ id }) => skillLevel(learned, id) > 0)) return 'needs-skill';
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
  .some((skill) => nextEntries(progress.learned, skill).some((entry) => learnBlock(hero, progress, entry) === null))
  || formsOf(hero).some(({ body }) => learnBlock(hero, progress, body) === null);

// Skills that had another name in an older save. A hero who has one of the old name keeps it.
const RENAMED = { encore: 'bravo' };
function nameNow(hero, entry) {
  if (typeof entry !== 'string' || findSkill(hero, entry)) return entry;
  const [skillId, ...rest] = entry.split('.');
  return Object.hasOwn(RENAMED, skillId) ? [RENAMED[skillId], ...rest].join('.') : entry;
}

// Keeps what this hero can really have learned: known skills, no higher than they
// go, and each one only after what it needs.
export function normalizeLearned(hero, learned) {
  const kept = [];
  for (const saved of Array.isArray(learned) ? learned : []) {
    const entry = nameNow(hero, saved);
    if (typeof entry === 'string' && learnBlock(hero, { learned: kept, points: Infinity }, entry) === null) kept.push(entry);
  }
  return kept;
}

// What is left without the last level of a skill, and without whatever needed it.
// Points that came later may keep a row open, so whatever falls out gets one more try.
export function withoutSkill(hero, learned, entry) {
  const last = learned.findLastIndex((other) => skillIdOf(other) === skillIdOf(entry));
  const others = learned.filter((_, index) => index !== last);
  const kept = normalizeLearned(hero, others);
  const missing = [...others];
  for (const other of kept) missing.splice(missing.indexOf(other), 1);
  return normalizeLearned(hero, [...kept, ...missing]);
}

// One entry for every level of a skill up to this one.
export const levelsUpTo = (skill, level, version = skill.versions[0]) => Array.from(
  { length: level }, (_, index) => entryFor(skill.id, index + 1 === VERSION_LEVEL ? version : null),
);

// The shortest way to a level of a skill, as a list of what to learn in turn. It fills
// the rows above from the left, and first of all what the skill itself needs.
export function pathTo(hero, skillId, level = 1, version = undefined) {
  const branch = branchOf(hero, skillId);
  const skill = findSkill(hero, skillId);
  const [basis] = basisOf(hero, skill);
  let path = basis ? pathTo(hero, basis.id) : [];
  const others = branch.skills.filter((other) => other !== skill && other.row < skill.row);
  for (const wanted of [1, 2, 3]) {
    for (const other of others) {
      if (pointsToOpen(branch, path, skill.row) === 0) break;
      const next = nextEntries(path, other)[0];
      if (skillLevel(path, other.id) < wanted && learnBlock(hero, { learned: path, points: Infinity }, next) === null) path = [...path, next];
    }
  }
  return [...path, ...levelsUpTo(skill, level, version)];
}

// --- the ultimate ---------------------------------------------------------------

// Every branch ends in an ultimate. A hero of this level unlocks one of them, for
// free and for the rest of the run: one out of three.
export const ULTIMATE_LEVEL = 13;
// Only a branch the hero really uses unlocks its own: one with this many points in
// it. By that level there are enough for all three.
export const ULTIMATE_POINTS = 8;
// Or all there are, for a branch that is still growing.
export const pointsForUltimate = ({ skills, forms = [] }) => Math.min(ULTIMATE_POINTS, skills.reduce((sum, { versions }) => (
  sum + LEVEL_COSTS.slice(0, versions.length > 0 ? VERSION_LEVEL : VERSION_LEVEL - 1).reduce((all, cost) => all + cost, 0)), 0)
  + forms.reduce((sum, { cost }) => sum + cost, 0));
export const leastForUltimate = (hero) => Math.min(...hero.tree.map(pointsForUltimate));

export const findUltimate = (hero, id) => hero.tree.find(({ ultimate }) => ultimate.id === id)?.ultimate ?? null;

// An ancient giant comes a level after the egg of its branch has hatched. This is the
// level it hatched at: null while it has not, and 0 when there is nothing to wait for,
// at the top level and in runs that were saved before anybody counted.
export function hatchLevel(hero, learned, { level, next, hatchedAt = null }) {
  if (!formsOf(hero).some((form) => form.egg && hasForm(learned, form))) return null;
  return hatchedAt ?? (next === null ? 0 : level);
}

// Why an ultimate cannot be unlocked now, or null when it can.
export function ultimateBlock(hero, {
  learned, level, ultimateId, hatchedAt = 0,
}, id) {
  if (!findUltimate(hero, id)) return 'unknown-ultimate';
  const branch = hero.tree.find(({ ultimate }) => ultimate.id === id);
  if (ultimateId) return 'already-unlocked';
  const raised = branch.forms?.find(({ egg }) => egg);
  if (raised && !hasForm(learned, raised)) return 'needs-egg';
  if (level < ULTIMATE_LEVEL) return 'needs-level';
  if (raised) return level > (hatchedAt ?? 0) ? null : 'needs-next-level';
  return pointsIn(branch, learned) < pointsForUltimate(branch) ? 'needs-points' : null;
}

// The ultimates that could be unlocked right now.
export const openUltimates = (hero, progress) => hero.tree.map(({ ultimate }) => ultimate.id)
  .filter((id) => ultimateBlock(hero, progress, id) === null);

// The branch whose egg the hero raises or has hatched, while its giant is still to come.
// Whoever unlocks another ultimate before that gives the giant up.
export function giantAhead(hero, progress) {
  const form = begunEgg(hero, progress.learned) ?? eggOf(hero, progress.learned)?.form;
  const branch = form && hero.tree.find(({ forms }) => forms?.includes(form));
  return branch && ultimateBlock(hero, progress, branch.ultimate.id)?.startsWith('needs-') ? branch : null;
}

// Whether the points a hero has not spent yet could open another one. A giant takes more
// than points.
export function couldOpenAnother(hero, { learned, points }) {
  const left = pointsLeft(hero, learned, points);
  return hero.tree.some((branch) => {
    if (branch.forms) return false;
    const missing = pointsForUltimate(branch) - pointsIn(branch, learned);
    return missing > 0 && missing <= left;
  });
}
