// Browser checkpoint persistence for the rendered client. The client captures
// and applies checkpoints; this module only validates and stores them, so a
// malformed or stale save is discarded whole rather than half-applied.

import { planRun } from './game/crypt-plan.js';
import { GEAR_KINDS, asOfToday, isDraftCount, isFind, isPiece } from './game/gear.js';
import { heroById, normalizeHeroChoice } from './game/heroes.js';
import {
  ULTIMATE_LEVEL, findSkill, formOf, hatchLevel, pointsSpent, progressOf, withoutSkill,
} from './game/skill-tree.js';
import { CHAPTERS, JOURNEYS, journeyOf, zoneContains } from './game/world-rules.js';
import { isValidRunStats } from './run-tracker.js';
import { isFiniteNumber } from './world-data.js';

export const CHECKPOINT_KEY = 'forgotten-crypt:checkpoint';
// 2: the crypt was dug anew, so a run from the old one has nowhere to resume.
// 3: the hero wears what they find, so there is no backpack to unpack any more.
export const CHECKPOINT_VERSION = 3;

export function browserStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

const isBoolean = (value) => typeof value === 'boolean';
const everyIn = (values, allowed) => Array.isArray(values) && values.every((value) => allowed.has(value));

// The hero to resume as. Anything unknown falls back to a playable choice, so a
// change to the heroes never costs a player their run.
export function heroChoiceFromCheckpoint({
  heroId, learned, ultimateId, hatchedAt, seed, deadEnemies, difficulty,
}, world) {
  const choice = normalizeHeroChoice(world.heroes, { heroId, learned, ultimateId });
  // No more than the defeated enemies pay for, should the tree have changed.
  const hero = world.heroes.roster[choice.heroId];
  const dead = new Set(deadEnemies);
  const enemies = planRun(world, seed).map(({ id, profileKey, wave, calledBy }) => ({
    profileKey, wave, calledBy, champion: world.enemyProfiles[profileKey].champion === true, dead: dead.has(id),
  }));
  const progress = progressOf(enemies, world, difficulty);
  const { level, points } = progress;
  if (level < ULTIMATE_LEVEL) choice.ultimateId = null;
  while (pointsSpent(hero, choice.learned) > points) {
    choice.learned = withoutSkill(hero, choice.learned, choice.learned.at(-1));
  }
  // Runs that do not say when an egg hatched are from before that mattered.
  choice.hatchedAt = hatchLevel(hero, choice.learned, { ...progress, hatchedAt: Number.isInteger(hatchedAt) ? hatchedAt : 0 });
  return choice;
}

// Whether the run was saved with skills that the game no longer has.
export function hasLostSkills({ heroId, learned }, { heroes }) {
  const hero = heroById(heroes, heroId);
  return Boolean(hero) && Array.isArray(learned) && learned.some((entry) => typeof entry === 'string' && !findSkill(hero, entry) && !formOf(hero, entry));
}

// How far the story is. Runs saved before there was a shore have none of this,
// and are all in the crypt or the forest.
export const storyFromCheckpoint = ({ chapter = 'crypt', chartRead = false, inTown = false }) => ({ chapter, chartRead, inTown });

function isValidStory(value, world) {
  const { chapter, chartRead, inTown } = storyFromCheckpoint(value);
  if (!CHAPTERS.includes(chapter) || !isBoolean(chartRead) || !isBoolean(inTown)) return false;
  if (chapter === 'crypt') return !chartRead && !inTown && journeyOf(world.roomBranch, value.roomId) === 'crypt';
  if (!value.openedChests.includes('warden-spoils')) return false;
  // Someone in the village came by one road, and only one.
  if (inTown && value.roomId !== Object.values(JOURNEYS).find(({ then }) => then === chapter)?.exit.roomId) return false;
  if (chapter !== 'shore' && !value.openedChests.includes('captain-chest')) return false;
  if (chapter === 'home') return inTown && chartRead && value.openedChests.includes('crown-rest');
  if (inTown) return !JOURNEYS[chapter].needsNoStop;
  return chartRead && journeyOf(world.roomBranch, value.roomId) === chapter;
}

