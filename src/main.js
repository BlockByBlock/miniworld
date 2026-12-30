import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Actor, attachEquipment } from './actor.js';
import { createBlobShadows } from './blob-shadows.js';
import {
  createHitFlashController,
  createHostileReticle,
  carveOutOf,
  setCharacterRimMood,
  prepareIron,
  wearIron,
  wearOwnCoat,
} from './character-fx.js';
import { WHIRL_SECONDS, createCombatShow } from './combat-show.js';
import {
  createProjectilePool,
  createTelegraphPool,
} from './combat-vfx.js';
import {
  createCausticWaterMaterial,
  createCryptParticles,
  createFloorSigils,
} from './crypt-atmosphere.js';
import { createClickMarkers } from './click-marker.js';
import { createWorldBuilder } from './crypt-builder.js';
import { createMoodLighting, moodFor } from './crypt-moods.js';
import { installDiagnostics } from './diagnostics.js';
import { DUNGEON_LIGHT_POOL_SIZE, createDungeonLights } from './dungeon-lights.js';
import { createForest } from './forest.js';
import { createSeaMaterial, createShore } from './shore.js';
import { createOverrun } from './overrun.js';
import {
  setHtml, setLabel, setShare, setText, setVariable,
} from './dom.js';
import { createJob, runAll } from './in-steps.js';
import { createStoryPicture } from './story-picture.js';
import { colorOf, createBossCard } from './boss-card.js';
import { createFrostCages } from './frost-cage.js';
import {
  actFoe, dressFoe, moveFoeBody, tossFoe,
} from './foe-bodies.js';
import { createFoeShow } from './foe-show.js';
import { createGateFxController } from './gate-fx.js';
import { createGates } from './gates.js';
import { createFindCard, createGearCard, createGearScreen } from './gear-panels.js';
import { createLandmarks } from './landmarks.js';
import { createLootModels } from './loot-models.js';
import { createNameplates } from './nameplates.js';
import { createHuntProps } from './hunt-props.js';
import { createHeroScreen } from './hero-screen.js';
import { readHeroPrefs, writeHeroPrefs } from './hero-prefs.js';
import { ABILITY_ICONS, ITEM_ICONS, createCombatTextPool } from './hud-fx.js';
import {
  showDeeds, showEarnedDeeds, showJournal, showRecap, showSummary,
} from './run-panels.js';
import { createSpellFx, createWardDome } from './spell-fx.js';
import { createSpellShow } from './spell-show.js';
import { createTales } from './tales.js';
import { createBerserkerProps } from './berserker-props.js';
import { createBladeTrail } from './blade-trail.js';
import { createKnightProps } from './knight-props.js';
import { createMageProps } from './mage-props.js';
import { createGhostPack } from './ghost-pack.js';
import { createUltimateProps } from './ultimate-props.js';
import { SEA_MODELS, createSeaProps } from './sea-props.js';
import { createUltimateShow } from './ultimate-show.js';
import { mergeCharacter } from './character-merge.js';
import { createDropLabel } from './drop-label.js';
import { createMinimap } from './minimap.js';
import { assets, linkSharedParts } from './models.js';
import { mergeInSteps, mergeStatics } from './static-merge.js';
import { createBakedShade, releaseShadeShaders } from './baked-shade.js';
import { HELD, cryptAssets, ravenrestAssets, shoreAssets, villageAssets } from './asset-order.js';
import { createStoneFinish } from './stone-finish.js';
import { createChestLid } from './chest-lid.js';
import { createCryptScenery } from './crypt-scenery.js';
import { DUSK, EFFECT_DROP, TOWN_GROUND, createTownScenery, forestSpots } from './town-scenery.js';
import { createTorchFx } from './torch-fx.js';
import { createPracticeTarget, createVillageFolk, dye } from './village-folk.js';
import {
  PERFORMANCE_BUDGET,
  computeAdaptiveResolution,
  createFrameSampler,
  createSceneryWatch,
  createFrameCadence,
  detectSoftwareRenderer,
  drawnCorner,
} from './optimization-contracts.js';
import {
  DUNGEON_ACTOR_PADDING,
  cameraRelativeDirection,
  createNavigationContext,
  createWalker,
  isWalkablePoint,
  stepActorWithinMap,
} from './movement-contracts.js';
import { initAudio, isMuted, playSfx, setMuted } from './audio.js';
import {
  createPracticeMeter,
  createRunTracker,
  formatDuration,
  readDeeds,
  recordDeedProgress,
} from './run-tracker.js';
import {
  browserStorage,
  clearCheckpoint,
  hasLostSkills,
  hasOutdatedCheckpoint,
  heroChoiceFromCheckpoint,
  readCheckpoint,
  storyFromCheckpoint,
  writeCheckpoint,
} from './save-game.js';
import { fpsCapLabel, nextFpsCap, readSettings, writeSettings } from './settings.js';
import { WORLD_DATA } from './world-data.js';
import {
  RUSH_STOP_DISTANCE, createCombat, createCombatState,
} from './game/combat.js';
import { COMPANION_PADDING, isActive, leftBehind, stoodIn } from './game/companions.js';
import { foeStrength, planRun, setStrength } from './game/crypt-plan.js';
import { createFoeState, createFoes, isGuardian } from './game/foes.js';
import {
  AUTO_LOOT_DELAY, GEAR_KINDS, MOST_DRAFTS, emptyGear, findIn, lootFor, pieceNumber, pieceText, pullOf, resolveGear, takeUp, verdictOn,
} from './game/gear.js';
import { pointAlong } from './game/lines.js';
import { clearStatuses, exposureOf } from './game/statuses.js';
import {
  ULTIMATE_LEVEL, canLearnMore, couldOpenAnother, findSkill, formOf, giantAhead, hasForm, hatchLevel, learnBlock, openUltimates, pointsLeft as pointsLeftFor,
  leastForUltimate, progressFrom, progressOf, skillLevel, ultimateBlock, withoutSkill,
} from './game/skill-tree.js';
import {
  ABILITY_SLOTS,
  SLOT_KEYS,
  bodiesOf,
  hasClearedRoom,
  needsTarget,
  newSlotOf,
  normalizeHeroChoice,
  resolveKit,
} from './game/heroes.js';
import {
  HOMECOMING,
  INTERACT_RADII,
  JOURNEYS,
  ROOM_ENTRY_CLEARANCE,
  applyChestRewards,
  applyGateOpen,
  closeOpenGates,
  bellBlock,
  canThinkAgain,
  CHAPTERS,
  computeZoneNeighbors,
  difficultyMultipliers,
  evaluateChestBlock,
  evaluateGateOpen,
  findRoomAt,
  findZoneAt,
  gateCrossing,
  giftBonus,
  hasBranchSeals,
  isInVillage,
  isInterruptibleAttack,
  isJourneyOver,
  isRunUnderWay,
  isSafe,
  journeyComplete,
  journeyOf,
  nextLesson,
  passageBlock,
  projectileFlightSeconds,
  resolveRoomEntry,
  storyRole,
  storyStep,
  visibleZoneIdsFor,
  whoAnswers,
  zoneContains,
} from './game/world-rules.js';
import './style.css';

const $ = (selector) => document.querySelector(selector);

const canvas = $('#scene');
const app = $('#app');
const pageParams = new URLSearchParams(window.location.search);
const E2E_ENABLED = pageParams.has('e2e');
const loadingScreen = $('#loading');
const loadingFill = $('#loading-fill');
const loadingLabel = $('#loading-label');
const renderStatus = $('#render-status');
const endScreen = $('#end-screen');
const endEyebrow = $('#end-eyebrow');
const endTitle = $('#end-title');
const endCopy = $('#end-copy');
const restartButton = $('#restart-button');
const endNewGameButton = $('#end-new-game-button');
const heroButton = $('#hero-button');
const heroButtonLabel = $('#hero-button-label');
const heroBadge = $('#hero-badge');
const heroScreenRoot = $('#hero-screen');
const gearScreenRoot = $('#gear-screen');
const pauseButton = $('#pause-button');
const pauseScreen = $('#pause-screen');
const pauseTabs = [...document.querySelectorAll('[data-pause-tab]')];
const pausePanels = [...document.querySelectorAll('[data-pause-panel]')];
const difficultyButton = $('#difficulty-button');
const fpsCapButton = $('#fps-cap-button');
const reducedMotionButton = $('#reduced-motion-button');
const autoLootButton = $('#auto-loot-button');
const gpuStatusLine = $('#gpu-status-line');
const resumeButton = $('#resume-button');
const soundButton = $('#sound-button');
const pauseNewGameButton = $('#pause-new-game-button');
const gpuNotice = $('#gpu-notice');
const gpuNoticeCap = $('#gpu-notice-cap');
const gpuNoticeDismiss = $('#gpu-notice-dismiss');
const objective = $('#objective');
const objectiveDetail = $('#objective-detail');
const healthValue = $('#health-value');
const healthFill = $('#health-fill');
const healthName = $('#health-name');
const humanLine = $('#human-line');
const humanValue = $('#human-value');
const humanFill = $('#human-fill');
const levelLine = $('#level-line');
const levelValue = $('#level-value');
const levelFill = $('#level-fill');
const threatValue = $('#threat-value');
const targetCard = $('#target-card');
const targetName = $('#target-name');
const targetFill = $('#target-fill');
const targetStatus = $('#target-status');
const playerStatus = $('#player-status');
const interaction = $('#interaction');
const toast = $('#toast');
const abilitySlots = [...document.querySelectorAll('[data-ability]')];
const movePips = document.querySelector('#move-pips');
// The keys for another body.
const formSlots = [...document.querySelectorAll('[data-form]')];
const slotParts = new Map([...abilitySlots, ...formSlots].map((slot) => [slot, { count: slot.querySelector('.cd-count'), state: slot.querySelector('strong') }]));
const castBar = $('#player-cast-bar');
const castBarLabel = $('#cast-bar-label');
const castBarTime = $('#cast-bar-time');
const castBarFill = $('#cast-bar-fill');
const minimap = $('#minimap');
const gateSign = $('#gate-sign');
const gateSignName = $('#gate-sign-name');
const bossBar = $('#boss-bar');
const bossPortrait = $('#boss-portrait');
const bossCard = createBossCard({
  root: $('#boss-card'),
  picture: (src) => showPicture($('#boss-card-picture'), src),
  name: $('#boss-card-name'),
  title: $('#boss-card-title'),
  pictureOf: ({ profileKey }) => `/assets/bosses/large/${profileKey}.webp`,
});
const bossName = $('#boss-name');
const bossFill = $('#boss-fill');
const bossShield = $('#boss-shield');
const bossNote = $('#boss-note');
const areaName = $('#area-name');
const minimapLabel = $('#minimap-label');
const gearSlots = [...document.querySelectorAll('[data-gear]')];
const draftSlot = $('#draft-slot');
const abilityStrip = $('#ability-strip');
const gearCardRoot = $('#gear-card');
const findCardRoot = $('#find-card');
const dialogueCard = $('#dialogue-card');
const dialogueName = $('#dialogue-name');
const dialogueCopy = $('#dialogue-copy');
const dialogueActions = $('#dialogue-actions');
const dialoguePortrait = $('#dialogue-portrait');
const dialogueChart = $('#dialogue-chart');
const loadingArt = $('#loading-art');
const endArt = $('#end-art');

const MAX_RENDER_PIXEL_RATIO = PERFORMANCE_BUDGET.maxPixelRatio;
const MAX_RENDER_PIXELS = PERFORMANCE_BUDGET.maxRenderPixels;
const MIN_RESOLUTION_SCALE = PERFORMANCE_BUDGET.minResolutionScale;
const RESOLUTION_CHANGE_COOLDOWN = PERFORMANCE_BUDGET.resolutionChangeCooldown;
const DISTANT_ANIMATION_INTERVAL = 0.1;
const FULL_ANIMATION_DISTANCE_SQ = 30 ** 2;
const ENEMY_RENDER_DISTANCE_SQ = 34 ** 2;

const ASSETS = WORLD_DATA.assets;
const HEROES = WORLD_DATA.heroes;
const MOVE_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
// How near the practice target has to be for an ability to go for it.
const PRACTICE_DISTANCE = 12;
const ACTION_BY_KEY = new Map(
  Object.entries(WORLD_DATA.actions).flatMap(([slot, { keys }]) => keys.map((code) => [code, slot])),
);

const ITEM_DEFS = WORLD_DATA.items;
const ENEMY_PROFILES = WORLD_DATA.enemyProfiles;
const WORLD = WORLD_DATA.world;
const TOWN_WORLD = WORLD_DATA.town.bounds;
const MAP = WORLD_DATA.map;
const ROOM_BRANCH = WORLD_DATA.roomBranch;
const REGIONS = WORLD_DATA.regions;

MAP.zones = [...MAP.rooms, ...MAP.corridors];
// Where a room or corridor lies: in the crypt, in the forest behind the Warden's
// stairs, on the shore, or in the village once the dead are in it. The hero crosses
// the first two in one journey.
const REGION_BY_ZONE = new Map(MAP.rooms.map(({ id }) => [id, ROOM_BRANCH[id] in REGIONS ? ROOM_BRANCH[id] : 'crypt']));
for (const { id, connects } of MAP.corridors) REGION_BY_ZONE.set(id, REGION_BY_ZONE.get(connects[0]));
const JOURNEY_REGIONS = { crypt: ['crypt', 'forest'], shore: ['shore'], ravenrest: ['ravenrest'] };
const regionOf = (zoneId) => REGION_BY_ZONE.get(zoneId) ?? 'crypt';
const isOnJourney = (journey) => ({ id }) => JOURNEY_REGIONS[journey].includes(regionOf(id));
const zonesIn = (region, zones) => zones.filter(({ id }) => regionOf(id) === region);
const corridorZones = new Set(MAP.corridors);
const ZONE_BY_ID = new Map(MAP.zones.map((zone) => [zone.id, zone]));
const ROOM_IDS = new Set(MAP.rooms.map((room) => room.id));
const ZONE_NEIGHBORS = computeZoneNeighbors(MAP.zones);

// Diagnostics drive the game from a fresh town, so ?e2e runs never read or
// overwrite the player's checkpoint or hero.
let saveStorage = E2E_ENABLED ? null : browserStorage();
const heroPrefs = readHeroPrefs(saveStorage, HEROES);
const initialChoice = normalizeHeroChoice(HEROES, { heroId: heroPrefs.heroId });
let kit = resolveKit(HEROES, initialChoice);

// Which crypt this is. A saved run goes back to its own, a test asks for one,
// and every other run finds the rooms filled anew.
// `?e2e&scene=shoreHarbor` opens in the middle of a run. See src/game/scenes.js.
const savedRun = E2E_ENABLED && pageParams.has('scene')
  ? (await import('./game/scenes.js')).sceneFromAddress(pageParams)
  : readCheckpoint(saveStorage, WORLD_DATA);
const runSeed = savedRun?.seed ?? (E2E_ENABLED
  ? Number(pageParams.get('seed') ?? 1)
  : 1 + Math.floor(Math.random() * 1e9));

const state = {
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

// Abilities that build up before they go off, and show the cast bar.
const SPELL_KINDS = new Set(['heal', 'ward', 'blast', 'fireball', 'meteor', 'breath', 'spear', 'rewind', 'forward']);

function isSpell(ability) {
  return SPELL_KINDS.has(ability.kind) || ability.projectile === 'frost' || ['gravityWell', 'blizzard'].includes(ability.icon);
}

const CALM_PACE = 0.2;

const runInProgress = () => state.loaded && !state.finished && !state.failed;
// Whether a screen covers the game, which waits behind it.
const isCovered = () => state.paused || state.heroScreenOpen || state.gearScreenOpen;
// Nor does anything go on behind the picture of a journey that is still being built, or
// behind the card of a boss.
const isRunActive = () => runInProgress() && !isCovered() && !isAwaitingJourney && !bossCard.isOpen();
const canPlay = () => isRunActive() && !renderingPaused;
let renderingPaused = false;
let isAwaitingJourney = false;
let checkpointPosition = null;
const MUTED_KEY = 'forgotten-crypt:muted';
const prefersReducedMotion = !E2E_ENABLED && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
let settings = readSettings(saveStorage, { prefersReducedMotion });
// Tests count and measure every frame, so none may be left out.
if (E2E_ENABLED) settings.fpsCap = 'auto';
let sessionDeedRecord = readDeeds(saveStorage);
let gpuNoticeDismissed = false;
const frameCadence = createFrameCadence();
const frameSampler = createFrameSampler();
const sceneryWatches = Object.fromEntries(['town', 'crypt', 'forest', 'shore', 'ravenrest'].map((place) => [place, createSceneryWatch()]));
const runTracker = createRunTracker();
const practiceMeter = createPracticeMeter();
let heroScreen = null;
let gearScreen = null;
// What everything the hero wears adds up to.
let gearBonuses = resolveGear(state.gear, WORLD_DATA.items);
const heroActors = new Map();
const companionActors = [];
let areAllCompanionsBuilt = false;

const keys = new Set();
// The enemies of this journey. Of one that is over, only what still counts is kept.
const enemies = [];
const behind = { foes: [], openedChests: [] };
const staticColliders = [];
const townStaticColliders = [];
const spellProjectiles = [];
const combatTextPool = createCombatTextPool(document.body);
const lootDrops = [];
const zoneRenderGroups = new Map();
const visibleZoneIds = new Set();
const navigation = createNavigationContext({
  getMode: () => state.mode,
  townBounds: TOWN_WORLD,
  worldBounds: WORLD,
  mapZones: MAP.zones,
  corridorZoneIds: corridorZones,
  staticColliders,
  townStaticColliders,
});
const dungeonScene = new THREE.Scene();
// Ability effects belong to whichever scene the hero is in.
const combatFxRoot = new THREE.Group();
const townScene = new THREE.Scene();
const scene = dungeonScene;
const clickMarkers = createClickMarkers({ town: townScene, dungeon: dungeonScene });
const dungeonLights = createDungeonLights(dungeonScene, { visibleZoneIds, isCalm: () => settings.reducedMotion });
const {
  addBox,
  addBrickWall,
  buildRoomWalls,
  buildZoneRenderGroup,
  createFloorTiles,
  createGateStatic,
  createStatic,
  decorateRoom,
  roomCenter,
  shiftStaticObject,
  tileZone,
} = createWorldBuilder({
  scene,
  staticColliders,
  zoneRenderGroups,
  recordZoneLight: dungeonLights.record,
  recordFlameSite: (site) => {
    const { flame } = moodFor(moodKeyFor(site.zoneId));
    torchFx?.addSite({ ...site, color: flame });
    if (site.kind === 'torch') {
      cryptParticles?.addTorchEmbers(site.zoneId, site.x, site.y + site.sizeY * 0.85, site.z, flame);
      dungeonLights.record(site.zoneId, {
        x: site.x + site.inwardX * 0.9, z: site.z + site.inwardZ * 0.9, color: flame, intensity: 7,
      });
    }
  },
  getWaterMaterial: () => causticWater?.material ?? null,
  finishFloor: (material) => finishes.crypt.floor(material),
});

const villageFolk = createVillageFolk({
  colliders: townStaticColliders,
  state,
  hero: () => player,
  spawnPerson: (person) => spawnPerson(person, townScene),
  spawnActor: (animal) => spawnActor({ ...animal, sceneRoot: townScene }),
  move: moveActorWithinMap,
});
const townNpcs = villageFolk.people;

const updateMinimap = createMinimap({
  canvas: minimap,
  regionOf,
  townWorld: TOWN_WORLD,
  map: MAP,
  roomBranch: ROOM_BRANCH,
  state,
  townNpcs,
  enemies,
  companions: state.companions,
  lootDrops,
  visibleZoneIds,
  isDisguised: (enemy) => isDisguised(enemy),
  getTownDummy: () => townDummy,
  getPlayer: () => player,
});
dungeonScene.background = new THREE.Color('#090b14');
dungeonScene.fog = new THREE.FogExp2('#090b14', 0.018);
townScene.background = new THREE.Color(DUSK);
// The same kind of fog and number of lights as the crypt, so both scenes share
// their compiled materials.
townScene.fog = new THREE.FogExp2(DUSK, 0.0175);

// From the ground towards the light. The lights and the baked shadows agree.
const MOON_DIRECTION = new THREE.Vector3(-6, 9, 6.5);
const SUN_DIRECTION = new THREE.Vector3(-13, 10, 7.5);

const camera = new THREE.PerspectiveCamera(43, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(10.6, 11.5, 12.2);

function rendererPixelRatio() {
  const viewportPixels = Math.max(1, window.innerWidth * window.innerHeight);
  const pixelBudgetRatio = Math.sqrt(MAX_RENDER_PIXELS / viewportPixels);
  return Math.max(0.5, Math.min(window.devicePixelRatio, MAX_RENDER_PIXEL_RATIO, pixelBudgetRatio));
}

// A canvas that changes its size starts out empty, and some browsers show that as a black
// flash. So it keeps its size, and a slow computer draws into a corner of it that is
// stretched over the window.
function applySharpness() {
  const { width, height, stretchX, stretchY } = drawnCorner({
    width: window.innerWidth, height: window.innerHeight, pixelRatio: renderer.getPixelRatio(), scale: state.resolutionScale,
  });
  renderer.setViewport(0, 0, width, height);
  canvas.style.transform = state.resolutionScale === 1 ? '' : `scale(${stretchX}, ${stretchY})`;
}

let renderer;
let controls;
let gpuRendererName = '';
let softwareRenderer = false;
const loader = new GLTFLoader();

function initializeRenderer() {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(rendererPixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  try {
    const gl = renderer.getContext();
    const debugInfo = gl?.getExtension('WEBGL_debug_renderer_info');
    gpuRendererName = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl?.getParameter(gl.RENDERER) ?? '');
    softwareRenderer = detectSoftwareRenderer(gpuRendererName);
  } catch {
    gpuRendererName = '';
    softwareRenderer = false;
  }

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 7;
  controls.maxDistance = 32;
  controls.minPolarAngle = THREE.MathUtils.degToRad(32);
  controls.maxPolarAngle = THREE.MathUtils.degToRad(78);
  controls.target.set(0, 0.8, 0);
  controls.update();

  const ktx2Loader = new KTX2Loader().setTranscoderPath('/basis/');
  ktx2Loader.detectSupport(renderer);
  loader.setKTX2Loader(ktx2Loader);
  loader.setMeshoptDecoder(MeshoptDecoder);
}

function pauseRendering() {
  renderingPaused = true;
  controls.enabled = false;
  clearInputState();
  renderStatus.classList.remove('is-hidden');
}

function resumeRendering() {
  renderingPaused = false;
  restoreShade();
  controls.enabled = isRunActive() || !state.loaded;
  clock.getDelta();
  frameCadence.reset();
  renderStatus.classList.add('is-hidden');
  if (state.teleporting && trailTimeout === null) enterDungeon();
}

const clock = new THREE.Clock();
const tempVector = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const tempColor = new THREE.Color();
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const spellOrigin = new THREE.Vector3();
const movementDirection = new THREE.Vector3();
const cameraForward = new THREE.Vector3();
const cameraRight = new THREE.Vector3();
const worldUp = new THREE.Vector3(0, 1, 0);
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const groundClickHit = new THREE.Vector3();
const clickMoveTarget = new THREE.Vector3();
const hoverRootsScratch = [];
const dropLabel = createDropLabel({
  drops: lootDrops,
  items: ITEM_DEFS,
  camera,
  canSee: (drop) => !drop.collected && visibleZoneIds.has(drop.zoneId),
});
// Asking the window for its size makes the browser lay out the page first.
const viewport = { width: window.innerWidth, height: window.innerHeight };
const nameplates = createNameplates({ camera, viewport });
const heroWalker = createWalker((x, z) => isWalkable(x, z, DUNGEON_ACTOR_PADDING));

let player;
let toastTimeout;
const waitingToasts = [];
let trailTimeout = null;
let pointerPress = null;
let selectedTarget = null;
// Whether the player clicked the target. Otherwise each ability may pick another.
let targetClicked = false;
// An ability that was pressed too far away or too early: { slot, target }. The
// hero walks up to the target and uses it as soon as possible.
let approach = null;
// The key that keeps attacking while it is held.
let heldAttackKey = null;
let townDummy = null;
let clickMoveActive = false;
// The chest that was clicked, while the hero walks up to it.
let chestAhead = null;
let lastHoverCheckMs = 0;
let moodLighting = null;
let blobShadows = null;
let townWorldGroup = null;
let townScenery = null;
let spellFx = null;
let spellShow = null;
let wardDome = null;
let spellTextures = null;
let noiseTexture = null;
// Baked shadows, materials, and surroundings, by region.
const shades = {};
const finishes = {};
const sceneries = {};
// What lies outside the village is built behind the loading card, before anyone can take
// a step. One journey at a time: the shore waits for the crypt to be over.
let building = null;
let isBuildingHurried = false;
const isJourneyReady = () => building?.isReady === true;
let seaMaterial = null;
let townShade = null;
let townFinish = null;
let torchFx = null;
let frostCages = null;
let causticWater = null;
let cryptParticles = null;
let floorSigils = null;
let landmarks = null;
let foeShow = null;
let gateFx = null;
let telegraphPool = null;
let bladeTrail = null;
let ghostPack = null;
let berserkerProps = null;
let knightProps = null;
let mageProps = null;
let huntProps = null;
let seaProps = null;
let ultimateProps = null;
let ultimateShow = null;
let combatShow = null;
let projectilePool = null;
let hitFlash = null;
let hostileReticle = null;
let dialogueTimeout;

const storyPicture = createStoryPicture({ image: loadingArt, input: window });

function setLoading(progress, label) {
  setShare(loadingFill, progress);
  setText(loadingLabel, label);
}

function setToast(message, duration = 2200) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    toast.classList.remove('is-visible');
    const [next] = waitingToasts.splice(0, 1);
    if (next) setToast(...next);
  }, duration);
}

// For news that can wait: it follows whatever is being shown. Newer news about the
// same thing takes the place of what still waits.
function queueToast(message, duration, about = 'points') {
  if (!toast.classList.contains('is-visible')) {
    setToast(message, duration);
    return;
  }
  const waiting = waitingToasts.findIndex((entry) => entry[2] === about);
  waitingToasts.splice(waiting < 0 ? waitingToasts.length : waiting, 1, [message, duration, about]);
}

function addCameraFeedback(shake = 0.08, fovKick = 0.8) {
  if (settings.reducedMotion) return;
  state.cameraShake = Math.max(state.cameraShake, shake);
  state.cameraFovKick = Math.max(state.cameraFovKick, fovKick);
}

function updateGpuStatusLine() {
  if (!gpuStatusLine) return;
  const gpuLabel = gpuRendererName
    ? `${softwareRenderer ? 'Software WebGL' : 'GPU'}: ${gpuRendererName}`
    : 'WebGL 2 active';
  gpuStatusLine.textContent = `${gpuLabel} · Scale ${Math.round(state.resolutionScale * 100)}%`;
}

function syncGpuNotice() {
  if (!gpuNotice) return;
  const show = state.loaded && softwareRenderer && !E2E_ENABLED && !gpuNoticeDismissed && settings.fpsCap !== '30';
  gpuNotice.classList.toggle('is-hidden', !show);
}

function syncDifficultyUi() {
  if (!difficultyButton) return;
  const heroic = state.difficulty === 'heroic';
  const locked = isRunUnderWay(state);
  difficultyButton.textContent = heroic
    ? (locked ? 'Heroic (Locked)' : 'Heroic Crypt')
    : (locked ? 'Standard (Locked)' : 'Standard');
  difficultyButton.setAttribute('aria-pressed', String(heroic));
  difficultyButton.classList.toggle('is-heroic', heroic);
  difficultyButton.disabled = locked;
}

// Enemies grow with the hero, but only when the hero comes into a room, and never in
// the middle of a fight.
function growFoes() {
  const choice = { difficulty: state.difficulty, foeLevel: heroProgress().level };
  // The dead as well, because some of them can be called again.
  for (const enemy of enemies) setStrength(enemy, enemy, foeStrength(WORLD_DATA, enemy, choice));
}

function setDifficulty(difficultyId) {
  if (state.finished || state.failed) return { ok: false, reason: 'Run already ended.' };
  if (isRunUnderWay(state)) {
    setToast('Difficulty can only be changed before you enter the crypt.', 1800);
    return { ok: false, reason: 'Difficulty is locked inside the crypt.' };
  }
  if (!Object.hasOwn(WORLD_DATA.difficulties ?? {}, difficultyId)) {
    return { ok: false, reason: `Unknown difficulty "${difficultyId}".` };
  }
  state.difficulty = difficultyId;
  growFoes();
  syncDifficultyUi();
  heroScreen?.refresh();
  const def = WORLD_DATA.difficulties[difficultyId];
  setToast(difficultyId === 'heroic'
    ? `Heroic Crypt enabled (${def.description})`
    : 'Standard difficulty restored.', 2200);
  diagnostics?.publish(true);
  return { ok: true, difficulty: difficultyId };
}

function toggleDifficulty() {
  return setDifficulty(state.difficulty === 'heroic' ? 'standard' : 'heroic');
}

// --- Hero ----------------------------------------------------------------

// How far the hero has come in this run. Before the crypt it has not started yet.
function heroProgress() {
  return isRunUnderWay(state)
    ? progressOf(behind.foes.length > 0 ? [...behind.foes, ...enemies] : enemies, WORLD_DATA, state.difficulty)
    : progressFrom(HEROES, 0);
}

const pointsLeft = () => pointsLeftFor(kit.hero, state.learned, heroProgress().points);
// Which of the three ultimates could be unlocked right now.
// The giant that a growing egg leads to, or null.
const giantToCome = () => (isRunUnderWay(state) ? giantAhead(kit.hero, { ...state, level: heroProgress().level }) : null);
const ultimatesOpen = () => (isRunUnderWay(state) ? openUltimates(kit.hero, { ...state, level: heroProgress().level }) : []);
const skillsLearned = () => new Set(state.learned.map((entry) => findSkill(kit.hero, entry)?.id ?? entry)).size;

// What key R shows when it is time for an ultimate, and there is none yet.
const NO_ULTIMATE_YET = Object.freeze({
  name: 'Your ultimate', short: 'Ultimate', icon: 'chooseOne', color: '#ffe08a', description: 'A branch with enough points in it unlocks its ultimate.',
});
// What there is to unlock, and whether it may happen by itself: not while a few
// points that nobody has spent yet could still open another one.
let openNow = [];
let unlocksItself = false;
// How long the room has been quiet since then.
let quietSeconds = 0;
let rehearsalWaits = false;

function showAbility(slot, { name, short, icon, color, description }) {
  slot.style.setProperty('--ability-color', color);
  slot.querySelector('.ability-icon').innerHTML = ABILITY_ICONS[icon];
  slot.querySelector('small').textContent = short ?? name;
  slot.title = `${name}: ${description}`;
}

