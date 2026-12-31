// What the level data says about places: which zone is where, and which journey it belongs to.
// Nothing here ever changes.
import * as THREE from 'three';
import { computeZoneNeighbors } from '../game/world-rules.js';
import { PERFORMANCE_BUDGET } from '../optimization-contracts.js';
import { WORLD_DATA } from '../world-data.js';

export const MAX_RENDER_PIXEL_RATIO = PERFORMANCE_BUDGET.maxPixelRatio;
export const MAX_RENDER_PIXELS = PERFORMANCE_BUDGET.maxRenderPixels;
export const MIN_RESOLUTION_SCALE = PERFORMANCE_BUDGET.minResolutionScale;
export const RESOLUTION_CHANGE_COOLDOWN = PERFORMANCE_BUDGET.resolutionChangeCooldown;
export const DISTANT_ANIMATION_INTERVAL = 0.1;
export const FULL_ANIMATION_DISTANCE_SQ = 30 ** 2;
export const ENEMY_RENDER_DISTANCE_SQ = 34 ** 2;

export const ASSETS = WORLD_DATA.assets;
export const HEROES = WORLD_DATA.heroes;
export const MOVE_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
// How near the practice target has to be for an ability to go for it.
export const PRACTICE_DISTANCE = 12;
export const ACTION_BY_KEY = new Map(
  Object.entries(WORLD_DATA.actions).flatMap(([slot, { keys }]) => keys.map((code) => [code, slot])),
);

export const ITEM_DEFS = WORLD_DATA.items;
export const ENEMY_PROFILES = WORLD_DATA.enemyProfiles;
export const WORLD = WORLD_DATA.world;
export const TOWN_WORLD = WORLD_DATA.town.bounds;
export const MAP = WORLD_DATA.map;
export const ROOM_BRANCH = WORLD_DATA.roomBranch;
export const REGIONS = WORLD_DATA.regions;

MAP.zones = [...MAP.rooms, ...MAP.corridors];
// Where a room or corridor lies: in the crypt, in the forest behind the Warden's
// stairs, on the shore, or in the village once the dead are in it. The hero crosses
// the first two in one journey.
const REGION_BY_ZONE = new Map(MAP.rooms.map(({ id }) => [id, ROOM_BRANCH[id] in REGIONS ? ROOM_BRANCH[id] : 'crypt']));
for (const { id, connects } of MAP.corridors) REGION_BY_ZONE.set(id, REGION_BY_ZONE.get(connects[0]));
export const JOURNEY_REGIONS = { crypt: ['crypt', 'forest'], shore: ['shore'], ravenrest: ['ravenrest'] };
export const regionOf = (zoneId) => REGION_BY_ZONE.get(zoneId) ?? 'crypt';
export const isOnJourney = (journey) => ({ id }) => JOURNEY_REGIONS[journey].includes(regionOf(id));
export const zonesIn = (region, zones) => zones.filter(({ id }) => regionOf(id) === region);
export const corridorZones = new Set(MAP.corridors);
export const ZONE_BY_ID = new Map(MAP.zones.map((zone) => [zone.id, zone]));
export const ROOM_IDS = new Set(MAP.rooms.map((room) => room.id));
export const ZONE_NEIGHBORS = computeZoneNeighbors(MAP.zones);

// From the ground towards the light. The lights and the baked shadows agree.
export const MOON_DIRECTION = new THREE.Vector3(-6, 9, 6.5);
export const SUN_DIRECTION = new THREE.Vector3(-13, 10, 7.5);