export function isValidCheckpoint(value, world) {
  if (!value || typeof value !== 'object' || value.version !== CHECKPOINT_VERSION) return false;
  if (!Number.isInteger(value.seed)) return false;
  const roomIds = new Set(world.map.rooms.map((room) => room.id));
  const corridorIds = new Set(world.map.corridors.map((corridor) => corridor.id));
  const chestIds = new Set(world.chests.map((chest) => chest.id));
  const spawnIds = new Set(planRun(world, value.seed).map(({ id }) => id));
  const difficultyIds = new Set(Object.keys(world.difficulties ?? { standard: true }));
  const { items } = world;
  const room = world.map.rooms.find((candidate) => candidate.id === value.roomId);
  // A room-entry position outside its room (for example after the layout
  // changed) would strand the player, so the whole save is discarded.
  return Boolean(room)
    && isFiniteNumber(value.position?.x)
    && isFiniteNumber(value.position?.z)
    && zoneContains(room, value.position.x, value.position.z)
    && everyIn(value.discoveredRooms, roomIds)
    && isFiniteNumber(value.playerHp)
    && value.playerHp > 0
    && GEAR_KINDS.every((kind) => isPiece(value.gear?.[kind], kind, items))
    && isDraftCount(value.drafts)
    && isBoolean(value.seals?.west)
    && isBoolean(value.seals?.east)
    && isBoolean(value.archiveKey)
    && everyIn(value.openedChests, chestIds)
    && everyIn(value.deadEnemies, spawnIds)
    && isValidStory(value, world)
    && (value.runStats === undefined || isValidRunStats(value.runStats))
    && difficultyIds.has(value.difficulty)
    // How full the bar for the ultimate is.
    && (value.charge === undefined || (isFiniteNumber(value.charge) && value.charge >= 0 && value.charge <= 1))
    && Array.isArray(value.loot)
    && value.loot.every((drop) => isFind(drop, items) && isFiniteNumber(drop.x) && isFiniteNumber(drop.z))
    && Array.isArray(value.gates)
    && value.gates.every((gate) => corridorIds.has(gate?.corridorId)
      && roomIds.has(gate.wallRoomId)
      && everyIn(gate.visibleFrames, roomIds));
}

const parse = (storage) => {
  try {
    return JSON.parse(storage?.getItem(CHECKPOINT_KEY) ?? 'null');
  } catch {
    return null;
  }
};

// A run from before anybody kept the bell has the lesson behind it as soon as it is past
// the hub, and the skill point with it. Nobody gets past the hub without it now.
function withLesson(value, world) {
  if (!value.discoveredRooms.some((id) => world.encounters[id] && id !== world.bell.roomId)) return value;
  const teachers = planRun(world, value.seed).filter(({ profileKey }) => world.enemyProfiles[profileKey].teaches);
  return { ...value, deadEnemies: [...new Set([...value.deadEnemies, ...teachers.map(({ id }) => id)])] };
}

// What the hero wears, and what lies on the ground.
const withGearOfToday = (value, { items }) => ({
  ...value,
  gear: Object.fromEntries(Object.entries(value.gear).map(([kind, piece]) => [kind, asOfToday(piece, items)])),
  loot: value.loot.map((drop) => asOfToday(drop, items)),
});

export function readCheckpoint(storage, world) {
  const value = parse(storage);
  return isValidCheckpoint(value, world) ? withGearOfToday(withLesson(value, world), world) : null;
}

// Whether a run was saved by a game that has changed too much since.
export function hasOutdatedCheckpoint(storage) {
  const version = parse(storage)?.version;
  return Number.isInteger(version) && version < CHECKPOINT_VERSION;
}

export function writeCheckpoint(storage, checkpoint) {
  try {
    storage?.setItem(CHECKPOINT_KEY, JSON.stringify({ ...checkpoint, version: CHECKPOINT_VERSION }));
  } catch {
    // Storage can be full, blocked, or unavailable; the run continues unsaved.
  }
}

export function clearCheckpoint(storage) {
  try {
    storage?.removeItem(CHECKPOINT_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