function syncHeroPresentation() {
  const progress = heroProgress();
  const open = ultimatesOpen();
  if (open.length !== openNow.length) quietSeconds = 0;
  openNow = open;
  unlocksItself = open.length > 0 && !couldOpenAnother(kit.hero, { learned: state.learned, points: progress.points });
  const isDue = isRunUnderWay(state) && progress.level >= ULTIMATE_LEVEL;
  const giant = giantToCome();
  const hasHatched = state.hatchedAt !== null;
  for (const slot of abilitySlots) {
    const ability = kit.abilities[slot.dataset.ability] ?? (isDue && slot.dataset.ability === 'ultimate' ? NO_ULTIMATE_YET : null);
    // The bar grows as the hero learns new skills.
    slot.classList.toggle('is-hidden', !ability);
    if (!ability) continue;
    showAbility(slot, ability);
    if (slot.dataset.ability === 'attack') buildChain(slot);
    if (ability === NO_ULTIMATE_YET) {
      slotParts.get(slot).state.textContent = open.length > 0 ? 'UNLOCK' : giant ? hasHatched ? 'NEXT LEVEL' : 'EGG FIRST' : `${leastForUltimate(kit.hero)} POINTS`;
      slot.classList.toggle('is-charged', open.length > 0);
    }
    const skill = kit.hero.tree.flatMap(({ skills }) => skills).find((entry) => newSlotOf(entry) === slot.dataset.ability);
    if (skill) slot.dataset.level = skillLevel(state.learned, skill.id);
    else delete slot.dataset.level;
  }
  syncFormSlots();
  // One point may be left over that is not enough for anything.
  const left = canLearnMore(kit.hero, { learned: state.learned, points: progress.points }) ? pointsLeft() : 0;
  heroButtonLabel.textContent = kit.hero.name;
  heroBadge.classList.toggle('is-hidden', left === 0);
  heroBadge.textContent = left;
  canLearnNow = left > 0;
  updateLesson();
  heroButton.setAttribute('aria-label', left > 0
    ? `Spend ${left} skill ${left === 1 ? 'point' : 'points'}. Press K.`
    : `${isRunUnderWay(state) ? 'Hero details' : 'Choose a hero'} (${kit.hero.name}). Press K.`);
  syncDifficultyUi();
}

// The keys for the animals a hero can turn into. The one they are now leads back to two feet.
function syncFormSlots() {
  const forms = combat.formsNow();
  formSlots.forEach((slot, index) => {
    const form = forms[index];
    slot.classList.toggle('is-hidden', !form);
    if (!form) return;
    const isNow = kit.form?.body === form.body;
    const { name } = kit.hero.forms[form.body];
    slot.dataset.form = form.body;
    const { key } = form;
    slot.dataset.key = key;
    slot.querySelector('kbd').textContent = key;
    showAbility(slot, {
      name: isNow ? kit.hero.name : name, icon: isNow ? 'human' : form.body, color: kit.hero.color, description: isNow ? 'Back to two feet.' : `Turn into the ${name.toLowerCase()}.`,
    });
    setLabel(slot, `${isNow ? 'Back to two feet' : `Turn into the ${name.toLowerCase()}`}. Press ${key}.`);
  });
}

// Every hero's actor is built at startup and kept, so changing hero in town only
// swaps which one is in the scene.
function buildHeroActors() {
  for (const [heroId, hero] of Object.entries(HEROES.roster)) {
    const actor = spawnActor({
      ...hero, ...WORLD_DATA.player, type: 'player', name: hero.name, sceneRoot: townScene,
    });
    actor.root.removeFromParent();
    heroActors.set(heroId, actor);
  }
}

// The animals they can turn into, as soon as their models are there.
function buildHeroShapes() {
  for (const [heroId, { forms = {} }] of Object.entries(HEROES.roster)) {
    for (const [name, body] of Object.entries(forms)) heroActors.get(heroId).addShape(name, body);
  }
}

// The body on the screen follows the rules, whatever changed it: a key, an ultimate, or
// the end of a fight. So do the keys that go with it.
let barBody = null;
function syncBody({ atOnce = false } = {}) {
  const own = kit.form?.body ?? null;
  if (own !== barBody) {
    barBody = own;
    syncHeroPresentation();
  }
  if ((player.shape?.name ?? null) === own) return;
  endHop();
  stopWhirl();
  // The flash of a hit belongs to the coat it began on.
  hitFlash?.clear();
  if (!player.takeShape(own)) return;
  if (atOnce) return;
  spellShow.changedShape(player.root.position, player.height * 0.7);
  playSfx('change-shape');
}

function showHeroActor() {
  const actor = heroActors.get(kit.heroId);
  if (player && player !== actor) {
    actor.root.position.copy(player.root.position);
    actor.root.rotation.copy(player.root.rotation);
    player.root.removeFromParent();
  }
  player = actor;
  (state.mode === 'town' ? townScene : scene).add(player.root);
  player.setWeaponColor(weaponColor());
  player.setWeaponSheathed(true);
  player.play(['idle'], { force: true });
}

// Applies a hero and their skills to the running game.
function applyHeroChoice(choice) {
  Object.assign(state, normalizeHeroChoice(HEROES, choice), { hatchedAt: choice.hatchedAt ?? null });
  kit = resolveKit(HEROES, state);
  state.playerMaxHp = kit.maxHp;
  state.playerHp = Math.min(state.playerHp, state.playerMaxHp);
  showHeroActor();
  syncHeroPresentation();
}

// Brings the hero to the level that their run is worth, with this much vitality.
function growToLevel(playerHp = state.playerHp) {
  state.level = heroProgress().level;
  kit = resolveKit(HEROES, state);
  state.playerMaxHp = kit.maxHp;
  state.playerHp = Math.min(playerHp, state.playerMaxHp);
}

function rememberHero() {
  heroPrefs.heroId = state.heroId;
  if (state.learned.length > 0) heroPrefs.learned[state.heroId] = [...state.learned];
  writeHeroPrefs(saveStorage, heroPrefs);
}

function setHero(heroId) {
  if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
  if (isRunUnderWay(state) || state.teleporting) return { ok: false, reason: 'locked-in-dungeon' };
  if (!Object.hasOwn(HEROES.roster, heroId)) return { ok: false, reason: 'unknown-hero' };
  const changed = heroId !== state.heroId;
  // Before the heroes swap, because some of it belongs to the one leaving.
  stopHeroAction();
  spellFx.clear();
  clearStatuses(townDummy);
  applyHeroChoice({ heroId });
  state.playerHp = state.playerMaxHp;
  combat.clearEffects();
  combat.resetCompanions();
  practiceMeter.reset();
  rememberHero();
  updateHealthUi();
  updateActionUi();
  if (changed) {
    playSfx('hero-chosen');
    setToast(`${kit.hero.name} chosen. ${kit.hero.tagline}`, 2600);
  }
  diagnostics?.publish(true);
  return { ok: true, heroId };
}

// How much of state.learned was there when the hero screen opened. Whatever came
// after that can still be taken back, and in the village everything can.
let settled = 0;
const undecided = () => (canThinkAgain(state) ? state.learned : state.learned.slice(settled));

function changeSkills(learned) {
  state.learned = learned;
  state.hatchedAt = hatchLevel(kit.hero, learned, { ...heroProgress(), hatchedAt: state.hatchedAt });
  kit = resolveKit(HEROES, state);
  // A wind-up ends with the skill it belongs to.
  if (player.pendingAction && !kit.abilities[player.pendingAction]) stopHeroAction();
  combat.kitChanged();
  syncHeroPresentation();
  saveCheckpoint();
  updateHealthUi();
  updateProgressUi();
  updateActionUi();
  diagnostics?.publish(true);
}

// `entry` is a skill, or one of its versions. See skill-tree.js. An egg can take many
// points at once.
function learnSkill(entry, count = 1) {
  if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
  const { points } = heroProgress();
  const reason = learnBlock(kit.hero, { learned: state.learned, points }, entry);
  if (reason) return { ok: false, reason };
  const form = formOf(kit.hero, entry);
  const most = form?.egg ? Math.min(pointsLeft(), form.cost - skillLevel(state.learned, entry)) : 1;
  changeSkills([...state.learned, ...Array(Math.max(1, Math.min(count, most))).fill(entry)]);
  const isMine = form && hasForm(state.learned, form);
  if (form?.egg) {
    playSfx(isMine ? 'egg-hatches' : 'egg-cracks');
    if (isMine) spellShow.hatched(player.root.position);
  } else {
    playSfx('earned');
    spellShow.earned(player.root.position, kit.hero.color);
  }
  if (isMine) queueToast(`${form.egg ? 'The egg hatches! ' : ''}You can become a ${kit.hero.forms[entry].name} now: press ${form.key}.`, form.egg ? 5200 : 4200);
  return { ok: true, skillId: entry, level: skillLevel(state.learned, form ? entry : findSkill(kit.hero, entry).id) };
}

// The one ultimate of this run. It is ready at once, and goes off for show as soon
// as nobody is in the way.
function unlockUltimate(ultimateId) {
  if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
  const reason = ultimateBlock(kit.hero, { ...state, level: heroProgress().level }, ultimateId);
  if (reason) return { ok: false, reason };
  state.ultimateId = ultimateId;
  combat.fillCharge();
  changeSkills(state.learned);
  playSfx('ultimate-ready');
  rehearsalWaits = true;
  return { ok: true, ultimateId };
}

// With only one to have it unlocks by itself, unless that costs the hero a giant. The
// screen says so, or asks for a click.
function showUnlock() {
  if (openNow.length === 1 && !giantToCome()) unlockUltimate(openNow[0]);
  setHeroScreenOpen(true, { unlocks: true });
}

const QUIET_SECONDS = 1.4;
// What it was last shown for: a giant may come later than the others.
let unlockShown = '';
// Waits for the room to be quiet with what comes after a fight.
function celebrate(delta) {
  if (!rehearsalWaits && (!unlocksItself || unlockShown === openNow.join())) return;
  const isQuiet = state.mode === 'dungeon' && !state.teleporting && livingEnemiesInRoom(state.currentRoomId).length === 0;
  quietSeconds = isQuiet ? quietSeconds + delta : 0;
  if (quietSeconds < (rehearsalWaits ? 0.3 : QUIET_SECONDS)) return;
  if (!rehearsalWaits) {
    unlockShown = openNow.join();
    showUnlock();
    return;
  }
  rehearsalWaits = false;
  // Toward the middle of the room, where there is most to see.
  const { minX, maxX, minZ, maxZ } = ZONE_BY_ID.get(state.currentRoomId);
  const { x, z } = player.root.position;
  const [toX, toZ] = [(minX + maxX) / 2 - x, (minZ + maxZ) / 2 - z];
  const turn = Math.hypot(toX, toZ) > 2 ? Math.atan2(toX, toZ) : player.root.rotation.y;
  const { clip, clipSpeed } = kit.abilities.ultimate;
  player.root.rotation.y = turn;
  player.play([clip], { once: true, force: true, speed: clipSpeed ?? 1 });
  combat.rehearse(turn);
  setToast(`${kit.abilities.ultimate.name} is yours, and its bar is full. Press ${SLOT_KEYS.ultimate} in a fight.`, 4600);
}

// One level at a time.
function takeBackSkill(skillId) {
  if (skillLevel(state.learned, skillId) === 0) return { ok: false, reason: 'not-learned' };
  if (skillLevel(undecided(), skillId) === 0) return { ok: false, reason: 'settled' };
  changeSkills(withoutSkill(kit.hero, state.learned, skillId));
  playSfx('drop');
  return { ok: true, skillId };
}

function getHeroState() {
  return {
    id: state.heroId,
    learned: [...state.learned],
    ultimateId: state.ultimateId,
    hatchedAt: state.hatchedAt,
    signatureUnlocked: state.signatureUnlocked,
    ...heroProgress(),
    pointsLeft: pointsLeft(),
    screenOpen: state.heroScreenOpen,
    effects: { ...state.combat },
  };
}

function setHeroScreenOpen(open, { unlocks = false } = {}) {
  if (open === state.heroScreenOpen || !runInProgress()) return;
  if (open && isAwaitingJourney) return;
  // Set before the other screen closes, or closing it would let the game run on.
  state.heroScreenOpen = open;
  if (open) setGearScreenOpen(false);
  if (open && state.paused) setPaused(false);
  settled = state.learned.length;
  if (open) {
    // Whatever it said about points is on this screen as well.
    toast.classList.remove('is-visible');
    waitingToasts.length = 0;
    heroScreen ??= createHeroScreen({
      root: heroScreenRoot,
      heroes: HEROES,
      getContext: () => ({
        kit,
        choice: { heroId: state.heroId },
        canChooseHero: !isRunUnderWay(state) && !state.teleporting,
        inTown: state.mode === 'town',
        signatureUnlocked: state.signatureUnlocked,
        progress: heroProgress(),
        pointsLeft: pointsLeft(),
        undecided: undecided(),
        hatchedAt: state.hatchedAt,
        canThinkAgain: canThinkAgain(state) && state.learned.length > 0,
        // What the player learned with this hero the last time.
        lastRun: heroPrefs.learned,
        difficulty: state.difficulty,
      }),
      onChooseHero: setHero,
      onLearn: learnSkill,
      onTakeBack: takeBackSkill,
      onUnlock: unlockUltimate,
      onToggleDifficulty: toggleDifficulty,
      onClose: () => setHeroScreenOpen(false),
    });
  }
  coverGame(heroScreenRoot, open);
  // Nothing on a hidden screen can have the focus.
  if (open) heroScreen.refresh({ focus: true, unlocks });
  diagnostics?.publish(true);
}

function applySettingsEffects() {
  syncDifficultyUi();
  if (fpsCapButton) fpsCapButton.textContent = fpsCapLabel(settings.fpsCap);
  if (reducedMotionButton) {
    reducedMotionButton.textContent = settings.reducedMotion ? 'On' : 'Off';
    reducedMotionButton.setAttribute('aria-pressed', String(settings.reducedMotion));
  }
  if (autoLootButton) {
    autoLootButton.textContent = settings.autoLoot ? 'On' : 'Off';
    autoLootButton.setAttribute('aria-pressed', String(settings.autoLoot));
  }
  document.body.classList.toggle('is-calm', settings.reducedMotion);
  cryptParticles?.setVisible(!settings.reducedMotion);
  spellShow?.setDensity(settings.reducedMotion ? 0.35 : 1);
  if (settings.reducedMotion) {
    state.cameraShake = 0;
    state.cameraFovKick = 0;
    dungeonLights.apply();
    ghostPack?.clear();
    if (player) stopWhirl();
  }
  updateGpuStatusLine();
  syncGpuNotice();
}

function updateSetting(patch, toastMessage = null) {
  const prevFpsCap = settings.fpsCap;
  settings = { ...settings, ...patch };
  writeSettings(saveStorage, settings);
  if (settings.fpsCap !== prevFpsCap) {
    frameCadence.reset();
    frameSampler.reset();
  }
  applySettingsEffects();
  if (toastMessage) setToast(toastMessage, 1400);
}

function setPauseTab(tabName) {
  for (const tab of pauseTabs) {
    const active = tab.dataset.pauseTab === tabName;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  for (const panel of pausePanels) {
    panel.classList.toggle('is-hidden', panel.dataset.pausePanel !== tabName);
  }
}

function flashRoom(position, color, strength) {
  if (state.mode === 'dungeon') dungeonLights.flash(position, color, strength);
}

function cancelApproach() {
  approach = null;
  heroWalker.reset();
}

function clearClickMove() {
  clickMoveActive = false;
  chestAhead = null;
  clickMarkers.hide();
}

function applyAdaptiveResolutionScale(nextScale) {
  const clamped = THREE.MathUtils.clamp(nextScale, MIN_RESOLUTION_SCALE, 1);
  if (Math.abs(clamped - state.resolutionScale) < 0.001) return;
  state.resolutionScale = clamped;
  applySharpness();
  state.resolutionCooldown = RESOLUTION_CHANGE_COOLDOWN;
  updateGpuStatusLine();
}

function updateAdaptiveQuality(frameDelta) {
  // Frames that also build the next journey say little about this computer.
  if (!isRunActive() || document.hidden || frameDelta <= 0 || (building && !building.isReady)) {
    frameSampler.reset();
    return;
  }
  state.resolutionCooldown = Math.max(0, state.resolutionCooldown - frameDelta);
  const averageFrameMs = frameSampler.add(frameDelta);
  if (averageFrameMs === null) return;

  // Each place is judged on its own, because the village draws much more.
  const place = state.mode === 'town' ? 'town' : regionOf(state.currentRoomId);
  if (sceneryWatches[place].sample({ averageFrameMs, currentScale: state.resolutionScale, fpsCap: settings.fpsCap })) {
    (place === 'town' ? townScenery : sceneries[place]).lighten();
  }
  const decision = computeAdaptiveResolution({
    averageFrameMs,
    currentScale: state.resolutionScale,
    fastSamples: state.fastFrameSamples,
    cooldown: state.resolutionCooldown,
    fpsCap: settings.fpsCap,
  });
  state.fastFrameSamples = decision.fastSamples;
  if (decision.changed) applyAdaptiveResolutionScale(decision.nextScale);
}

const finishFor = (zoneId) => finishes[regionOf(zoneId)];

function* buildCryptRooms() {
  const cryptFinish = finishes.crypt;
  // Dark mortar under the tiles of every room.
  const mortar = cryptFinish.plain(0x252839);

  const corridorMaterial = cryptFinish.plain(0x34374a);

  for (const room of zonesIn('crypt', MAP.rooms)) {
    buildZoneRenderGroup(room, () => {
      const floorPlacements = [];
      tileZone(room, floorPlacements);
      createFloorTiles(floorPlacements);
      const bed = new THREE.Mesh(new THREE.PlaneGeometry(room.maxX - room.minX + 0.4, room.maxZ - room.minZ + 0.4).rotateX(-Math.PI / 2), mortar);
      bed.position.set((room.minX + room.maxX) / 2, -0.06, (room.minZ + room.maxZ) / 2);
      zoneRenderGroups.get(room.id).add(bed);
      buildRoomWalls(room);
      decorateRoom(room);
    });
    yield;
    yield* mergeInSteps(zoneRenderGroups.get(room.id), cryptFinish.like, { cell: 17 });
  }
  for (const corridor of zonesIn('crypt', MAP.corridors)) {
    buildZoneRenderGroup(corridor, () => {
      addBox({
        x: (corridor.minX + corridor.maxX) / 2,
        y: -0.055,
        z: (corridor.minZ + corridor.maxZ) / 2,
        width: corridor.maxX - corridor.minX + 0.4,
        height: 0.1,
        depth: corridor.maxZ - corridor.minZ + 0.4,
        material: corridorMaterial,
      });
      const floorPlacements = [];
      tileZone(corridor, floorPlacements);
      createFloorTiles(floorPlacements);
    });
    yield;
  }
}

// Clearings and coves hold only what stands in them. All around is one piece.
function* buildOpenRooms(region, surface) {
  for (const zone of zonesIn(region, MAP.zones)) {
    buildZoneRenderGroup(zone, () => { if (ROOM_IDS.has(zone.id)) decorateRoom(zone); });
    yield;
  }
  for (const { id } of zonesIn(region, MAP.rooms)) yield* mergeInSteps(zoneRenderGroups.get(id), surface);
}

function spawnActor({
  assetKey, type, name, role, x, z, height, maxHp, speed, profileKey, roomId, weapons, sceneRoot = scene,
}) {
  return new Actor({
    assetKey,
    type,
    name,
    role,
    position: new THREE.Vector3(x, 0, z),
    height,
    maxHp,
    speed,
    profileKey,
    roomId,
    weapons,
    sceneRoot,
  });
}

function buildChests(journey) {
  state.chests = WORLD_DATA.chests.filter(({ roomId }) => journeyOf(ROOM_BRANCH, roomId) === journey).map((chest) => {
    const [x, z] = chest.position;
    return {
      ...chest,
      x,
      z,
      position: new THREE.Vector3(x, 0, z),
      root: chest.id === 'crown-rest' ? sceneries.ravenrest.grave : applyFinish(createStatic('chest', {
        x,
        z,
        width: 1.35,
        height: 1.05,
        parent: zoneRenderGroups.get(chest.roomId),
        colliderWidth: 1.25,
        colliderDepth: 0.9,
      }), finishFor(chest.roomId)),
      opened: false,
      rewardRoot: null,
      lid: null,
    };
  });
}

const gateFrames = createGates({
  roomsOf: ({ id }) => ZONE_NEIGHBORS.get(id).filter((neighbor) => ROOM_IDS.has(neighbor)).map((roomId) => ZONE_BY_ID.get(roomId)),
  zoneRenderGroups,
  shiftStaticObject,
  addBrickWall,
  createGateStatic,
  sceneryOf: (zoneId) => sceneries[regionOf(zoneId)],
  attachBarrier: (root, size) => gateFx.attachBarrier(root, size),
});

function* buildGates(journey) {
  const gates = [];
  for (const corridor of MAP.corridors.filter(isOnJourney(journey))) {
    gates.push(gateFrames.build(corridor));
    yield;
  }
  state.gates = gates;
}

const foesOn = (journey) => planRun(WORLD_DATA, state.seed).filter(({ roomId }) => journeyOf(ROOM_BRANCH, roomId) === journey);

function* buildFoes(journey) {
  for (const spawn of foesOn(journey)) {
    enemies.push(buildFoe(spawn));
    yield;
  }
}

function buildFoe(spawn) {
  const profile = ENEMY_PROFILES[spawn.profileKey];
  const [x, z] = spawn.position;
  const foe = spawnActor({ ...spawn, type: 'enemy', x, z });
  Object.assign(foe, createFoeState(spawn, profile), {
    id: spawn.id, baseMaxHp: spawn.maxHp, baseShield: profile.shield ?? 0,
  });
  dressFoe(foe, profile);
  const { classList } = foe.nameplate.element;
  classList.toggle('is-champion', foe.champion);
  classList.toggle('is-boss', foe.boss);
  foe.root.visible = false;
  return foe;
}

function spawnPerson({ position: [x, z], tint, ...person }, sceneRoot) {
  const actor = spawnActor({ ...person, type: 'npc', x, z, sceneRoot });
  if (tint) dye(actor, new THREE.Color(tint));
  return actor;
}

// Warm lanterns against a low sun. One light per lamp, and one over the gate.
function buildTownLighting(lamps) {
  townScene.add(new THREE.HemisphereLight(0xffdcc0, 0x5c4a66, 1.75));
  const sun = new THREE.DirectionalLight(0xffb877, 3.1);
  sun.position.copy(SUN_DIRECTION);
  townScene.add(sun, sun.target);
  const spots = [...lamps, new THREE.Vector3(0, 3, 15.4)];
  for (let index = 0; index < DUNGEON_LIGHT_POOL_SIZE; index += 1) {
    const light = new THREE.PointLight(0xffa04a, spots[index] ? 9 : 0, 9, 1.8);
    if (spots[index]) light.position.copy(spots[index]);
    townScene.add(light);
  }
}

function buildTown() {
  townWorldGroup = new THREE.Group();
  townWorldGroup.name = 'scene:town-ravenrest';
  townScene.add(townWorldGroup);

  const townStatic = { parent: townWorldGroup, colliders: townStaticColliders };
  const lamps = [];
  for (const placement of WORLD_DATA.town.placements) {
    const { id, assetKey, position, ...options } = placement;
    const [x, z] = position;
    const root = createStatic(assetKey, { ...options, x, z, ...townStatic });
    if (id === 'town-target') townDummy = createPracticeTarget(root);
    if (assetKey === 'postLantern') {
      // The lantern hangs from an arm in front of the post.
      const reach = options.height * 0.27;
      lamps.push(new THREE.Vector3(
        x + Math.sin(options.rotationY) * reach, options.height * 0.64, z + Math.cos(options.rotationY) * reach,
      ));
    }
  }
  // Seen past the fences, out of reach.
  createStatic('crypt', { x: -25, z: 2.4, height: 5.6, rotationY: Math.PI / 2, parent: townWorldGroup });
  const windmill = createStatic('townWindmill', { x: -27, z: -13, height: 10, rotationY: 0.9, parent: townWorldGroup });
  const sails = windmill.getObjectByName('building_windmill_top_fan_red');
  createStatic('townChurch', { x: -9.5, z: -22.5, height: 8.5, rotationY: 0.3, parent: townWorldGroup });
  for (const { assetKey, ...spot } of forestSpots(TOWN_WORLD)) createStatic(assetKey, { ...spot, parent: townWorldGroup });
  applyFinish(sails, townFinish);
  mergeStatics(townWorldGroup, townFinish.like, { keep: new Set([townDummy.root, sails]), cell: 13 });

  townScenery = createTownScenery({
    group: townWorldGroup,
    lamps,
    sails,
    blockers: townStaticColliders,
    shade: townShade,
    noise: noiseTexture,
    smokes: [new THREE.Vector3(10.9, 3.9, 3), new THREE.Vector3(1.4, 4.9, -9.3), new THREE.Vector3(-10.9, 4.2, -7.8)],
  });
  villageFolk.settle(WORLD_DATA.town.npcs);
  buildTownLighting(lamps);
}

function isWardenPhaseTwo() {
  return enemies.some((enemy) => ['warden', 'risenWarden'].includes(enemy.profileKey) && !enemy.dead && enemy.phase >= 1);
}

const moodKeyFor = (roomId) => WORLD_DATA.roomById.get(roomId)?.mood ?? ROOM_BRANCH[roomId] ?? 'hub';

function syncRimMood() {
  if (state.mode === 'town') {
    setCharacterRimMood('town');
    return;
  }
  let mood = moodKeyFor(state.currentRoomId);
  if (['wardenKeep', 'ravenSquare'].includes(state.currentRoomId) && isWardenPhaseTwo()) mood = 'wardenPhaseTwo';
  // The night is over as soon as the crown is back.
  if (isOpened('crown-rest')) mood = 'dawn';
  setCharacterRimMood(mood);
  moodLighting.set(mood);
}

// Everything that stands still gets the cheap matte finish and the baked shade.
function buildFinishes() {
  const margin = 4;
  // Without a graphics chip, the full number of passes would add two seconds.
  const detail = softwareRenderer ? 0.4 : 1;
  const around = ({ minX, maxX, minZ, maxZ }) => ({
    minX: minX - margin, maxX: maxX + margin, minZ: minZ - margin, maxZ: maxZ + margin,
  });
  const sizes = { crypt: [2048, 1792], forest: [1536, 1536], shore: [2560, 1600], ravenrest: [1408, 1792] };
  for (const [region, [width, height]] of Object.entries(sizes)) {
    shades[region] = createBakedShade({
      ...around(REGIONS[region]), width, height, toLight: MOON_DIRECTION, ground: region === 'crypt' ? 0.12 : 0.05, detail,
    });
    finishes[region] = createStoneFinish(shades[region], { noise: noiseTexture, vein: region === 'crypt' ? moodLighting.vein : undefined });
  }
  townShade = createBakedShade({
    ...TOWN_GROUND, width: 1536, height: 1536, toLight: SUN_DIRECTION, detail,
  });
  townFinish = createStoneFinish(townShade, { noise: noiseTexture });
}

function restoreShade() {
  for (const shade of [...Object.values(shades), townShade]) shade?.restore(renderer);
  if (building?.isReady) releaseShadeShaders();
}

// For what stands apart from the merged props: gates, chests, and sails.
function applyFinish(root, finish) {
  root.traverse((part) => {
    const { material } = part;
    if (!part.isMesh || !material.isMeshStandardMaterial || material.transparent) return;
    part.material = material.map ? finish.like(material) : finish.plain(material.color.getHex());
  });
  return root;
}

const tales = createTales({
  spawnPerson: (person) => spawnPerson(person, dungeonScene),
  groupOf: (roomId) => zoneRenderGroups.get(roomId),
  finishFor,
  livingIn: (roomId) => livingIn(roomId),
  currentRoomId: () => state.currentRoomId,
  hero: () => player,
  glint: (spot) => spellShow.glinted(spot),
  say({ name, kind, gift, told }, line) {
    showDialogue(name, line, 3000 + line.length * 55, [], { note: kind === 'note' });
    if (kind === 'note') playSfx('pickup');
    if (!gift || told > 0) return;
    playSfx('earned');
    spellShow.earned(player.root.position, 0xffd080);
    spawnCombatText(player.root.position, gift.name.toUpperCase(), '#f2cf7c', 2.6);
    setToast(gift.text, 5200);
    updateQuestUi();
  },
});

// Ravenrest, the heroes, and everything they can show in front of the practice
// target. Enough to start playing.
function buildVillage() {
  moodLighting = createMoodLighting(dungeonScene, MOON_DIRECTION);
  buildFinishes();
  torchFx = createTorchFx(dungeonScene);
  causticWater = createCausticWaterMaterial();
  seaMaterial = createSeaMaterial(noiseTexture);
  gateFx = createGateFxController();
  telegraphPool = createTelegraphPool(dungeonScene, spellTextures.sigils);
  spellFx = createSpellFx(spellTextures);
  spellShow = createSpellShow(spellFx, { flash: flashRoom });
  foeShow = createFoeShow({
    marks: telegraphPool,
    show: spellShow,
    text: spawnCombatText,
    toast: setToast,
    playSfx,
    shake: addCameraFeedback,
    hero: () => player,
    isReducedMotion: () => settings.reducedMotion,
    recordDodge: (source, attack) => runTracker.recordDodge({ t: runTracker.getDuration(state.elapsed), source, attack }),
    onPhase: syncRimMood,
  });
  wardDome = createWardDome();
  bladeTrail = createBladeTrail();
  ghostPack = createGhostPack(noiseTexture);
  projectilePool = createProjectilePool(combatFxRoot);
  frostCages = createFrostCages({ parent: combatFxRoot, noise: noiseTexture });
  knightProps = createKnightProps({ parent: combatFxRoot, noise: noiseTexture });
  mageProps = createMageProps({ parent: combatFxRoot, noise: noiseTexture });
  huntProps = createHuntProps({ parent: combatFxRoot, noise: noiseTexture });
  seaProps = createSeaProps({ parent: combatFxRoot, noise: noiseTexture });
  berserkerProps = createBerserkerProps({
    parent: combatFxRoot, axeModel: assets.get('axe').scene.clone(true), finish: (material) => finishes.crypt.glowing(material, 0x3d3026),
  });
  ultimateProps = createUltimateProps(noiseTexture);
  ultimateShow = createUltimateShow({
    fx: spellFx, props: ultimateProps, wolves: ghostPack, sea: seaProps, show: spellShow,
    flash: flashRoom, shake: addCameraFeedback, playSfx, isReducedMotion: () => settings.reducedMotion,
  });
  combatShow = createCombatShow({
    show: spellShow,
    arms: berserkerProps,
    light: { ...knightProps, isGiant: () => state.combat.giant > 0 },
    magic: mageProps,
    hunt: huntProps,
    sea: seaProps,
    text: spawnCombatText,
    playSfx,
    shake: addCameraFeedback,
    spin: spinHero,
    hero: () => player,
    grown: () => state.companions.filter((companion) => isActive(companion) && combat.isAlpha(companion)),
    spotOf: positionOf,
  });
  combatFxRoot.add(spellFx.group, wardDome.mesh, bladeTrail.mesh, ghostPack.group, ultimateProps.group);
  dungeonScene.add(combatFxRoot);
  hitFlash = createHitFlashController();
  hostileReticle = createHostileReticle(dungeonScene);
  runAll(buildCompanionActors({ early: true }));
  buildHeroActors();
  buildHeroShapes();
  showHeroActor();
  buildTown();
  blobShadows = {
    dungeon: createBlobShadows(dungeonScene, { name: 'blob-shadows', most: PERFORMANCE_BUDGET.maxBlobShadows, crowds: [enemies, tales.people] }),
    town: createBlobShadows(townScene, { name: 'town-blob-shadows', most: 10, crowds: [townNpcs, villageFolk.animals] }),
  };
  syncHeroPresentation();
  aimCameraAtHero();
  combat.resetCompanions();
  showJournal(WORLD_DATA);
  showDeeds(sessionDeedRecord);
  syncRimMood();
  updateHealthUi();
  updateQuestUi();
}

const placeOf = (region) => ({
  scene: dungeonScene,
  rooms: zonesIn(region, MAP.rooms),
  corridors: zonesIn(region, MAP.corridors),
  region: REGIONS[region],
  zoneRenderGroups,
  colliders: staticColliders,
  createStatic,
  shade: shades[region],
  finish: finishes[region],
  noise: noiseTexture,
});

// Everything on one journey, in steps short enough to walk around the village
// meanwhile.
const JOURNEY_WORK = {
  // Everything below the hill and beyond it.
  * crypt() {
    yield* buildCryptRooms();
    sceneries.forest = yield* createForest(placeOf('forest'));
    yield* buildOpenRooms('forest', finishes.forest.like);
    floorSigils = createFloorSigils(zoneRenderGroups, zonesIn('crypt', MAP.rooms), spellTextures.sigils);
    yield;
    yield* buildGates('crypt');
    landmarks = createLandmarks({
      world: WORLD_DATA, createStatic, applyFinish, zoneRenderGroups, colliders: staticColliders, finishFor,
    });
    yield;
    sceneries.crypt = yield* createCryptScenery({
      scene: dungeonScene,
      shade: shades.crypt,
      zones: zonesIn('crypt', MAP.zones),
      rooms: zonesIn('crypt', MAP.rooms),
      zoneRenderGroups,
      world: REGIONS.crypt,
      toLight: MOON_DIRECTION,
      noise: noiseTexture,
    });
    yield* sceneries.forest.finishTrails();
  },
  // The way around the bay.
  * shore() {
    sceneries.shore = yield* createShore({ ...placeOf('shore'), seaMaterial });
    yield* buildOpenRooms('shore', sceneries.shore.surface);
    yield* buildGates('shore');
    yield* sceneries.shore.finishTrails();
  },
  // Home, once the dead are in it.
  * ravenrest() {
    sceneries.ravenrest = yield* createOverrun(placeOf('ravenrest'));
    yield* buildOpenRooms('ravenrest', sceneries.ravenrest.surface);
    yield* buildGates('ravenrest');
    yield* sceneries.ravenrest.finishTrails();
  },
};
const JOURNEY_ASSETS = { crypt: cryptAssets, shore: shoreAssets, ravenrest: ravenrestAssets };

// The parts of building a journey: what the card says, and how much is done by the end.
const BUILD_PARTS = {
  models: { share: 0.4 },
  rooms: { label: 'Laying the stones', share: 0.65 },
  folk: { label: 'Waking whoever waits there', share: 0.8 },
  light: { label: 'Lighting the lamps', share: 1 },
};

function* buildJourney(journey) {
  const zones = MAP.zones.filter(isOnJourney(journey));
  yield BUILD_PARTS.models;
  yield* loadModels(JOURNEY_ASSETS[journey](WORLD_DATA));
  yield BUILD_PARTS.rooms;
  cryptParticles = createCryptParticles(dungeonScene, zones.filter(({ id }) => ROOM_IDS.has(id)));
  yield* JOURNEY_WORK[journey]();
  cryptParticles.finalize();
  cryptParticles.setVisible(!settings.reducedMotion);
  yield;
  buildChests(journey);
  yield BUILD_PARTS.folk;
  tales.build(WORLD_DATA.tales.filter(({ roomId }) => journeyOf(ROOM_BRANCH, roomId) === journey));
  for (const { id } of zones) if (!ROOM_IDS.has(id)) applyFinish(zoneRenderGroups.get(id), finishFor(id));
  yield;
  if (!areAllCompanionsBuilt) {
    yield* buildCompanionActors({ early: false });
    buildHeroShapes();
    yield;
    knightProps.buildGuardian({
      scene: assets.get('knight').scene, clip: assets.get('heroClips').animations.find(({ name }) => name === '1H_Melee_Attack_Chop'),
    });
    yield;
    const { scene, animations } = assets.get('bull');
    huntProps.buildHerd({ scene, clip: animations.find(({ name }) => name === 'Gallop') });
    yield;
    seaProps.buildAnimals(Object.fromEntries(Object.entries(SEA_MODELS).map(([kind, key]) => [kind, assets.get(key)])));
    yield;
  }
  areAllCompanionsBuilt = true;
  yield* buildFoes(journey);
  growFoes();
  yield BUILD_PARTS.light;
  for (const region of JOURNEY_REGIONS[journey]) {
    const roots = zonesIn(region, MAP.zones).map(({ id }) => zoneRenderGroups.get(id));
    if (!sceneries[region].castsNoShade) roots.push(sceneries[region].group);
    yield* shades[region].bake(renderer, roots);
  }
  releaseShadeShaders();
  yield* prepareJourneyGraphics();
}

function startBuilding(journey) {
  // How far it is, from 0 to 1. Nobody knows how many steps a part takes, so each of them
  // comes a little closer to its end.
  const progress = { share: 0, part: BUILD_PARTS.models, onChange: null };
  const job = createJob(buildJourney(journey), {
    onStep(milliseconds, value) {
      diagnostics?.noteBuildStep(milliseconds);
      if (value?.share) {
        progress.share = value === BUILD_PARTS.models ? 0 : progress.part.share;
        progress.part = value;
      } else progress.share += (progress.part.share - progress.share) * 0.04;
      progress.onChange?.(progress);
    },
  });
  const work = { journey, job, progress, isReady: false, done: job.done.then(() => { work.isReady = true; }) };
  // Whoever waits for it hears that it failed.
  work.done.catch(() => {});
  building = work;
}

// Takes down everything of the journey that is over, because nobody goes back there
// in this run. What was beaten and opened still counts.
function leaveJourney(journey) {
  behind.foes.push(...enemies.map(({ id, profileKey, roomId, calledBy, champion, dead }) => ({ id, profileKey, roomId, calledBy, champion, dead })));
  behind.openedChests.push(...state.chests.filter(({ opened }) => opened).map(({ id }) => id));
  const roots = [...enemies, ...tales.people].map(({ root }) => root);
  for (const { nameplate } of [...enemies, ...tales.people]) nameplate.element.remove();
  tales.clear();
  for (const { root } of lootDrops) root.removeFromParent();
  for (const list of [enemies, lootDrops, staticColliders]) list.length = 0;
  state.chests = [];
  state.gates = [];
  visibleZoneIds.clear();
  const left = new Set(JOURNEY_REGIONS[journey].flatMap((region) => zonesIn(region, MAP.zones).map(({ id }) => id)));
  torchFx.forget(left);
  dungeonLights.forget(left);
  for (const region of JOURNEY_REGIONS[journey]) {
    roots.push(...zonesIn(region, MAP.zones).map(({ id }) => zoneRenderGroups.get(id)), sceneries[region].group);
    for (const { id } of zonesIn(region, MAP.zones)) zoneRenderGroups.delete(id);
    delete sceneries[region];
    shades[region].release();
  }
  roots.push(cryptParticles.points);
  cryptParticles = null;
  floorSigils = null;
  landmarks = null;
  // Shapes that a model lends stay with it, and every gate there will ever be shares
  // one. The rest was made for this place. Materials hold nothing on the graphics card
  // but their shaders, and those are ready for the next journey.
  const lent = new Set([gateFx.sharedGeometry]);
  for (const { scene: model } of assets.values()) model.traverse(({ geometry }) => lent.add(geometry));
  for (const root of roots) {
    root.removeFromParent();
    root.traverse(({ geometry, skeleton }) => {
      skeleton?.dispose();
      if (geometry && !lent.has(geometry)) geometry.dispose();
    });
  }
}

function countLivingEnemies() {
  return enemies.filter(isGuardian).length;
}

function chestById(id) {
  return state.chests.find((chest) => chest.id === id) ?? null;
}

// Also of a journey that is over.
const isOpened = (chestId) => behind.openedChests.includes(chestId) || chestById(chestId)?.opened === true;

// Adapters from THREE positions to the shared world-rules geometry.
const zoneAtPosition = (position) => findZoneAt(MAP.zones, position.x, position.z);

function updateZoneVisibility(roomId, force = false) {
  if (!ROOM_IDS.has(roomId)) return;
  const nextVisible = new Set(visibleZoneIdsFor({
    currentRoomId: roomId,
    neighborIdsByZone: ZONE_NEIGHBORS,
    gates: state.gates,
    isRoom: (id) => ROOM_IDS.has(id),
  }));
  const changed = force
    || nextVisible.size !== visibleZoneIds.size
    || [...nextVisible].some((id) => !visibleZoneIds.has(id));
  if (!changed) return;
  visibleZoneIds.clear();
  nextVisible.forEach((id) => visibleZoneIds.add(id));
  zoneRenderGroups.forEach((group, id) => {
    group.visible = visibleZoneIds.has(id);
  });
  for (const [region, scenery] of Object.entries(sceneries)) scenery.setVisible(region === regionOf(roomId));
  // A room the hero left forgets what it was about to do.
  for (const enemy of enemies) {
    if (enemy.roomId !== state.currentRoomId) enemy.pendingEnemyAttack = null;
  }
  dungeonLights.apply();
  const profile = window.__cryptProfile;
  if (profile?.active) profile.zones.push({ t: performance.now(), visible: [...visibleZoneIds] });
}

const NPC_PORTRAITS = {
  Wren: '/assets/npcs/wren.webp',
  'Ranger Rowan': '/assets/npcs/rowan.webp',
  'Guard Elin': '/assets/npcs/elin.webp',
  'Tinker Vale': '/assets/npcs/vale.webp',
};

function showDialogue(npcName, copy, duration = 2400, actions = [], { chart = false, note = false } = {}) {
  // Nobody is there to talk any more.
  if (isAwaitingJourney) return;
  const portrait = NPC_PORTRAITS[npcName];
  if (portrait) {
    showPicture(dialoguePortrait, portrait);
    dialoguePortrait.classList.remove('is-hidden');
  } else {
    dialoguePortrait.classList.add('is-hidden');
  }
  const picture = chart ? '/assets/scenes/chart.webp' : note ? '/assets/scenes/torn-note.webp' : null;
  if (picture) {
    showPicture(dialogueChart, picture);
    dialogueChart.alt = chart
      ? "Wren's chart marking the Old Harbor and a split crown"
      : "Wren's torn parchment note with a wax seal and a ripped sketch of a crown";
    dialogueChart.classList.remove('is-hidden');
  } else {
    dialogueChart.classList.add('is-hidden');
  }
  dialogueCard.classList.toggle('has-chart', Boolean(picture));
  dialogueName.textContent = npcName;
  dialogueCopy.textContent = copy;
  if (dialogueActions) {
    dialogueActions.replaceChildren();
    if (actions.length > 0) {
      for (const action of actions) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `dialogue-action-btn${action.className ? ` ${action.className}` : ''}`;
        if (action.id) button.dataset.dialogueAction = action.id;
        button.textContent = action.label;
        button.addEventListener('click', () => action.onClick?.(button));
        dialogueActions.append(button);
      }
      dialogueActions.classList.remove('is-hidden');
    } else {
      dialogueActions.classList.add('is-hidden');
    }
  }
  dialogueCard.classList.remove('is-hidden');
  window.clearTimeout(dialogueTimeout);
  dialogueTimeout = window.setTimeout(() => dialogueCard.classList.add('is-hidden'), duration);
}

