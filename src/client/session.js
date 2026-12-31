// The run that is being played, and everything that is kept about it: `state`, who is there,
// what lies on the floor, the settings, and the records.
import * as THREE from 'three';
import { createCombatState } from '../game/combat.js';
import { emptyGear } from '../game/gear.js';
import { ABILITY_SLOTS, normalizeHeroChoice, resolveKit } from '../game/heroes.js';
import { readHeroPrefs } from '../hero-prefs.js';
import { createCombatTextPool } from '../ui/hud-fx.js';
import { createNavigationContext } from '../movement-contracts.js';
import { createFrameCadence, createFrameSampler, createSceneryWatch } from '../optimization-contracts.js';
import { createPracticeMeter, createRunTracker, readDeeds } from '../run-tracker.js';
import { browserStorage, readCheckpoint } from '../save-game.js';
import { readSettings } from '../settings.js';
import { WORLD_DATA } from '../world-data.js';
import { E2E_ENABLED, pageParams } from './page.js';
import { corridorZones, HEROES, MAP, TOWN_WORLD, WORLD } from './world.js';

// Diagnostics drive the game from a fresh town, so ?e2e runs never read or
// overwrite the player's checkpoint or hero.
export let saveStorage = E2E_ENABLED ? null : browserStorage();
// Or the save on the way out would write the old run back.
export function stopSaving() {
  saveStorage = null;
}
export const heroPrefs = readHeroPrefs(saveStorage, HEROES);
const initialChoice = normalizeHeroChoice(HEROES, { heroId: heroPrefs.heroId });
export let kit = resolveKit(HEROES, initialChoice);

// Which crypt this is. A saved run goes back to its own, a test asks for one,
// and every other run finds the rooms filled anew.
// `?e2e&scene=shoreHarbor` opens in the middle of a run. See src/game/scenes.js.
export const savedRun = E2E_ENABLED && pageParams.has('scene')
  ? (await import('../game/scenes.js')).sceneFromAddress(pageParams)
  : readCheckpoint(saveStorage, WORLD_DATA);
const runSeed = savedRun?.seed ?? (E2E_ENABLED
  ? Number(pageParams.get('seed') ?? 1)
  : 1 + Math.floor(Math.random() * 1e9));

export const state = {
  seed: runSeed,
  // How far the story is. See world-rules.js.
  chapter: 'crypt',
  chartRead: false,
  loaded: false,
  mode: 'town',
  difficulty: 'standard',
  teleporting: false,
  started: false,
  combatStarted: false,
  finished: false,
  failed: false,
  paused: false,
  heroScreenOpen: false,
  gearScreenOpen: false,
  playerHp: kit.maxHp,
  playerMaxHp: kit.maxHp,
  playerBuffTimer: 0,
  ...initialChoice,
  // The level at which the egg of an ancient animal hatched. See hatchLevel().
  hatchedAt: null,
  level: 1,
  // Earned by clearing a room; in town every ability can be practised.
  signatureUnlocked: true,
  companions: [],
  combat: createCombatState(),
  actionCooldowns: Object.fromEntries(ABILITY_SLOTS.map((slot) => [slot, 0])),
  seals: { west: false, east: false },
  archiveKey: false,
  discoveredRooms: new Set(['entrance']),
  currentRoomId: 'entrance',
  currentZoneId: null,
  gates: [],
  chests: [],
  openedChests: 0,
  minimapTimer: 0,
  gear: emptyGear(),
  drafts: 0,
  weaponReadyTimer: 0,
  footstepTimer: 0,
  cameraShake: 0,
  cameraFovKick: 0,
  // From 0 to 1: how far it has stepped back.
  cameraDistance: 0,
  cameraOffset: new THREE.Vector3(),
  elapsed: 0,
  // Runs slower with Reduced Motion on. Flames, water, and the like follow it.
  ambientTime: 0,
  uiTimer: 0,
  overlayTimer: 0,
  resolutionScale: 1,
  resolutionCooldown: 0,
  fastFrameSamples: 0,
  interactionCount: 0,
  lastInteraction: null,
};

// Whatever the hero has learned or turned into since then.
export function renewKit() {
  kit = resolveKit(HEROES, state);
}

// Abilities that build up before they go off, and show the cast bar.
const SPELL_KINDS = new Set(['heal', 'ward', 'blast', 'fireball', 'meteor', 'breath', 'spear', 'rewind', 'forward']);

export function isSpell(ability) {
  return SPELL_KINDS.has(ability.kind) || ability.projectile === 'frost' || ['gravityWell', 'blizzard'].includes(ability.icon);
}

export const CALM_PACE = 0.2;
const prefersReducedMotion = !E2E_ENABLED && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
export let settings = readSettings(saveStorage, { prefersReducedMotion });
export function changeSettings(patch) {
  settings = { ...settings, ...patch };
}
// Tests count and measure every frame, so none may be left out.
if (E2E_ENABLED) settings.fpsCap = 'auto';
export let sessionDeedRecord = readDeeds(saveStorage);
export function rememberDeeds(record) {
  sessionDeedRecord = record;
}

export const frameCadence = createFrameCadence();
export const frameSampler = createFrameSampler();
export const sceneryWatches = Object.fromEntries(['town', 'crypt', 'forest', 'shore', 'ravenrest'].map((place) => [place, createSceneryWatch()]));
export const runTracker = createRunTracker();
export const practiceMeter = createPracticeMeter();
export const heroActors = new Map();
export const companionActors = [];

export const keys = new Set();
// The enemies of this journey. Of one that is over, only what still counts is kept.
export const enemies = [];
export const behind = { foes: [], openedChests: [] };
export const staticColliders = [];
export const townStaticColliders = [];
export const combatTextPool = createCombatTextPool(document.body);
export const lootDrops = [];
export const zoneRenderGroups = new Map();
export const visibleZoneIds = new Set();
export const navigation = createNavigationContext({
  getMode: () => state.mode,
  townBounds: TOWN_WORLD,
  worldBounds: WORLD,
  mapZones: MAP.zones,
  corridorZoneIds: corridorZones,
  staticColliders,
  townStaticColliders,
});