function updateModeUi() {
  const inTown = state.mode === 'town';
  const practicing = inTown && isTargetableDummy(selectedTarget);
  areaName.textContent = inTown ? 'Ravenrest Village' : ZONE_BY_ID.get(state.currentRoomId)?.label ?? 'Entrance Vault';
  minimapLabel.textContent = inTown ? 'VILLAGE MAP' : `${regionOf(state.currentRoomId).toUpperCase()} MAP`;
  minimap.closest('.minimap-card')?.classList.remove('is-hidden');
  targetCard.classList.toggle('is-hidden', inTown && !practicing);
  abilityStrip.classList.toggle('is-hidden', inTown && !practicing);
  gearCardRoot.classList.toggle('is-hidden', inTown);
  syncDifficultyUi();
  if (inTown && !practicing) {
    castBar.classList.add('is-hidden');
    clearSelectedTarget({ silent: true });
  } else {
    updateTargetUi();
    updateActionUi();
  }
}

const npcInReach = () => whoAnswers(townNpcs.filter((npc) => isInVillage(npc, state)), (npc) => player.root.position.distanceTo(npc.root.position), storyRole(state));

// Nothing else happens meanwhile, so all the time goes into what comes next. The card goes
// on `from` as far as it has come.
async function hurryJourney(from, label) {
  isBuildingHurried = true;
  building.progress.onChange = ({ share, part }) => setLoading(from + (1 - from) * share, part.label ?? label);
  try {
    await building.job.finish();
    await building.done;
  } finally {
    isBuildingHurried = false;
  }
}

// How the hero sets out on each journey: what the screen says meanwhile, and which
// way they look when they arrive.
const DEPARTURES = {
  crypt: { eyebrow: 'LEAVING RAVENREST', title: 'Below the hill…', label: 'Opening the crypt', back: 'Finding the way back down', facing: 0, art: '/assets/scenes/crypt.webp' },
  shore: { eyebrow: 'LEAVING RAVENREST', title: 'Down to the shore…', label: 'Clearing the coast road', back: 'Finding the way back to the shore', facing: -Math.PI / 2, art: '/assets/scenes/shore.webp' },
  ravenrest: { eyebrow: 'THE ROAD HOME', title: 'Smoke over Ravenrest…', label: 'Running the last mile', back: 'Finding the way back to Ravenrest', facing: Math.PI, art: '/assets/scenes/overrun.webp' },
};

// Until a new picture is there, nothing shows, rather than the one before it.
function showPicture(image, src) {
  if (image.getAttribute('src') === src) return;
  image.style.visibility = 'hidden';
  image.onload = () => { image.style.visibility = ''; };
  image.src = src;
}

// Back in the village, while the coast road is being built.
const HOME_AGAIN = { eyebrow: 'THE ROAD HOME', title: 'Back to Ravenrest…', label: 'Walking up the hill', art: '/assets/scenes/ravenrest.webp' };

function showDeparture(progress, { eyebrow, title, art }, label) {
  storyPicture.show(art);
  loadingScreen.querySelector('.eyebrow').textContent = eyebrow;
  loadingScreen.querySelector('h2').textContent = title;
  setLoading(progress, label);
}

// Tests look at pictures only if they ask for it, see tests/browser/village.test.mjs.
const showsPictures = () => !diagnostics || pageParams.has('pictures');

// In the village the picture of the next journey is already on its way, so that it is there
// as soon as the hero sets out.
let nextPicture = null;
function expectDeparture() {
  const departure = DEPARTURES[state.chapter];
  if (state.mode !== 'town' || !departure || !showsPictures()) return;
  nextPicture ??= new Image();
  nextPicture.src = departure.art;
}

// The game is back once there is something to see, or it would come back black.
function uncoverGame() {
  frameWatchers.push(() => {
    if (isAwaitingJourney) return;
    loadingScreen.classList.add('is-hidden');
    canvas.style.visibility = '';
    expectDeparture();
  });
}

// Builds the next journey behind a picture, stays there until that has been seen, and
// then goes on with `then`.
async function waitForJourney(departure, then) {
  if (isAwaitingJourney) return;
  isAwaitingJourney = true;
  window.clearTimeout(dialogueTimeout);
  dialogueCard.classList.add('is-hidden');
  clearInputState();
  showDeparture(0.05, departure, departure.label);
  loadingScreen.classList.remove('is-hidden');
  canvas.style.visibility = 'hidden';
  try {
    if (!isJourneyReady()) await hurryJourney(0.05, departure.label);
  } catch (error) {
    console.error(error);
    showLoadingFailure();
    return;
  }
  await seePicture();
  isAwaitingJourney = false;
  then();
  uncoverGame();
}

async function seePicture() {
  if (!showsPictures()) return;
  setLoading(1, 'Ready. Press any key or tap to go on.');
  loadingScreen.classList.add('is-ready');
  await storyPicture.stay();
  loadingScreen.classList.remove('is-ready');
}

// Everyone gets to see where they are going, and by then the way is built.
function enterDungeon() {
  if (!canPlay() || state.mode === 'dungeon' || state.chapter === 'home') return;
  if (isJourneyReady() && !showsPictures()) arriveInDungeon();
  else waitForJourney(DEPARTURES[state.chapter], arriveInDungeon);
}

function arriveInDungeon(checkpoint = null) {
  if (!canPlay() || state.mode === 'dungeon') return;
  window.clearTimeout(trailTimeout);
  trailTimeout = null;
  clearClickMove();
  practiceMeter.reset();
  frameSampler.reset();
  stopHeroAction();
  clearStatuses(townDummy);
  const isNewRun = !checkpoint && state.chapter === 'crypt';
  if (checkpoint) runTracker.resume(checkpoint.runStats, state.elapsed);
  else if (isNewRun) runTracker.reset(state.elapsed);
  combat.clearEffects();
  combatTextPool.clear();
  state.mode = 'dungeon';
  spellFx.clear();
  dungeonScene.add(combatFxRoot);
  combatFxRoot.position.y = 0;
  state.teleporting = false;
  for (const actor of [...townNpcs, townDummy]) nameplates.hide(actor);
  window.clearTimeout(dialogueTimeout);
  dialogueCard.classList.add('is-hidden');
  // A resumed run is already underway, so the HUD shows its real objective;
  // enemies still wait for movement through combatStarted.
  state.started = Boolean(checkpoint);
  state.combatStarted = false;
  player.root.removeFromParent();
  scene.add(player.root);
  const { entrance } = JOURNEYS[state.chapter];
  const entry = checkpoint?.position ?? entrance;
  player.root.position.set(entry.x, 0, entry.z);
  player.root.rotation.y = DEPARTURES[state.chapter].facing;
  player.setWeaponSheathed(true);
  state.currentRoomId = checkpoint?.roomId ?? entrance.roomId;
  state.currentZoneId = state.currentRoomId;
  state.discoveredRooms = new Set([...(checkpoint?.discoveredRooms ?? (isNewRun ? [] : state.discoveredRooms)), state.currentRoomId]);
  if (checkpoint) {
    applyRunProgress(checkpoint);
    applyJourneyProgress(checkpoint);
  } else if (isNewRun) {
    state.signatureUnlocked = false;
  }
  // Once it is known who has fallen, and so what level the hero is.
  growFoes();
  growToLevel(checkpoint?.playerHp);
  combat.resetCompanions();
  syncHeroPresentation();
  updateProgressUi();
  gateFrames.mountAll(state.gates, state.currentRoomId);
  foes.enterRoom();
  foeShow.clear();
  if (showsPictures()) bossCard.prepare(enemies.filter(({ boss, champion, dead }) => (boss || champion) && !dead));
  checkpointPosition = { x: entry.x, z: entry.z };
  visibleZoneIds.clear();
  updateZoneVisibility(state.currentRoomId, true);
  syncRimMood();
  aimCameraAtHero();
  clearSelectedTarget({ silent: true });
  updateModeUi();
  updateCastBar();
  updateMinimap(0, true);
  if (checkpoint) {
    sayResumed(checkpoint, ZONE_BY_ID.get(state.currentRoomId)?.label ?? 'the crypt');
  } else if (state.chapter === 'shore') {
    showDialogue('Guard Elin', `Wren swore they would come back, ${kit.hero.name}. Find out why they never did.`, 5000);
    setToast('The coast road leads down to Saltgrave Shore.', 2600);
    tollShoreBell();
  } else if (state.chapter === 'ravenrest') {
    setToast('Ravenrest is burning, and the dead are in its streets. Wren is on the road ahead.', 4200);
  } else {
    showDialogue('Ranger Rowan', `Wren went down there and never came back, ${kit.hero.name}, and the dead have walked ever since. End the Warden, and it stops.`, 7000);
    setToast(state.difficulty === 'heroic'
      ? 'Entered the Heroic Crypt (+15% foe HP, +15% damage).'
      : 'Ranger Rowan sent you into the Forgotten Crypt.', 2600);
  }
  saveCheckpoint();
}

// The captain rings for the crew whenever the hero comes to where they wait.
function tollShoreBell() {
  if (regionOf(state.currentRoomId) !== 'shore' || isOpened('captain-chest')) return;
  sceneries.shore.toll();
  playSfx('ships-bell');
}

// Everything a fight leaves behind on the screen.
function clearCombatView() {
  combat.clearEffects();
  stopHeroAction();
  syncBody({ atOnce: true });
  for (const enemy of enemies) {
    enemy.pendingEnemyAttack = null;
    nameplates.hide(enemy);
  }
  for (const actor of [...companionActors, ...tales.people]) nameplates.hide(actor);
  for (const label of [bossBar, gateSign]) label.classList.add('is-hidden');
  stopHovering();
  bossShown = null;
  ultimateShow.clear();
  moodLighting?.cast(null);
  // An ultimate hangs one of the lamps over the hero.
  dungeonLights.apply();
  player.root.scale.setScalar(1);
  wardDome.mesh.visible = false;
  frostCages?.clear();
  foeShow.clear();
  hitFlash?.clear();
  combatTextPool.clear();
  castBar.classList.add('is-hidden');
}

// Once the crown is back, there is time to see what that does before the story goes
// on. After a reload there is nothing left to see.
const LAST_LOOK_SECONDS = 8.5;
let lastLook = 0;

// At the end of the road, with everything on this journey done.
function comeHome() {
  const over = state.chapter;
  clearClickMove();
  clearSelectedTarget({ silent: true });
  combat.leaveBehind();
  clearCombatView();
  state.chapter = JOURNEYS[over].then;
  leaveJourney(over);
  if (state.chapter !== 'home') startBuilding(state.chapter);
  standInVillage();
  // Nobody can rest in a village that burns.
  if (JOURNEYS[state.chapter]?.needsNoStop) {
    // Whatever keeps the hero from leaving right now, they are on their way.
    state.teleporting = true;
    enterDungeon();
    return;
  }
  saveCheckpoint();
  if (state.chapter === 'home') {
    playSfx('earned');
    setToast('Morning in Ravenrest. Nothing walks, and Wren is waiting by the arch gate.', 5200);
    return;
  }
  waitForJourney(HOME_AGAIN, () => {
    playSfx('earned');
    setToast('Ravenrest! The Warden is dead. So why are the dead still walking?', 5200);
  });
}

// Whoever had skills that are no longer there hears why they have points again.
function sayResumed(checkpoint, place) {
  if (hasLostSkills(checkpoint, WORLD_DATA)) setToast(`Resumed in ${place}. Some of your skills are gone from the game, and you have their points back. Press K to spend them.`, 6500);
  else setToast(`Resumed in ${place}.`, 2600);
}

function resumeInVillage(checkpoint) {
  runTracker.resume(checkpoint.runStats, state.elapsed);
  state.started = true;
  state.signatureUnlocked = true;
  state.discoveredRooms = new Set(checkpoint.discoveredRooms);
  applyRunProgress(checkpoint);
  standInVillage();
  sayResumed(checkpoint, 'Ravenrest');
}

// In the village in the middle of a run.
function standInVillage() {
  state.mode = 'town';
  state.teleporting = false;
  state.combatStarted = false;
  spellFx.clear();
  townScene.add(combatFxRoot, player.root);
  combatFxRoot.position.y = -EFFECT_DROP;
  player.root.position.set(HOMECOMING.x, 0, HOMECOMING.z);
  player.root.rotation.y = 0;
  player.setWeaponSheathed(true);
  villageFolk.gather();
  // A night's rest heals everything.
  growToLevel(Infinity);
  combat.resetCompanions();
  frameSampler.reset();
  syncHeroPresentation();
  updateProgressUi();
  updateHealthUi();
  syncRimMood();
  aimCameraAtHero();
  updateModeUi();
  updateCastBar();
  updateQuestUi();
  updateMinimap(0, true);
}

// Checkpoints keep durable progress only: the room-entry position, vitality,
// gear, objectives, cleared enemies, dropped loot, hero, difficulty, and gate placement.
// Living enemies return to their spawns, so a resumed room restarts its fight.
function saveCheckpoint() {
  if (!saveStorage || !isRunUnderWay(state) || !runInProgress()) return;
  const inTown = state.mode === 'town';
  // On the way through, with the next journey not built yet.
  if (inTown && JOURNEYS[state.chapter]?.needsNoStop) return;
  // Someone in the village is as good as on the road that led them there.
  const road = Object.values(JOURNEYS).find(({ then }) => then === state.chapter)?.exit;
  writeCheckpoint(saveStorage, {
    seed: state.seed,
    chapter: state.chapter,
    chartRead: state.chartRead,
    inTown,
    roomId: inTown ? road.roomId : state.currentRoomId,
    position: inTown ? { x: road.x, z: road.z } : checkpointPosition,
    discoveredRooms: [...state.discoveredRooms],
    playerHp: humanHp(),
    difficulty: state.difficulty,
    heroId: state.heroId,
    learned: [...state.learned],
    ultimateId: state.ultimateId,
    hatchedAt: state.hatchedAt,
    charge: state.combat.charge,
    gear: structuredClone(state.gear),
    drafts: state.drafts,
    seals: { ...state.seals },
    archiveKey: state.archiveKey,
    openedChests: WORLD_DATA.chests.map(({ id }) => id).filter(isOpened),
    deadEnemies: [...behind.foes, ...enemies].filter((enemy) => enemy.dead && !enemy.calledBy).map(({ id }) => id),
    runStats: runTracker.snapshot(state.elapsed),
    loot: lootDrops.filter((drop) => !drop.collected).map(({ itemId, value, position, discarded }) => ({
      itemId, value, x: position.x, z: position.z, discarded,
    })),
    // An open gate is saved as closed on the side it was opened from, the
    // same placement applyGateOpen gives a gate closed by opening another.
    gates: state.gates.map((gate) => ({
      corridorId: gate.corridorId,
      wallRoomId: gate.open ? gate.fromRoomId : gate.wallRoomId,
      visibleFrames: gate.open
        ? [gate.fromRoomId]
        : gate.roomIds.filter((roomId) => gate.wallFrames.get(roomId)?.[0]?.visible),
    })),
  });
}

// What the hero did on the journeys that a saved run has behind it.
function rememberJourneys({ openedChests, deadEnemies }) {
  const dead = new Set(deadEnemies);
  for (const journey of CHAPTERS.slice(0, CHAPTERS.indexOf(state.chapter))) {
    behind.foes.push(...foesOn(journey).map(({ id, profileKey, roomId, calledBy = null }) => ({
      id, profileKey, roomId, calledBy, champion: ENEMY_PROFILES[profileKey].champion === true, dead: dead.has(id),
    })));
    behind.openedChests.push(...WORLD_DATA.chests.filter(({ id, roomId }) => openedChests.includes(id) && journeyOf(ROOM_BRANCH, roomId) === journey).map(({ id }) => id));
  }
}

function applyRunProgress(checkpoint) {
  state.difficulty = checkpoint.difficulty;
  state.combat.charge = checkpoint.charge ?? 0;
  Object.assign(state.seals, checkpoint.seals);
  applyHeroChoice(heroChoiceFromCheckpoint(checkpoint, WORLD_DATA));
  for (const kind of GEAR_KINDS) state.gear[kind] = checkpoint.gear[kind];
  state.drafts = checkpoint.drafts;
  refreshGear();
  state.archiveKey = checkpoint.archiveKey;
  state.openedChests = checkpoint.openedChests.length;
}

// Only what is on the journey the hero is on. The rest is behind them.
function applyJourneyProgress(checkpoint) {
  const openedChests = new Set(checkpoint.openedChests);
  for (const chest of state.chests) {
    if (openedChests.has(chest.id)) showChestOpened(chest, { atOnce: true });
  }
  if (isOpened('warden-spoils')) landmarks?.openStairs({ atOnce: true });
  if (isOpened('captain-chest')) sceneries.shore?.silence();
  const deadEnemies = new Set(checkpoint.deadEnemies);
  for (const enemy of enemies) {
    if (!deadEnemies.has(enemy.id)) continue;
    enemy.hp = 0;
    enemy.dead = true;
    enemy.dormant = false;
    enemy.lootDropped = true;
    enemy.root.visible = false;
  }
  state.signatureUnlocked = behind.foes.length > 0 || hasClearedRoom(enemies);
  for (const drop of checkpoint.loot) createLootVisual(drop, new THREE.Vector3(drop.x, 0, drop.z));
  for (const saved of checkpoint.gates) {
    const gate = findGate(saved.corridorId);
    if (!gate?.roomIds.includes(saved.wallRoomId)) continue;
    gateFrames.moveTo(gate, saved.wallRoomId);
    gate.open = false;
    gate.root.visible = true;
    if (gate.blocker) gate.blocker.visible = true;
    gateFx?.setClosedImmediate(gate);
    for (const roomId of gate.roomIds) gateFrames.showFrame(gate, roomId, saved.visibleFrames.includes(roomId));
  }
  updateHealthUi();
  updateQuestUi();
}

// What people say, by their role and the chapter, when the story does not need
// them right now.
const SMALL_TALK = {
  Hunter: {
    shore: 'The Warden is dead, and still they walk. We have had this the wrong way around, and I am the one who sent you down there.',
    home: 'I told you to end the Warden, and I was wrong. All it ever wanted was its crown back. Thank you for listening better than I did.',
  },
  'Town guard': {
    shore: 'They came as far as the well last night. I will open the coast road as soon as somebody can say where to go. Vale reads old charts.',
    home: 'First quiet morning in a year. I walked the whole wall, and I met nobody at all. Keep that shield, you earned it.',
  },
  Artificer: {
    shore: 'Past the wreckers\' camp, through the palms, and down to the harbor. Elin has the key to the coast road.',
    home: 'It held, then. One clean break, I told you. There are forty roofs to mend, and I have never been so glad of the work.',
  },
};

// The hero sets out as soon as whoever sees them off has spoken.
function setOut(npc, words, note) {
  clearClickMove();
  state.teleporting = true;
  showDialogue(npc.name, words, 1500);
  setToast(note, 1500);
  trailTimeout = window.setTimeout(() => {
    trailTimeout = null;
    enterDungeon();
  }, 900);
}

function readChart(npc) {
  state.chartRead = true;
  showDialogue(
    npc.name,
    'This is half of the Warden\'s crown. Whole, it kept the dead asleep. The chart is Wren\'s, so Wren has the other half. The cross is the Old Harbor. Ask Elin to open the coast road.',
    10000,
    [],
    { chart: true },
  );
  playSfx('earned');
  updateQuestUi();
  updateMinimap(0, true);
  saveCheckpoint();
  diagnostics?.publish(true);
}

function talkToTownNpc(npc) {
  if (!npc || state.teleporting) return;
  npc.face(player.root.position);
  const step = storyStep(npc.role, state);
  if (step === 'read-chart') {
    readChart(npc);
    return;
  }
  if (step === 'finish') {
    showDialogue(npc.name, `I took it for glory, ${kit.hero.name}, and you gave it back. That is the better story. Come on, there is breakfast.`, 5200);
    finishRun(true);
    return;
  }
  if (step === 'leave') {
    if (state.chapter === 'shore') setOut(npc, 'The Old Harbor, then. Find Wren, and hurry.', 'The gate to the coast road swings open…');
    else setOut(npc, 'It is the Warden who wakes them. Follow my mark into the crypt.', 'The hunter opens a trail beneath Ravenrest…');
    return;
  }
  const words = SMALL_TALK[npc.role]?.[state.chapter];
  if (words) {
    showDialogue(npc.name, words, 5200);
    return;
  }
  if (npc.role === 'Town guard') {
    showDialogue(
      npc.name,
      'Wren was the best of us, and nobody has seen them since they went below. Choose who follows: Knight, Mage, Berserker, Beastmaster, or Druid. You can try each of them on the Archery Target.',
      6000,
      [{
        id: 'open-heroes',
        label: 'Choose a hero [K]',
        onClick: () => {
          dialogueCard.classList.add('is-hidden');
          setHeroScreenOpen(true);
        },
      }],
    );
    return;
  }
  showDialogue(
    npc.name,
    'The dead below carry relics that sharpen your abilities. If they feel tame, turn on Heroic Crypt (+15% foe HP, +15% damage) before Rowan opens the trail.',
    6000,
    [{
      id: 'toggle-heroic',
      label: state.difficulty === 'heroic' ? 'Heroic Crypt: ON' : 'Heroic Crypt: OFF',
      className: state.difficulty === 'heroic' ? 'is-heroic' : '',
      onClick: (button) => {
        toggleDifficulty();
        const heroic = state.difficulty === 'heroic';
        button.textContent = heroic ? 'Heroic Crypt: ON' : 'Heroic Crypt: OFF';
        button.classList.toggle('is-heroic', heroic);
      },
    }],
  );
}

// How many guardians still stand on the way to a seal. Champions guard nothing.
function guardiansInBranch(branch) {
  return enemies.filter((enemy) => isGuardian(enemy) && !enemy.champion && ROOM_BRANCH[enemy.roomId] === branch).length;
}

function livingEnemiesInRoom(roomId) {
  return enemies.filter((enemy) => isGuardian(enemy) && enemy.roomId === roomId);
}

// A fight begins once the gate has closed behind the hero.
function isEnemyAccessible(enemy) {
  return enemy.roomId === state.currentRoomId && !enemy.dormant;
}

function isTargetableEnemy(enemy) {
  return enemy && enemy !== player && !enemy.dead && enemy.root.visible && isEnemyAccessible(enemy);
}

function updateProgression() {
  if (state.mode !== 'dungeon') return;
  const zone = zoneAtPosition(player.root.position);
  state.currentZoneId = zone?.id ?? null;
  // Keep the gate open until the entire actor has cleared its collider rather
  // than closing on the first frame their center crosses the room boundary.
  // The enter/close decision itself lives in world-rules.resolveRoomEntry so
  // the headless core follows the identical rule.
  const transition = resolveRoomEntry({
    x: player.root.position.x,
    z: player.root.position.z,
    rooms: MAP.rooms,
    currentRoomId: state.currentRoomId,
    gates: state.gates,
    clearance: ROOM_ENTRY_CLEARANCE,
  });
  if (!transition.entered) {
    if (visibleZoneIds.size === 0) updateZoneVisibility(state.currentRoomId, true);
    return;
  }
  const traversedGate = transition.traversedGate;
  if (traversedGate) {
    diagnostics?.onGateTraversal();
    gateFrames.moveTo(traversedGate, transition.roomId);
    traversedGate.open = false;
    traversedGate.root.visible = true;
    if (traversedGate.blocker) traversedGate.blocker.visible = true;
    gateFx?.setClosedImmediate(traversedGate);
    gateFrames.showFrame(traversedGate, state.currentRoomId, true);
    gateFrames.showFrame(traversedGate, transition.roomId, true);
    traversedGate.fromRoomId = null;
    traversedGate.toRoomId = null;
  }
  state.currentRoomId = transition.roomId;
  growFoes();
  gateFrames.mountAll(state.gates, transition.roomId);
  state.discoveredRooms.add(transition.roomId);
  areaName.textContent = transition.label;
  updateZoneVisibility(transition.roomId, true);
  foes.enterRoom();
  foeShow.clear();
  syncRimMood();
  if (state.started) {
    playSfx('room');
    addCameraFeedback(0.035, 1.1);
    if (traversedGate) {
      setToast({
        crypt: 'The gate closes and the previous chamber fades into the dark.',
        forest: 'The brambles close behind you.',
        shore: 'The driftwood falls shut behind you.',
        ravenrest: 'Something drags the barricade shut behind you.',
      }[regionOf(transition.roomId)]);
      if (livingIn(transition.roomId) > 0) tollShoreBell();
    }
  }
  // The gate has closed behind the hero, so bring any straggling beast through.
  leftBehind(state.companions, ZONE_BY_ID.get(transition.roomId), positionOf).forEach(placeCompanionBesideHero);
  checkpointPosition = { x: player.root.position.x, z: player.root.position.z };
  saveCheckpoint();
}

function runObjectivesComplete() {
  return state.chapter === 'home' || journeyComplete(state.chapter, {
    seals: state.seals, archiveKey: state.archiveKey, isOpened, enemies, roomBranch: ROOM_BRANCH,
  });
}

function isWalkable(x, z, padding = 0.55) {
  if (!isWalkablePoint({ x, z, padding, navigation })) return false;
  if (state.mode !== 'dungeon' || findRoomAt(MAP.rooms, x, z, padding)) return true;
  return state.gates.some((gate) => gate.open && zoneContains(ZONE_BY_ID.get(gate.corridorId), x, z, -padding));
}

function moveActorWithinMap(actor, offsetX, offsetZ, padding = 0.55) {
  stepActorWithinMap(
    actor.root.position,
    offsetX,
    offsetZ,
    navigation.modeBounds(),
    isWalkable,
    padding,
  );
}

function actorFromObject(object) {
  let current = object;
  while (current) {
    if (current.userData?.actor) return current.userData.actor;
    current = current.parent;
  }
  return null;
}

function isTargetableDummy(target) {
  return Boolean(target && target === townDummy && state.mode === 'town' && target.root.visible);
}

// From the camera through a spot in the window.
function aimRay(clientX, clientY) {
  pointerNdc.set((clientX / viewport.width) * 2 - 1, -(clientY / viewport.height) * 2 + 1);
  raycaster.setFromCamera(pointerNdc, camera);
}

function pickActor(clientX, clientY) {
  if (!player) return null;
  aimRay(clientX, clientY);
  const actorRoots = state.mode === 'town'
    ? (townDummy?.root.visible ? [townDummy.root] : [])
    : [player.root, ...enemies.filter(isTargetableEnemy).map((enemy) => enemy.root)];
  const hits = raycaster.intersectObjects(actorRoots, true);
  for (const hit of hits) {
    const actor = actorFromObject(hit.object);
    if (actor) return actor;
  }
  return null;
}

// The closed chest under the mouse, along the ray pickActor() has just cast.
function pickChest() {
  if (state.mode !== 'dungeon') return null;
  const closed = state.chests.filter((chest) => !chest.opened && visibleZoneIds.has(chest.roomId));
  return closed.find(({ root }) => raycaster.intersectObject(root, true).length > 0) ?? null;
}

function clearSelectedTarget({ silent = false } = {}) {
  const hadTarget = selectedTarget !== null;
  selectedTarget = null;
  targetClicked = false;
  cancelApproach();
  hostileReticle?.hide();
  if (state.mode === 'town') {
    abilityStrip.classList.add('is-hidden');
    castBar.classList.add('is-hidden');
  }
  if (!silent && (state.mode === 'dungeon' ? state.started : hadTarget)) setToast('Target cleared.', 900);
  updateTargetUi();
  updateActionUi();
}

function selectTarget(target, { clicked = true } = {}) {
  if (!canPlay()) return;
  if (state.mode === 'town') {
    if (state.teleporting || !isTargetableDummy(target)) {
      clearSelectedTarget({ silent: true });
      return;
    }
    const newlySelected = selectedTarget !== target;
    selectedTarget = target;
    targetClicked = clicked;
    abilityStrip.classList.remove('is-hidden');
    if (newlySelected && clicked) setToast(`Archery Target selected. Press 1, 2, or ${SLOT_KEYS.signature} to practice.`, 1800);
    updateTargetUi();
    updateActionUi();
    return;
  }
  if (target !== player && !isTargetableEnemy(target)) {
    clearSelectedTarget({ silent: true });
    return;
  }
  state.started = true;
  selectedTarget = target;
  targetClicked = clicked && target !== player;
  if (target === player) hostileReticle?.hide();
  else hostileReticle?.update(target, 0, state.elapsed);
  updateTargetUi();
  updateActionUi();
}

function updateTargetMarker(delta = 0) {
  if (state.mode === 'town') {
    hostileReticle?.hide();
    if (selectedTarget && !isTargetableDummy(selectedTarget)) {
      clearSelectedTarget({ silent: true });
    }
    return;
  }
  if (!hostileReticle || !isTargetableEnemy(selectedTarget)) {
    hostileReticle?.hide();
    if (selectedTarget && selectedTarget !== player) {
      clearSelectedTarget({ silent: true });
    }
    return;
  }
  hostileReticle.update(selectedTarget, delta, state.elapsed);
}

// What the human has left, also while they are an animal.
const humanHp = () => (state.combat.animal ? Math.max(1, Math.round(combat.vitalityOf(null) * kit.humanMaxHp)) : state.playerHp);

function updateHealthUi() {
  const ratio = Math.max(0, state.playerHp / state.playerMaxHp);
  // Every body of a Druid has its own, so the bar says whose it is.
  const isAnimal = Boolean(state.combat.animal);
  setText(healthName, isAnimal ? kit.form.name.toUpperCase() : kit.hero.forms ? 'HUMAN' : 'VITALITY');
  humanLine.classList.toggle('is-hidden', !isAnimal);
  if (isAnimal) {
    setText(humanValue, `${humanHp()} / ${kit.humanMaxHp}`);
    setShare(humanFill, combat.vitalityOf(null));
  }
  setText(healthValue, `${Math.ceil(state.playerHp)} / ${state.playerMaxHp}`);
  setShare(healthFill, ratio);
  healthFill.classList.toggle('is-low', ratio < 0.3);
  const chips = [];
  if (state.difficulty === 'heroic') {
    chips.push('<span class="status-chip is-danger">HEROIC</span>');
  }
  if (state.playerBuffTimer > 0) {
    chips.push(`<span class="status-chip">WARD ${state.playerBuffTimer.toFixed(1)}s</span>`);
  }
  const { combat: effect } = state;
  const timed = [
    ['frenzy', kit.abilities.signature?.name ?? '', 'is-danger'],
    ['redTimer', `Seeing Red ×${effect.red}`, 'is-danger'],
    ['hideTimer', `Ancient Hide ×${effect.hide}`],
    ['sprout', 'Evergreen'],
    ['thickTimer', 'Thick-skinned'],
    ['openerTimer', 'Head Start'],
    ['lifesteal', kit.abilities.guard?.name ?? '', 'is-danger'],
    ['wild', 'Wild', 'is-speed'],
    ['alpha', kit.abilities.skill1?.name ?? '', 'is-speed'],
    ['bow', kit.abilities.skill3?.name ?? '', 'is-light'],
    ['moment', 'Perfect Moment', 'is-light'],
    ['giant', 'Iron Giant', 'is-light'],
    ['shell', 'Block of Ice', 'is-frozen'],
    ['forward', kit.abilities.skill3?.name ?? '', 'is-speed'],
    ['snared', 'Webbed', 'is-danger'],
  ];
  const counted = [
    ['ALPHA', kit.passives.alphaWolf ? Math.min(kit.passives.alphaWolf.most, effect.crowd) : 0],
    ['LONE TARGET', kit.passives.loneTarget && effect.crowd === 1 ? 1 : 0],
    ['MADNESS', effect.mad?.left ?? 0],
    ['FASTER', effect.tempo],
    ['STONES', effect.stones],
    ['CHARGES', effect.charges],
    ['AXES OUT', effect.axes.length],
    ['AXES CAUGHT', kit.passives.axes?.grip ? Math.min(kit.passives.axes.grip.max, effect.flown.length) : 0],
    ['TIME STOLEN', effect.thieved],
    ['HARDER BITES', kit.passives.neverEnough ? effect.wildKills : 0],
    ['STEADY', kit.passives.steady ? effect.steady : 0],
    ['DUEL', kit.passives.duel ? Math.min(kit.passives.duel.max, effect.streak) : 0],
  ];
  if (effect.light > 0) {
    const layers = combat.lightLayers();
    chips.push(`<span class="status-chip is-light">LIGHT ${Math.ceil(effect.light)}${layers > 1 ? ` ×${layers}` : ''}</span>`);
  }
  if (effect.plates) chips.push(`<span class="status-chip is-danger">BLOOD PLATES ${effect.plates.left.toFixed(1)}s</span>`);
  if (effect.owed > 0) chips.push(`<span class="status-chip is-danger">BLOOD OWED ${effect.owed}</span>`);
  for (const [label, count] of counted) if (count > 0) chips.push(`<span class="status-chip is-danger">${label} ×${count}</span>`);
  for (const [timer, label, className] of timed) {
    if (effect[timer] > 0) chips.push(`<span class="status-chip ${className}">${label.toUpperCase()} ${effect[timer].toFixed(1)}s</span>`);
  }
  for (const { definition, hp, maxHp, down, remaining } of state.companions) {
    if (remaining !== null || !definition) continue;
    chips.push(`<span class="status-chip is-companion${down ? ' is-danger' : ''}">${definition.name.toUpperCase()} ${down ? 'DOWN' : `${Math.ceil((hp / maxHp) * 100)}%`}</span>`);
  }
  setHtml(playerStatus, chips.join(''));
}

function updateProgressUi() {
  const { level, share } = heroProgress();
  levelLine.classList.toggle('is-hidden', !isRunUnderWay(state));
  levelValue.textContent = `LEVEL ${level}`;
  setShare(levelFill, share);
}

const STATUS_CHIPS = [
  ['frozenTimer', 'FROZEN', 'is-frozen'],
  ['stunTimer', 'STUNNED', ''],
  ['rootTimer', 'HELD', ''],
  ['slowTimer', 'SLOWED', 'is-frozen'],
  ['burnTimer', 'BURN', 'is-burning'],
  ['bleedTimer', 'BLEED', 'is-danger'],
];

// What the hero has left on an enemy.
function statusChips(enemy) {
  const counted = [['FLAMES', enemy.flames, 'is-burning'], ['CRACKS', enemy.cracks, 'is-frozen'], ['SHOCKS', enemy.shocks, 'is-frozen']].filter(([, count]) => count > 0)
    .map(([label, count, className]) => `<span class="status-chip ${className}">${label} ×${count}</span>`);
  const chips = STATUS_CHIPS.filter(([timer]) => enemy[timer] > 0)
    .map(([timer, label, className]) => `<span class="status-chip ${className}">${label} ${enemy[timer].toFixed(1)}s</span>`);
  const exposed = exposureOf(enemy);
  if (exposed > 0) chips.push(`<span class="status-chip is-danger">${kit.passives.dive ? 'SOAKED' : 'TAKES'} +${Math.round(exposed * 100)}%</span>`);
  if (enemy.impaled) chips.push('<span class="status-chip is-danger">IMPALED</span>');
  if (enemy.frostbitten) chips.push('<span class="status-chip is-frozen">HALF FROZEN</span>');
  return [...counted, ...chips];
}

function updateTargetUi() {
  if (state.mode === 'town') {
    if (!isTargetableDummy(selectedTarget)) {
      targetCard.classList.add('is-hidden');
      return;
    }
    targetCard.classList.remove('is-hidden');
    setText(targetName, selectedTarget.name);
    setShare(targetFill, 1);
    const summary = practiceMeter.summary(state.elapsed);
    const chips = [`<span class="status-chip">PRACTICE · ${summary.dps} DPS</span>`];
    if (summary.lastHit) {
      chips.push(`<span class="status-chip">LAST ${summary.lastHit.damage}</span>`);
    } else {
      chips.push('<span class="status-chip">PRESS 1, 2, 6</span>');
    }
    chips.push(...statusChips(selectedTarget));
    setHtml(targetStatus, chips.join(''));
    return;
  }
  if (!state.started) {
    targetCard.classList.add('is-hidden');
    return;
  }
  const target = isTargetableEnemy(selectedTarget) ? selectedTarget : null;
  if (!target) {
    targetCard.classList.add('is-hidden');
    return;
  }
  targetCard.classList.remove('is-hidden');
  setText(targetName, target.name);
  setShare(targetFill, target.hp / target.maxHp);
  const statuses = [];
  if (target.phase > 0) statuses.push(`<span class="status-chip is-danger">PHASE ${'I'.repeat(target.phase + 1)}</span>`);
  if (target.shield > 0) statuses.push(`<span class="status-chip is-interruptible">SHIELD · BREAK IT WITH [${breaker()}]</span>`);
  statuses.push(...statusChips(target));
  if (target.pendingEnemyAttack?.label) {
    if (isInterruptibleAttack(target.pendingEnemyAttack)) {
      statuses.push(`<span class="status-chip is-interruptible">INTERRUPT [${breaker()}] · ${target.pendingEnemyAttack.label}</span>`);
    } else {
      statuses.push(`<span class="status-chip is-danger">${target.pendingEnemyAttack.label}</span>`);
    }
  }
  setHtml(targetStatus, statuses.join(''));
}

// What stops a spell: key 2, or for most animals the last move of key 1.
const breaker = () => (kit.abilities.interrupt?.interrupts ? '2' : kit.chain?.find(({ interrupts }) => interrupts)?.name ?? '2');

const ACTION_HINTS = {
  locked: ' Clear a room in a wing to earn it.',
  'invalid-target': ' There is no enemy here.',
  'out-of-range': ' Walks up to the enemy first.',
  'hp-full': ' Vitality is already full.',
  'nobody-here': ' There is no enemy here.',
};

// The ultimate waits for its bar, not for a clock.
function updateUltimateSlot(slot, ability) {
  const { charge, ultimate } = state.combat;
  const percent = Math.floor(charge * 100);
  const isFull = charge >= 1;
  slot.classList.toggle('is-charged', isFull && !ultimate);
  slot.classList.toggle('is-under-way', Boolean(ultimate));
  setVariable(slot, '--charge', (ultimate ? 0 : charge).toFixed(3));
  setText(slotParts.get(slot).state, ultimate ? 'NOW' : isFull ? 'READY' : `${percent}%`);
  setLabel(slot, `${ability.name}. ${isFull ? `Press ${SLOT_KEYS.ultimate}.` : `${percent}% full. Fighting fills it.`}`);
}

// Key 1 shows the move that comes next, and where in the chain that is.
// Every icon and dot is there before the first blow, so a fight only turns them on.
let shownMove = null;
let shownStep = 0;
let chainIcons = [];

function buildChain(slot) {
  const { chain, loaned: { perfect, pierce, shred } } = kit;
  shownMove = null;
  // These may come in between, whether they are among the others or not.
  chainIcons = [...chain, ...[perfect, pierce, shred].filter((move) => move && !chain.includes(move))];
  movePips.replaceChildren(...chain.map(() => document.createElement('i')));
  slot.querySelector('.ability-icon').innerHTML = chainIcons.map(({ icon }) => ABILITY_ICONS[icon]).join('');
}

function showMove(slot, ability) {
  const { step } = state.combat;
  if (shownMove === ability && shownStep === step) return;
  shownMove = ability;
  shownStep = step;
  const { children: icons } = slot.querySelector('.ability-icon');
  chainIcons.forEach((move, index) => icons[index].classList.toggle('is-hidden', move !== ability));
  // A blow in between leaves the chain where it was.
  const now = step % kit.chain.length;
  kit.chain.forEach((move, index) => {
    movePips.children[index].className = index === now ? 'is-now' : index < now ? 'is-done' : '';
  });
  slot.style.setProperty('--ability-color', ability.color);
  setText(slot.querySelector('small'), ability.short ?? ability.name);
}

function updateActionUi() {
  const inTown = state.mode === 'town';
  for (const slot of abilitySlots) {
    const action = slot.dataset.ability;
    const ability = combat.abilityFor(action);
    if (!ability) continue;
    if (action === 'attack') showMove(slot, ability);
    if (action === 'ultimate') {
      updateUltimateSlot(slot, ability);
      continue;
    }
    const remaining = state.actionCooldowns[action];
    const cdFill = remaining > 0
      ? THREE.MathUtils.clamp((remaining / combat.cooldownFor(action)) * 100, 0, 100)
      : 0;
    const townOnly = inTown && (action === 'heal' || action === 'guard');
    const reason = combat.blockReason(action, player ? aimFor(action) : null);
    const locked = reason === 'locked';
    slot.classList.toggle('is-cooling', remaining > 0);
    slot.classList.toggle('is-locked', locked);
    slot.classList.toggle('is-unusable', townOnly || !['cooldown', 'out-of-range', null].includes(reason));
    slot.classList.toggle('is-casting', player?.pendingAction === action);
    slot.classList.toggle('is-empowered', (action === 'attack' && (state.combat.frenzy > 0 || state.combat.crowd > 1 || state.combat.prey !== null || state.combat.crit > 0))
      || (action === 'guard' && state.combat.lifesteal > 0));
    setVariable(slot, '--cd-fill', `${cdFill.toFixed(1)}%`);
    const { count, state: label } = slotParts.get(slot);
    setText(count, remaining > 0 ? remaining.toFixed(1) : '');
    // How often the claws have gone in, because every time makes them faster.
    setText(label, action === state.combat.rampage?.slot ? 'STOP' : action === 'attack' && state.combat.crit > 0 ? `CRIT ×${state.combat.crit}` : action === 'attack' && state.combat.prey ? `×${state.combat.prey.shreds + 1}` : locked ? 'LOCKED' : remaining > 0 ? `${remaining.toFixed(1)}s` : 'READY');
    const hint = townOnly ? ' Available inside the crypt.' : ACTION_HINTS[reason] ?? '';
    setLabel(slot, `${ability.name}. Press ${slot.dataset.key}.${hint}`);
  }
}

function updateCastBar() {
  const ability = combat.abilityFor(player?.pendingAction);
  // The moves of key 1 are too quick for it.
  if (!isRunActive() || !ability || !isSpell(ability) || player.pendingAction === 'attack' || player.attackTimer <= 0) {
    castBar.classList.add('is-hidden');
    return;
  }
  const total = Math.max(0.01, player.currentCastDuration);
  const remaining = Math.max(0, player.attackTimer);
  const progress = THREE.MathUtils.clamp(1 - remaining / total, 0, 1);
  castBar.classList.remove('is-hidden');
  setVariable(castBar, '--cast-color', ability.color);
  setText(castBarLabel, ability.name.toUpperCase());
  setText(castBarTime, `${remaining.toFixed(1)}s`);
  setShare(castBarFill, progress);
}

const gearCard = createGearCard({
  slots: gearSlots, draftSlot, draftCount: $('#draft-count'), items: ITEM_DEFS, isCalm: () => settings.reducedMotion,
});
$('#draft-icon').innerHTML = ITEM_ICONS.healingDraft;
draftSlot.style.setProperty('--item-color', ITEM_DEFS.healingDraft.color);
const findCard = createFindCard({ root: findCardRoot, items: ITEM_DEFS });

// The hero's weapon glows in the color of the one they found.
const weaponColor = () => (state.gear.weapon ? ITEM_DEFS[state.gear.weapon.itemId].color : null);

function refreshGear() {
  gearBonuses = resolveGear(state.gear, ITEM_DEFS);
  player.setWeaponColor(weaponColor());
  showGear();
}

function showGear() {
  gearCard.refresh(state);
  if (state.gearScreenOpen) gearScreen.refresh();
}

// What the Bell Keeper leaves behind to wear.
const FIRST_FIND = Object.values(ENEMY_PROFILES).find(({ teaches }) => teaches)?.treasure;
let lesson = null;
let canLearnNow = false;
// In this run, or since it was loaded.
let hasDrunk = false;
let hasSeenGear = false;
const lessonsTold = new Set();

const isAtBell = () => state.mode === 'dungeon' && state.currentRoomId === WORLD_DATA.bell.roomId;

// Lights up the one button that the hero has not used yet and has a reason to.
function updateLesson() {
  // Whatever comes next waits until the screen is closed.
  if (state.heroScreenOpen || state.gearScreenOpen) return;
  const next = isRunUnderWay(state) ? nextLesson({
    vitality: state.playerHp / state.playerMaxHp,
    drafts: state.mode === 'dungeon' ? state.drafts : 0,
    hasDrunk,
    canLearn: canLearnNow,
    learned: state.learned,
    hasDrops: isAtBell() && lootDrops.some((drop) => !drop.collected && drop.zoneId === state.currentRoomId && pullOfDrop(drop) === 2),
    wearsFirstFind: state.gear.weapon?.itemId === FIRST_FIND,
    hasSeenGear,
  }) : null;
  if (next === lesson) return;
  lesson = next;
  heroButton.classList.toggle('is-calling', lesson === 'learn');
  draftSlot.classList.toggle('is-calling', lesson === 'drink');
  gearSlots.find(({ dataset }) => dataset.gear === 'weapon').classList.toggle('is-calling', lesson === 'look');
  if (lessonsTold.has(lesson)) return;
  lessonsTold.add(lesson);
  if (lesson === 'drink') queueToast('You are hurt. Press Q to drink a draft.', 3200, 'lesson');
  if (lesson === 'look') queueToast(`You wear a ${ITEM_DEFS[FIRST_FIND].name} now. Press I to look at your gear.`, 4600, 'lesson');
}

// Why the hero cannot drink right now, or null.
function drinkBlock() {
  if (state.mode !== 'dungeon') return 'You are safe here.';
  if (state.drafts === 0) return 'None left. Enemies drop them.';
  return combat.isSomeoneHurt() ? null : 'Vitality is already full.';
}

function drinkDraft() {
  if (!runInProgress() || state.paused || state.heroScreenOpen || renderingPaused) return;
  const reason = drinkBlock() ?? combat.drinkDraft(ITEM_DEFS.healingDraft.name);
  if (reason) {
    if (state.mode === 'dungeon' && !state.gearScreenOpen) setToast(reason, 1100);
    return;
  }
  hasDrunk = true;
  showGear();
}

function setGearScreenOpen(open) {
  if (open === state.gearScreenOpen || !runInProgress()) return;
  if (open && isAwaitingJourney) return;
  // Set before the other screen closes, or closing it would let the game run on.
  state.gearScreenOpen = open;
  if (open) setHeroScreenOpen(false);
  if (open && state.paused) setPaused(false);
  if (open) {
    hasSeenGear = true;
    // What it said about gear is on this screen, and about points on the button for K.
    toast.classList.remove('is-visible');
    waitingToasts.length = 0;
    gearScreen ??= createGearScreen({
      root: gearScreenRoot,
      items: ITEM_DEFS,
      getContext: () => ({
        hero: kit.hero, gear: state.gear, drafts: state.drafts, drinkBlock: drinkBlock(),
      }),
      onDrink: drinkDraft,
      onClose: () => setGearScreenOpen(false),
    });
  }
  coverGame(gearScreenRoot, open);
  if (open) gearScreen.refresh({ focus: true });
  diagnostics?.publish(true);
}

// Puts a screen over the game, or takes it away again. Nothing behind it moves or
// can be clicked.
function coverGame(root, open) {
  clearInputState();
  controls.enabled = isRunActive() && !renderingPaused;
  root.classList.toggle('is-hidden', !open);
  if (open) castBar.classList.add('is-hidden');
  for (const element of app.children) {
    // Inert text is not read out, and a hero's first words are a toast.
    if (element !== root && element !== toast) element.inert = open;
  }
  if (open) return;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (state.teleporting && trailTimeout === null && !renderingPaused) enterDungeon();
}

const createLootModel = createLootModels(ITEM_DEFS);

// `value` says how strong a piece of gear is. What the hero has put down is `discarded`.
function createLootVisual({ itemId, value = 0, discarded = false }, position) {
  const zoneId = zoneAtPosition(position)?.id ?? state.currentRoomId;
  const root = createLootModel(itemId);
  root.position.copy(position);
  root.position.y = 0.36;
  zoneRenderGroups.get(zoneId).add(root);
  const drop = {
    itemId,
    value,
    zoneId,
    root,
    position: position.clone(),
    phase: Math.random() * Math.PI * 2,
    age: 0,
    collected: false,
    discarded,
  };
  lootDrops.push(drop);
  return drop;
}

function spawnLootDrop(enemy) {
  if (enemy.lootDropped) return;
  enemy.lootDropped = true;
  const itemId = lootFor(enemy, ENEMY_PROFILES);
  if (!itemId) return;
  createLootVisual({ itemId }, enemy.root.position);
  spawnCombatText(enemy.root.position, 'DRAFT', ITEM_DEFS[itemId].color, enemy.height + 0.55);
}

// What the room holds for whoever has cleared it lies where the last enemy fell.
function spawnFind(enemy) {
  const find = findIn(WORLD_DATA, {
    seed: state.seed, roomId: enemy.roomId, enemies: [...behind.foes, ...enemies], kit,
  });
  if (!find) return;
  const { name, color } = ITEM_DEFS[find.itemId];
  createLootVisual(find, enemy.root.position);
  spawnBurst(enemy.root.position, tempColor.set(color).getHex(), 24);
  spawnCombatText(enemy.root.position, name.toUpperCase(), color, enemy.height + 0.9);
}

const pullOfDrop = (drop) => pullOf(drop, state, ITEM_DEFS);

// `pull` leaves out whatever key E wants more or less than this.
function nearestLootDrop(maxDistance = Infinity, pull = null) {
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const drop of lootDrops) {
    if (drop.collected || !visibleZoneIds.has(drop.zoneId) || (pull !== null && pullOfDrop(drop) !== pull)) continue;
    const distance = player.root.position.distanceTo(drop.position);
    if (distance < nearestDistance) {
      nearest = drop;
      nearestDistance = distance;
    }
  }
  return nearest;
}

// Whoever pressed E hears about it at once. Otherwise it is news that can wait.
function collectLootDrop(drop, say = queueToast) {
  if (!drop || drop.collected) return;
  const item = ITEM_DEFS[drop.itemId];
  const worn = state.gear[item.kind];
  drop.collected = true;
  drop.root.removeFromParent();
  const before = takeUp(state, drop, ITEM_DEFS);
  if (before) createLootVisual({ ...before, discarded: true }, drop.position);
  spawnBurst(drop.position, tempColor.set(item.color).getHex(), 16);
  addCameraFeedback(0.025, 0.35);
  if (item.kind === 'draft') {
    showGear();
    playSfx('pickup');
    say(`${item.name} packed: ${state.drafts} of ${MOST_DRAFTS}. Press Q to drink.`, 2200, 'drafts');
    return;
  }
  refreshGear();
  playSfx('equip');
  const was = worn && item.kind !== 'relic' ? ` Before: ${pieceNumber(ITEM_DEFS[worn.itemId], worn.value)}.` : '';
  say(`${item.name}. ${pieceText(item, drop.value)}${was}`, 3200, item.kind);
}

function updateLootDrops(delta) {
  for (const drop of lootDrops) {
    if (drop.collected || !visibleZoneIds.has(drop.zoneId)) continue;
    drop.age += delta;
    drop.phase += delta * 2.2;
    drop.root.position.y = 0.38 + Math.sin(drop.phase) * 0.09;
    drop.root.rotation.y += delta * 0.85;
  }
}

function updateAutoLoot() {
  if (!settings.autoLoot || !canPlay() || state.mode !== 'dungeon' || !state.started) return;
  for (const drop of lootDrops) {
    if (drop.collected || !visibleZoneIds.has(drop.zoneId)) continue;
    if (drop.age < AUTO_LOOT_DELAY) continue;
    if (player.root.position.distanceTo(drop.position) > INTERACT_RADII.loot) continue;
    // At the bell, one lesson after the other says what it is.
    if (verdictOn(drop, state, ITEM_DEFS) === 'take') collectLootDrop(drop, lesson !== null && isAtBell() ? () => {} : queueToast);
  }
}

function nearestClosedChest(maxDistance = Infinity) {
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const chest of state.chests) {
    if (chest.opened || !visibleZoneIds.has(chest.roomId)) continue;
    const distance = player.root.position.distanceTo(chest.position);
    if (distance < nearestDistance) {
      nearest = chest;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function nearestClosedGate(maxDistance = Infinity) {
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const gate of state.gates) {
    if (gate.open || !gate.roomIds.includes(state.currentRoomId)) continue;
    const distance = player.root.position.distanceTo(gate.position);
    if (distance < nearestDistance) {
      nearest = gate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function findGate(corridorId) {
  return state.gates.find((candidate) => candidate.corridorId === corridorId);
}

function clearEnemies(filter = () => true) {
  if (!isRunActive() || state.mode !== 'dungeon') return;
  let last = null;
  for (const enemy of enemies) {
    if (enemy.dead || !filter(enemy)) continue;
    last = enemy;
    enemy.hp = 0;
    enemy.dead = true;
    enemy.pendingEnemyAttack = null;
    enemy.root.visible = false;
  }
  if (last) combat.roomCleared(last);
}

const livingIn = (roomId) => livingEnemiesInRoom(roomId).length;

function gateVerdict(gate, crossing) {
  return evaluateGateOpen({
    gate,
    corridor: gate.corridor,
    currentRoomId: state.currentRoomId,
    livingIn,
    crossing,
    seals: state.seals,
    archiveKey: state.archiveKey,
    isOpened,
    tales: WORLD_DATA.tales,
  });
}

function gateOpenVerdict(gate) {
  const { x, z } = player.root.position;
  return gateVerdict(gate, gateCrossing({ x, z, room: ZONE_BY_ID.get(state.currentRoomId), gates: state.gates }));
}

const GATE_LOCK_KIND_BY_CODE = {
  warded: 'enemies',
  'both-seals': 'seals',
  'west-seal': 'seals',
  'east-seal': 'seals',
  'archive-key': 'archive',
  'both-halves': 'seals',
  'everyone-safe': 'seals',
  'other-side': 'shut',
};

const gateLockKind = (gate) => GATE_LOCK_KIND_BY_CODE[gateVerdict(gate, false).code] ?? null;

// Gates that the rules have just closed.
function showClosed(closed) {
  for (const { gate, fromRoomId, toRoomId } of closed) {
    gateFrames.mountOn(gate, fromRoomId, toRoomId);
    gate.root.visible = true;
    if (gate.blocker) gate.blocker.visible = true;
    gateFx?.setClosedImmediate(gate);
  }
}

function openGate(gate) {
  if (!canPlay() || state.mode !== 'dungeon') return;
  const verdict = gateOpenVerdict(gate);
  if (!verdict.ok) {
    if (verdict.message) setToast(verdict.message, 1800);
    return;
  }
  showClosed(applyGateOpen(state.gates, gate, state.currentRoomId));
  gateFrames.showFrame(gate, gate.fromRoomId, true);
  gateFrames.showFrame(gate, gate.toRoomId, true);
  // Keep archway visible at the opening side so the iron leaves swing into the corridor.
  gateFrames.moveTo(gate, gate.fromRoomId);
  gate.root.visible = true;
  if (gate.blocker) gate.blocker.visible = false;
  const swingAxis = gate.travelsAlongZ ? 'z' : 'x';
  gate.swingSign = Math.sign(
    roomCenter(ZONE_BY_ID.get(gate.toRoomId))[swingAxis]
    - roomCenter(ZONE_BY_ID.get(gate.fromRoomId))[swingAxis],
  ) || 1;
  updateZoneVisibility(state.currentRoomId, true);
  const destination = ZONE_BY_ID.get(gate.toRoomId);
  playSfx('room');
  spellShow.parted(gate.position, gate.travelsAlongZ, moodFor(moodKeyFor(gate.toRoomId)).beam);
  addCameraFeedback(0.045, 0.7);
  spawnCombatText(gate.position, 'GATE OPEN', '#c9b2f0', 2.1);
  setToast(`${destination?.label ?? 'The next chamber'} emerges from the dark.`);
}

function chestBlockReason(chest) {
  return evaluateChestBlock({ chest, enemies, roomBranch: ROOM_BRANCH });
}

// Objective ladder, first match wins. Each row is the full rule for one
// stage of the delve; adding a stage is a row, not another else-if.
const foundSoFar = () => `${state.openedChests} of ${WORLD_DATA.chests.length} caches found.`;
const DEFEATS = {
  crypt: { title: 'The crypt wins', last: 'The lanterns go dark.' },
  shore: { title: 'The sea keeps you', last: 'The tide comes in.' },
  ravenrest: { title: 'Ravenrest falls', last: 'The last window goes dark.' },
};
const DEFEAT_ART = {
  crypt: '/assets/scenes/defeat-crypt.webp',
  shore: '/assets/scenes/defeat-shore.webp',
  ravenrest: '/assets/scenes/defeat-ravenrest.webp',
};
const OUTCOMES = [
  {
    when: () => state.finished,
    title: 'The crown is back',
    detail: () => 'Both halves lie in the Warden\'s grave again, and nothing walks.',
  },
  {
    when: () => state.failed,
    title: () => DEFEATS[state.chapter].title,
    detail: () => 'Take a breath, then try the route again.',
  },
];
const CRYPT_LADDER = [
  {
    when: () => !state.started,
    title: 'Enter the crypt',
    detail: () => 'A seal lies at the end of the western wing, and another in the east. Take them in any order.',
  },
  {
    when: () => isAtBell() && livingIn(state.currentRoomId) > 0,
    title: 'Defeat the Bell Keeper',
    detail: () => 'It stands before the bell, all alone, and it is worth a skill point.',
  },
  {
    when: () => isAtBell() && lesson === 'learn',
    title: 'Learn a skill',
    detail: () => 'Press K, or click on the glowing button at the top. Skills change how you fight.',
  },
  {
    when: () => isAtBell() && lesson === 'pick-up',
    title: 'Pick up what it dropped',
    detail: () => (settings.autoLoot ? 'Walk over it. Weapons and armour go on by themselves if they are better.' : 'Stand next to it and press E. A weapon goes on at once.'),
  },
  {
    when: () => isAtBell() && lesson === 'look',
    title: 'Look at your gear',
    detail: () => 'Press I, or click on the glowing weapon in the corner. It also says what your drafts are for.',
  },
  {
    when: () => !hasBranchSeals(state.seals),
    title: 'Claim the two seals',
    detail: () => {
      const wing = (branch) => (state.seals[branch] ? 'seal claimed' : `${guardiansInBranch(branch)} guardians`);
      const second = state.seals.west !== state.seals.east ? ' The wing you left for last has woken up.' : ' Pick a wing. The other one grows stronger.';
      return `West: ${wing('west')}. East: ${wing('east')}.${second}`;
    },
  },
  {
    when: () => !state.archiveKey,
    title: () => (livingIn('northLibrary') > 0 ? 'Reach the Silent Archive' : 'Claim the Archive key'),
    detail: () => (livingIn('northLibrary') > 0
      ? 'The northern gate in the Bell Hub is open. The Archive lies west of the crossing.'
      : 'It lies in the cache at the far end of the Archive.'),
  },
  {
    when: () => livingIn('northEcho') > 0,
    title: 'Cross the Hall of Echoes',
    detail: () => 'The key opens the Archive\'s eastern door. Watch the spikes in the floor.',
  },
  {
    when: () => livingIn('wardenKeep') > 0,
    title: 'Defeat the Crypt Warden',
    detail: () => 'Step out of the marks on the floor, and break its casts with key 2.',
  },
  {
    when: () => !isOpened('warden-spoils'),
    title: 'Claim the Warden\'s spoils',
    detail: () => 'The reliquary beside the stairs is no longer sealed.',
  },
  {
    when: () => regionOf(state.currentRoomId) === 'crypt',
    title: 'Climb out of the crypt',
    detail: () => 'The stairs behind the Warden\'s throne lead up into the Gloamwood.',
  },
  {
    when: () => livingIn('forestStones') > 0,
    title: 'Find the road through the Gloamwood',
    detail: () => (livingIn('forestGlade') + livingIn('forestCamp') > 0
      ? 'The road home runs past the raiders\' camp. Somebody rested by the stairs here, long before you.'
      : 'Gloamwing nests among the old stones. There is no way around it.'),
  },
  {
    when: () => true,
    title: 'Go home',
    detail: () => `${foundSoFar()} Ravenrest's lights are at the end of the road.`,
  },
];

const SHORE_LADDER = [
  {
    when: () => livingIn('shoreCamp') > 0,
    title: 'Follow Wren\'s chart',
    detail: () => 'The coves lead west along the dunes, then back past the wreckers\' camp. Mother Gall lets nobody through for free.',
  },
  {
    when: () => livingIn('shoreHarbor') > 0,
    title: 'Reach the Old Harbor',
    detail: () => 'The cross on the chart is here. One ship still lies at the docks, and so does whatever sank the others.',
  },
  {
    when: () => livingIn('shoreWreck') > 0,
    title: 'Win back the other half',
    detail: () => 'Captain Pell has Wren\'s half of the crown. Cross the pier, then follow the wrecks west. His bell calls up the crew.',
  },
  {
    when: () => !isOpened('captain-chest'),
    title: 'Open the captain\'s chest',
    detail: () => 'The other half of the crown is inside.',
  },
  {
    when: () => true,
    title: 'Go home',
    detail: () => `${foundSoFar()} The cliff path behind the wreck leads up to Ravenrest.`,
  },
];

const stillOut = () => WORLD_DATA.tales.filter((tale) => tale.gift && !isSafe(tale, livingIn));
const RAVENREST_LADDER = [
  {
    when: () => livingIn('ravenGate') > 0,
    title: 'Get into the village',
    detail: () => 'The dead came for the crown while you were away. Most people are safe at the mill. Rowan, Elin, and Vale are not.',
  },
  {
    when: () => stillOut().length > 0,
    title: 'Bring everyone to safety',
    detail: () => `Still out there: ${stillOut().map(({ name, roomId }) => `${name} (${ZONE_BY_ID.get(roomId).label})`).join(', ')}. Whoever you save helps you.`,
  },
  {
    when: () => livingIn('ravenSquare') > 0,
    title: 'Face the Warden',
    detail: () => 'It has come up for its crown, and it waits in the village square. Everyone you saved is behind you.',
  },
  {
    when: () => !isOpened('crown-rest'),
    title: 'Return the crown',
    detail: () => 'The Warden\'s grave lies open in the middle of the square. Lay both halves of the crown in it.',
  },
  {
    when: () => true,
    title: 'It is over',
    detail: () => 'The crown is back, and every one of the dead lies down.',
  },
];

const VILLAGE_LADDER = [
  {
    when: () => state.chapter === 'crypt',
    title: 'Find the hunter',
    detail: () => 'The dead are walking. Speak with Ranger Rowan at the archery yard to enter the Forgotten Crypt.',
  },
  {
    when: () => state.chapter === 'home',
    title: 'Talk to Wren',
    detail: () => 'They wait by the arch gate. The others have something to say as well.',
  },
  {
    when: () => !state.chartRead,
    title: 'Show Vale what you took',
    detail: () => 'Half a crown and a torn sea chart lay in the Warden\'s chest. Tinker Vale, by the forge, may know what they are.',
  },
  {
    when: () => true,
    title: 'Take the coast road',
    detail: () => 'Spend your skill points with K, then ask Guard Elin to open the road to Saltgrave Shore.',
  },
];

function currentObjective() {
  const ladder = state.mode === 'town' ? VILLAGE_LADDER : { crypt: CRYPT_LADDER, shore: SHORE_LADDER, ravenrest: RAVENREST_LADDER }[state.chapter];
  const { title, detail } = [...OUTCOMES, ...ladder].find((entry) => entry.when());
  return { title: typeof title === 'function' ? title() : title, detail: detail() };
}

function updateQuestUi() {
  const { title, detail } = currentObjective();
  setText(objective, title);
  setText(objectiveDetail, detail);
  const threats = state.mode === 'town' ? 0 : livingIn(state.currentRoomId);
  setText(threatValue, state.mode === 'town' ? 'SAFE' : threats > 0 ? `${threats} HERE` : 'CLEAR');
}

const isNear = ({ roomId, position: [x, z] }, reach) => roomId === state.currentRoomId
  && Math.hypot(player.root.position.x - x, player.root.position.z - z) <= reach;
const nearbyPassage = () => WORLD_DATA.passages.find((passage) => isNear(passage, INTERACT_RADII.passage)) ?? null;
const passageBlockReason = (passage) => passageBlock({
  passage, living: livingIn(state.currentRoomId), isOpened,
});

// The prompt and E key use the same interaction priority.
function interactionCandidate() {
  const wanted = nearestLootDrop(INTERACT_RADII.loot, 2);
  if (wanted) return { kind: 'loot', item: wanted };
  // A relic that was put down here waits until there is nothing else to do.
  const loot = nearestLootDrop(INTERACT_RADII.loot, 1);
  const chest = nearestClosedChest(INTERACT_RADII.chest);
  if (chest && (!loot || !chestBlockReason(chest))) return { kind: 'chest', item: chest };
  const gate = nearestClosedGate(INTERACT_RADII.gate);
  if (gate && (!loot || gateOpenVerdict(gate).ok)) return { kind: 'gate', item: gate };
  const passage = nearbyPassage();
  if (passage && (!loot || !passageBlockReason(passage))) return { kind: 'passage', item: passage };
  if (isNear(WORLD_DATA.bell, INTERACT_RADII.bell) && (!loot || !bellBlock(state))) return { kind: 'bell', item: WORLD_DATA.bell };
  const tale = tales.nearest(player.root.position);
  if (tale) return { kind: 'tale', item: tale };
  return loot ? { kind: 'loot', item: loot } : null;
}

// Whether E was pressed once at the bell. The second press rings it.
let bellAsked = false;

// Why the hero leaves something lying in front of them, or null.
function leftoverHint() {
  const drop = nearestLootDrop(INTERACT_RADII.loot, 0);
  if (!drop) return null;
  const { name, kind } = ITEM_DEFS[drop.itemId];
  if (kind === 'draft') return `You carry ${MOST_DRAFTS} drafts. Press <kbd>Q</kbd> to drink one.`;
  const worn = state.gear[kind];
  return `${name} ${pieceNumber(ITEM_DEFS[drop.itemId], drop.value)}: no better than your ${pieceNumber(ITEM_DEFS[worn.itemId], worn.value)}`;
}

// What key E would do here, or why it would not.
function interactionHint(candidate) {
  const press = (what) => `Press <kbd>E</kbd> ${what}`;
  if (state.mode === 'town') {
    if (state.teleporting) return state.chapter === 'shore' ? 'Elin is opening the coast road…' : 'The hunter is opening the crypt path…';
    const npc = npcInReach();
    return npc && press(`to speak with ${npc.name}`);
  }
  const { kind, item } = candidate ?? {};
  if (kind !== 'bell') bellAsked = false;
  switch (kind) {
    case undefined:
      return leftoverHint();
    case 'loot':
      return press(verdictOn(item, state, ITEM_DEFS) === 'ask'
        ? `to wear ${ITEM_DEFS[item.itemId].name} instead`
        : `to pick up ${ITEM_DEFS[item.itemId].name}`);
    case 'chest':
      return press(item.id === 'crown-rest' ? 'to put the crown back' : `to open ${item.name.toLowerCase()}`);
    case 'passage':
      return passageBlockReason(item) ?? press(`to take ${item.name}`);
    case 'bell':
      if (bellBlock(state)) return null;
      return press(bellAsked
        ? `again to take back every point in ${skillsLearned()} ${skillsLearned() === 1 ? 'skill' : 'skills'}`
        : 'to ring the bell and learn your skills anew');
    case 'tale': {
      const { kind: tale, name, told, lines } = item;
      return press(tale === 'person' ? `to speak with ${name}` : told > 0 && told < lines.length ? 'to turn it over' : `to read the ${name.toLowerCase()}`);
    }
    default: {
      const verdict = gateOpenVerdict(item);
      if (!verdict.ok) return verdict.message;
      const destinationId = item.roomIds.find((id) => id !== state.currentRoomId);
      const { sign } = item.corridor;
      const way = press(`to open the way to ${(ZONE_BY_ID.get(destinationId)?.label ?? 'the next chamber').toLowerCase()}`);
      return sign && livingIn(destinationId) > 0
        ? `${way}<span class="interaction-warning">HARD FIGHT · ${sign.name}. ${sign.detail} Worth a skill point, and you may skip it.</span>`
        : way;
    }
  }
}

function updateInteractionUi() {
  const candidate = isRunActive() && state.mode === 'dungeon' ? interactionCandidate() : null;
  const hint = isRunActive() ? interactionHint(candidate) : null;
  interaction.classList.toggle('is-hidden', !hint);
  if (hint) setHtml(interaction, hint);
  // Key E would swap the hero's relic for this one.
  if (candidate?.kind === 'loot' && verdictOn(candidate.item, state, ITEM_DEFS) === 'ask') findCard.show(candidate.item, state.gear.relic);
  else findCard.hide();
}

function updateInterface(delta, force = false) {
  state.uiTimer -= delta;
  if (!force && state.uiTimer > 0) return;
  state.uiTimer = 0.1;
  updateHealthUi();
  updateActionUi();
  updateTargetUi();
  updateLesson();
  updateQuestUi();
  updateInteractionUi();
  diagnostics?.publish();
}

function spawnBurst(position, color = 0xf0c071, count = 12) {
  spellShow.sparkle(position, color, count);
}

function spellTargetPosition(target, position) {
  return position.copy(target.root.position).setY(target.root.position.y + target.height * 0.56);
}

const TRAIL_SECONDS = 0.022;
const LAUNCH_SOUNDS = { silence: 'arrow-launch' };

// Flies a bolt from the hands of the hero, and calls `arrive` when it gets there.
function spawnSpellProjectile(slot, ability, target, arrive) {
  spellOrigin.set(0, 1.14, 0.66);
  player.root.localToWorld(spellOrigin);
  const destination = spellTargetPosition(target, new THREE.Vector3());
  const visual = projectilePool?.acquire(ability.projectile, spellOrigin) ?? null;
  if (visual) {
    visual.root.position.y -= combatFxRoot.position.y;
    visual.root.lookAt(destination);
  }
  spellProjectiles.push({
    projectile: ability.projectile,
    visual,
    target,
    arrive,
    start: spellOrigin.clone(),
    destination,
    duration: projectileFlightSeconds(ability.projectile, spellOrigin.distanceTo(destination)),
    life: 0,
    trailTimer: 0,
  });
  playSfx(LAUNCH_SOUNDS[ability.projectile] ?? `${ability.projectile}-launch`);
}

function updateSpellProjectiles(delta) {
  for (let index = spellProjectiles.length - 1; index >= 0; index -= 1) {
    const projectile = spellProjectiles[index];
    projectile.life += delta;
    const progress = THREE.MathUtils.clamp(projectile.life / projectile.duration, 0, 1);
    const { destination } = projectile;
    if (!projectile.target.dead) spellTargetPosition(projectile.target, destination);
    if (projectile.visual) {
      const { root, core } = projectile.visual;
      root.position.lerpVectors(projectile.start, destination, progress);
      // Effects stand lower in the village than the world they are measured in.
      root.position.y -= combatFxRoot.position.y;
      root.lookAt(destination);
      core.rotation.z += delta * 9;
      projectile.trailTimer -= delta;
      if (projectile.trailTimer <= 0) {
        projectile.trailTimer = settings.reducedMotion ? TRAIL_SECONDS * 3 : TRAIL_SECONDS;
        spellShow.trail(projectile.projectile, root.position);
      }
    }
    if (progress < 1) continue;
    projectilePool?.release(projectile.visual);
    spellProjectiles.splice(index, 1);
    projectile.arrive();
    if (!isRunActive()) return;
  }
}

// The numbers behind a zone, which can be one part of an ability. See lasting.js.
const rulesOfZone = ({ part }, ability) => (part ? { radius: ability.radius, ...ability[part] } : ability);

// Everyone a spell can leave something on.
const dummyShown = [];
function foesShown() {
  if (state.mode === 'dungeon') return enemies;
  dummyShown.length = 0;
  if (townDummy) dummyShown.push(townDummy);
  return dummyShown;
}

const LASTING_EFFECT_SECONDS = 0.05;
let lastingEffectTimer = 0;

// An ultimate can make a giant of anybody, and some grow with every kill.
// Small for a moment, whenever a Druid is only a sprout.
const SPROUT_SIZE = 0.3;
const sizeOfHero = () => combat.size() * (state.combat.sprout ? SPROUT_SIZE : 1);

// Effects that last as long as a buff or a status, topped up 20 times a second.

function updateLastingEffects(delta) {
  lastingEffectTimer -= delta;
  if (lastingEffectTimer > 0) return;
  lastingEffectTimer = LASTING_EFFECT_SECONDS;
  const { position } = player.root;
  const { combat: effect } = state;
  if (effect.frenzy > 0) spellShow.raging(position);
  if (effect.lifesteal > 0) spellShow.thirsting(position);
  if (effect.safe > 0) spellShow.untouched(position);
  if (effect.mad) spellShow.mad(position);
  if (effect.charges > 0) spellShow.electrified(position, effect.charges);
  if (effect.shell > 0) spellShow.freezing(position);
  if (effect.forward > 0) spellShow.racing(position);
  if (effect.plates) spellShow.regrowing(position);
  if (kit.passives.tooHot && state.combatStarted) spellShow.hotToTouch(position);
  for (const { companion, root } of companionActors) {
    if (!companion || companion.down) continue;
    if (combat.isAlpha(companion)) spellShow.enormous(root.position);
    else if (effect.wild > 0) spellShow.feral(root.position);
    if (companion.definition.shelter) spellShow.sheltered(root.position);
    if (companion.definition.tint) spellShow.iceCold(root.position);
  }
  for (const zone of effect.zones) {
    const ability = combat.abilityFor(zone.slot, zone.move);
    if (ability) spellShow.linger(zone.part ?? ability.icon, zone, rulesOfZone(zone, ability));
  }
  const { whiteHot } = kit.style;
  for (const enemy of foesShown()) {
    if (enemy.dead || !enemy.root.visible) continue;
    if (whiteHot && enemy.flames >= whiteHot.at) spellShow.glowed(enemy.root.position);
    if (enemy.frostbitten) spellShow.frostbitten(enemy.root.position);
    if (enemy.awake && kit.passives.slowWorld && combat.paceOf(enemy) < 1) spellShow.slowTime(enemy.root.position);
    if (enemy.burnTimer > 0) spellShow.burning(enemy.root.position);
    if (enemy.bleedTimer > 0) spellShow.bleeding(enemy.root.position);
    if (enemy.rootTimer > 0 && !kit.hero.forms) spellShow.heldFast(enemy.root.position);
    if (enemy.exposeTimer > 0 && kit.passives.dive) spellShow.soaked(enemy.root.position, enemy.height);
    else if (enemy.exposeTimer > 0) spellShow.exposed(enemy.root.position);
    if (enemy.frozenTimer > 0) spellShow.freezing(enemy.root.position);
    if (enemy.slowTimer > 0) spellShow.slowed(enemy.root.position);
    if (enemy.stunTimer > 0) spellShow.dazed(enemy.root.position, enemy.height, state.elapsed);
    if (enemy.pendingEnemyAttack?.kind === 'cast') spellShow.casting(enemy.root.position, enemy.pendingEnemyAttack.color);
  }
}

const SLOW_EFFECT_SECONDS = 0.5;
let slowEffectTimer = 0;

// What marks a place rather than a moment: loot on the floor, and a boss.
function updateSlowEffects(delta) {
  slowEffectTimer -= delta;
  if (slowEffectTimer > 0) return;
  slowEffectTimer = SLOW_EFFECT_SECONDS;
  for (const drop of lootDrops) {
    if (!drop.collected && visibleZoneIds.has(drop.zoneId)) spellShow.glimmer(drop.position, ITEM_DEFS[drop.itemId].color);
  }
  for (const enemy of enemies) {
    if (enemy.impaled && !enemy.dead && enemy.root.visible) spellShow.spikeStays(enemy.root.position, enemy.height);
    if (enemy.boss && !enemy.dead && enemy.root.visible && !isDisguised(enemy)) spellShow.looming(enemy.root.position, enemy.body.aura, enemy.phase > 0);
  }
}

let mistTimer = 0;

// Low mist drifting through the room the hero is in.
function updateMist(delta) {
  mistTimer -= delta;
  if (mistTimer > 0 || settings.reducedMotion) return;
  mistTimer = 0.38;
  const room = ZONE_BY_ID.get(state.currentRoomId);
  spellShow.mist({
    x: THREE.MathUtils.lerp(room.minX + 1.5, room.maxX - 1.5, Math.random()),
    z: THREE.MathUtils.lerp(room.minZ + 1.5, room.maxZ - 1.5, Math.random()),
  }, moodLighting.mist);
}

// Only the model turns, not the hero.
let whirlSeconds = 0;

function spinHero(seconds) {
  if (seconds === 0) stopWhirl();
  else if (!settings.reducedMotion) whirlSeconds = seconds;
}

function stopWhirl() {
  whirlSeconds = 0;
  player.visual.rotation.y = 0;
}

// Only the model leaves the floor. The hero lands exactly when the blow does.
const hop = { height: 0, seconds: 0, age: 0, ground: 0 };

function startHop(height, seconds) {
  if (hop.height === 0) hop.ground = player.visual.position.y;
  Object.assign(hop, { height, seconds, age: 0 });
}

function endHop() {
  if (hop.height > 0) player.visual.position.y = hop.ground;
  hop.height = 0;
}

function updateHop(delta) {
  if (hop.height === 0) return;
  hop.age += delta;
  const share = hop.age / hop.seconds;
  if (share >= 1) endHop();
  else player.visual.position.y = hop.ground + hop.height * 4 * share * (1 - share);
}

// Ends whatever the hero was doing, including what is still in the air, so none
// of it carries over to another hero, another place, or the end of the run.
function stopHeroAction() {
  cancelApproach();
  player.pendingAction = null;
  player.attackTarget = null;
  player.attackTimer = 0;
  player.attackLock = 0;
  player.attackCooldown = 0;
  for (const projectile of spellProjectiles.splice(0)) projectilePool.release(projectile.visual);
  bladeTrail.clear();
  ghostPack.clear();
  berserkerProps.clear();
  knightProps.clear();
  mageProps.clear();
  huntProps.clear();
  seaProps.clear();
  wearIron(player, false);
  player.glide = null;
  stopWhirl();
  endHop();
  dungeonLights.endFlash();
}

function updateWhirl(delta) {
  if (whirlSeconds <= 0) return;
  whirlSeconds = Math.max(0, whirlSeconds - delta);
  const left = whirlSeconds / WHIRL_SECONDS;
  player.visual.rotation.y = -Math.PI * 4 * left * left;
}

function updateAbilityVisuals(delta) {
  projectilePool.updateTime(state.elapsed);
  updateSpellProjectiles(delta);
  if (!isRunActive()) return;
  updateForm(delta);
  updateWhirl(delta);
  updateHop(delta);
  ghostPack.update(delta, spellShow.haunted);
  ultimateShow.update(delta, state.combat.ultimate?.middle);
  growToward(player.root, sizeOfHero(), delta);
  berserkerProps.setStones(state.combat.stones);
  berserkerProps.update(delta, player.root.position);
  knightProps.update(delta, player.root, combat.lightLeft(), combat.guards());
  mageProps.update(delta, player.root, foesShown(), {
    spirits: kit.passives.spirit?.count ?? 0, companions: state.companions, isFrozen: state.combat.shell > 0, isRacing: state.combat.forward > 0,
  });
  huntProps.update(delta, player.root, {
    isBowUp: state.combat.bow > 0,
  });
  seaProps.update(delta, player.root, {
    guards: kit.passives.rayGuard?.count ?? 0, guardRadius: kit.passives.rayGuard?.radius, room: state.mode === 'dungeon' ? ZONE_BY_ID.get(state.currentZoneId) : null,
  });
  frostCages.update(delta, state.elapsed, foesShown(), (position) => spawnBurst(position, 0xbfefff, 14));
  wearIron(player, state.combat.giant > 0);
  bladeTrail.update(delta, player.handWeapon, player.root.position);
  wardDome.update(delta, state.playerBuffTimer, player.root.position);
  updateLastingEffects(delta);
}

function spawnCombatText(position, text, color = '#f3d093', height = 1.55, kind = 'callout') {
  combatTextPool.spawn(position, text, color, height, kind);
}

function updateCombatTexts(delta) {
  combatTextPool.update(delta, camera, viewport);
}

// Every boss and champion has a picture. A test checks that.
const portraitOf = ({ profileKey }) => `/assets/bosses/${profileKey}.webp`;

let bossShown = null;

// A boss or champion who has seen the hero gets a bar of their own.
function updateBossBar() {
  const boss = state.mode === 'dungeon' && !state.finished
    ? enemies.find((enemy) => (enemy.boss || enemy.champion) && !enemy.dead && enemy.awake && isEnemyAccessible(enemy)) ?? null
    : null;
  if (boss !== bossShown) {
    bossShown = boss;
    bossBar.classList.toggle('is-hidden', !boss);
    if (boss) {
      playSfx('growl');
      bossName.textContent = boss.name;
      showPicture(bossPortrait, portraitOf(boss));
      const { title, moves, phases = [] } = ENEMY_PROFILES[boss.profileKey];
      if (showsPictures()) bossCard.show({ id: boss.id, profileKey: boss.profileKey, name: boss.name, title, color: colorOf({ moves }) });
      // A stripe where each phase begins.
      bossBar.querySelectorAll('i').forEach((mark, index) => {
        mark.classList.toggle('is-hidden', !phases[index]);
        if (phases[index]) mark.style.left = `${phases[index].below * 100}%`;
      });
    }
  }
  if (!boss) return;
  setShare(bossFill, boss.hp / boss.maxHp);
  setShare(bossShield, boss.maxShield > 0 ? boss.shield / boss.maxShield : 0);
  const attack = boss.pendingEnemyAttack;
  const note = attack?.shapes ? (isInterruptibleAttack(attack) ? `${attack.label} · break it with ${breaker()}` : attack.label)
    : boss.shield > 0 ? `Shielded · break it with ${breaker()}` : boss.stunTimer > 0 ? 'Dazed · hit it now' : '';
  setText(bossNote, note);
  bossBar.classList.toggle('is-casting', Boolean(attack?.shapes));
  bossBar.classList.toggle('is-faint', ultimateShow.isTowering);
}

// A chest that has not bitten anyone looks like any other chest.
const isDisguised = (enemy) => ENEMY_PROFILES[enemy.profileKey].disguised === true && !enemy.awake;

// The gate to a champion says what waits behind it, before anyone opens it.
function updateGateSign() {
  const near = state.mode === 'dungeon' && state.gates.find(({ open, position, corridor: { sign, connects } }) => (
    sign && !open && state.currentRoomId === connects[0] && livingIn(connects[1]) > 0 && player.root.position.distanceTo(position) < 9));
  // Someone who turned the camera away sees no sign.
  if (!near) gateSign.classList.add('is-hidden');
  else if (nameplates.sign(gateSign, near.position)) setText(gateSignName, near.corridor.sign.name);
}

function updateNameplates() {
  const isNear = ({ root }, reach) => root.visible && player.root.position.distanceTo(root.position) <= reach;
  const namePerson = (person, isWanted, reach = 15) => {
    if (isNear(person, reach)) nameplates.person(person, isWanted);
    else nameplates.hide(person);
  };
  if (state.mode === 'town') {
    const wanted = storyRole(state);
    for (const npc of townNpcs) namePerson(npc, npc.role === wanted);
    namePerson(townDummy, selectedTarget === townDummy, 16);
    return;
  }
  for (const enemy of enemies) {
    // Whoever is still asleep behind an open gate has no name yet.
    // A boss has the bar at the top of the screen.
    if (enemy.dead || enemy === bossShown || !isNear(enemy, 11) || !isEnemyAccessible(enemy) || isDisguised(enemy)) nameplates.hide(enemy);
    else nameplates.enemy(enemy, { isAlerted: enemy.awake && state.combatStarted, isSelected: selectedTarget === enemy });
  }
  for (const beast of companionActors) {
    if (!beast.companion || beast.companion.down || !beast.root.visible) nameplates.hide(beast);
    else nameplates.companion(beast);
  }
  for (const person of tales.people) namePerson(person, true);
}

// --- Combat presentation -------------------------------------------------
//
// combat.js decides what happens; everything here shows it.

const ACTOR_OF = (entity) => (entity === 'hero' ? player : entity.actor ?? entity);
// A plain { x, z } is a place already.
const positionOf = (entity) => ACTOR_OF(entity).root?.position ?? entity;

const combat = createCombat({
  getState: () => state,
  getKit: () => kit,
  renewKit: () => { kit = resolveKit(HEROES, state); },
  getGear: () => gearBonuses,
  getLevel: () => heroProgress().level,
  difficulties: WORLD_DATA.difficulties,
  listGone: () => behind.foes,
  listEnemies: () => (state.mode === 'dungeon' ? enemies : townDummy ? [townDummy] : []),
  canReach: (enemy) => (state.mode === 'dungeon' ? isEnemyAccessible(enemy) : enemy === townDummy),
  positionOf,
  launch: spawnSpellProjectile,
  giftOf: (effect) => giftBonus(effect, { chapter: state.chapter, tales: WORLD_DATA.tales, livingIn }),
  companionHost: {
    move(companion, dx, dz) {
      const { actor } = companion;
      const { x, z } = actor.root.position;
      moveActorWithinMap(actor, dx, dz, COMPANION_PADDING);
      actor.faceDirection(tempVector.set(dx, 0, dz));
      return Math.hypot(actor.root.position.x - x, actor.root.position.z - z);
    },
    warp(companion) {
      leapFrom(companion.actor, LEAP_SECONDS, 1.3);
      placeCompanionBesideHero(companion);
    },
    act: animateCompanion,
  },
  placeCompanion,
  field: {
    moveHero,
    pushHero: (dx, dz) => walkInSteps(player, dx, dz),
    heroTurn: () => player.root.rotation.y,
    turnHero(turn) { player.root.rotation.y = turn; },
    // By hand, or toward the spot that was clicked.
    steering() {
      if (steerByHand()) return Math.atan2(movementDirection.x, movementDirection.z);
      return clickMoveActive ? Math.atan2(clickMoveTarget.x - player.root.position.x, clickMoveTarget.z - player.root.position.z) : null;
    },
    pushEnemy: (enemy, dx, dz) => walkInSteps(enemy, dx, dz),
    runCompanion: ({ actor }, dx, dz) => walkInSteps(actor, dx, dz, COMPANION_PADDING),
    putCompanion(companion, x, z) {
      companion.actor.root.position.set(x, 0, z);
    },
    isInRoom: ({ actor }) => Boolean(actor) && state.mode === 'dungeon' && stoodIn(ZONE_BY_ID.get(state.currentRoomId), actor.root.position),
  },
  emit: (type, payload) => (COMBAT_EFFECTS[type] ?? combatShow?.[type])?.(payload),
});

const foesHere = () => livingEnemiesInRoom(state.currentRoomId).map(({ root }) => root.position);

const WOUND_COLORS = { burn: '#ff8c42', bleed: '#ff5a5a' };

const COMBAT_EFFECTS = {
  missed({ ability }) {
    setToast(`${ability.name} misses.`, 900);
  },

  // An echo comes out of thin air.
  released({ slot, ability, target, echo }) {
    if (ability.kind === 'ultimate') return;
    const { position, rotation } = player.root;
    const color = tempColor.set(ability.color).getHex();
    spellShow.release(ability.icon, {
      hero: position, yaw: rotation.y, target: target?.root.position ?? null, ability, color,
    });
    if (ability.sound) playSfx(ability.sound);
    if (echo) {
      spellShow.sparkle(position, '#d8c0ff', 8);
      spawnCombatText(position, 'ECHO', '#d8c0ff', player.height + 0.5);
      return;
    }
    if (['whirlwind', 'tailSwipe'].includes(ability.icon)) spinHero(WHIRL_SECONDS);
    if (ability.kind === 'melee') {
      if (slot === 'interrupt') addCameraFeedback(ability.splash ? 0.2 : 0.12, ability.splash ? 1.7 : 1.1);
    } else if (ability.kind === 'burst') {
      addCameraFeedback(0.16, 1.4);
    } else if (ability.kind === 'blast') {
      addCameraFeedback(0.26, 2);
    } else if (['lifesteal', 'frenzy', 'pack'].includes(ability.kind)) {
      spawnCombatText(position, `${ability.name.toUpperCase()}!`, ability.color, player.height + 0.4);
      addCameraFeedback(0.1, 1);
      if (ability.kind === 'lifesteal') playSfx('heal-impact');
      if (ability.kind === 'pack' && !settings.reducedMotion) ghostPack.run(position, rotation.y);
    }
  },

  'ultimate-ready'() {
    const { color, name } = kit.abilities.ultimate;
    playSfx('ultimate-ready');
    spellShow.sparkle(player.root.position, color, 18);
    spawnCombatText(player.root.position, `${name.toUpperCase()} IS READY`, color, player.height + 1);
  },

  ultimate(details) {
    const { ability } = details;
    // Whoever has used it for real has seen it.
    rehearsalWaits = false;
    ultimateShow.begin({ ...details, sharkSize: combat.sharkSize() }, player.root, ZONE_BY_ID.get(state.currentRoomId), foesHere());
    moodLighting.cast(ultimateShow.light);
    spawnCombatText(player.root.position, ability.name.toUpperCase(), ability.color, player.height + 1.4, 'ultimate');
  },

  'ultimate-blow'({ part, index, enemies }) {
    ultimateShow.blow({ part, index, enemies: enemies.map(({ root }) => root.position) });
  },

  'ultimate-sweep'({ turn, enemies, isSingle }) {
    ultimateShow.sweep({ turn, isSingle, enemies: enemies.map(({ root }) => root.position) });
  },

  'ultimate-over'() {
    ultimateShow.over();
    moodLighting.cast(null);
    dungeonLights.apply();
  },

  ready({ slot }) {
    const button = abilitySlots.find(({ dataset }) => dataset.ability === slot);
    button?.classList.remove('is-ready-again');
    // Restarts the flash if it is still going.
    void button?.offsetWidth;
    button?.classList.add('is-ready-again');
  },

  'level-up'({ level }) {
    const left = pointsLeft();
    spellShow.leveledUp(player.root.position, kit.hero.color);
    playSfx('level-up');
    spawnCombatText(player.root.position, `LEVEL ${level}`, '#ffe08a', player.height + 1.5, 'boss');
    queueToast(`Level ${level}. ${left === 1 ? 'You have a skill point' : `You have ${left} skill points`} to spend: press K.`, 3800);
    syncHeroPresentation();
    updateProgressUi();
    updateHealthUi();
  },

  'companion-changed'({ companion }) {
    fitCompanionActor(companion);
  },

  'animal-fell'({ body, rest }) {
    const { name } = kit.hero.forms[body];
    queueToast(`Your ${name.toLowerCase()} is down, and rests for ${rest} fights. You are human again.`, 2600);
    playSfx('hurt');
    addCameraFeedback(0.3, 1.6);
  },

  'changed-form'({ form }) {
    // It is a move of its own, so whatever came before is over.
    cancelApproach();
    Object.assign(player, { attackLock: 0, attackCooldown: 0 });
    syncBody();
    spawnCombatText(player.root.position, (form?.name ?? kit.hero.name).toUpperCase(), kit.hero.color, player.height + 0.4);
    addCameraFeedback(0.1, 1);
    updateHealthUi();
    updateActionUi();
  },

  warded({ seconds }) {
    wardDome.activate();
    spellShow.warded(seconds);
    playSfx('ward-impact');
    spawnCombatText(player.root.position, 'WARD', '#d8b5f0', player.height + 0.2);
    if (seconds > 2) setToast(`Ward active: all damage to you is blocked for ${seconds} seconds.`);
  },

  'enemy-hit'({ enemy, amount, source, slot, ability, definition, tick, staggers }) {
    // Practice in the village is no part of the run.
    if (state.mode === 'dungeon' && source !== 'foe' && source !== 'trap') runTracker.recordPlayerDamageDealt(amount);
    const color = WOUND_COLORS[source] ?? (ability ?? definition)?.color ?? '#ffb070';
    const { position } = enemy.root;
    if (source === 'burn') spellShow.burned(position);
    else if (source in WOUND_COLORS) spellShow.sparkle(position, color, 1);
    else if (source === 'companion') spellShow.bitten(position, color);
    else if (tick) spellShow.sparkle(position, color, 2);
    else if (ability && !ability.projectile) spellShow.struck(position, color, { heavy: slot !== 'attack' || ability.arcDegrees > 0 });
    if (source === 'hero' && state.combat.lifesteal > 0) spellShow.drained(position, player.root.position);
    spawnCombatText(enemy.root.position, `${amount}`, color, enemy.height + 0.2, 'damage');
    if (enemy.isPracticeDummy) {
      practiceMeter.recordHit(state.elapsed, amount, ability?.name ?? definition?.name ?? source);
      if (!(source in WOUND_COLORS)) enemy.recoil = 0.42;
      if (source === 'hero') playSfx('practice');
      updateTargetUi();
      return;
    }
    if (source === 'companion') playSfx('bite');
    if (source !== 'hero' || tick) return;
    const quick = slot === 'attack';
    // Whoever is about to strike, or is too big, does not flinch.
    if (staggers && !enemy.pendingEnemyAttack) actFoe(enemy, 'hit');
    hitFlash?.trigger(enemy);
    const weight = quick ? 0.6 : 1;
    addCameraFeedback((enemy.boss ? 0.16 : 0.08) * weight, (enemy.boss ? 1.5 : 0.75) * weight);
  },

  'shield-hit'({ enemy, amount, source }) {
    if (source === 'hero') {
      spellShow.shieldStruck(enemy.root.position, player.root.position);
      playSfx('shield-struck');
    }
    spawnCombatText(enemy.root.position, `${amount}`, '#a8d4ff', enemy.height + 0.2, 'damage');
  },

  'shield-broken'({ enemy }) {
    spellShow.shieldBroken(enemy.root.position, enemy.height);
    spawnCombatText(enemy.root.position, 'SHIELD BROKEN!', '#d8ecff', enemy.height + 0.7, 'boss');
    playSfx('shatter');
    addCameraFeedback(0.14, 1.2);
  },

  snared({ seconds }) {
    spawnCombatText(player.root.position, 'WEBBED', '#e4e8ff', player.height + 0.5);
    setToast(`Webbed: you walk slowly for ${seconds} seconds. A dash still works.`, 1800);
  },

  interrupted({ enemy, attack }) {
    runTracker.recordInterrupt({
      t: runTracker.getDuration(state.elapsed),
      targetName: enemy.name,
      castLabel: attack.label,
    });
    playSfx('interrupt');
    spellShow.interrupted(enemy.root.position);
    spawnCombatText(enemy.root.position, 'INTERRUPTED!', '#ffe38a', enemy.height + 0.9, 'boss');
    setToast(`Interrupted ${enemy.name}'s ${attack.label.toLowerCase()}!`, 1400);
  },

  'ripped-loose'({ enemy, itemId }) {
    const { color } = ITEM_DEFS[itemId];
    createLootVisual({ itemId }, enemy.root.position);
    spawnBurst(enemy.root.position, tempColor.set(color).getHex(), 14);
    spawnCombatText(enemy.root.position, 'POTION!', color, enemy.height + 0.9);
    playSfx('pickup');
  },

  'enemy-killed'({ enemy }) {
    enemy.deathTimer = 0.95;
    enemy.deathBurstTriggered = false;
    actFoe(enemy, 'death');
    if (!enemy.calledBy) runTracker.recordEnemyDefeated();
    spellShow.fell(enemy.root.position, { boss: enemy.boss });
    if (enemy.profileKey === 'warden') syncRimMood();
    spawnLootDrop(enemy);
    if (enemy.champion) {
      spellShow.earned(player.root.position, '#ffc860');
      playSfx('earned');
      spawnCombatText(player.root.position, '+1 SKILL POINT', '#ffe08a', player.height + 1.1, 'boss');
      queueToast(`${enemy.name} falls. That is worth a skill point: press K.`, 3800);
      syncHeroPresentation();
    } else if (enemy.teaches) {
      spellShow.earned(player.root.position, '#ffc860');
      playSfx('earned');
      spawnCombatText(player.root.position, '+1 SKILL POINT', '#ffe08a', player.height + 1.1, 'boss');
      queueToast('Your first skill point. Press K and learn a skill with it.', 5200);
      syncHeroPresentation();
    } else if (enemy.boss) setToast(`${enemy.name} falls!`, 2600);
  },

  'draft-drunk'({ swift }) {
    spawnBurst(player.root.position, 0x8ed9a8, 14);
    if (swift > 0) spawnCombatText(player.root.position, 'SWIFT!', '#7fe0a0', player.height + 0.6);
  },

  'room-cleared'({ signatureEarned, last }) {
    spellShow.cleared(player.root.position, moodFor(moodKeyFor(state.currentRoomId)).beam);
    spawnFind(last);
    if (!signatureEarned) return;
    // An animal has another on that key.
    const { name, color } = kit.hero.abilities.signature;
    playSfx('earned');
    spellShow.earned(player.root.position, color);
    spawnCombatText(player.root.position, `${name.toUpperCase()} EARNED`, color, player.height + 0.8, 'boss');
    setToast(`You earned ${name}. Press ${SLOT_KEYS.signature} to use it.`, 3600);
  },

  'hero-healed'({ amount, source, countsForDeed, quiet }) {
    runTracker.recordHeal({
      t: runTracker.getDuration(state.elapsed), source, amount, hpAfter: state.playerHp, countsForDeed,
    });
    if (countsForDeed) {
      playSfx('heal-impact');
      setToast(amount > 0 ? `Vitality restored by ${amount}.` : 'Your beasts are restored.');
    }
    if (amount > 0 && !quiet) spawnCombatText(player.root.position, `+${amount}`, '#9fe1bb', player.height + 0.2, 'heal');
    updateHealthUi();
  },

  // A spell met the crest.
  'spell-broken'() {
    spellShow.brokeOnCrest(player.root.position, player.root.rotation.y, player.height);
    playSfx('crest-breaks');
    spawnCombatText(player.root.position, 'BROKEN', '#f4ecd0', player.height + 0.15);
  },
  'hero-hit'({ amount, absorbed, inLight, source = 'Guardian', label = 'Strike', isBossTelegraph = false }) {
    runTracker.recordPlayerHit({
      t: runTracker.getDuration(state.elapsed),
      source,
      attack: label,
      amount,
      hpAfter: state.playerHp,
      absorbed,
      isBossTelegraph,
    });
    if (inLight) {
      knightProps.struck();
      setToast(`The light takes ${source}'s hit.`, 900);
      return;
    }
    if (absorbed) {
      wardDome.hit();
      setToast(`${source}'s hit is absorbed.`, 900);
      spawnCombatText(player.root.position, 'ABSORBED', '#d8b5f0', player.height + 0.15);
      return;
    }
    state.weaponReadyTimer = 4.5;
    player.setWeaponSheathed(false);
    player.play(['hit'], { once: true, force: true });
    hitFlash?.trigger(player, 0.14);
    player.attackLock = Math.max(player.attackLock, 0.32);
    updateHealthUi();
    spellShow.wounded(player.root.position);
    spawnCombatText(player.root.position, `-${amount}`, '#f19b87', player.height + 0.2, 'player-hit');
    playSfx('hurt');
    addCameraFeedback(0.22, 1.8);
    setToast(`${source} hits for ${amount}.`, 1050);
  },

  'hero-down'() {
    finishRun(false);
  },

  'companion-up'({ companion }) {
    if (state.loaded) spellShow.arrived(companion.actor.root.position, 0x63e6a4);
  },

  'companion-hit'({ companion, amount }) {
    const { actor, definition } = companion;
    spawnCombatText(actor.root.position, `-${amount}`, '#f0b9a0', actor.height + 0.2, 'damage');
    if (!companion.down && actor.attackLock <= 0) actor.play([definition.clips.hit], { once: true, force: true });
  },

  'companion-down'({ companion }) {
    const { actor, definition } = companion;
    actor.play([definition.clips.death], { once: true, force: true });
    actor.deathTimer = 1.4;
    playSfx('beast-down');
    spawnCombatText(actor.root.position, `${definition.name.toUpperCase()} DOWN`, '#f19b87', actor.height + 0.5);
    if (companion.remaining === null) {
      setToast(state.signatureUnlocked
        ? `Your ${definition.name.toLowerCase()} is down. Press ${SLOT_KEYS.signature} to call it back.`
        : `Your ${definition.name.toLowerCase()} is down until this room is clear.`, 2600);
    }
  },

  leapt({ companion: { actor }, target }) {
    leapFrom(actor, LEAP_SECONDS, 1.3);
    spellShow.leapt(actor.root.position, positionOf(target));
  },

  'beast-charges'({ companion: { actor, definition }, line }) {
    leapFrom(actor, CHARGE_SECONDS, 0);
    actor.play([definition.clips.run], { force: true, speed: 1.8 });
    spellShow.charged({ x: line.x0, z: line.z0 }, { x: line.x1, z: line.z1 }, 0xd9a27c);
    playSfx('charge');
    addCameraFeedback(0.1, 1);
  },

  tossed({ enemy }) {
    tossFoe(enemy);
    spellShow.tossed(enemy.root.position);
  },

  // A visiting beast's time is up, or the pack is being rebuilt.
  'companion-left'({ companion }) {
    releaseCompanionActor(companion);
  },
};

// --- Companions ----------------------------------------------------------

// Enough actors for every beast that can be out at once, built at startup so
// summoning one never compiles a shader or uploads a model during a fight.
// In the village, only beasts that need no skill are ever seen.
function* buildCompanionActors({ early }) {
  const heroes = Object.values(HEROES.roster);
  const skills = heroes.flatMap((hero) => hero.tree).flatMap((branch) => branch.skills)
    .flatMap(({ levels, versions }) => [...levels, ...versions.flatMap((version) => version.levels)]);
  const first = heroes.flatMap((hero) => hero.companions ?? []);
  const used = new Set([...first, ...skills.flatMap(({ companions = [] }) => companions)]);
  // Who comes on top of those that are always there, and how many at most.
  const visitors = {};
  const forms = heroes.flatMap((hero) => hero.tree).flatMap(bodiesOf);
  for (const { extraBeasts } of [...heroes, ...forms].flatMap(({ abilities = {} }) => Object.values(abilities))) {
    if (extraBeasts) visitors[extraBeasts.kind] = Math.max(visitors[extraBeasts.kind] ?? 0, extraBeasts.count);
  }
  for (const kind of used) {
    if (first.includes(kind) !== early) continue;
    const {
      assetKey, name, height, color, tint,
    } = HEROES.companions[kind];
    const coats = new Map();
    for (let index = 0; index < 1 + (visitors[kind] ?? 0); index += 1) {
      const actor = spawnActor({
        assetKey, type: 'companion', name, x: 0, z: 0, height, sceneRoot: dungeonScene,
      });
      actor.kind = kind;
      actor.builtHeight = height;
      actor.ground = actor.visual.position.y;
      actor.leap = null;
      actor.companion = null;
      if (tint) carveOutOf(actor, { color: tint, glow: color, light: 0.03 });
      // Dark coats vanish against the crypt floor without a little light of their own.
      else wearOwnCoat(actor, coats, { glow: color });
      actor.root.visible = false;
      companionActors.push(actor);
      yield;
    }
  }
}

function placeCompanionBesideHero(companion) {
  const { position } = companion.actor.root;
  position.copy(player.root.position);
  // Step out from under the hero, towards whichever side has room.
  const side = companion.uid === 'bull' ? -1 : 1;
  moveActorWithinMap(companion.actor, side * 1.1, 0.7, COMPANION_PADDING);
}

// Follows what the hero has learned: a wolf may have grown.
function fitCompanionActor(companion) {
  companion.definition = kit.companions[companion.kind];
  const { actor, definition } = companion;
  actor.height = definition.height;
  actor.nameplate?.element.querySelector('.enemy-nameplate-name').replaceChildren(definition.name);
}

function placeCompanion(companion) {
  companion.actor ??= companionActors.find((actor) => actor.kind === companion.kind && !actor.companion);
  const { actor } = companion;
  actor.companion = companion;
  fitCompanionActor(companion);
  actor.root.scale.setScalar(sizeOfCompanion(actor));
  actor.attackLock = 0;
  actor.deathTimer = 0;
  actor.root.position.y = 0;
  (state.mode === 'town' ? townScene : dungeonScene).add(actor.root);
  actor.root.visible = true;
  placeCompanionBesideHero(companion);
  actor.leap = null;
  actor.play([companion.definition.clips.idle], { force: true });
}

// Grown for a while, or for good.
function sizeOfCompanion({ companion, builtHeight }) {
  return (companion.definition.height / builtHeight) * (combat.isAlpha(companion) ? kit.abilities.skill1.size : 1);
}

const GROW_PACE = 6;
// Whoever has fallen sinks into the floor.
const SINK_SECONDS = 0.4;
const SINK_METERS = 2.2;
const LEAP_SECONDS = 0.28;
const CHARGE_SECONDS = 0.34;
const growToward = (root, size, delta) => root.scale.setScalar(THREE.MathUtils.damp(root.scale.x, size, GROW_PACE, delta));

function releaseCompanionActor({ actor }) {
  actor.companion = null;
  // One that fell finishes its fall first.
  if (actor.deathTimer <= 0) actor.root.visible = false;
}

// The rules have it somewhere else at once, and the eye follows: in a leap, or running.
function leapFrom(actor, seconds, height) {
  const { x, z } = actor.root.position;
  actor.leap = { x, z, seconds, height, age: 0 };
  actor.attackLock = seconds;
}

function moveLeap(actor, delta) {
  const { leap, root: { position, rotation, scale }, visual } = actor;
  leap.age += delta;
  const share = Math.min(1, leap.age / leap.seconds);
  // Into its own directions, because it has turned to its prey.
  tempVector.set((leap.x - position.x) * (1 - share), 0, (leap.z - position.z) * (1 - share)).applyAxisAngle(UP, -rotation.y).divideScalar(scale.x);
  visual.position.set(tempVector.x, actor.ground + (Math.sin(share * Math.PI) * leap.height) / scale.x, tempVector.z);
  if (share >= 1) actor.leap = null;
}

function animateCompanion({ actor, definition }, action, target) {
  if (action === 'attack') {
    actor.attackLock = definition.windup + 0.3;
    actor.play([definition.clips.attack], { once: true, force: true, speed: 1.4 });
  }
  if (target && action !== 'run') actor.face(positionOf(target));
  if (actor.attackLock <= 0 || action === 'run') actor.play([definition.clips[action]]);
}

function updateCompanionActors(delta) {
  for (const actor of companionActors) {
    if (!actor.root.visible) continue;
    actor.update(delta);
    if (actor.companion) growToward(actor.root, sizeOfCompanion(actor), delta);
    if (actor.leap) moveLeap(actor, delta);
    if (actor.deathTimer <= 0) continue;
    actor.deathTimer -= delta;
    if (actor.deathTimer < SINK_SECONDS) actor.root.position.y = -SINK_METERS * (1 - Math.max(0, actor.deathTimer) / SINK_SECONDS);
    if (actor.deathTimer <= 0) {
      actor.root.visible = false;
      actor.root.position.y = 0;
    }
  }
}

function updateCompanions(delta) {
  const foes = state.mode === 'town'
    ? (townDummy && selectedTarget === townDummy && state.weaponReadyTimer > 0 ? [townDummy] : [])
    : enemies.filter((enemy) => !enemy.dead && enemy.awake && isEnemyAccessible(enemy));
  combat.updateCompanions(delta, foes);
  updateCompanionActors(delta);
}

// --- Hero abilities ------------------------------------------------------

// The practice target, once the hero is near enough to mean it.
function practiceTarget() {
  if (state.mode !== 'town' || state.teleporting || !townDummy) return null;
  const near = townDummy.root.position.distanceTo(player.root.position) < PRACTICE_DISTANCE;
  return near || selectedTarget === townDummy ? townDummy : null;
}

// Who an ability goes for: the enemy the player clicked, or else whoever
// combat.js picks.
function aimFor(slot) {
  if (combat.reachFor(slot) === null) return null;
  if (state.mode === 'town') return practiceTarget();
  if (slot === 'attack' && state.combat.prey) return combat.pickTarget(slot);
  const current = isTargetableEnemy(selectedTarget) ? selectedTarget : null;
  return targetClicked && current ? current : combat.pickTarget(slot, current);
}

// What a spell sounds like while it gathers strength.
const CAST_SOUNDS = {
  heal: 'heal', ward: 'ward', entangle: 'thorn', thornHedge: 'hedge', brambles: 'thorn', crushingRoots: 'hedge', healingGrove: 'heal', fireball: 'fire', iceSpear: 'frost', blizzard: 'frost', arcaneBlast: 'pulse', rewind: 'pulse', fastForward: 'pulse',
};
const EARLY_PRESS_SECONDS = 0.45;

const steeredByHand = () => MOVE_KEYS.some((key) => keys.has(key));

function useAction(slot, target = aimFor(slot)) {
  if (!canPlay()) return;
  if (combat.halt(slot)) return;
  const ability = combat.abilityFor(slot);
  if (!ability) {
    if (kit.form && slot === 'heal') setToast('An animal cannot plant a grove. Plant it first, and it stays when you change.', 2200);
    else if (kit.form) setToast('An animal has everything on keys 1 and 2.', 1600);
    else if (slot === 'guard' && kit.hero.forms) setToast('A Druid needs no key 4. The rest is on 1, 2, 3, and 5.', 1800);
    else if (slot !== 'ultimate') setToast(`Nothing on key ${SLOT_KEYS[slot]} yet. Learn a skill for it with K.`, 1600);
    else if (openNow.length > 0) showUnlock();
    else if (giantToCome()) {
      const { name } = giantToCome().ultimate;
      setToast(state.hatchedAt === null ? `Hatch the egg first. The ${name} comes with the level after that.`
        : `The ${name} comes with ${heroProgress().level < ULTIMATE_LEVEL ? `level ${ULTIMATE_LEVEL}` : 'your next level'}.`, 2200);
    } else if (heroProgress().level < ULTIMATE_LEVEL) setToast(`Your ultimate for key ${SLOT_KEYS.ultimate} unlocks at level ${ULTIMATE_LEVEL}.`, 1800);
    else setToast(`Put ${leastForUltimate(kit.hero)} points into one branch to unlock its ultimate. Press K.`, 2200);
    return;
  }
  const inTown = state.mode === 'town';
  if (inTown) {
    if (state.teleporting) return;
    if (slot === 'heal' || slot === 'guard' || slot === 'ultimate') {
      setToast(slot === 'ultimate' ? `Save ${ability.name} for a real fight.` : `${ability.name} is available inside the crypt.`, 1200);
      return;
    }
    if (combat.reachFor(slot) !== null && !isTargetableDummy(target)) {
      setToast('Practice on the Archery Target in the archery yard.', 1400);
      return;
    }
  }
  if (target && target !== selectedTarget) selectTarget(target, { clicked: false });
  switch (combat.blockReason(slot, target)) {
    case 'locked':
      setToast(`Clear a room in a wing to earn ${ability.name}.`, 1500);
      return;
    case 'invalid-target':
      if (target && target !== player) clearSelectedTarget({ silent: true });
      setToast('There is no enemy here.', 1100);
      return;
    case 'cooldown':
      // Someone hammering the key means the next blow.
      if (target && state.actionCooldowns[slot] < EARLY_PRESS_SECONDS) {
        approach = { slot, target };
        return;
      }
      setToast(`${ability.name} is ready in ${state.actionCooldowns[slot].toFixed(1)}s.`, 1000);
      return;
    case 'hp-full':
      setToast('Vitality is already full.', 1000);
      return;
    case 'not-charged':
      setToast(`${ability.name} is ${Math.floor(state.combat.charge * 100)}% full. Fighting fills it.`, 1400);
      return;
    case 'nobody-here':
      setToast(`Save ${ability.name} until there is somebody to use it on.`, 1400);
      return;
    case 'under-way':
      return;
    case 'rooted':
      setToast('You cannot leave this spot right now.', 1100);
      return;
    case 'out-of-range':
      if (steeredByHand()) {
        setToast(`${target.name} is out of range.`, 1100);
        return;
      }
      clearClickMove();
      approach = { slot, target };
      return;
    default:
  }
  if (player.attackLock > 0 || player.attackCooldown > 0) {
    // Pressed a moment too early: use it when the hero has recovered.
    if (target) approach = { slot, target };
    else setToast(`The ${kit.hero.name.toLowerCase()} is still recovering.`, 1000);
    return;
  }
  cancelApproach();
  const windup = combat.windupFor(slot);
  const recovery = combat.recoveryFor(slot);
  if (target) {
    player.face(target.root.position);
    if (!inTown) state.combatStarted = true;
  }
  if (slot !== 'heal') {
    state.weaponReadyTimer = 4.5;
    player.setWeaponSheathed(false);
    if (['burst', 'ultimate', 'rampage'].includes(ability.kind)) state.combatStarted = true;
  }
  player.play([ability.clip], {
    once: true, force: true, speed: (ability.clipSpeed ?? 1) * (ability.windup / windup), landsIn: windup,
  });
  clearClickMove();
  // The hero may walk again shortly after the blow lands, but not act.
  player.attackLock = Math.min(recovery, windup + Math.min(windup, 0.3));
  player.attackCooldown = recovery;
  player.attackTimer = windup;
  player.currentCastDuration = windup;
  player.attackTarget = needsTarget(ability) ? target : null;
  player.pendingAction = slot;
  spellShow.charge(ability.icon, player.root.position, player.root.rotation.y, windup, needsTarget(ability) ? target.root.position : null);
  if (!player.shape && (ability.kind === 'melee' || ability.icon === 'whirlwind')) {
    const foundColor = slot === 'attack' ? weaponColor() : null;
    bladeTrail.swing(windup + (ability.icon === 'whirlwind' ? WHIRL_SECONDS : 0.12), foundColor ?? ability.color, 1.2);
  }
  if (isSpell(ability)) {
    playSfx(`cast-${CAST_SOUNDS[ability.icon] ?? ability.projectile ?? 'fire'}`);
  }
  if (ability.kind === 'jump') startHop(ability.follows ? BOUNCE_HEIGHT : JUMP_HEIGHT, windup);
  // An animal goes for somebody in one leap.
  if (ability.rush && player.shape && target) startHop(1.4, windup);
  combat.begin(slot);
  if (!inTown) state.started = true;
}

// Between two bodies, and pressed in the middle of a blow, it waits for the end of that.
const FORM_PATIENCE_SECONDS = 1.2;
let formAhead = null;

function useForm(body) {
  if (!canPlay()) return;
  if (state.mode === 'town') {
    setToast('Not in the village. You would scare the chickens.', 1600);
    return;
  }
  const block = combat.changeBlock(body);
  if (block === 'resting') {
    const rest = combat.restOf(body);
    const { name } = kit.hero.forms[body];
    setToast(rest > 0 ? `The ${name} rests for ${rest === 1 ? 'one more fight' : `${rest} more fights`}.` : `The ${name} has given all it had in this fight.`, 1600);
    return;
  }
  if (block === 'cooldown') {
    setToast(`You can change again in ${state.combat.changeWait.toFixed(1)}s.`, 1000);
    return;
  }
  formAhead = { body, left: FORM_PATIENCE_SECONDS };
}

// What stands under the key of an animal. The ancient ones do not last.
function formWords(body) {
  const form = formOf(kit.hero, body);
  if (!form) return '';
  const { ancientLeft, animal } = state.combat;
  const rest = combat.restOf(body);
  if (rest > 0) return rest === 1 ? '1 FIGHT' : `${rest} FIGHTS`;
  if (form.lasts && ancientLeft !== null) return `${Math.ceil(ancientLeft)}s LEFT`;
  return animal === body ? 'BACK' : 'CHANGE';
}

function updateForm(delta) {
  if (formAhead) {
    formAhead.left -= delta;
    if (formAhead.left <= 0 || (!player.pendingAction && combat.changeForm(formAhead.body) === null)) formAhead = null;
  }
  for (const slot of formSlots) {
    const wait = state.combat.changeWait;
    slot.classList.toggle('is-cooling', wait > 0);
    setVariable(slot, '--cd-fill', `${(wait / combat.changeSeconds()) * 100}%`);
    setText(slotParts.get(slot).count, wait > 0 ? wait.toFixed(1) : '');
    setText(slotParts.get(slot).state, formWords(slot.dataset.form));
    // How much health that animal has, or the hero has under it.
    const { form } = slot.dataset;
    if (form) setVariable(slot, '--charge', combat.vitalityOf(state.combat.animal === form ? null : form));
  }
  syncBody();
}

function applyPlayerAction() {
  const slot = player.pendingAction;
  const target = player.attackTarget;
  player.pendingAction = null;
  player.attackTarget = null;
  if (!slot) return;
  combat.release(slot, target);
  updateHealthUi();
  updateActionUi();
}

const RUSH_STEP = 0.3;
// The second time, the floor itself throws them up.
const JUMP_HEIGHT = 1.7;
const BOUNCE_HEIGHT = 3;
const DASH_SECONDS = 0.18;

// Carries the hero to the target during a rush, so the blow lands on arrival.
function updateRush(delta) {
  const ability = combat.abilityFor(player.pendingAction);
  const target = player.attackTarget;
  if (!ability?.rush || !target || target.dead) return;
  tempVector.subVectors(target.root.position, player.root.position).setY(0);
  const gap = tempVector.length() - RUSH_STOP_DISTANCE;
  if (gap <= 0) return;
  tempVector.normalize();
  // In short steps, because collisions only look at where a step ends.
  for (let left = gap * Math.min(1, delta / player.attackTimer); left > 1e-4; left -= RUSH_STEP) {
    const step = Math.min(left, RUSH_STEP);
    moveActorWithinMap(player, tempVector.x * step, tempVector.z * step, DUNGEON_ACTOR_PADDING);
  }
}

// For tests that need the hero hurt.
function damagePlayer(amount, source, { attackLabel = 'Strike', isBossTelegraph = false } = {}) {
  if (state.finished || state.failed) return;
  combat.hurt('hero', amount, { source, label: attackLabel, isBossTelegraph });
}

// The run of whichever body the hero has, as fast as its feet have to go to keep up.
function runOn(pace = combat.moveSpeedMult()) {
  const { stride } = player.shape ?? {};
  player.play(['running', 'walking'], { speed: stride ? (player.speed * pace) / stride : 1 });
  if (state.footstepTimer > 0) return;
  playSfx('step');
  state.footstepTimer = 0.34 / Math.max(1, pace);
}

// One step toward a point, around whatever stands in the way. Returns false once
// the hero is close enough or cannot get any closer.
function walkToward(goal, closeEnough, step) {
  const { position } = player.root;
  if (Math.hypot(goal.x - position.x, goal.z - position.z) <= closeEnough) return false;
  const next = heroWalker.next(position, goal);
  tempVector.set(next.x - position.x, 0, next.z - position.z);
  const left = tempVector.length();
  if (left < 1e-3) return false;
  tempVector.multiplyScalar(1 / left);
  const { x, z } = position;
  moveActorWithinMap(player, tempVector.x * Math.min(left, step), tempVector.z * Math.min(left, step), DUNGEON_ACTOR_PADDING);
  if (step > 0.005 && Math.hypot(position.x - x, position.z - z) < 0.001) return false;
  player.faceDirection(tempVector);
  runOn();
  return true;
}

// Uses an ability that was pressed too far away or too early, once it is ready.
// Returns false while the target is still out of range.
function finishApproach() {
  const { slot, target } = approach;
  const reason = combat.blockReason(slot, target);
  if (reason === 'out-of-range') return false;
  if (reason === 'cooldown' || (reason === null && (player.attackLock > 0 || player.attackCooldown > 0))) return true;
  cancelApproach();
  if (reason === null) useAction(slot, target);
  return true;
}

function updateApproach(step) {
  if (finishApproach()) return;
  const { slot, target } = approach;
  if (walkToward(target.root.position, combat.reachFor(slot) * 0.9, step)) return;
  cancelApproach();
  setToast(`There is no way to ${target.name}.`, 1100);
}

// Holding the attack key keeps attacking.
function updateHeldAttack() {
  if (!heldAttackKey || approach || player.attackLock > 0 || player.attackCooldown > 0) return;
  const target = aimFor('attack');
  const reason = combat.blockReason('attack', target);
  if (reason === null || (reason === 'out-of-range' && !steeredByHand())) useAction('attack', target);
}

// In short steps, because collisions only look at where a step ends.
function walkInSteps(actor, dx, dz, padding = DUNGEON_ACTOR_PADDING) {
  const steps = Math.ceil(Math.hypot(dx, dz) / RUSH_STEP);
  for (let step = 0; step < steps; step += 1) moveActorWithinMap(actor, dx / steps, dz / steps, padding);
}

// The farthest spot along this direction where the hero can stand, in the same
// room, so nothing between here and there can be a wall. A corridor has nothing
// to leap over, so from there it is as far as the way is clear.
function clearSpot(from, turn, reach) {
  const room = ZONE_BY_ID.get(state.currentRoomId);
  if (!zoneContains(room, from.x, from.z)) {
    let farthest = null;
    for (let distance = 0.3; distance <= reach; distance += 0.3) {
      const spot = pointAlong(from, turn, distance);
      if (!isWalkable(spot.x, spot.z, DUNGEON_ACTOR_PADDING)) break;
      farthest = { ...spot, distance };
    }
    return farthest;
  }
  for (let distance = reach; distance > 0.5; distance -= 0.4) {
    const spot = pointAlong(from, turn, distance);
    if (isWalkable(spot.x, spot.z, DUNGEON_ACTOR_PADDING) && zoneContains(room, spot.x, spot.z)) return { ...spot, distance };
  }
  return null;
}

// Slides the hero there over a moment, past any furniture in the way.
function moveHero(x, z) {
  const from = player.root.position;
  const spot = clearSpot(from, Math.atan2(x - from.x, z - from.z), Math.hypot(x - from.x, z - from.z));
  if (spot) player.glide = { dx: spot.x - from.x, dz: spot.z - from.z, left: DASH_SECONDS };
}

function updateGlide(delta) {
  const { glide } = player;
  const share = Math.min(1, delta / DASH_SECONDS);
  player.root.position.x += glide.dx * share;
  player.root.position.z += glide.dz * share;
  glide.left -= delta;
  if (glide.left <= 1e-6) player.glide = null;
}

// Stands there, or goes on breathing fire.
const rest = () => player.play([state.combat.breath ? 'Spellcasting' : 'idle']);

// Puts where the keys point into `movementDirection`, as seen by the camera. Returns
// whether any is held down.
function steerByHand() {
  const forwardInput = (keys.has('w') || keys.has('arrowup') ? 1 : 0)
    - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  const strafeInput = (keys.has('d') || keys.has('arrowright') ? 1 : 0)
    - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  movementDirection.set(0, 0, 0);
  if (forwardInput === 0 && strafeInput === 0) return false;
  camera.getWorldDirection(cameraForward);
  cameraForward.y = 0;
  if (cameraForward.lengthSq() < 0.001) cameraForward.set(0, 0, -1);
  else cameraForward.normalize();
  cameraRight.crossVectors(cameraForward, worldUp).normalize();
  const { x, z } = cameraRelativeDirection(cameraForward, cameraRight, forwardInput, strafeInput);
  movementDirection.set(x, 0, z);
  return true;
}

// Nobody can run a circle around a spot closer than this in the middle of a stampede.
const STAMPEDE_ARRIVES = 3;

function updatePlayer(delta) {
  if (diagnostics?.autoWalk(delta)) return;
  if (player.dead) return;
  if (player.glide) {
    updateGlide(Math.min(delta, player.glide.left));
    return;
  }
  state.footstepTimer = Math.max(0, state.footstepTimer - delta);
  if (player.attackTimer > 0) {
    // First, so the last frame of a rush still covers its share of the ground.
    updateRush(Math.min(delta, player.attackTimer));
    player.attackTimer -= delta;
    if (player.attackTimer <= 0) applyPlayerAction();
    if (!isRunActive()) return;
  }
  // combat.js moves an animal that runs by itself.
  if (state.combat.rampage) {
    if (steerByHand() || player.root.position.distanceTo(clickMoveTarget) < STAMPEDE_ARRIVES) clearClickMove();
    runOn(combat.abilityFor(state.combat.rampage.slot).speed / player.speed);
    diagnostics?.sampleMovement();
    return;
  }
  updateHeldAttack();
  if (player.attackLock <= 0) {
    const speed = player.speed * combat.moveSpeedMult();
    if (steerByHand()) {
      // Steering takes over the walk, but not a blow that is about to follow.
      if (approach && !finishApproach()) cancelApproach();
      clearClickMove();
      moveActorWithinMap(player, movementDirection.x * speed * delta, movementDirection.z * speed * delta, DUNGEON_ACTOR_PADDING);
      player.faceDirection(movementDirection);
      runOn();
    } else if (approach) {
      updateApproach(speed * delta);
    } else if (clickMoveActive) {
      if (!walkToward(clickMoveTarget, chestAhead ? INTERACT_RADII.chest * 0.85 : 0.28, speed * delta)) {
        const chest = chestAhead;
        clearClickMove();
        heroWalker.reset();
        rest();
        if (chest && player.root.position.distanceTo(chest.position) <= INTERACT_RADII.chest) clickChest(chest);
      } else {
        clickMarkers.pulse(state.mode, delta);
      }
    } else {
      rest();
    }
  }
  diagnostics?.sampleMovement();
}

function updateWeaponState(delta) {
  state.weaponReadyTimer = Math.max(0, state.weaponReadyTimer - delta);
  const nearbyThreat = enemies.some((enemy) => (
    !enemy.dead
    && enemy.awake
    && isEnemyAccessible(enemy)
    && player.root.position.distanceToSquared(enemy.root.position) < 8 ** 2
  ));
  player.setWeaponSheathed(state.weaponReadyTimer <= 0 && !nearbyThreat && player.attackLock <= 0);
}

// --- Enemies -------------------------------------------------------------
//
// foes.js decides what they do. This moves their bodies and shows the rest.

// The free spot nearest to where someone leaps or steps out of the floor.
function freeSpot(room, x, z) {
  const inside = {
    x: THREE.MathUtils.clamp(x, room.minX + 1, room.maxX - 1), z: THREE.MathUtils.clamp(z, room.minZ + 1, room.maxZ - 1),
  };
  for (let reach = 0; reach < 4; reach += 0.5) {
    for (let step = 0; step < (reach === 0 ? 1 : 10); step += 1) {
      const spot = pointAlong(inside, (step / 10) * Math.PI * 2, reach);
      if (zoneContains(room, spot.x, spot.z, 0.7) && isWalkable(spot.x, spot.z, DUNGEON_ACTOR_PADDING)) return spot;
    }
  }
  return inside;
}

const foes = createFoes({
  getState: () => state,
  profiles: ENEMY_PROFILES,
  boundsOf: (roomId) => ZONE_BY_ID.get(roomId),
  trapsIn: (roomId) => ZONE_BY_ID.get(roomId).traps ?? [],
  listFoes: () => enemies,
  positionOf,
  combat,
  host: {
    move(foe, dx, dz, { ghost = false } = {}) {
      const { position } = foe.root;
      const { x, z } = position;
      if (ghost) {
        // Ghosts pass through columns and tombs, but not out of the room.
        const room = ZONE_BY_ID.get(foe.roomId);
        position.x = THREE.MathUtils.clamp(x + dx, room.minX + 1, room.maxX - 1);
        position.z = THREE.MathUtils.clamp(z + dz, room.minZ + 1, room.maxZ - 1);
      } else moveActorWithinMap(foe, dx, dz, DUNGEON_ACTOR_PADDING);
      foe.faceDirection(tempVector.set(dx, 0, dz));
      return Math.hypot(position.x - x, position.z - z);
    },
    place(foe, x, z) {
      const spot = freeSpot(ZONE_BY_ID.get(foe.roomId), x, z);
      foe.root.position.set(spot.x, 0, spot.z);
    },
    face: (foe, point) => foe.face(point),
    act: actFoe,
  },
  emit: (type, payload) => foeShow.emit(type, payload),
});

// A fallen enemy lies for a moment, crumbles, and sinks.
function updateFall(enemy, delta) {
  enemy.deathTimer -= delta;
  if (enemy.deathTimer <= 0.4) {
    if (!enemy.deathBurstTriggered) {
      enemy.deathBurstTriggered = true;
      spawnBurst(enemy.root.position, 0x9ea3b8, 12);
    }
    const sink = THREE.MathUtils.clamp((0.4 - Math.max(0, enemy.deathTimer)) / 0.4, 0, 1);
    enemy.root.position.y = -enemy.height * 0.7 * sink * sink;
  }
  if (enemy.deathTimer <= 0) {
    enemy.root.visible = false;
    enemy.root.position.y = 0;
  }
}

function updateFoeBody(enemy, delta) {
  if (enemy.dead && !enemy.root.visible) return;
  const distanceSq = player.root.position.distanceToSquared(enemy.root.position);
  if (enemy.dead) updateFall(enemy, delta);
  else enemy.root.visible = !enemy.dormant && visibleZoneIds.has(enemy.roomId) && distanceSq <= ENEMY_RENDER_DISTANCE_SQ;
  if (!enemy.root.visible) return;
  if (!enemy.dead && !isDisguised(enemy) && (!state.combatStarted || !isEnemyAccessible(enemy))) {
    // Seen through an open gate, or before the hero has moved.
    enemy.face(player.root.position);
    actFoe(enemy, 'idle');
  }
  // Some of them are slower than the others.
  enemy.update(enemy.dead ? delta : delta * combat.paceOf(enemy), distanceSq > FULL_ANIMATION_DISTANCE_SQ ? DISTANT_ANIMATION_INTERVAL : 0);
  moveFoeBody(enemy, delta, state.elapsed);
}

// Straight there, without the glide that follows someone who walks.
function aimCameraAtHero() {
  const { x, z } = player.root.position;
  camera.position.set(x + 10.6, 11.5, z + 12.2);
  controls.target.set(x, 0.8, z);
  controls.update();
}

const CAMERA_FOV = 43;
const ULTIMATE_FOV = 13;

function updateCamera(delta) {
  camera.position.sub(state.cameraOffset);
  state.cameraOffset.set(0, 0, 0);
  const followFactor = 1 - Math.pow(0.0005, delta);
  const shiftX = (player.root.position.x - controls.target.x) * followFactor;
  const shiftZ = (player.root.position.z - controls.target.z) * followFactor;
  controls.target.x += shiftX;
  controls.target.z += shiftZ;
  camera.position.x += shiftX;
  camera.position.z += shiftZ;
  controls.update();
  state.cameraShake = THREE.MathUtils.damp(state.cameraShake, 0, 9, delta);
  state.cameraFovKick = THREE.MathUtils.damp(state.cameraFovKick, 0, 7, delta);
  if (state.cameraShake > 0.001) {
    state.cameraOffset.set(
      (Math.random() - 0.5) * state.cameraShake,
      (Math.random() - 0.5) * state.cameraShake * 0.6,
      (Math.random() - 0.5) * state.cameraShake,
    );
    camera.position.add(state.cameraOffset);
  }
  // It steps back for an ultimate, slowly enough to notice.
  state.cameraDistance = THREE.MathUtils.damp(state.cameraDistance, ultimateShow?.distance ?? 0, 3.2, delta);
  const nextFov = THREE.MathUtils.damp(camera.fov, CAMERA_FOV + state.cameraDistance * ULTIMATE_FOV - state.cameraFovKick, 10, delta);
  if (Math.abs(nextFov - camera.fov) > 0.001) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }
}

const STORY_CHESTS = {
  'warden-spoils': {
    words: 'HALF A CROWN',
    note: 'You take half a broken crown, and a torn sea chart. Night air drifts down the stairs.',
    then: () => landmarks.openStairs(),
  },
  'captain-chest': {
    words: 'THE OTHER HALF',
    note: 'Both halves of the crown are yours, and the captain’s bell falls still. Take them home.',
    then: () => sceneries.shore.silence(),
  },
  'crown-rest': {
    words: 'BOTH HALVES',
    note: 'The crown is whole again. All over Ravenrest, the dead lie down.',
    then() {
      lastLook = LAST_LOOK_SECONDS;
      sceneries.ravenrest.layToRest();
      syncRimMood();
      playSfx('earned');
      playSfx('ships-bell');
    },
  },
};

function openChest(chest) {
  if (!chest || chest.opened) return;
  const blockReason = chestBlockReason(chest);
  if (blockReason) {
    setToast(blockReason, 2200);
    return;
  }
  showChestOpened(chest);
  spellShow.unsealed(chest.position, chest.kind === 'archive' ? 0x9a5cff : 0xe09020);
  applyChestRewards(state, chest);
  if (chest.kind === 'seal') {
    syncHeroPresentation();
    spawnCombatText(chest.position, `${chest.branch.toUpperCase()} SEAL`, '#f2cf7c', 1.8);
    setToast(hasBranchSeals(state.seals)
      ? 'Both seals are yours. The northern gate in the Bell Hub will open.'
      : `The ${chest.branch}ern seal is yours. Across the hub, the other wing wakes up.`, 3200);
  } else if (chest.kind === 'archive') {
    spawnCombatText(chest.position, 'ARCHIVE KEY', '#c9b2f0', 1.8);
    setToast('The Archive key hums toward the eastern door.', 2400);
  } else if (chest.kind === 'final') {
    const { words, note, then } = STORY_CHESTS[chest.id];
    spawnCombatText(chest.position, words, '#f2cf7c', 1.8);
    setToast(note, 3600);
    then();
  } else {
    spawnCombatText(chest.position, 'RENEWED', '#9fe1bb', 1.8);
    setToast(`${chest.name} restores vitality and hastens your abilities.`);
  }
  updateHealthUi();
  updateProgression();
  updateQuestUi();
  saveCheckpoint();
}

function showChestOpened(chest, { atOnce = false } = {}) {
  chest.opened = true;
  // The grave stays what it is.
  if (chest.id === 'crown-rest') return;
  chest.root.visible = false;
  chest.rewardRoot = applyFinish(createStatic('chestGold', {
    x: chest.position.x,
    z: chest.position.z,
    width: 1.35,
    height: 1.05,
    parent: zoneRenderGroups.get(chest.roomId),
    colliderWidth: 1.25,
    colliderDepth: 0.9,
  }), finishFor(chest.roomId));
  chest.lid = createChestLid(chest.rewardRoot);
  if (atOnce) chest.lid.openAtOnce();
}

// Clicking a chest is the same as pressing E beside it. From farther away, the hero
// walks up to it first.
function clickChest(chest) {
  state.started = true;
  const isClose = player.root.position.distanceTo(chest.position) <= INTERACT_RADII.chest;
  if (!isClose && !chestBlockReason(chest)) {
    startWalk(chest.position.x, chest.position.z);
    chestAhead = chest;
    return;
  }
  openChest(chest);
  if (!chest.opened) return;
  state.interactionCount += 1;
  state.lastInteraction = { kind: 'chest', id: chest.id };
}

// Stairs lead where no corridor does: the hero, the beasts, and the camera go
// there at once.
function takePassage(passage) {
  const reason = passageBlockReason(passage);
  if (reason) {
    setToast(reason, 2000);
    return false;
  }
  const { roomId, position: [x, z] } = passage.to;
  stopHeroAction();
  clearClickMove();
  clearSelectedTarget({ silent: true });
  combat.leaveBehind();
  spellFx.clear();
  showClosed(closeOpenGates(state.gates));
  const { x: fromX, z: fromZ } = player.root.position;
  player.root.position.set(x, 0, z);
  player.root.rotation.y = Math.PI;
  camera.position.x += x - fromX;
  camera.position.z += z - fromZ;
  controls.target.set(x, 0.8, z);
  state.currentRoomId = roomId;
  growFoes();
  state.currentZoneId = roomId;
  state.discoveredRooms.add(roomId);
  gateFrames.mountAll(state.gates, roomId);
  updateZoneVisibility(roomId, true);
  foes.enterRoom();
  foeShow.clear();
  syncRimMood();
  moodLighting.settle();
  state.companions.filter(({ down }) => !down).forEach(placeCompanionBesideHero);
  checkpointPosition = { x, z };
  saveCheckpoint();
  updateModeUi();
  playSfx('stairs');
  spellShow.arrived(player.root.position, regionOf(roomId) === 'forest' ? 0x9fe0b0 : 0xb890ff);
  setToast(regionOf(roomId) === 'forest'
    ? 'You climb out into the Gloamwood. Ravenrest lies on the far side.'
    : 'You climb back down into the crypt.', 3200);
  return true;
}

function ringBell() {
  const reason = bellBlock(state);
  if (reason) {
    setToast(reason, 1800);
    return false;
  }
  if (!bellAsked) {
    bellAsked = true;
    return false;
  }
  bellAsked = false;
  const count = skillsLearned();
  settled = 0;
  stopHeroAction();
  changeSkills([]);
  landmarks.ringBell();
  spellShow.bellRung(player.root.position);
  playSfx('bell');
  addCameraFeedback(0.12, 1);
  setToast(`The bell gives back ${count} ${count === 1 ? 'skill' : 'skills'}, and every point in them. Press K to choose again.`, 4200);
  return true;
}

function interact() {
  if (!canPlay()) return;
  if (state.mode === 'town') {
    const nearbyNpc = npcInReach();
    if (nearbyNpc && !state.teleporting) {
      state.interactionCount += 1;
      state.lastInteraction = { kind: 'npc', id: nearbyNpc.name };
    }
    talkToTownNpc(nearbyNpc);
    return;
  }
  state.started = true;
  const candidate = interactionCandidate();
  if (!candidate) return;
  if (candidate.kind === 'loot') collectLootDrop(candidate.item, setToast);
  else if (candidate.kind === 'chest') openChest(candidate.item);
  else if (candidate.kind === 'gate') openGate(candidate.item);
  else if (candidate.kind === 'tale') tales.tell(candidate.item);
  const done = (candidate.kind === 'passage' && takePassage(candidate.item)) || (candidate.kind === 'bell' && ringBell());

  const resolved = {
    loot: () => (candidate.item.collected ? { kind: 'loot', id: candidate.item.itemId } : null),
    chest: () => (candidate.item.opened ? { kind: 'chest', id: candidate.item.id } : null),
    gate: () => (candidate.item.open ? { kind: 'gate', id: candidate.item.corridorId } : null),
    passage: () => (done ? { kind: 'passage', id: candidate.item.id } : null),
    bell: () => (done ? { kind: 'bell', id: 'bell' } : null),
    tale: () => ({ kind: 'tale', id: candidate.item.id }),
  }[candidate.kind]();
  if (resolved) {
    state.interactionCount += 1;
    state.lastInteraction = resolved;
  }
}

function finishRun(success) {
  if (state.finished || state.failed) return;
  setHeroScreenOpen(false);
  setGearScreenOpen(false);
  state.finished = success;
  state.failed = !success;
  rememberHero();
  // Victory ends the delve; defeat keeps the last checkpoint and retries it
  // with full vitality so a low-health save cannot trap the player. The failed
  // attempt still counts toward the delve's time and deeds.
  const checkpoint = readCheckpoint(saveStorage, WORLD_DATA);
  if (success) clearCheckpoint(saveStorage);
  else if (checkpoint) {
    writeCheckpoint(saveStorage, {
      ...checkpoint,
      playerHp: state.playerMaxHp,
      difficulty: state.difficulty,
      heroId: state.heroId,
      learned: [...state.learned],
      ultimateId: state.ultimateId,
      hatchedAt: state.hatchedAt,
      runStats: runTracker.snapshot(state.elapsed),
    });
  }
  clearInputState();
  controls.enabled = false;
  clearCombatView();
  const stats = runTracker.getStats(state.elapsed);
  showSummary([
    ['Hero', kit.hero.name],
    ['Level', heroProgress().level],
    ['Skills learned', `${skillsLearned()} (${state.learned.length} levels)`],
    ['Difficulty', difficultyMultipliers(state.difficulty, WORLD_DATA.difficulties).name],
    ['Delve Time', stats.complete ? formatDuration(stats.durationSeconds) : 'Unknown'],
    ['Damage Dealt', stats.damageDealt],
    ['Interrupts', stats.castsInterrupted],
    ['Attacks Dodged', stats.attacksDodged],
  ]);
  if (success) {
    showPicture(endArt, '/assets/scenes/dawn.webp');
    endArt.alt = 'Morning dawn over Ravenrest with the rejoined crown resting on a mossy stone monument';
    endArt.classList.remove('is-hidden');
    endEyebrow.textContent = state.difficulty === 'heroic' ? 'HEROIC DELVE COMPLETE' : 'DELVE COMPLETE';
    endTitle.textContent = 'The crown is back.';
    endCopy.textContent = `You gave back what was taken, and every one of the dead lay down. Crypt, forest, shore, and Ravenrest itself, crossed as the ${kit.hero.name} on ${difficultyMultipliers(state.difficulty, WORLD_DATA.difficulties).name}.`;
    restartButton.textContent = 'Run it again';
    const earnedIds = runTracker.evaluateVictoryDeeds(state.elapsed, { difficulty: state.difficulty, champions: heroProgress().champions });
    const { record, newlyUnlocked } = recordDeedProgress(saveStorage, {
      earnedIds,
      cleared: true,
      clearSeconds: stats.complete ? stats.durationSeconds : null,
      heroId: state.heroId,
    });
    sessionDeedRecord = record;
    const displayEarned = [...new Set([...earnedIds, ...newlyUnlocked])];
    showEarnedDeeds(displayEarned, newlyUnlocked);
    showRecap([]);
    showDeeds(sessionDeedRecord);
  } else {
    showPicture(endArt, DEFEAT_ART[state.chapter]);
    endArt.alt = `${DEFEATS[state.chapter].title}: ${DEFEATS[state.chapter].last}`;
    endArt.classList.remove('is-hidden');
    endEyebrow.textContent = DEFEATS[state.chapter].title.toUpperCase();
    endTitle.textContent = DEFEATS[state.chapter].last;
    endCopy.textContent = checkpoint
      ? 'Retry from the last chamber you entered with full vitality, or start a new delve.'
      : 'Try again and keep the dead at sword’s reach.';
    restartButton.textContent = checkpoint ? 'Retry from checkpoint' : 'Try again';
    showEarnedDeeds([], []);
    showRecap(runTracker.getDeathRecap());
  }
  endNewGameButton.classList.toggle('is-hidden', success || !checkpoint);
  endScreen.classList.remove('is-hidden');
  targetCard.classList.add('is-hidden');
  interaction.classList.add('is-hidden');
  clearSelectedTarget({ silent: true });
  updateHealthUi();
  updateQuestUi();
  restartButton.focus({ preventScroll: true });
  diagnostics?.publish(true);
}

function resetRun() {
  window.location.reload();
}

function startNewGame() {
  // The next run marks what was learned in this one.
  rememberHero();
  clearCheckpoint(saveStorage);
  // Stop the pagehide save from writing this run back during the reload.
  saveStorage = null;
  window.location.reload();
}

function setPaused(paused) {
  if (paused === state.paused || !runInProgress()) return;
  if (paused && isAwaitingJourney) return;
  // Set before the other screen closes, or closing it would let the game run on.
  state.paused = paused;
  if (paused) {
    setHeroScreenOpen(false);
    setGearScreenOpen(false);
  }
  clearInputState();
  controls.enabled = isRunActive() && !renderingPaused;
  pauseScreen.classList.toggle('is-hidden', !paused);
  if (paused) {
    castBar.classList.add('is-hidden');
    setPauseTab('settings');
    applySettingsEffects();
    // Another tab may have earned something since.
    if (saveStorage) sessionDeedRecord = readDeeds(saveStorage);
    showDeeds(sessionDeedRecord);
  }
  // Keep keyboard focus and clicks inside the modal pause screen.
  for (const element of app.children) {
    if (element !== pauseScreen) element.inert = paused;
  }
  if (paused) {
    resumeButton.focus({ preventScroll: true });
    return;
  }
  // Drop focus from the pause controls so Space attacks instead of re-pausing.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (state.teleporting && trailTimeout === null && !renderingPaused) enterDungeon();
}

function applyMuted(muted) {
  setMuted(muted);
  soundButton.textContent = muted ? 'Sound off' : 'Sound on';
  soundButton.setAttribute('aria-pressed', String(!muted));
}

function toggleMuted() {
  applyMuted(!isMuted());
  try {
    browserStorage()?.setItem(MUTED_KEY, isMuted() ? '1' : '0');
  } catch {
    // The preference lasts for this page when storage is unavailable.
  }
  setToast(isMuted() ? 'Sound muted.' : 'Sound on.', 1100);
}

async function loadTextures() {
  const loader = new THREE.TextureLoader();
  const [particles, sigils, noise] = await Promise.all(['particles', 'sigils', 'noise'].map((name) => (
    loader.loadAsync(`/assets/vfx/${name}.webp`))));
  noise.wrapS = THREE.RepeatWrapping;
  noise.wrapT = THREE.RepeatWrapping;
  noiseTexture = noise;
  spellTextures = { particles, sigils, noise };
}

const VILLAGE_ASSETS = villageAssets(WORLD_DATA);
const assetsOf = (keys) => Object.fromEntries(keys.map((key) => [key, ASSETS[key]]));

async function loadVillageModels() {
  const entries = Object.entries(assetsOf([...VILLAGE_ASSETS]));
  let loadedCount = 0;
  let failed = false;
  setLoading(0.05, 'Calling the cryptwalker');
  await Promise.all([loadTextures(), ...entries.map(async ([key, url]) => {
    try {
      assets.set(key, await loader.loadAsync(url));
    } catch (error) {
      failed = true;
      throw error;
    }
    loadedCount += 1;
    // After one model fails, start() shows the error; later loads keep it.
    if (!failed) setLoading(0.05 + (loadedCount / entries.length) * 0.35, `Raising Ravenrest (${loadedCount}/${entries.length})`);
  })]);
  linkSharedParts(assetsOf([...VILLAGE_ASSETS]));
  for (const { scene: model } of assets.values()) mergeCharacter(model);
}

const MODELS_PER_STEP = 4;

// All of them are fetched at once, and unpacked a few at a time.
function* loadModels(keys) {
  const missing = [...keys].filter((key) => !assets.has(key));
  const files = missing.map(async (key) => {
    const answer = await fetch(ASSETS[key]);
    if (!answer.ok) throw new Error(`${ASSETS[key]} answered ${answer.status}.`);
    return answer.arrayBuffer();
  });
  // Whoever waits for a file hears that it failed. The others need no one to listen.
  for (const file of files) file.catch(() => {});
  const unpack = async (key, index) => assets.set(key, await loader.parseAsync(await files[index], ''));
  for (let first = 0; first < missing.length; first += MODELS_PER_STEP) {
    yield Promise.all(missing.slice(first, first + MODELS_PER_STEP).map((key, at) => unpack(key, first + at)));
  }
  linkSharedParts(ASSETS);
  // Put in their hands before the parts are joined, so arms cost no draw call.
  for (const [holder, weapon, hand] of HELD) if (missing.includes(holder)) attachEquipment(assets.get(holder).scene, weapon, hand);
  const inParts = new Set(Object.values(SEA_MODELS));
  for (const key of missing) {
    if (!inParts.has(key)) mergeCharacter(assets.get(key).scene);
    yield;
  }
}

function onKeyDown(event) {
  const pressed = event.key.toLowerCase();
  const target = event.target;
  const typingInField = target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable]'));
  // Leave browser and OS shortcuts such as Cmd+P and Cmd+M alone.
  const shortcut = state.loaded && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
  if (shortcut && pressed === 'escape' && (state.heroScreenOpen || state.gearScreenOpen)) {
    setHeroScreenOpen(false);
    setGearScreenOpen(false);
    event.preventDefault();
    return;
  }
  if (shortcut && !typingInField && pressed === 'i') {
    initAudio();
    setGearScreenOpen(!state.gearScreenOpen);
    event.preventDefault();
    return;
  }
  // The gear screen has a button for it, so the key works there as well.
  if (shortcut && !typingInField && pressed === 'q') {
    initAudio();
    drinkDraft();
    return;
  }
  if (shortcut && !typingInField && pressed === 'k') {
    initAudio();
    setHeroScreenOpen(!state.heroScreenOpen);
    event.preventDefault();
    return;
  }
  if (shortcut && !typingInField && (pressed === 'p' || (pressed === 'escape' && state.paused))) {
    setPaused(!state.paused);
    event.preventDefault();
    return;
  }
  if (shortcut && !typingInField && pressed === 'm') {
    toggleMuted();
    return;
  }
  if (bossCard.isOpen()) {
    if (shortcut) bossCard.skip();
    // Whoever keeps walking still walks when it is gone.
    if (bossCard.isOpen() && MOVE_KEYS.includes(pressed)) keys.add(pressed);
  }
  if (!canPlay()) return;
  if (target instanceof Element) {
    if (typingInField) return;
    if (event.code === 'Space' && target.closest('button, a[href], [role="button"]')) return;
  }
  initAudio();
  const form = combat.formsNow().find(({ key }) => event.code === `Digit${key}` || event.code === `Numpad${key}`);
  if (form) {
    if (!event.repeat) useForm(form.body);
    event.preventDefault();
    return;
  }
  const action = ACTION_BY_KEY.get(event.code);
  if (action && (state.mode === 'dungeon' || practiceTarget())) {
    if (action === 'attack') heldAttackKey = event.code;
    if (!event.repeat) useAction(action);
    event.preventDefault();
    return;
  }
  const key = event.key.toLowerCase();
  if (MOVE_KEYS.includes(key)) {
    state.started = true;
    state.combatStarted = true;
    keys.add(key);
    event.preventDefault();
  }
  if (key === 'e' && !event.repeat) interact();
  if (key === 'escape' && !event.repeat && (state.mode === 'dungeon' || selectedTarget)) clearSelectedTarget();
  if (event.code === 'Space' && (state.mode === 'dungeon' || practiceTarget())) {
    heldAttackKey = event.code;
    if (!event.repeat) useAction('attack');
    event.preventDefault();
  }
}

function onKeyUp(event) {
  keys.delete(event.key.toLowerCase());
  if (event.code === heldAttackKey) heldAttackKey = null;
}

function clearInputState() {
  keys.clear();
  heldAttackKey = null;
  pointerPress = null;
  cancelApproach();
  clearClickMove();
  stopHovering();
}

function stopHovering() {
  delete canvas.dataset.hover;
  dropLabel.stopPointing();
}

function issueClickMove(clientX, clientY) {
  if (!canPlay() || !player || player.dead || state.teleporting) return;
  aimRay(clientX, clientY);
  if (!raycaster.ray.intersectPlane(groundPlane, groundClickHit)) return;
  const bounds = navigation.modeBounds();
  const targetX = THREE.MathUtils.clamp(groundClickHit.x, bounds.minX + 0.6, bounds.maxX - 0.6);
  const targetZ = THREE.MathUtils.clamp(groundClickHit.z, bounds.minZ + 0.6, bounds.maxZ - 0.6);
  if (!isWalkable(targetX, targetZ, DUNGEON_ACTOR_PADDING)) return;
  startWalk(targetX, targetZ);
}

function startWalk(targetX, targetZ) {
  cancelApproach();
  chestAhead = null;
  clickMoveTarget.set(targetX, 0, targetZ);
  clickMoveActive = true;
  if (state.mode === 'dungeon') {
    state.started = true;
    state.combatStarted = true;
  }
  clickMarkers.show(state.mode, clickMoveTarget);
}

function updateHoverCursor(clientX, clientY) {
  if (!canPlay() || !player || pointerPress) {
    stopHovering();
    return;
  }
  aimRay(clientX, clientY);
  hoverRootsScratch.length = 0;
  if (state.mode === 'town') {
    if (townDummy?.root.visible) hoverRootsScratch.push(townDummy.root);
    for (const npc of townNpcs) {
      if (npc.root.visible) hoverRootsScratch.push(npc.root);
    }
    const hits = hoverRootsScratch.length > 0 ? raycaster.intersectObjects(hoverRootsScratch, true) : [];
    const actor = hits.length > 0 ? actorFromObject(hits[0].object) : null;
    if (actor === townDummy) canvas.dataset.hover = 'enemy';
    else if (actor) canvas.dataset.hover = 'interact';
    else delete canvas.dataset.hover;
    return;
  }
  for (const enemy of enemies) {
    if (isTargetableEnemy(enemy)) hoverRootsScratch.push(enemy.root);
  }
  if (hoverRootsScratch.length > 0 && raycaster.intersectObjects(hoverRootsScratch, true).length > 0) {
    canvas.dataset.hover = 'enemy';
    return;
  }
  if (dropLabel.dropUnder(raycaster.ray)) {
    canvas.dataset.hover = 'interact';
    return;
  }
  hoverRootsScratch.length = 0;
  for (const { root } of tales.people) {
    if (root.visible) hoverRootsScratch.push(root);
  }
  for (const chest of state.chests) {
    if (!chest.opened && visibleZoneIds.has(chest.roomId)) hoverRootsScratch.push(chest.root);
  }
  for (const gate of state.gates) {
    if (!gate.open && gate.roomIds.includes(state.currentRoomId)) hoverRootsScratch.push(gate.root);
  }
  if (hoverRootsScratch.length > 0 && raycaster.intersectObjects(hoverRootsScratch, true).length > 0) {
    canvas.dataset.hover = 'interact';
  } else {
    delete canvas.dataset.hover;
  }
}

const drawGame = () => renderer.render(state.mode === 'town' ? townScene : dungeonScene, camera);
// Who waits for the next picture of the game.
const frameWatchers = [];

function animate() {
  requestAnimationFrame(animate);
  const rawDelta = clock.getDelta();
  if (renderingPaused || isBuildingHurried) return;
  const frameMs = frameCadence.advance(rawDelta * 1000, settings.fpsCap);
  if (frameMs === null) return;
  const frameDelta = frameMs / 1000;
  updateAdaptiveQuality(frameDelta);
  const delta = Math.min(frameDelta, 0.05);
  if (isCovered()) bossCard.close();
  bossCard.update(delta);
  if (isRunActive()) {
    state.elapsed += delta;
    state.ambientTime += delta * (settings.reducedMotion ? CALM_PACE : 1);
    combat.tick(delta);
    player.update(delta);
    updatePlayer(delta);
    updateWeaponState(delta);
    if (state.mode === 'dungeon') {
      updateProgression();
      const { x, z } = player.root.position;
      if (isJourneyOver(state.chapter, { objectivesComplete: runObjectivesComplete(), x, z })) {
        lastLook -= delta;
        if (lastLook <= 0) comeHome();
      }
      // While an ultimate gathers strength, the world all but stands still.
      const foeDelta = delta * combat.foePace();
      if (state.mode === 'dungeon' && state.started && state.combatStarted) foes.step(foeDelta);
      for (const enemy of enemies) updateFoeBody(enemy, foeDelta);
      if (isRunActive()) {
        updateCompanions(delta);
        combat.tickWounds(delta);
        updateAbilityVisuals(delta);
        hitFlash?.update(delta);
        player.weaponSparks?.update(state.elapsed);
        updateLootDrops(delta);
        updateAutoLoot();
        foeShow.update(delta, state.ambientTime);
        tales.update(delta);
        updateCombatTexts(delta);
      }
    } else {
      villageFolk.update(delta);
      townDummy.update(delta);
      updateCompanions(delta);
      combat.tickWounds(delta);
      updateAbilityVisuals(delta);
      if (!settings.reducedMotion) {
        townScenery.sway(state.elapsed, camera.position);
        townScenery.update(delta, spellFx, player.root.position);
      }
      updateCombatTexts(delta);
    }
  }
  if (isRunActive()) celebrate(delta);
  if (isRunActive()) {
    blobShadows[state.mode].update(player, companionActors);
    updateCamera(delta);
    if (state.mode === 'dungeon') {
      const wardenPhaseTwo = isWardenPhaseTwo();
      dungeonLights.flicker(state.elapsed, ultimateShow.light, player.root.position);
      moodLighting.update(delta);
      const region = regionOf(state.currentRoomId);
      if (region === 'crypt') {
        finishes.crypt.update(state.ambientTime);
        sceneries.crypt.update(state.ambientTime, moodLighting.beam, moodLighting.around);
      } else sceneries[region].update(delta, state.ambientTime, moodLighting, spellFx, player.root.position, settings.reducedMotion);
      landmarks?.update(delta);
      for (const { lid } of state.chests) lid?.update(delta);
      updateMist(delta);
      updateSlowEffects(delta);
      torchFx?.update(state.ambientTime, visibleZoneIds, camera.quaternion);
      gateFx?.update(delta, state.ambientTime, state.gates, gateLockKind);
      causticWater?.update(state.ambientTime);
      cryptParticles?.update(state.ambientTime, visibleZoneIds, wardenPhaseTwo, delta);
      floorSigils?.update(state.ambientTime, {
        westSeal: state.seals.west,
        eastSeal: state.seals.east,
        archiveKey: state.archiveKey,
        wardenPhaseTwo,
        delta,
      });
    }
    updateCastBar();
    state.overlayTimer -= delta;
    if (state.overlayTimer <= 0) {
      state.overlayTimer = 1 / 30;
      updateNameplates();
      if (state.mode === 'dungeon') dropLabel.update();
      updateGateSign();
      updateBossBar();
    }
    updateMinimap(delta);
    updateInterface(delta);
    updateTargetMarker(delta);
  }
  // Outside the run check, so the last blow finishes its effect behind the end screen.
  if (state.loaded && !isCovered() && !bossCard.isOpen()) {
    dungeonLights.updateFlash(delta);
    spellFx.update(delta, player.root.position);
  }
  const profile = window.__cryptProfile;
  if (profile?.active) {
    const info = renderer.info;
    profile.frames.push({
      t: performance.now(),
      calls: info.render.calls,
      tris: info.render.triangles,
      programs: info.programs?.length ?? 0,
      lights: dungeonLights.countLit(),
    });
  }
  drawGame();
  for (const seen of frameWatchers.splice(0)) seen();
}

window.addEventListener('resize', () => {
  viewport.width = window.innerWidth;
  viewport.height = window.innerHeight;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer?.setSize(window.innerWidth, window.innerHeight);
  renderer?.setPixelRatio(rendererPixelRatio());
  if (renderer) applySharpness();
  // It is empty now, and with a frame cap the next picture may take a moment.
  if (state.loaded && !renderingPaused) drawGame();
});
window.addEventListener('keydown', onKeyDown, { passive: false });
window.addEventListener('keyup', onKeyUp);
window.addEventListener('blur', clearInputState);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  clearInputState();
  saveCheckpoint();
});
window.addEventListener('pagehide', saveCheckpoint);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('pointerdown', (event) => {
  bossCard.skip();
  if (!canPlay() || (event.button !== 0 && event.button !== 2)) return;
  initAudio();
  if (pointerPress) return;
  pointerPress = {
    id: event.pointerId,
    button: event.button,
    shiftKey: event.shiftKey,
    x: event.clientX,
    y: event.clientY,
    time: performance.now(),
  };
});
canvas.addEventListener('pointerup', (event) => {
  if (pointerPress?.id !== event.pointerId) return;
  const press = pointerPress;
  const distance = Math.hypot(event.clientX - press.x, event.clientY - press.y);
  const duration = performance.now() - press.time;
  pointerPress = null;
  if (distance >= 8 || duration >= 500) return;
  if (press.button === 2 || (press.button === 0 && (press.shiftKey || event.shiftKey))) {
    issueClickMove(event.clientX, event.clientY);
    return;
  }
  if (press.button === 0) {
    const target = pickActor(event.clientX, event.clientY);
    // Whoever stands in front of a chest is in the way.
    const chest = !target || target === player ? pickChest() : null;
    if (chest) clickChest(chest);
    else if (target) selectTarget(target);
    else clearSelectedTarget();
  }
});
canvas.addEventListener('pointermove', (event) => {
  if (canPlay() && !pointerPress) dropLabel.pointAt(event.clientX, event.clientY);
  const now = performance.now();
  if (now - lastHoverCheckMs < 75) return;
  lastHoverCheckMs = now;
  updateHoverCursor(event.clientX, event.clientY);
});
canvas.addEventListener('pointerleave', stopHovering);
function cancelPointerPress(event) {
  const press = pointerPress;
  if (press?.id !== event.pointerId) return;
  // OrbitControls releases capture in its pointerup handler.
  if (event.type === 'lostpointercapture') {
    queueMicrotask(() => { if (pointerPress === press) pointerPress = null; });
  } else pointerPress = null;
}
canvas.addEventListener('pointercancel', cancelPointerPress);
canvas.addEventListener('lostpointercapture', cancelPointerPress);
abilitySlots.forEach((button) => {
  button.addEventListener('click', () => useAction(button.dataset.ability));
});
formSlots.forEach((button) => {
  button.addEventListener('click', () => useForm(button.dataset.form));
});
gearSlots.forEach((button) => {
  button.addEventListener('click', () => {
    initAudio();
    setGearScreenOpen(true);
  });
});
draftSlot.addEventListener('click', () => {
  initAudio();
  drinkDraft();
  // Or the space bar would drink the next one.
  draftSlot.blur();
});
restartButton.addEventListener('click', resetRun);
endNewGameButton.addEventListener('click', startNewGame);
pauseNewGameButton.addEventListener('click', startNewGame);
heroButton.addEventListener('click', () => {
  initAudio();
  setHeroScreenOpen(!state.heroScreenOpen);
});
difficultyButton?.addEventListener('click', () => {
  initAudio();
  toggleDifficulty();
});
pauseButton.addEventListener('click', () => setPaused(!state.paused));
resumeButton.addEventListener('click', () => setPaused(false));
soundButton.addEventListener('click', toggleMuted);
pauseTabs.forEach((tab) => {
  tab.addEventListener('click', () => setPauseTab(tab.dataset.pauseTab));
});
fpsCapButton?.addEventListener('click', () => {
  const next = nextFpsCap(settings.fpsCap);
  updateSetting({ fpsCap: next }, `Frame rate cap: ${fpsCapLabel(next)}.`);
});
reducedMotionButton?.addEventListener('click', () => {
  const next = !settings.reducedMotion;
  updateSetting({ reducedMotion: next }, next ? 'Reduced motion enabled.' : 'Reduced motion disabled.');
});
autoLootButton?.addEventListener('click', () => {
  const next = !settings.autoLoot;
  updateSetting({ autoLoot: next }, next ? 'Walk-over auto-loot enabled.' : 'Walk-over auto-loot disabled.');
});
gpuNoticeCap?.addEventListener('click', () => {
  gpuNoticeDismissed = true;
  updateSetting({ fpsCap: '30' }, 'Switched to 30 FPS (Low power).');
});
gpuNoticeDismiss?.addEventListener('click', () => {
  gpuNoticeDismissed = true;
  syncGpuNotice();
});
try {
  applyMuted(browserStorage()?.getItem(MUTED_KEY) === '1');
} catch {
  applyMuted(false);
}

// One of everything that can lie on the floor, parked out of sight.
function createLootSamples() {
  const samples = new THREE.Group();
  for (const itemId of Object.keys(ITEM_DEFS)) samples.add(createLootModel(itemId));
  samples.position.y = -100;
  return samples;
}

// Shows or hides what waits for its moment, parked at y = -100.
function parkHeroEffects(visible) {
  for (const pool of [bladeTrail, ghostPack, berserkerProps, knightProps, mageProps, huntProps, seaProps, frostCages, ultimateProps, projectilePool]) pool.setPrewarmVisible(visible);
  wardDome.mesh.position.set(0, -100, 0);
  wardDome.mesh.visible = visible;
}

// Those whose shapes come out of the models of the first journey, after the village has
// drawn the rest.
function parkLateEffects(visible) {
  for (const pool of [knightProps, huntProps, seaProps]) pool.setPrewarmVisible(visible);
}

function parkFoeEffects(visible) {
  for (const pool of [telegraphPool, hostileReticle]) pool.setPrewarmVisible(visible);
  gateFx.setPrewarmVisible(state.gates, visible);
}

function parkMarker(marker, visible) {
  marker.position.set(0, -100, 0);
  marker.visible = visible;
}

const warmupCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 20);
warmupCamera.position.set(0, -98, 6);
warmupCamera.lookAt(0, -100, 0);
const fullViewport = new THREE.Vector4();

// Draws what is parked into a corner. The rest of the canvas is black then, so whoever can
// see it gets the whole game in the same breath.
function drawParked(place) {
  renderer.getViewport(fullViewport);
  renderer.setViewport(0, 0, 32, 32);
  // Clearing would not stay in the corner by itself.
  renderer.setScissor(0, 0, 32, 32);
  renderer.setScissorTest(true);
  renderer.render(place, warmupCamera);
  renderer.setScissorTest(false);
  renderer.setViewport(fullViewport);
  if (canvas.style.visibility !== 'hidden') drawGame();
}

// Everything the village shows, and every effect of the heroes.
async function prepareVillageGraphics() {
  const { handWeapon, weaponSparks } = player;
  const shown = [handWeapon, weaponSparks?.object].filter(Boolean).map((object) => [object, object.visible]);
  for (const [object] of shown) object.visible = true;
  townScene.add(combatFxRoot);
  parkHeroEffects(true);
  parkMarker(clickMarkers.meshes.town, true);
  await renderer.compileAsync(townScene, camera);
  drawParked(townScene);
  parkMarker(clickMarkers.meshes.town, false);
  parkHeroEffects(false);
  for (const [object, visible] of shown) object.visible = visible;
  // Village ground is level with everyone's feet; crypt tiles stand higher.
  combatFxRoot.position.y = -EFFECT_DROP;
}

// How much geometry goes to the graphics card before the game gets a turn.
const BYTES_PER_STEP = 1_000_000;
const bytesOf = ({ attributes, index }) => Object.values(attributes).reduce((sum, { array }) => sum + (array?.byteLength ?? 0), index?.array.byteLength ?? 0);

// Shaders first, then shapes, so neither a new room nor the first cast or drop
// makes anyone wait.
function* prepareJourneyGraphics() {
  const lootSamples = createLootSamples();
  // No sea is in sight of the crypt, but its shader has to be ready by the shore.
  const seaSample = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), seaMaterial);
  lootSamples.add(seaSample);
  scene.add(lootSamples);
  const meshes = [];
  for (const root of [scene, combatFxRoot, player.root]) root.traverse((object) => { if (object.material) meshes.push(object); });
  yield;
  const compiled = new Set();
  const ready = [];
  for (const mesh of meshes) {
    const { geometry, material } = mesh;
    const key = `${[material].flat().map(({ uuid }) => uuid)}|${mesh.type}|${Boolean(mesh.instanceColor)}|${Object.keys(geometry.attributes)}`;
    if (compiled.has(key)) continue;
    compiled.add(key);
    ready.push(renderer.compileAsync(mesh, camera, scene));
    yield;
  }
  for (const { geometry } of meshes) {
    if (geometry.boundingSphere) continue;
    geometry.computeBoundingSphere();
    yield;
  }
  yield Promise.all(ready);

  const still = new THREE.Group();
  still.position.y = -100;
  scene.add(still);
  // Everything else in the crypt is far from this camera.
  const drawStep = () => {
    drawParked(scene);
    still.clear();
  };
  drawStep();
  yield;
  parkFoeEffects(true);
  parkMarker(clickMarkers.meshes.dungeon, true);
  cryptParticles.update(0, new Set([JOURNEYS[building.journey].entrance.roomId]), false);
  drawStep();
  parkMarker(clickMarkers.meshes.dungeon, false);
  parkFoeEffects(false);
  yield;
  // The hero is still in the village, and their effects are with them.
  parkLateEffects(true);
  drawParked(combatFxRoot.parent);
  parkLateEffects(false);
  yield;

  const seen = new Set();
  let bytes = 0;
  for (const mesh of meshes) {
    const { geometry, material } = mesh;
    if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || seen.has(geometry)) continue;
    seen.add(geometry);
    const sample = new THREE.Mesh(geometry, material);
    sample.frustumCulled = false;
    still.add(sample);
    bytes += bytesOf(geometry);
    if (bytes < BYTES_PER_STEP) continue;
    bytes = 0;
    drawStep();
    yield;
  }
  drawStep();
  still.removeFromParent();
  lootSamples.removeFromParent();
  seaSample.geometry.dispose();
  yield;

  // Beasts and called enemies first appear in the middle of a fight. One of each
  // kind is enough, because the others share its shape.
  const kinds = new Map(enemies.map((enemy) => [enemy.assetKey, enemy]));
  // The white flash of a hit needs its own copy of every coat, armor of iron included.
  prepareIron(heroActors.get('knight'));
  for (const { shapes } of heroActors.values()) for (const shape of shapes.values()) hitFlash.prepare(shape);
  for (const actor of [...heroActors.values(), ...companionActors, ...new Map(enemies.map((enemy) => [enemy.profileKey, enemy])).values()]) hitFlash.prepare(actor);
  yield;
  for (const { root } of [...companionActors.filter((actor) => !actor.companion), ...kinds.values()]) {
    const home = root.position.clone();
    root.position.set(0, -100, 0);
    root.visible = true;
    drawParked(scene);
    root.position.copy(home);
    root.visible = false;
    yield;
  }
  // And the animals a hero can turn into, which wait inside of them.
  for (const { shapes } of heroActors.values()) {
    for (const { holder } of shapes.values()) {
      const { parent, visible } = holder;
      scene.add(holder);
      holder.position.set(0, -100, 0);
      holder.visible = true;
      drawParked(scene);
      parent.add(holder);
      holder.position.set(0, 0, 0);
      holder.visible = visible;
      yield;
    }
  }
}

function showLoadingFailure() {
  loadingLabel.textContent = 'Something could not be loaded. Check your connection and reload the page.';
  loadingFill.style.background = '#b5656b';
}

// How far the card is when the village stands, and the first journey is still to be built.
const BUILD_FROM = 0.45;

async function start() {
  // Nothing is worth seeing before the village stands.
  canvas.style.visibility = 'hidden';
  try {
    initializeRenderer();
  } catch (error) {
    console.error(error);
    loadingLabel.textContent = 'WebGL 2 could not start. Check your browser’s graphics settings and reload.';
    loadingFill.style.background = '#b5656b';
    return;
  }
  canvas.addEventListener('webglcontextlost', pauseRendering);
  canvas.addEventListener('webglcontextrestored', resumeRendering);
  try {
    animate();
    await loadVillageModels();
    setLoading(0.42, 'Lighting the lanterns');
    buildVillage();
    runAll(townShade.bake(renderer, [townWorldGroup]));
    await prepareVillageGraphics();
    const story = savedRun && storyFromCheckpoint(savedRun);
    if (story) {
      state.chapter = story.chapter;
      state.chartRead = story.chartRead;
      rememberJourneys(savedRun);
    }
    if (state.chapter !== 'home') startBuilding(state.chapter);
    // Someone in the middle of a journey goes on there. For everybody else the way is ready
    // before they take their first step, so nothing is left to do in the village.
    const isOnTheWay = story && !story.inTown;
    if (isOnTheWay) showDeparture(BUILD_FROM, DEPARTURES[state.chapter], DEPARTURES[state.chapter].back);
    if (building) await hurryJourney(BUILD_FROM, isOnTheWay ? DEPARTURES[state.chapter].back : 'Finding the way below');
    await seePicture();
    state.loaded = true;
    applySettingsEffects();
    updateModeUi();
    updateInterface(0, true);
    refreshGear();
    updateMinimap(0, true);
    if (story?.inTown) resumeInVillage(savedRun);
    else if (savedRun) arriveInDungeon(savedRun);
    else if (hasOutdatedCheckpoint(saveStorage)) {
      clearCheckpoint(saveStorage);
      setToast('Gear works in a new way, so your last run cannot go on. Your records and your hero are safe.', 6000);
    } else setToast('Find Ranger Rowan by the archery yard, or press K to choose your hero.');
    uncoverGame();
    await new Promise((resolve) => { frameWatchers.push(resolve); });
    window.__gameReady = true;
    diagnostics?.publish(true);
  } catch (error) {
    console.error(error);
    showLoadingFailure();
  }
}

function getRenderMetrics() {
  if (!renderer) return null;
  const info = renderer.info;
  return {
    mode: state.mode,
    roomId: state.currentRoomId,
    calls: info.render.calls,
    triangles: info.render.triangles,
    programs: info.programs?.length ?? 0,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    activeLights: dungeonLights.countLit(),
    resolutionScale: state.resolutionScale,
    pixelRatio: renderer.getPixelRatio() * state.resolutionScale,
    shadowMapEnabled: renderer.shadowMap.enabled,
    softwareRenderer,
    gpuRendererName,
  };
}

// Installed before start() so load-time errors reach the published snapshot.
const diagnostics = E2E_ENABLED ? installDiagnostics({
  getRenderer: () => renderer,
  app,
  state,
  camera,
  townNpcs,
  zoneRenderGroups,
  enemies,
  lootDrops,
  objective,
  objectiveDetail,
  get player() {
    return player;
  },
  get renderingPaused() {
    return renderingPaused;
  },
  get townDummy() {
    return townDummy;
  },
  getRenderMetrics,
  getSettings: () => ({ ...settings }),
  updateSetting,
  getRunStats: () => runTracker.getStats(state.elapsed),
  getDeathRecap: () => runTracker.getDeathRecap(),
  getPracticeSummary: () => practiceMeter.summary(state.elapsed),
  getHeroState,
  setHeroScreenOpen,
  setHero,
  learnSkill,
  takeBackSkill,
  unlockUltimate,
  setDifficulty,
  selectTownDummy: () => selectTarget(townDummy),
  selectEnemyByName: (name) => {
    const enemy = enemies.find((candidate) => candidate.name === name && isTargetableEnemy(candidate));
    if (enemy) selectTarget(enemy);
    return Boolean(enemy);
  },
  selectEnemyById: (id) => selectTarget(enemies.find((candidate) => candidate.id === id)),
  clearClickMove,
  isClickMoving: () => clickMoveActive,
  countLivingEnemies,
  getThreats: () => foes.threats(),
  runObjectivesComplete,
  isOpened,
  updateZoneVisibility,
  restoreShade,
  enterDungeon,
  talkToTownNpc,
  updateProgression,
  isWalkable,
  moveActorWithinMap,
  walkToward,
  createLootVisual,
  nearestLootDrop,
  updateLootDrops,
  findGate,
  clearEnemies,
  openGate,
  interact,
  clearInputState,
  useAction,
  damagePlayer,
  // Leaves the boss of this room with this share of its health.
  woundBoss: (share) => {
    const boss = enemies.find((enemy) => (enemy.boss || enemy.champion) && enemy.roomId === state.currentRoomId);
    Object.assign(boss, { hp: Math.ceil(boss.maxHp * share), shield: 0, awake: true });
  },
  damageBeasts: (amount) => { for (const beast of [...state.companions]) combat.hurt(beast, amount, { source: 'Crypt Husk' }); },
}) : null;

start();
