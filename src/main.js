import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Actor } from './actor.js';
import {
  createHitFlashController,
  createHostileReticle,
  setCharacterRimMood,
} from './character-fx.js';
import {
  createProjectilePool,
  createSlashArcPool,
  createSpellVisualPool,
  createTelegraphPool,
  createWardVisualPool,
} from './combat-vfx.js';
import {
  createCausticWaterMaterial,
  createCryptParticles,
  createFloorSigils,
} from './crypt-atmosphere.js';
import { createWorldBuilder } from './crypt-builder.js';
import { installDiagnostics } from './diagnostics.js';
import { createFrostCagePool } from './frost-cage.js';
import { createGateFxController } from './gate-fx.js';
import { ITEM_ICONS, SIGNATURE_ICONS, createCombatTextPool, hydrateAbilityIcons } from './hud-fx.js';
import { createMinimap } from './minimap.js';
import { assets } from './models.js';
import { createTorchFx } from './torch-fx.js';
import {
  PERFORMANCE_BUDGET,
  collectDungeonLightRecipes,
  computeAdaptiveResolution,
  createFrameCadence,
  createSlotPool,
  detectSoftwareRenderer,
} from './optimization-contracts.js';
import {
  DUNGEON_ACTOR_PADDING,
  cameraRelativeDirection,
  createNavigationContext,
  isWalkablePoint,
  stepActorWithinMap,
} from './movement-contracts.js';
import { initAudio, isMuted, playSfx, setMuted } from './audio.js';
import {
  DEED_DEFS,
  buildEncounterJournal,
  createPracticeMeter,
  createRunTracker,
  formatDuration,
  readDeeds,
  recordDeedProgress,
} from './run-tracker.js';
import { browserStorage, clearCheckpoint, readCheckpoint, writeCheckpoint } from './save-game.js';
import { fpsCapLabel, nextFpsCap, readSettings, writeSettings } from './settings.js';
import { deleteSkillLoadout, readSkillLoadouts, saveSkillLoadout } from './skill-loadouts.js';
import { createSkillTreeUi } from './skill-tree-ui.js';
import { WORLD_DATA } from './world-data.js';
import {
  checkRenewalEcho,
  cloneAllocation,
  computeSkillModifiers,
  consumeEmpowerForAction,
  createProcState,
  defaultAllocation,
  evaluateProcEvent,
  getClassSkillTree,
  peekEmpowerForAction,
  pointsSpent,
  repairAllocation,
  tickProcState,
  validateAllocation,
} from './game/skill-tree.js';
import {
  AUTO_LOOT_DELAY,
  DUNGEON_ENTRANCE,
  EXIT_POSITION,
  INTERACT_RADII,
  ROOM_ENTRY_CLEARANCE,
  WARDEN_GROUND_CASTS,
  WARDEN_THRALL_SPAWNS,
  applyChestRewards,
  applyGateOpen,
  attackDamage,
  canModifySkillsInState,
  computeZoneNeighbors,
  difficultyMultipliers,
  effectiveActionCooldown,
  effectiveActionRange,
  effectiveCastTime,
  effectiveConsumableHeal,
  effectiveFreezeDuration,
  effectiveHealAmount,
  effectiveIncomingDamage,
  effectiveMaxHp,
  effectiveMoveSpeed,
  effectiveRelicDamageMultiplier,
  effectiveWardDuration,
  evaluateChestBlock,
  evaluateGateOpen,
  findRoomAt,
  findZoneAt,
  gateCrossing,
  gateOpeningWidth,
  gateTravelsAlongZ,
  gateWallPosition,
  hasBranchSeals,
  isArchiveGuardian,
  isInterruptibleAttack,
  isRunVictory,
  lootItemForProfile,
  playerDamage as computePlayerDamage,
  resolveRoomEntry,
  runObjectivesComplete as evaluateObjectivesComplete,
  shouldAutoLoot,
  spellFlightSeconds,
  visibleZoneIdsFor,
  zoneContains,
} from './game/world-rules.js';
import './style.css';

const $ = (selector) => document.querySelector(selector);

const canvas = $('#scene');
const app = $('#app');
const E2E_ENABLED = new URLSearchParams(window.location.search).has('e2e');
const loadingScreen = $('#loading');
const loadingFill = $('#loading-fill');
const loadingLabel = $('#loading-label');
const renderStatus = $('#render-status');
const endScreen = $('#end-screen');
const endEyebrow = $('#end-eyebrow');
const endTitle = $('#end-title');
const endCopy = $('#end-copy');
const runSummary = $('#run-summary');
const deedsEarned = $('#deeds-earned');
const deathRecap = $('#death-recap');
const deathRecapList = $('#death-recap-list');
const restartButton = $('#restart-button');
const endNewGameButton = $('#end-new-game-button');
const skillsButton = $('#skills-button');
const skillsUnspentBadge = $('#skills-unspent-badge');
const skillTreeScreen = $('#skill-tree-screen');
const pauseButton = $('#pause-button');
const pauseScreen = $('#pause-screen');
const pauseTabs = [...document.querySelectorAll('[data-pause-tab]')];
const pausePanels = [...document.querySelectorAll('[data-pause-panel]')];
const difficultyButton = $('#difficulty-button');
const fpsCapButton = $('#fps-cap-button');
const reducedMotionButton = $('#reduced-motion-button');
const autoLootButton = $('#auto-loot-button');
const gpuStatusLine = $('#gpu-status-line');
const journalContent = $('#journal-content');
const deedsRecordLine = $('#deeds-record-line');
const deedsList = $('#deeds-list');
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
const threatValue = $('#threat-value');
const targetCard = $('#target-card');
const targetName = $('#target-name');
const targetFill = $('#target-fill');
const targetStatus = $('#target-status');
const playerStatus = $('#player-status');
const interaction = $('#interaction');
const toast = $('#toast');
const abilitySlots = [...document.querySelectorAll('[data-ability]')];
const castBar = $('#player-cast-bar');
const castBarLabel = $('#cast-bar-label');
const castBarTime = $('#cast-bar-time');
const castBarFill = $('#cast-bar-fill');
const minimap = $('#minimap');
const areaName = $('#area-name');
const minimapLabel = $('#minimap-label');
const backpackSlots = [...document.querySelectorAll('[data-inventory-slot]')];
const equippedItem = $('#equipped-item');
const abilityStrip = $('#ability-strip');
const backpackCard = $('#backpack-card');
const dialogueCard = $('#dialogue-card');
const dialogueName = $('#dialogue-name');
const dialogueCopy = $('#dialogue-copy');
const dialogueActions = $('#dialogue-actions');
hydrateAbilityIcons(abilitySlots);

const MAX_RENDER_PIXEL_RATIO = PERFORMANCE_BUDGET.maxPixelRatio;
const MAX_RENDER_PIXELS = PERFORMANCE_BUDGET.maxRenderPixels;
const MIN_RESOLUTION_SCALE = PERFORMANCE_BUDGET.minResolutionScale;
const RESOLUTION_SAMPLE_SECONDS = PERFORMANCE_BUDGET.resolutionSampleSeconds;
const RESOLUTION_CHANGE_COOLDOWN = PERFORMANCE_BUDGET.resolutionChangeCooldown;
const MAX_BLOB_SHADOWS = PERFORMANCE_BUDGET.maxBlobShadows;
const DISTANT_ANIMATION_INTERVAL = 0.1;
const FULL_ANIMATION_DISTANCE_SQ = 30 ** 2;
const ENEMY_SIMULATION_DISTANCE_SQ = 18 ** 2;
const ENEMY_RENDER_DISTANCE_SQ = 34 ** 2;

const ASSETS = WORLD_DATA.assets;
const ACTIONS = Object.fromEntries(Object.entries(WORLD_DATA.actions).map(([id, action]) => [id, {
  cooldown: action.cooldown,
  range: action.range,
}]));
const ACTION_NAMES = Object.fromEntries(Object.entries(WORLD_DATA.actions).map(([id, action]) => [id, action.name]));
const ACTION_BAR_KEYS = Object.fromEntries(Object.entries(WORLD_DATA.actions).map(([id, action]) => [id, action.keys]));

const ACTION_BY_KEY = new Map(
  Object.entries(ACTION_BAR_KEYS).flatMap(([action, codes]) => codes.map((code) => [code, action])),
);

const SPELL_COLORS = Object.fromEntries(Object.entries(WORLD_DATA.actions)
  .filter(([, action]) => action.spellColor)
  .map(([id, action]) => [id, action.spellColor]));
const SPELL_COLOR_CSS = Object.fromEntries(Object.entries(SPELL_COLORS)
  .map(([id, color]) => [id, `#${new THREE.Color(color).getHexString()}`]));
const SPELL_CAST_TIMES = Object.fromEntries(Object.entries(WORLD_DATA.actions)
  .filter(([, action]) => action.castTime !== undefined)
  .map(([id, action]) => [id, action.castTime]));

const CLASS_SKILL_TREE = getClassSkillTree(WORLD_DATA);
const ISOLATED_RADIUS = 3.5;
const BURN_TICK_INTERVAL = 0.5;
const SIGNATURE_SHORT_LABELS = {
  whirlwind: 'Whirlwind',
  pyroclasm: 'Pyroclasm',
  glacialNova: 'Glacial Nova',
};

// Per-action runtime constants that are presentation/timing concerns rather
// than world data: windup locks, recovery, cast clips/timers, and resolve
// behavior. One row per action instead of ternaries scattered through
// useAction and applyPlayerAction.
const ACTION_RUNTIME = {
  sword: { attackLock: 0.67, attackCooldown: 0.52, attackTimer: 0.24, clips: ['1h_melee_attack', 'melee_attack', 'attack'], spell: false },
  fire: { attackLock: 0.58, attackCooldown: 0.78, attackTimer: SPELL_CAST_TIMES.fire, castClip: 'Cast_Fire', spell: true },
  freeze: { attackLock: 0.58, attackCooldown: 0.78, attackTimer: SPELL_CAST_TIMES.freeze, castClip: 'Cast_Frost', spell: true },
  heal: { attackLock: 0.62, attackCooldown: 0.65, attackTimer: SPELL_CAST_TIMES.heal, castClip: 'Cast_Heal', spell: true },
  buff: { attackLock: 0.56, attackCooldown: 0.65, attackTimer: SPELL_CAST_TIMES.buff, castClip: 'Cast_Arcane', spell: true },
};
const ITEM_DEFS = WORLD_DATA.items;
const ENEMY_PROFILES = WORLD_DATA.enemyProfiles;
const WORLD = WORLD_DATA.world;
const TOWN_WORLD = WORLD_DATA.town.bounds;
const MAP = WORLD_DATA.map;
const ROOM_BRANCH = WORLD_DATA.roomBranch;

MAP.zones = [...MAP.rooms, ...MAP.corridors];
const corridorZones = new Set(MAP.corridors);
const ZONE_BY_ID = new Map(MAP.zones.map((zone) => [zone.id, zone]));
const ROOM_IDS = new Set(MAP.rooms.map((room) => room.id));
const ZONE_NEIGHBORS = computeZoneNeighbors(MAP.zones);

const initialSkillAllocation = defaultAllocation(CLASS_SKILL_TREE);
let skillMods = computeSkillModifiers(CLASS_SKILL_TREE, initialSkillAllocation);
const initialMaxHp = effectiveMaxHp(WORLD_DATA.player.maxHp, skillMods);

const state = {
  loaded: false,
  mode: 'town',
  difficulty: 'standard',
  teleporting: false,
  started: false,
  combatStarted: false,
  finished: false,
  failed: false,
  paused: false,
  skillTreeOpen: false,
  playerHp: initialMaxHp,
  playerMaxHp: initialMaxHp,
  playerBuffTimer: 0,
  skillAllocation: initialSkillAllocation,
  procState: createProcState(),
  actionCooldowns: Object.fromEntries(Object.keys(ACTIONS).map((key) => [key, 0])),
  seals: { west: false, east: false },
  archiveKey: false,
  discoveredRooms: new Set(['entrance']),
  currentRoomId: 'entrance',
  currentZoneId: null,
  gates: [],
  chests: [],
  openedChests: 0,
  wardenSummoned: false,
  minimapTimer: 0,
  inventory: Array(6).fill(null),
  equippedSlot: null,
  weaponReadyTimer: 0,
  footstepTimer: 0,
  cameraShake: 0,
  cameraFovKick: 0,
  cameraOffset: new THREE.Vector3(),
  // The player uses (x, y, z) with y fixed at ground level; the southern exit
  // is in the entrance room at z=32.4.
  exitPosition: new THREE.Vector3(EXIT_POSITION.x, 0, EXIT_POSITION.z),
  elapsed: 0,
  uiTimer: 0,
  overlayTimer: 0,
  weaponUiSheathed: null,
  resolutionScale: 1,
  frameSampleSeconds: 0,
  frameSampleFrames: 0,
  resolutionCooldown: 0,
  fastFrameSamples: 0,
  interactionCount: 0,
  lastInteraction: null,
};

function actionRuntimeFor(action) {
  if (action === 'signature') {
    const sig = skillMods.signature;
    if (sig?.id === 'pyroclasm') {
      const castTime = effectiveCastTime(sig.castTime ?? 0.42, 'signature', skillMods);
      return {
        attackLock: Math.max(0.45, castTime + 0.16),
        attackCooldown: 0.72,
        attackTimer: castTime,
        castClip: 'Cast_Pyroclasm',
        spell: true,
        targetAoe: true,
        selfAoe: false,
      };
    }
    if (sig?.id === 'glacialNova') {
      return {
        attackLock: 0.42,
        attackCooldown: 0.52,
        attackTimer: 0.14,
        clips: ['Cast_GlacialNova', 'spellcast_raise'],
        spell: false,
        targetAoe: false,
        selfAoe: true,
      };
    }
    return {
      attackLock: 0.42,
      attackCooldown: 0.46,
      attackTimer: 0.14,
      clips: ['Attack_Whirlwind', '1h_melee_attack_slice_horizontal', '1h_melee_attack'],
      spell: false,
      targetAoe: false,
      selfAoe: true,
    };
  }
  const base = ACTION_RUNTIME[action];
  if (!base) return null;
  if (!base.spell) return base;
  const castTime = effectiveCastTime(base.attackTimer, action, skillMods);
  return {
    ...base,
    attackTimer: castTime,
    attackLock: Math.max(0.32, Math.min(base.attackLock, castTime + 0.16)),
  };
}

const runInProgress = () => state.loaded && !state.finished && !state.failed;
const isRunActive = () => runInProgress() && !state.paused && !state.skillTreeOpen;
const canPlay = () => isRunActive() && !renderingPaused;
let renderingPaused = false;
// Diagnostics drive the game from a fresh town, so ?e2e runs never read or
// overwrite the player's checkpoint.
let saveStorage = E2E_ENABLED ? null : browserStorage();
let checkpointPosition = null;
const MUTED_KEY = 'forgotten-crypt:muted';
const prefersReducedMotion = !E2E_ENABLED && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
let settings = readSettings(saveStorage, { prefersReducedMotion });
let sessionDeedRecord = readDeeds(saveStorage);
let gpuNoticeDismissed = false;
const frameCadence = createFrameCadence();
const runTracker = createRunTracker();
const practiceMeter = createPracticeMeter();
let skillTreeUi = null;

const keys = new Set();
const enemies = [];
const townNpcs = [];
const staticColliders = [];
const townStaticColliders = [];
const effects = [];
const spellProjectiles = [];
const telegraphs = [];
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
const townScene = new THREE.Scene();
const scene = dungeonScene;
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
  recordZoneLight,
  recordFlameSite: (site) => {
    torchFx?.addSite(site);
    if (site.kind === 'torch') {
      cryptParticles?.addTorchEmbers(site.zoneId, site.x, site.y + site.sizeY * 0.85, site.z);
    }
  },
  getWaterMaterial: () => causticWater?.material ?? null,
});
const updateMinimap = createMinimap({
  canvas: minimap,
  world: WORLD,
  townWorld: TOWN_WORLD,
  map: MAP,
  roomBranch: ROOM_BRANCH,
  state,
  townNpcs,
  enemies,
  lootDrops,
  visibleZoneIds,
  getTownDummy: () => townDummy,
  getPlayer: () => player,
});
dungeonScene.background = new THREE.Color('#090b14');
dungeonScene.fog = new THREE.FogExp2('#090b14', 0.018);
townScene.background = new THREE.Color('#6e8f88');
townScene.fog = new THREE.Fog('#6e8f88', 28, 58);

const camera = new THREE.PerspectiveCamera(43, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(10.6, 11.5, 12.2);

function rendererPixelRatio() {
  const viewportPixels = Math.max(1, window.innerWidth * window.innerHeight);
  const pixelBudgetRatio = Math.sqrt(MAX_RENDER_PIXELS / viewportPixels);
  const baseRatio = Math.max(0.5, Math.min(window.devicePixelRatio, MAX_RENDER_PIXEL_RATIO, pixelBudgetRatio));
  return baseRatio * state.resolutionScale;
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
  controls.enabled = isRunActive() || !state.loaded;
  clock.getDelta();
  frameCadence.reset();
  renderStatus.classList.add('is-hidden');
  if (state.teleporting && trailTimeout === null) enterDungeon();
}

const clock = new THREE.Clock();
const tempVector = new THREE.Vector3();
const tempColor = new THREE.Color();
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const projectedAnchor = new THREE.Vector3();
const spellOrigin = new THREE.Vector3();
const spellTarget = new THREE.Vector3();
const movementDirection = new THREE.Vector3();
const cameraForward = new THREE.Vector3();
const cameraRight = new THREE.Vector3();
const worldUp = new THREE.Vector3(0, 1, 0);
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const groundClickHit = new THREE.Vector3();
const clickMoveTarget = new THREE.Vector3();
const hoverRootsScratch = [];

let player;
let toastTimeout;
let trailTimeout = null;
let pointerPress = null;
let selectedTarget = null;
let townDummy = null;
let clickMoveActive = false;
let clickMovePulse = 0;
let clickMoveMarkerDungeon = null;
let clickMoveMarkerTown = null;
let lastHoverCheckMs = 0;
let moonLight = null;
let blobShadowMesh = null;
let townBlobShadowMesh = null;
let townWorldGroup = null;
let wardVisualPool = null;
let spellVisualPool = null;
let torchFx = null;
let frostCages = null;
let causticWater = null;
let cryptParticles = null;
let floorSigils = null;
let gateFx = null;
let telegraphPool = null;
let slashArcPool = null;
let projectilePool = null;
let hitFlash = null;
let hostileReticle = null;
let dialogueTimeout;

const blobShadowPosition = new THREE.Vector3();
const blobShadowScale = new THREE.Vector3();
const blobShadowRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const blobShadowMatrix = new THREE.Matrix4();

function setLoading(progress, label) {
  loadingFill.style.width = `${Math.round(progress * 100)}%`;
  loadingLabel.textContent = label;
}

function setToast(message, duration = 2200) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove('is-visible'), duration);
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
  const locked = state.mode !== 'town';
  difficultyButton.textContent = heroic
    ? (locked ? 'Heroic (Locked)' : 'Heroic Crypt')
    : (locked ? 'Standard (Locked)' : 'Standard');
  difficultyButton.setAttribute('aria-pressed', String(heroic));
  difficultyButton.classList.toggle('is-heroic', heroic);
  difficultyButton.disabled = locked;
}

function applyDifficultyToEnemies() {
  const { enemyHpMult } = difficultyMultipliers(state.difficulty, WORLD_DATA.difficulties);
  for (const enemy of enemies) {
    if (enemy.dead) continue;
    const base = enemy.baseMaxHp ?? enemy.maxHp;
    const scaled = Math.max(1, Math.round(base * enemyHpMult));
    enemy.maxHp = scaled;
    enemy.hp = scaled;
  }
}

function setDifficulty(difficultyId) {
  if (state.finished || state.failed) return { ok: false, reason: 'Run already ended.' };
  if (state.mode !== 'town') {
    setToast('Difficulty can only be changed in Ravenrest Village.', 1800);
    return { ok: false, reason: 'Difficulty is locked inside the crypt.' };
  }
  if (!Object.hasOwn(WORLD_DATA.difficulties ?? {}, difficultyId)) {
    return { ok: false, reason: `Unknown difficulty "${difficultyId}".` };
  }
  state.difficulty = difficultyId;
  applyDifficultyToEnemies();
  syncDifficultyUi();
  skillTreeUi?.refresh();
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

function syncSkillTreePresentation() {
  const sig = skillMods.signature;
  if (sig) {
    ACTION_NAMES.signature = sig.name;
    SPELL_COLORS.signature = Number.parseInt(sig.spellColor.slice(1), 16);
    SPELL_COLOR_CSS.signature = sig.spellColor;
    const sigSlot = abilitySlots.find((slot) => slot.dataset.ability === 'signature');
    if (sigSlot) {
      sigSlot.style.setProperty('--ability-color', sig.spellColor);
      const iconHost = sigSlot.querySelector('.ability-icon');
      if (iconHost && SIGNATURE_ICONS[sig.icon]) iconHost.innerHTML = SIGNATURE_ICONS[sig.icon];
      const label = sigSlot.querySelector('small');
      if (label) label.textContent = SIGNATURE_SHORT_LABELS[sig.id] ?? sig.name;
    }
  }
  if (skillsUnspentBadge) {
    const spent = pointsSpent(state.skillAllocation);
    const unspent = Math.max(0, (CLASS_SKILL_TREE?.pointBudget ?? 15) - spent);
    skillsUnspentBadge.textContent = `${unspent}`;
    skillsUnspentBadge.classList.toggle('is-hidden', unspent === 0);
  }
  if (skillsButton) {
    const oathName = skillMods.oathDef?.name ?? 'Skills';
    const spent = pointsSpent(state.skillAllocation);
    const budget = CLASS_SKILL_TREE?.pointBudget ?? 15;
    skillsButton.setAttribute('aria-label', `Skill Tree (${oathName}, ${spent} of ${budget} points). Press K.`);
  }
  syncDifficultyUi();
}

function recomputeSkills({ preserveHpRatio = true } = {}) {
  skillMods = computeSkillModifiers(CLASS_SKILL_TREE, state.skillAllocation);
  const oldMax = Math.max(1, state.playerMaxHp);
  const nextMax = effectiveMaxHp(WORLD_DATA.player.maxHp, skillMods);
  state.playerMaxHp = nextMax;
  if (preserveHpRatio && state.playerHp > 0) {
    state.playerHp = Math.min(nextMax, Math.max(1, Math.round((state.playerHp / oldMax) * nextMax)));
  } else {
    state.playerHp = Math.min(nextMax, state.playerHp);
  }
  if (state.actionCooldowns) {
    for (const key of Object.keys(state.actionCooldowns)) {
      if (state.actionCooldowns[key] > 0) {
        state.actionCooldowns[key] = Math.min(state.actionCooldowns[key], actionCooldownFor(key));
      }
    }
  }
  syncSkillTreePresentation();
  if (state.loaded) {
    updateHealthUi();
    updateActionUi();
  }
}

function getSkillState() {
  const spent = pointsSpent(state.skillAllocation);
  const budget = CLASS_SKILL_TREE?.pointBudget ?? 15;
  const gate = canModifySkillsInState({
    mode: state.mode,
    currentRoomId: state.currentRoomId,
    enemies,
  });
  return {
    oath: state.skillAllocation.oath,
    oathName: skillMods.oathDef?.name ?? 'Vanguard',
    signature: skillMods.signature?.id ?? 'whirlwind',
    signatureName: skillMods.signature?.name ?? 'Whirlwind Cleave',
    spent,
    budget,
    unspent: Math.max(0, budget - spent),
    canEdit: gate.ok,
    lockReason: gate.reason,
    open: state.skillTreeOpen,
    allocation: cloneAllocation(state.skillAllocation),
  };
}

function applySkillBuild(allocation) {
  if (state.finished || state.failed) return { ok: false, reason: 'Run already ended.' };
  const gate = canModifySkillsInState({
    mode: state.mode,
    currentRoomId: state.currentRoomId,
    enemies,
  });
  if (!gate.ok) return { ok: false, reason: gate.reason };
  const verdict = validateAllocation(CLASS_SKILL_TREE, allocation);
  if (!verdict.ok) {
    return { ok: false, reason: verdict.errors[0] ?? 'Resolve dormant nodes before applying.' };
  }
  const prevIcds = state.mode === 'dungeon' ? { ...(state.procState?.icds ?? {}) } : {};
  state.skillAllocation = cloneAllocation(allocation);
  state.procState = createProcState();
  state.procState.icds = prevIcds;
  recomputeSkills({ preserveHpRatio: true });
  saveCheckpoint();
  const spent = pointsSpent(state.skillAllocation);
  const unspent = Math.max(0, CLASS_SKILL_TREE.pointBudget - spent);
  setToast(
    unspent > 0
      ? `${skillMods.oathDef.name} build applied (${unspent} unspent).`
      : `${skillMods.oathDef.name} build applied (${skillMods.signature.name} ready on [6]).`,
    2200,
  );
  diagnostics?.publish(true);
  return { ok: true, oath: state.skillAllocation.oath, spent };
}

function setSkillTreeOpen(open) {
  if (open === state.skillTreeOpen || !runInProgress()) return;
  if (open && state.paused) setPaused(false);
  state.skillTreeOpen = open;
  clearInputState();
  controls.enabled = !open && !state.paused && !renderingPaused;
  skillTreeScreen.classList.toggle('is-hidden', !open);
  if (open) {
    castBar.classList.add('is-hidden');
    if (!skillTreeUi) {
      skillTreeUi = createSkillTreeUi({
        root: skillTreeScreen,
        worldData: WORLD_DATA,
        classTree: CLASS_SKILL_TREE,
        getContext: () => {
          const gate = canModifySkillsInState({
            mode: state.mode,
            currentRoomId: state.currentRoomId,
            enemies,
          });
          return {
            committedAllocation: state.skillAllocation,
            equippedItem: equippedDefinition(),
            canEdit: gate.ok,
            lockReason: gate.reason,
            mode: state.mode,
            difficulty: state.difficulty,
            loadouts: readSkillLoadouts(saveStorage, CLASS_SKILL_TREE),
          };
        },
        onApply: (staged) => applySkillBuild(staged),
        onToggleDifficulty: () => toggleDifficulty(),
        onSaveLoadout: (name, allocation) => saveSkillLoadout(saveStorage, CLASS_SKILL_TREE, { name, allocation }),
        onDeleteLoadout: (id) => deleteSkillLoadout(saveStorage, CLASS_SKILL_TREE, id),
        onClose: () => setSkillTreeOpen(false),
        onPlaySfx: (name) => { initAudio(); playSfx(name); },
        onToast: (msg, ms) => setToast(msg, ms),
      });
    }
    skillTreeUi.open();
  }
  for (const element of app.children) {
    if (element !== skillTreeScreen) element.inert = open;
  }
  if (!open) {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (state.teleporting && trailTimeout === null && !renderingPaused) enterDungeon();
  }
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
  cryptParticles?.setVisible(!settings.reducedMotion);
  if (settings.reducedMotion) {
    state.cameraShake = 0;
    state.cameraFovKick = 0;
    for (const light of dungeonLightPool) {
      light.intensity = light.userData.baseIntensity ?? 0;
    }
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
    resetFrameSample();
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

function renderEncounterJournal() {
  if (!journalContent) return;
  const journal = buildEncounterJournal(WORLD_DATA);
  const fragment = document.createDocumentFragment();
  const addGroup = (title, items) => {
    const heading = document.createElement('h3');
    heading.className = 'journal-group-title';
    heading.textContent = title;
    fragment.append(heading);
    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'journal-entry';
      const head = document.createElement('div');
      head.className = 'journal-entry-head';
      const strong = document.createElement('strong');
      strong.textContent = item.title;
      if (item.color) strong.style.color = item.color;
      head.append(strong);
      if (item.meta) {
        const small = document.createElement('small');
        small.textContent = item.meta;
        head.append(small);
      }
      const copy = document.createElement('p');
      copy.textContent = item.body;
      card.append(head, copy);
      fragment.append(card);
    }
  };
  if (journal.oaths?.length) {
    addGroup('Knight Oaths', journal.oaths.map((entry) => ({
      title: entry.name,
      meta: `Key 6 · ${entry.signature}`,
      color: entry.color,
      body: `${entry.tagline} ${entry.mastery}`,
    })));
  }
  addGroup('Guardians', journal.guardians.map((entry) => ({
    title: entry.name,
    meta: entry.role,
    body: entry.detail,
  })));
  addGroup('Relics & Drafts', journal.relics.map((entry) => ({
    title: entry.name,
    meta: entry.rarity,
    color: entry.color,
    body: entry.description,
  })));
  addGroup('Field Notes', journal.tips.map((tip, index) => ({
    title: `Tactic ${index + 1}`,
    meta: 'Crypt',
    body: tip,
  })));
  journalContent.replaceChildren(fragment);
}

function renderDeedsPanel() {
  if (!deedsList || !deedsRecordLine) return;
  const record = saveStorage ? readDeeds(saveStorage) : sessionDeedRecord;
  sessionDeedRecord = record;
  const unlockedSet = new Set(record.unlocked);
  deedsRecordLine.textContent = record.clears > 0
    ? `Clears: ${record.clears} · Best: ${formatDuration(record.bestClearSeconds ?? 0)} · Deeds: ${record.unlocked.length}/${DEED_DEFS.length}`
    : `No crypt clears recorded yet · Deeds: ${record.unlocked.length}/${DEED_DEFS.length}`;
  const fragment = document.createDocumentFragment();
  for (const deed of DEED_DEFS) {
    const unlocked = unlockedSet.has(deed.id);
    const item = document.createElement('li');
    item.className = `deed-item${unlocked ? ' is-unlocked' : ''}`;
    const info = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = deed.name;
    const desc = document.createElement('span');
    desc.textContent = deed.description;
    info.append(name, desc);
    const badge = document.createElement('em');
    badge.className = 'deed-badge';
    if (unlocked) {
      badge.textContent = 'Earned';
    } else if (deed.id === 'oathmaster') {
      badge.textContent = `${record.clearedOaths?.length ?? 0}/3`;
    } else {
      badge.textContent = 'Locked';
    }
    item.append(info, badge);
    fragment.append(item);
  }
  deedsList.replaceChildren(fragment);
}

function renderRunSummary(stats) {
  if (!runSummary) return;
  const diffDef = difficultyMultipliers(state.difficulty, WORLD_DATA.difficulties);
  const cells = [
    ['Oath', skillMods.oathDef?.name ?? 'Vanguard'],
    ['Difficulty', diffDef.name],
    ['Delve Time', stats.complete ? formatDuration(stats.durationSeconds) : 'Unknown'],
    ['Damage Dealt', String(stats.damageDealt)],
    ['Interrupts', String(stats.castsInterrupted)],
    ['Attacks Dodged', String(stats.attacksDodged)],
  ];
  const fragment = document.createDocumentFragment();
  for (const [label, value] of cells) {
    const card = document.createElement('div');
    card.className = 'run-stat';
    const caption = document.createElement('span');
    caption.textContent = label;
    const metric = document.createElement('strong');
    metric.textContent = value;
    card.append(caption, metric);
    fragment.append(card);
  }
  runSummary.replaceChildren(fragment);
  runSummary.classList.remove('is-hidden');
}

function renderDeathRecap(entries) {
  if (!deathRecap || !deathRecapList) return;
  if (!entries.length) {
    deathRecap.classList.add('is-hidden');
    deathRecapList.replaceChildren();
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const entry of entries) {
    const row = document.createElement('li');
    row.className = `is-${entry.kind}`;
    const left = document.createElement('span');
    left.textContent = `${formatDuration(entry.t)} · ${entry.source} (${entry.attack})`;
    const right = document.createElement('strong');
    if (entry.kind === 'hit') right.textContent = `-${entry.amount} → ${entry.hpAfter} HP`;
    else if (entry.kind === 'absorbed') right.textContent = `WARDED (${entry.amount})`;
    else if (entry.kind === 'heal') right.textContent = `+${entry.amount} → ${entry.hpAfter} HP`;
    else if (entry.kind === 'interrupt') right.textContent = 'INTERRUPTED';
    else right.textContent = 'DODGED';
    row.append(left, right);
    fragment.append(row);
  }
  deathRecapList.replaceChildren(fragment);
  deathRecap.classList.remove('is-hidden');
}

function renderEarnedDeedChips(earnedIds, newlyUnlocked) {
  if (!deedsEarned) return;
  if (!earnedIds.length) {
    deedsEarned.classList.add('is-hidden');
    deedsEarned.replaceChildren();
    return;
  }
  const fresh = new Set(newlyUnlocked);
  const byId = new Map(DEED_DEFS.map((deed) => [deed.id, deed]));
  const fragment = document.createDocumentFragment();
  for (const id of earnedIds) {
    const deed = byId.get(id);
    if (!deed) continue;
    const chip = document.createElement('span');
    chip.className = 'deeds-earned-chip';
    chip.textContent = fresh.has(id) ? `★ ${deed.name} (New)` : `★ ${deed.name}`;
    fragment.append(chip);
  }
  deedsEarned.replaceChildren(fragment);
  deedsEarned.classList.remove('is-hidden');
}

function clearClickMove() {
  clickMoveActive = false;
  if (clickMoveMarkerDungeon) clickMoveMarkerDungeon.visible = false;
  if (clickMoveMarkerTown) clickMoveMarkerTown.visible = false;
}

// Point-light pool: the dungeon uses a fixed set of always-visible lights whose
// positions/colors/intensities are re-applied per zone view. Keeping the visible
// light count constant avoids shader program recompilation hitches when rooms
// toggle visibility.
const DUNGEON_LIGHT_POOL_SIZE = PERFORMANCE_BUDGET.dungeonLightPoolSize;

let dungeonLightPool = [];
const dungeonZoneLights = new Map();

function recordZoneLight(zoneId, { x, z, color = 0xffbd74, intensity = 2.4 }) {
  if (!dungeonZoneLights.has(zoneId)) dungeonZoneLights.set(zoneId, []);
  dungeonZoneLights.get(zoneId).push({ x, z, color, intensity });
}

function applyDungeonLights() {
  const recipes = collectDungeonLightRecipes(visibleZoneIds, dungeonZoneLights, DUNGEON_LIGHT_POOL_SIZE);
  for (let index = 0; index < dungeonLightPool.length; index += 1) {
    const light = dungeonLightPool[index];
    const recipe = recipes[index];
    if (!recipe) {
      // Lights stay in the scene and "on" at all times; unused slots drop to
      // zero intensity so the shader's light count never changes.
      light.position.set(0, -50, 0);
      light.intensity = 0;
      light.userData.baseIntensity = 0;
      continue;
    }
    light.color.set(recipe.color);
    light.intensity = recipe.intensity * 1.25;
    light.userData.baseIntensity = recipe.intensity * 1.25;
    light.position.set(recipe.x, 2.2, recipe.z);
  }
}

function updateDungeonLightFlicker(elapsed) {
  if (settings.reducedMotion) return;
  for (let index = 0; index < dungeonLightPool.length; index += 1) {
    const light = dungeonLightPool[index];
    const base = light.userData.baseIntensity ?? 0;
    if (base <= 0) continue;
    const phase = index * 1.9;
    light.intensity = base * (0.94 + Math.sin(elapsed * 6.4 + phase) * 0.055 + Math.sin(elapsed * 11.7 + phase * 1.7) * 0.025);
  }
}

function buildDungeonLightPool() {
  for (let index = 0; index < DUNGEON_LIGHT_POOL_SIZE; index += 1) {
    const light = new THREE.PointLight(0xffbd74, 0, 13, 1.65);
    light.position.set(0, -50, 0);
    light.userData.baseIntensity = 0;
    dungeonScene.add(light);
    dungeonLightPool.push(light);
  }
}

function buildLighting() {
  scene.add(new THREE.HemisphereLight(0x787eb5, 0x120f19, 1.12));
  moonLight = new THREE.DirectionalLight(0xbcc4ff, 1.55);
  moonLight.position.set(-5, 12, 7);
  scene.add(moonLight, moonLight.target);
}

function resetFrameSample() {
  state.frameSampleSeconds = 0;
  state.frameSampleFrames = 0;
}

function applyAdaptiveResolutionScale(nextScale) {
  const clamped = THREE.MathUtils.clamp(nextScale, MIN_RESOLUTION_SCALE, 1);
  if (Math.abs(clamped - state.resolutionScale) < 0.001) return;
  state.resolutionScale = clamped;
  renderer.setPixelRatio(rendererPixelRatio());
  state.resolutionCooldown = RESOLUTION_CHANGE_COOLDOWN;
  updateGpuStatusLine();
}

function updateAdaptiveQuality(frameDelta) {
  if (!state.loaded || document.hidden || frameDelta <= 0 || frameDelta > 0.25) {
    resetFrameSample();
    return;
  }
  state.resolutionCooldown = Math.max(0, state.resolutionCooldown - frameDelta);
  state.frameSampleSeconds += frameDelta;
  state.frameSampleFrames += 1;
  if (state.frameSampleSeconds < RESOLUTION_SAMPLE_SECONDS) return;

  const averageFrameMs = (state.frameSampleSeconds * 1000) / state.frameSampleFrames;
  resetFrameSample();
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

function buildBlobShadows() {
  const geometry = new THREE.CircleGeometry(1, 20);
  const material = new THREE.MeshBasicMaterial({
    color: 0x05050a,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  blobShadowMesh = new THREE.InstancedMesh(geometry, material, MAX_BLOB_SHADOWS);
  blobShadowMesh.name = 'blob-shadows';
  blobShadowMesh.count = 0;
  blobShadowMesh.visible = true;
  blobShadowMesh.frustumCulled = false;
  blobShadowMesh.renderOrder = 1;
  blobShadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(blobShadowMesh);

  townBlobShadowMesh = new THREE.InstancedMesh(geometry, material.clone(), 8);
  townBlobShadowMesh.name = 'town-blob-shadows';
  townBlobShadowMesh.count = 0;
  townBlobShadowMesh.visible = true;
  townBlobShadowMesh.frustumCulled = false;
  townBlobShadowMesh.renderOrder = 1;
  townBlobShadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  townScene.add(townBlobShadowMesh);
}

function updateBlobShadows() {
  const shadowMesh = state.mode === 'town' ? townBlobShadowMesh : blobShadowMesh;
  if (!shadowMesh?.visible) return;
  const actors = state.mode === 'town' ? [player, ...townNpcs] : [player, ...enemies];
  let count = 0;
  for (const actor of actors) {
    if (!actor || actor.dead || !actor.root.visible || count >= MAX_BLOB_SHADOWS) continue;
    const radius = actor.profileKey === 'warden' ? 1.05 : actor.type === 'player' ? 0.62 : 0.56;
    blobShadowPosition.set(actor.root.position.x, 0.035, actor.root.position.z);
    blobShadowScale.set(radius, radius, 1);
    blobShadowMatrix.compose(blobShadowPosition, blobShadowRotation, blobShadowScale);
    shadowMesh.setMatrixAt(count, blobShadowMatrix);
    count += 1;
  }
  shadowMesh.count = count;
  shadowMesh.instanceMatrix.needsUpdate = true;
}

function buildCrypt() {
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: 0x252839,
    roughness: 0.93,
    metalness: 0.04,
  });
  const underfloor = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.maxX - WORLD.minX + 4, WORLD.maxZ - WORLD.minZ + 4),
    floorMaterial,
  );
  underfloor.rotation.x = -Math.PI / 2;
  underfloor.position.y = -0.08;
  underfloor.position.x = (WORLD.minX + WORLD.maxX) / 2;
  underfloor.position.z = (WORLD.minZ + WORLD.maxZ) / 2;
  scene.add(underfloor);

  const corridorMaterial = new THREE.MeshStandardMaterial({
    color: 0x34374a,
    roughness: 0.9,
    metalness: 0.03,
  });

  for (const room of MAP.rooms) {
    buildZoneRenderGroup(room, () => {
      const floorPlacements = [];
      tileZone(room, floorPlacements);
      createFloorTiles(floorPlacements);
      buildRoomWalls(room);
      decorateRoom(room);
    });
  }
  for (const corridor of MAP.corridors) {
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
  }
}

function spawnActor({ assetKey, type, name, role, x, z, height, maxHp, speed, profileKey, roomId, sceneRoot = scene }) {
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
    sceneRoot,
  });
}

function buildChests() {
  state.chests = WORLD_DATA.chests.map((chest) => {
    const [x, z] = chest.position;
    return {
      ...chest,
      x,
      z,
      position: new THREE.Vector3(x, 0, z),
      root: createStatic('chest', {
        x,
        z,
        width: 1.35,
        height: 1.05,
        parent: zoneRenderGroups.get(chest.roomId),
        colliderWidth: 1.25,
        colliderDepth: 0.9,
      }),
      opened: false,
      rewardRoot: null,
    };
  });
  state.openedChests = 0;
}

function moveGateAssemblyToRoom(gate, roomId) {
  gate.wallRoomId = roomId;
  const nextPosition = gate.wallPositions.get(roomId);
  const offsetX = nextPosition.x - gate.position.x;
  const offsetZ = nextPosition.z - gate.position.z;
  if (Math.abs(offsetX) + Math.abs(offsetZ) < 0.001) return;
  shiftStaticObject(gate.root, offsetX, offsetZ);
  gate.position.set(nextPosition.x, 0, nextPosition.z);
}

function setGateWallFrameVisible(gate, roomId, visible) {
  gate.wallFrames.get(roomId)?.forEach((root) => {
    root.visible = visible;
  });
}

function mountGateFrameOnRoom(gate, roomId, hiddenRoomId) {
  moveGateAssemblyToRoom(gate, roomId);
  setGateWallFrameVisible(gate, roomId, true);
  setGateWallFrameVisible(gate, hiddenRoomId, false);
}

function syncClosedGatesToRoom(roomId) {
  for (const gate of state.gates) {
    if (gate.open || !gate.roomIds.includes(roomId) || gate.wallRoomId === roomId) continue;
    const otherRoomId = gate.roomIds.find((id) => id !== roomId);
    mountGateFrameOnRoom(gate, roomId, otherRoomId);
  }
}

function buildGateWallFrame({ corridor, position, travelsAlongZ, openingWidth }) {
  const { x, z } = position;
  const wallThickness = 0.5;
  const parent = zoneRenderGroups.get(corridor.id);
  const wallRoots = [];

  if (travelsAlongZ) {
    const wallSections = [
      [corridor.minX, x - openingWidth / 2],
      [x + openingWidth / 2, corridor.maxX],
    ];
    for (const [startX, endX] of wallSections) {
      const sideWidth = endX - startX;
      wallRoots.push(addBrickWall({
        x: (startX + endX) / 2,
        z,
        width: sideWidth,
        depth: wallThickness,
        colliderWidth: sideWidth,
        colliderDepth: wallThickness,
        parent,
      }));
    }
  } else {
    const wallSections = [
      [corridor.minZ, z - openingWidth / 2],
      [z + openingWidth / 2, corridor.maxZ],
    ];
    for (const [startZ, endZ] of wallSections) {
      const sideWidth = endZ - startZ;
      wallRoots.push(addBrickWall({
        x,
        z: (startZ + endZ) / 2,
        width: sideWidth,
        depth: wallThickness,
        rotationY: Math.PI / 2,
        colliderWidth: sideWidth,
        colliderDepth: wallThickness,
        parent,
      }));
    }
  }

  return wallRoots;
}

function buildGateCorridorWalls({ corridor, endpointPositions, travelsAlongZ, openingWidth }) {
  const corridorX = (corridor.minX + corridor.maxX) / 2;
  const corridorZ = (corridor.minZ + corridor.maxZ) / 2;
  const wallThickness = 0.5;
  const parent = zoneRenderGroups.get(corridor.id);
  const wallRoots = [];

  if (travelsAlongZ) {
    const minZ = Math.min(...endpointPositions.map(({ z }) => z));
    const maxZ = Math.max(...endpointPositions.map(({ z }) => z));
    const wallDepth = maxZ - minZ + wallThickness;
    const wallSections = [
      [corridor.minX, corridorX - openingWidth / 2],
      [corridorX + openingWidth / 2, corridor.maxX],
    ];
    for (const [startX, endX] of wallSections) {
      const sideWidth = endX - startX;
      wallRoots.push(addBrickWall({
        x: (startX + endX) / 2,
        z: (minZ + maxZ) / 2,
        width: sideWidth,
        depth: wallDepth,
        colliderWidth: sideWidth,
        colliderDepth: wallDepth,
        parent,
      }));
    }
  } else {
    const minX = Math.min(...endpointPositions.map(({ x }) => x));
    const maxX = Math.max(...endpointPositions.map(({ x }) => x));
    const wallWidth = maxX - minX + wallThickness;
    const wallSections = [
      [corridor.minZ, corridorZ - openingWidth / 2],
      [corridorZ + openingWidth / 2, corridor.maxZ],
    ];
    for (const [startZ, endZ] of wallSections) {
      const sideWidth = endZ - startZ;
      wallRoots.push(addBrickWall({
        x: (minX + maxX) / 2,
        z: (startZ + endZ) / 2,
        width: wallWidth,
        depth: sideWidth,
        colliderWidth: wallWidth,
        colliderDepth: sideWidth,
        parent,
      }));
    }
  }

  return wallRoots;
}

function buildGates() {
  state.gates = MAP.corridors.map((corridor) => {
    const roomIds = (ZONE_NEIGHBORS.get(corridor.id) ?? []).filter((id) => ROOM_IDS.has(id));
    if (roomIds.length !== 2) {
      throw new Error(`Corridor ${corridor.id} must connect exactly two rooms.`);
    }
    const [firstRoom, secondRoom] = roomIds.map((id) => ZONE_BY_ID.get(id));
    const travelsAlongZ = gateTravelsAlongZ(firstRoom, secondRoom);
    const wallPositions = new Map([
      [firstRoom.id, gateWallPosition(corridor, firstRoom, secondRoom, travelsAlongZ)],
      [secondRoom.id, gateWallPosition(corridor, secondRoom, firstRoom, travelsAlongZ)],
    ]);
    // MAP room order follows progression, so mount the gate on the wall of the
    // first connected room until the player opens it.
    const { x, z } = wallPositions.get(firstRoom.id);
    const openingWidth = gateOpeningWidth(corridor, travelsAlongZ);
    const parent = zoneRenderGroups.get(corridor.id);
    // Bridge the two room wall planes along the corridor so the side walls do
    // not leave a visible strip of corridor tiles between the sections.
    buildGateCorridorWalls({
      corridor,
      endpointPositions: [...wallPositions.values()],
      travelsAlongZ,
      openingWidth,
    });
    const wallFrames = new Map([...wallPositions].map(([roomId, position]) => [roomId, buildGateWallFrame({
      corridor,
      position,
      travelsAlongZ,
      openingWidth,
    })]));
    wallFrames.get(roomIds[1]).forEach((root) => {
      root.visible = false;
    });

    const root = createGateStatic({
      x,
      z,
      travelsAlongZ,
      span: openingWidth,
      height: 3.2,
      parent,
    });
    return {
      id: `${corridor.id}-gate`,
      corridorId: corridor.id,
      roomIds,
      travelsAlongZ,
      position: new THREE.Vector3(x, 0, z),
      wallRoomId: firstRoom.id,
      wallPositions,
      root,
      blocker: root.userData.gateBlocker ?? null,
      doors: root.userData.gateDoors ?? null,
      barrier: gateFx.attachBarrier(root, { span: openingWidth, height: 3.2 }),
      wallFrames,
      open: false,
      openProgress: 0,
      swingSign: 1,
      fromRoomId: null,
      toRoomId: null,
    };
  });
}

function buildActors() {
  player = spawnActor({
    ...WORLD_DATA.player,
    type: 'player',
    sceneRoot: townScene,
  });
  for (const spawn of WORLD_DATA.enemySpawns) {
    const [x, z] = spawn.position;
    const enemy = spawnActor({
      assetKey: spawn.assetKey,
      type: 'enemy',
      name: spawn.name,
      x,
      z,
      height: spawn.height,
      maxHp: spawn.maxHp,
      speed: spawn.speed,
      profileKey: spawn.profileKey,
      roomId: spawn.roomId,
    });
    enemy.spawnId = spawn.id;
    enemies.push(enemy);
  }
}

function buildTownActors() {
  for (const npcData of WORLD_DATA.town.npcs) {
    const { position, patrol, ...actorData } = npcData;
    const [x, z] = position;
    const npc = spawnActor({
      ...actorData,
      type: 'npc',
      x,
      z,
      sceneRoot: townScene,
    });
    townNpcs.push(npc);
    if (patrol) {
      configureTownPatrol(npc, patrol.waypoints.map(([waypointX, waypointZ]) => ({ x: waypointX, z: waypointZ })), {
        speed: patrol.speed,
        pause: patrol.pause,
      });
    }
  }
  townNpcs.forEach((npc) => {
    npc.awake = true;
    npc.play(['idle', 'idle_combat'], { force: true });
  });
}

function configureTownPatrol(actor, waypoints, { speed = 1.1, pause = 0.6 } = {}) {
  actor.townPatrol = {
    waypoints: waypoints.map(({ x, z }) => new THREE.Vector3(x, 0, z)),
    targetIndex: 0,
    speed,
    pause,
    pauseTimer: 0,
  };
}

function updateTownNpcPatrol(npc, delta) {
  const patrol = npc.townPatrol;
  if (!patrol || patrol.waypoints.length < 2) return false;

  const target = patrol.waypoints[patrol.targetIndex];
  if (patrol.pauseTimer > 0) {
    patrol.pauseTimer = Math.max(0, patrol.pauseTimer - delta);
    tempVector.subVectors(target, npc.root.position);
    tempVector.y = 0;
    npc.faceDirection(tempVector);
    npc.play(['idle_combat', 'idle']);
    return true;
  }

  tempVector.subVectors(target, npc.root.position);
  tempVector.y = 0;
  const distance = tempVector.length();
  if (distance <= 0.14) {
    npc.root.position.set(target.x, 0, target.z);
    patrol.targetIndex = (patrol.targetIndex + 1) % patrol.waypoints.length;
    patrol.pauseTimer = patrol.pause;
    tempVector.subVectors(patrol.waypoints[patrol.targetIndex], npc.root.position);
    tempVector.y = 0;
    npc.faceDirection(tempVector);
    npc.play(['idle_combat', 'idle']);
    return true;
  }

  tempVector.multiplyScalar(1 / distance);
  const previousX = npc.root.position.x;
  const previousZ = npc.root.position.z;
  const step = Math.min(distance, patrol.speed * delta);
  moveActorWithinMap(npc, tempVector.x * step, tempVector.z * step, 0.55);
  if (Math.abs(npc.root.position.x - previousX) + Math.abs(npc.root.position.z - previousZ) < 0.0001) {
    patrol.targetIndex = (patrol.targetIndex + 1) % patrol.waypoints.length;
    patrol.pauseTimer = patrol.pause;
    npc.play(['idle_combat', 'idle']);
    return true;
  }
  npc.faceDirection(tempVector);
  npc.play(['running', 'walking', 'idle_combat']);
  return true;
}

function buildTownLighting() {
  townScene.add(new THREE.HemisphereLight(0xd8ebd6, 0x304536, 2.4));
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.8);
  sun.position.set(-12, 18, 10);
  sun.target.position.set(0, 0, 0);
  townScene.add(sun, sun.target);
  const lantern = new THREE.PointLight(0xffc66f, 3.2, 12, 2);
  lantern.position.set(0, 3, 10.8);
  townScene.add(lantern);
}

function createTownPracticeTarget(root) {
  const element = document.createElement('div');
  element.className = 'town-nameplate is-hidden';
  const name = document.createElement('span');
  name.className = 'town-nameplate-name';
  name.textContent = 'Archery Target';
  const role = document.createElement('small');
  role.className = 'town-nameplate-role';
  role.textContent = 'Practice · Click';
  element.append(name, role);
  document.body.append(element);
  const dummy = {
    type: 'dummy',
    isPracticeDummy: true,
    name: 'Archery Target',
    role: 'Practice',
    profileKey: 'guard',
    dead: false,
    hp: 1000,
    maxHp: 1000,
    height: 1.7,
    root,
    baseRotationZ: root.rotation.z,
    recoil: 0,
    frozenTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    burnTickAccum: 0,
    nameplate: { element },
  };
  root.userData.actor = dummy;
  return dummy;
}

function updateTownDummy(delta) {
  if (!townDummy) return;
  if (townDummy.recoil > 0) {
    townDummy.recoil = Math.max(0, townDummy.recoil - delta * 1.45);
    townDummy.root.rotation.z = townDummy.baseRotationZ
      + Math.sin(townDummy.recoil * 38) * townDummy.recoil * 0.24;
    if (townDummy.recoil === 0) townDummy.root.rotation.z = townDummy.baseRotationZ;
  }
  if (townDummy.frozenTimer > 0) {
    townDummy.frozenTimer = Math.max(0, townDummy.frozenTimer - delta);
  }
  if (townDummy.burnTimer > 0 && townDummy.burnDps > 0) {
    townDummy.burnTimer = Math.max(0, townDummy.burnTimer - delta);
    townDummy.burnTickAccum += delta;
    while (townDummy.burnTickAccum >= BURN_TICK_INTERVAL) {
      townDummy.burnTickAccum -= BURN_TICK_INTERVAL;
      const tickDamage = Math.max(1, Math.round(townDummy.burnDps * BURN_TICK_INTERVAL));
      practiceMeter.recordHit(state.elapsed, tickDamage, 'Burn');
      spawnCombatText(townDummy.root.position, `${tickDamage}`, '#ff9457', townDummy.height + 0.35, 'damage');
    }
    if (townDummy.burnTimer <= 0) {
      townDummy.burnDps = 0;
      townDummy.burnTickAccum = 0;
    }
  }
}

function buildClickMoveMarkers() {
  ensureSharedCombatGeometries();
  const material = new THREE.MeshBasicMaterial({
    color: 0xe8cc8e,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  clickMoveMarkerDungeon = new THREE.Mesh(sharedSpellRingGeometry, material);
  clickMoveMarkerDungeon.name = 'click-move-marker-dungeon';
  clickMoveMarkerDungeon.visible = false;
  clickMoveMarkerDungeon.renderOrder = 2;
  dungeonScene.add(clickMoveMarkerDungeon);

  clickMoveMarkerTown = new THREE.Mesh(sharedSpellRingGeometry, material);
  clickMoveMarkerTown.name = 'click-move-marker-town';
  clickMoveMarkerTown.visible = false;
  clickMoveMarkerTown.renderOrder = 2;
  townScene.add(clickMoveMarkerTown);
}

function buildTown() {
  townWorldGroup = new THREE.Group();
  townWorldGroup.name = 'scene:town-ravenrest';
  townScene.add(townWorldGroup);

  const grassMaterial = new THREE.MeshStandardMaterial({ color: 0x587d5a, roughness: 0.94, metalness: 0.02 });
  const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x9d8664, roughness: 0.98, metalness: 0 });
  const roadEdgeMaterial = new THREE.MeshStandardMaterial({ color: 0x6f795d, roughness: 0.98, metalness: 0 });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(TOWN_WORLD.maxX - TOWN_WORLD.minX, TOWN_WORLD.maxZ - TOWN_WORLD.minZ),
    grassMaterial,
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.08, 0.5);
  townWorldGroup.add(ground);
  addBox({ x: 0, y: -0.015, z: 3.8, width: 4.2, height: 0.08, depth: 23, material: roadMaterial, parent: townWorldGroup });
  addBox({ x: 0, y: -0.012, z: 3.8, width: 30, height: 0.06, depth: 3.1, material: roadMaterial, parent: townWorldGroup });
  addBox({ x: 0, y: 0.01, z: 3.8, width: 1.15, height: 0.08, depth: 23, material: roadEdgeMaterial, parent: townWorldGroup });

  const townStatic = { parent: townWorldGroup, colliders: townStaticColliders };
  for (const placement of WORLD_DATA.town.placements) {
    const { id, assetKey, position, ...options } = placement;
    const [x, z] = position;
    const root = createStatic(assetKey, { ...options, x, z, ...townStatic });
    if (id === 'town-target') townDummy = createTownPracticeTarget(root);
  }

  buildTownActors();
  buildTownLighting();
}

function isWardenPhaseTwo() {
  return enemies.some((enemy) => !enemy.dead && enemy.profileKey === 'warden' && enemy.bossPhase >= 2);
}

function syncRimMood() {
  if (state.mode === 'town') {
    setCharacterRimMood('town');
    return;
  }
  if (state.currentRoomId === 'wardenKeep' && isWardenPhaseTwo()) {
    setCharacterRimMood('wardenPhaseTwo');
    return;
  }
  setCharacterRimMood(ROOM_BRANCH[state.currentRoomId] ?? 'hub');
}

function buildWorld() {
  buildDungeonLightPool();
  buildLighting();
  torchFx = createTorchFx(dungeonScene);
  frostCages = createFrostCagePool(dungeonScene);
  causticWater = createCausticWaterMaterial();
  cryptParticles = createCryptParticles(dungeonScene, MAP.rooms, ROOM_BRANCH);
  gateFx = createGateFxController();
  telegraphPool = createTelegraphPool(dungeonScene);
  slashArcPool = createSlashArcPool(dungeonScene);
  projectilePool = createProjectilePool(dungeonScene);
  spellVisualPool = createSpellVisualPool(dungeonScene);
  wardVisualPool = createWardVisualPool(dungeonScene, SPELL_COLORS.buff);
  ensureSharedCombatGeometries();
  buildClickMoveMarkers();
  hitFlash = createHitFlashController();
  hostileReticle = createHostileReticle(dungeonScene);
  buildCrypt();
  cryptParticles.finalize();
  floorSigils = createFloorSigils(zoneRenderGroups, MAP.rooms);
  buildChests();
  buildGates();
  buildActors();
  buildTown();
  buildBlobShadows();
  syncSkillTreePresentation();
  applyDifficultyToEnemies();
  renderEncounterJournal();
  renderDeedsPanel();
  syncRimMood();
  updateHealthUi();
  updateQuestUi();
}

function countLivingEnemies() {
  return enemies.filter((enemy) => !enemy.dead).length;
}

function chestById(id) {
  return state.chests.find((chest) => chest.id === id) ?? null;
}

// Adapters from THREE positions to the shared world-rules geometry.
const roomAtPosition = (position, inset = 0) => findRoomAt(MAP.rooms, position.x, position.z, inset);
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
  for (const enemy of enemies) {
    if (!isEnemyAccessible(enemy)) enemy.pendingEnemyAttack = null;
  }
  applyDungeonLights();
  const profile = window.__cryptProfile;
  if (profile?.active) profile.zones.push({ t: performance.now(), visible: [...visibleZoneIds] });
}

function showDialogue(npcName, copy, duration = 2400, actions = []) {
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
  minimapLabel.textContent = inTown ? 'VILLAGE MAP' : 'CRYPT MAP';
  minimap.closest('.minimap-card')?.classList.remove('is-hidden');
  targetCard.classList.toggle('is-hidden', inTown && !practicing);
  abilityStrip.classList.toggle('is-hidden', inTown && !practicing);
  backpackCard.classList.toggle('is-hidden', inTown);
  syncDifficultyUi();
  if (inTown && !practicing) {
    castBar.classList.add('is-hidden');
    clearSelectedTarget({ silent: true });
  } else {
    updateTargetUi();
    updateActionUi();
  }
}

function nearestTownNpc(maxDistance = Infinity) {
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const npc of townNpcs) {
    const distance = player.root.position.distanceTo(npc.root.position);
    if (distance < nearestDistance) {
      nearest = npc;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function enterDungeon(checkpoint = null) {
  if (!canPlay() || state.mode === 'dungeon') return;
  window.clearTimeout(trailTimeout);
  trailTimeout = null;
  clearClickMove();
  practiceMeter.reset();
  if (townDummy) {
    townDummy.burnTimer = 0;
    townDummy.burnDps = 0;
    townDummy.burnTickAccum = 0;
    townDummy.frozenTimer = 0;
  }
  if (checkpoint) runTracker.resume(checkpoint.runStats, state.elapsed);
  else runTracker.reset(state.elapsed);
  state.procState = createProcState();
  player.pendingAction = null;
  player.attackTarget = null;
  player.attackTimer = 0;
  player.attackLock = 0;
  player.attackCooldown = 0;
  for (const action of Object.keys(state.actionCooldowns)) state.actionCooldowns[action] = 0;
  combatTextPool.clear();
  state.mode = 'dungeon';
  state.teleporting = false;
  for (const npc of townNpcs) npc.nameplate?.element.classList.add('is-hidden');
  townDummy?.nameplate?.element.classList.add('is-hidden');
  window.clearTimeout(dialogueTimeout);
  dialogueCard.classList.add('is-hidden');
  // A resumed run is already underway, so the HUD shows its real objective;
  // enemies still wait for movement through combatStarted.
  state.started = Boolean(checkpoint);
  state.combatStarted = false;
  player.root.removeFromParent();
  scene.add(player.root);
  const entry = checkpoint?.position ?? DUNGEON_ENTRANCE;
  player.root.position.set(entry.x, 0, entry.z);
  player.root.rotation.y = 0;
  player.setWeaponSheathed(true);
  state.currentRoomId = checkpoint?.roomId ?? 'entrance';
  state.currentZoneId = state.currentRoomId;
  state.discoveredRooms = new Set([...(checkpoint?.discoveredRooms ?? []), state.currentRoomId]);
  if (checkpoint) {
    applyCheckpointProgress(checkpoint);
  } else {
    applyDifficultyToEnemies();
  }
  syncClosedGatesToRoom(state.currentRoomId);
  checkpointPosition = { x: entry.x, z: entry.z };
  visibleZoneIds.clear();
  updateZoneVisibility(state.currentRoomId, true);
  syncRimMood();
  camera.position.set(player.root.position.x + 10.6, 11.5, player.root.position.z + 12.2);
  controls.target.set(player.root.position.x, 0.8, player.root.position.z);
  controls.update();
  clearSelectedTarget({ silent: true });
  updateModeUi();
  updateCastBar();
  updateMinimap(0, true);
  if (checkpoint) {
    setToast(`Resumed in ${ZONE_BY_ID.get(state.currentRoomId)?.label ?? 'the crypt'}.`, 2600);
  } else {
    showDialogue('Ranger Rowan', state.difficulty === 'heroic'
      ? 'Heroic cryptwalker — the dead hit harder below. Keep your Oath sharp.'
      : 'The cryptwalker has arrived. Keep the old dead from reaching Ravenrest.', 3000);
    setToast(state.difficulty === 'heroic'
      ? 'Entered the Heroic Crypt (+45% foe HP, +25% damage).'
      : 'Ranger Rowan sent you into the Forgotten Crypt.', 2600);
  }
  saveCheckpoint();
}

// Checkpoints keep durable progress only: the room-entry position, vitality,
// backpack, objectives, cleared enemies, dropped loot, skills, difficulty, and gate placement.
// Living enemies return to their spawns, so a resumed room restarts its fight.
function saveCheckpoint() {
  if (!saveStorage || state.mode !== 'dungeon' || !runInProgress() || !checkpointPosition) return;
  writeCheckpoint(saveStorage, {
    roomId: state.currentRoomId,
    position: checkpointPosition,
    discoveredRooms: [...state.discoveredRooms],
    playerHp: state.playerHp,
    difficulty: state.difficulty,
    skillAllocation: cloneAllocation(state.skillAllocation),
    inventory: [...state.inventory],
    equippedSlot: state.equippedSlot,
    seals: { ...state.seals },
    archiveKey: state.archiveKey,
    openedChests: state.chests.filter((chest) => chest.opened).map((chest) => chest.id),
    deadEnemies: enemies.filter((enemy) => enemy.dead && enemy.spawnId).map((enemy) => enemy.spawnId),
    runStats: runTracker.snapshot(state.elapsed),
    // An empty list records that the Warden summoned thralls and all were defeated.
    livingWardenThralls: state.wardenSummoned
      ? enemies.filter((enemy) => enemy.wardenThrallId && !enemy.dead).map((enemy) => enemy.wardenThrallId)
      : undefined,
    loot: lootDrops.filter((drop) => !drop.collected).map(({ itemId, position }) => ({ itemId, x: position.x, z: position.z })),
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

function applyCheckpointProgress(checkpoint) {
  state.difficulty = checkpoint.difficulty && Object.hasOwn(WORLD_DATA.difficulties ?? {}, checkpoint.difficulty)
    ? checkpoint.difficulty
    : 'standard';
  state.skillAllocation = checkpoint.skillAllocation
    ? repairAllocation(CLASS_SKILL_TREE, checkpoint.skillAllocation)
    : defaultAllocation(CLASS_SKILL_TREE);
  recomputeSkills({ preserveHpRatio: false });
  applyDifficultyToEnemies();
  state.playerHp = Math.min(state.playerMaxHp, checkpoint.playerHp);
  state.inventory.forEach((_, index) => {
    state.inventory[index] = checkpoint.inventory[index] ?? null;
  });
  state.equippedSlot = checkpoint.equippedSlot;
  player.setWeaponColor(equippedDefinition()?.color ?? null);
  Object.assign(state.seals, checkpoint.seals);
  state.archiveKey = checkpoint.archiveKey;
  const openedChests = new Set(checkpoint.openedChests);
  for (const chest of state.chests) {
    if (openedChests.has(chest.id)) showChestOpened(chest);
  }
  state.openedChests = openedChests.size;
  const deadEnemies = new Set(checkpoint.deadEnemies);
  for (const enemy of enemies) {
    if (!deadEnemies.has(enemy.spawnId)) continue;
    enemy.hp = 0;
    enemy.dead = true;
    enemy.lootDropped = true;
    enemy.root.visible = false;
  }
  if (checkpoint.livingWardenThralls !== undefined) spawnWardenAdds(checkpoint.livingWardenThralls);
  for (const drop of checkpoint.loot) createLootVisual(drop.itemId, new THREE.Vector3(drop.x, 0, drop.z));
  for (const saved of checkpoint.gates) {
    const gate = findGate(saved.corridorId);
    if (!gate?.roomIds.includes(saved.wallRoomId)) continue;
    moveGateAssemblyToRoom(gate, saved.wallRoomId);
    gate.open = false;
    gate.root.visible = true;
    if (gate.blocker) gate.blocker.visible = true;
    gateFx?.setClosedImmediate(gate);
    for (const roomId of gate.roomIds) setGateWallFrameVisible(gate, roomId, saved.visibleFrames.includes(roomId));
  }
  updateHealthUi();
  updateInventoryUi();
  updateQuestUi();
}

function talkToTownNpc(npc) {
  if (!npc || state.teleporting) return;
  npc.face(player.root.position);
  if (npc.role === 'Hunter') {
    clearClickMove();
    state.teleporting = true;
    showDialogue(npc.name, 'The old bell has started ringing below the hill. Follow my mark into the crypt.', 1500);
    setToast('The hunter opens a trail beneath Ravenrest…', 1500);
    trailTimeout = window.setTimeout(() => {
      trailTimeout = null;
      enterDungeon();
    }, 900);
    return;
  }
  if (npc.role === 'Town guard') {
    showDialogue(
      npc.name,
      `Swear an Oath and spend your 15 talent points before descending — Vanguard, Pyromancy, and Rimeguard each unlock a Key 6 signature. Test builds on the Archery Target.`,
      6000,
      [{
        id: 'open-skills',
        label: 'Open Skill Tree [K]',
        onClick: () => {
          dialogueCard.classList.add('is-hidden');
          setSkillTreeOpen(true);
        },
      }],
    );
    return;
  }
  showDialogue(
    npc.name,
    'Relics scale with your Core Relic Affinity, and if standard crypt guardians feel tame, flip on Heroic Crypt (+45% foe HP, +25% damage) before Rowan opens the trail.',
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

function livingEnemiesInBranch(branch) {
  return enemies.filter((enemy) => !enemy.dead && ROOM_BRANCH[enemy.roomId] === branch);
}

function archiveGuardianCount() {
  return enemies.filter((enemy) => !enemy.dead && isArchiveGuardian(enemy, ROOM_BRANCH)).length;
}

function livingEnemiesInRoom(roomId) {
  return enemies.filter((enemy) => !enemy.dead && enemy.roomId === roomId);
}

function isEnemyAccessible(enemy) {
  return visibleZoneIds.has(enemy.roomId);
}

function isTargetableEnemy(enemy) {
  return enemy && enemy !== player && !enemy.dead && enemy.root.visible && isEnemyAccessible(enemy);
}

function returnCrossingGuardians(gate, roomId) {
  const coordinate = gate.travelsAlongZ ? 'z' : 'x';
  const wall = gate.position[coordinate];
  const center = roomCenter(ZONE_BY_ID.get(roomId))[coordinate];
  const inside = Math.sign(center - wall);
  for (const enemy of livingEnemiesInRoom(roomId)) {
    if ((enemy.root.position[coordinate] - wall) * inside >= ROOM_ENTRY_CLEARANCE) continue;
    enemy.root.position.copy(enemy.spawnPosition);
    enemy.evading = false;
    enemy.awake = false;
    enemy.attackLock = 0;
    enemy.attackCooldown = 1;
    enemy.pendingEnemyAttack = null;
    enemy.play(['idle_combat', 'idle'], { force: true });
  }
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
    moveGateAssemblyToRoom(traversedGate, transition.roomId);
    returnCrossingGuardians(traversedGate, transition.roomId);
    traversedGate.open = false;
    traversedGate.root.visible = true;
    if (traversedGate.blocker) traversedGate.blocker.visible = true;
    gateFx?.setClosedImmediate(traversedGate);
    setGateWallFrameVisible(traversedGate, state.currentRoomId, true);
    setGateWallFrameVisible(traversedGate, transition.roomId, true);
    traversedGate.fromRoomId = null;
    traversedGate.toRoomId = null;
  }
  state.currentRoomId = transition.roomId;
  syncClosedGatesToRoom(transition.roomId);
  state.discoveredRooms.add(transition.roomId);
  areaName.textContent = transition.label;
  updateZoneVisibility(transition.roomId, true);
  syncRimMood();
  if (state.started) {
    playSfx('room');
    addCameraFeedback(0.035, 1.1);
    if (traversedGate) setToast('The gate closes and the previous chamber fades into the dark.');
  }
  checkpointPosition = { x: player.root.position.x, z: player.root.position.z };
  saveCheckpoint();
}

function runObjectivesComplete() {
  return evaluateObjectivesComplete({
    seals: state.seals,
    archiveKey: state.archiveKey,
    wardenSpoilsOpened: chestById('warden-spoils')?.opened,
    livingEnemyCount: countLivingEnemies(),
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

function pickActor(clientX, clientY) {
  if (!player) return null;
  pointerNdc.set(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1,
  );
  raycaster.setFromCamera(pointerNdc, camera);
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

function clearSelectedTarget({ silent = false } = {}) {
  const hadTarget = selectedTarget !== null;
  selectedTarget = null;
  hostileReticle?.hide();
  if (state.mode === 'town') {
    abilityStrip.classList.add('is-hidden');
    castBar.classList.add('is-hidden');
  }
  if (!silent && (state.mode === 'dungeon' ? state.started : hadTarget)) setToast('Target cleared.', 900);
  updateTargetUi();
  updateActionUi();
}

function selectTarget(target) {
  if (!canPlay()) return;
  if (state.mode === 'town') {
    if (state.teleporting || !isTargetableDummy(target)) {
      clearSelectedTarget({ silent: true });
      return;
    }
    const newlySelected = selectedTarget !== target;
    selectedTarget = target;
    abilityStrip.classList.remove('is-hidden');
    if (newlySelected) setToast('Archery Target selected. Press 1–3 or 6 to practice.', 1800);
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

function updateHealthUi() {
  const ratio = Math.max(0, state.playerHp / state.playerMaxHp);
  healthValue.textContent = `${Math.ceil(state.playerHp)} / ${state.playerMaxHp}`;
  healthFill.style.width = `${ratio * 100}%`;
  healthFill.style.background = ratio < 0.3
    ? 'linear-gradient(90deg, #ad5e63, #d8866b)'
    : 'linear-gradient(90deg, #e1a26a, #eacb8a)';
  const chips = [];
  if (state.difficulty === 'heroic') {
    chips.push('<span class="status-chip is-danger">HEROIC</span>');
  }
  if (state.playerBuffTimer > 0) {
    chips.push(`<span class="status-chip">WARD ${state.playerBuffTimer.toFixed(1)}s</span>`);
  }
  if (state.procState.empower) {
    const pct = Math.round(state.procState.empower.dmgPct * 100);
    chips.push(`<span class="status-chip is-empowered">EMPOWERED +${pct}%</span>`);
  }
  if (state.procState.speedBuff) {
    chips.push(`<span class="status-chip is-speed">SURGE ${state.procState.speedBuff.remaining.toFixed(1)}s</span>`);
  }
  if (state.procState.echo) {
    chips.push(`<span class="status-chip is-echo">ECHO ${state.procState.echo.remaining.toFixed(1)}s</span>`);
  }
  playerStatus.innerHTML = chips.join('');
}

function updateTargetUi() {
  if (state.mode === 'town') {
    if (!isTargetableDummy(selectedTarget)) {
      targetCard.classList.add('is-hidden');
      return;
    }
    targetCard.classList.remove('is-hidden');
    targetName.textContent = selectedTarget.name;
    targetFill.style.width = '100%';
    const summary = practiceMeter.summary(state.elapsed);
    const chips = [`<span class="status-chip">PRACTICE · ${summary.dps} DPS</span>`];
    if (summary.lastHit) {
      chips.push(`<span class="status-chip">LAST ${summary.lastHit.damage}</span>`);
    } else {
      chips.push('<span class="status-chip">PRESS 1–3 / 6</span>');
    }
    if (selectedTarget.burnTimer > 0) {
      chips.push(`<span class="status-chip is-burning">BURN ${selectedTarget.burnTimer.toFixed(1)}s</span>`);
    }
    if (selectedTarget.frozenTimer > 0) {
      chips.push(`<span class="status-chip is-frozen">FROZEN ${selectedTarget.frozenTimer.toFixed(1)}s</span>`);
    }
    targetStatus.innerHTML = chips.join('');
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
  targetName.textContent = target.name;
  targetFill.style.width = `${Math.max(0, target.hp / target.maxHp) * 100}%`;
  const statuses = [];
  if (target.profileKey === 'warden' && target.bossPhase >= 2) {
    statuses.push('<span class="status-chip is-danger">PHASE II</span>');
  }
  if (target.frozenTimer > 0) statuses.push(`<span class="status-chip is-frozen">FROZEN ${target.frozenTimer.toFixed(1)}s</span>`);
  if (target.burnTimer > 0) statuses.push(`<span class="status-chip is-burning">BURN ${target.burnTimer.toFixed(1)}s</span>`);
  if (target.pendingEnemyAttack?.label) {
    if (isInterruptibleAttack(target.pendingEnemyAttack)) {
      statuses.push(`<span class="status-chip is-interruptible">INTERRUPT [3] · ${target.pendingEnemyAttack.label}</span>`);
    } else {
      statuses.push(`<span class="status-chip is-danger">${target.pendingEnemyAttack.label}</span>`);
    }
  }
  if (target.evading) statuses.push('<span class="status-chip">RESETTING</span>');
  targetStatus.innerHTML = statuses.join('');
}

function updateActionUi() {
  const inTown = state.mode === 'town';
  const target = inTown
    ? (isTargetableDummy(selectedTarget) ? selectedTarget : null)
    : (isTargetableEnemy(selectedTarget) ? selectedTarget : null);
  const sigIsSelfAoe = skillMods.signature?.targetMode === 'selfAoe';
  for (const slot of abilitySlots) {
    const action = slot.dataset.ability;
    const remaining = state.actionCooldowns[action] ?? 0;
    const maxCd = Math.max(0.01, actionCooldownFor(action));
    const cdFill = remaining > 0 ? THREE.MathUtils.clamp((remaining / maxCd) * 100, 0, 100) : 0;
    const selfAction = action === 'heal' || action === 'buff' || (!inTown && action === 'signature' && sigIsSelfAoe);
    const townSelfOnly = inTown && (action === 'heal' || action === 'buff');
    const needsTarget = !selfAction;
    const range = actionRangeFor(action);
    const outOfRange = target && needsTarget
      ? player.root.position.distanceTo(target.root.position) > range
      : false;
    const blocked = townSelfOnly
      || (needsTarget && (!target || outOfRange))
      || (!inTown && action === 'heal' && state.playerHp >= state.playerMaxHp);
    const empowered = Boolean(peekEmpowerForAction(state.procState, action));
    slot.classList.toggle('is-cooling', remaining > 0);
    slot.classList.toggle('is-unusable', blocked);
    slot.classList.toggle('is-casting', player?.pendingAction === action);
    slot.classList.toggle('is-empowered', empowered);
    slot.style.setProperty('--cd-fill', `${cdFill.toFixed(1)}%`);
    const cdCount = slot.querySelector('.cd-count');
    if (cdCount) cdCount.textContent = remaining > 0 ? remaining.toFixed(1) : '';
    slot.querySelector('strong').textContent = remaining > 0 ? `${remaining.toFixed(1)}s` : 'READY';
    const targetHint = townSelfOnly
      ? ' Available inside the crypt.'
      : needsTarget
        ? !target
          ? ' Select a target first.'
          : outOfRange
            ? ' Target is out of range.'
            : ''
        : action === 'heal' && state.playerHp >= state.playerMaxHp
          ? ' Vitality is already full.'
          : '';
    slot.setAttribute('aria-label', `${ACTION_NAMES[action]}. Press ${slot.dataset.key}.${targetHint}`);
  }
}

function updateCastBar() {
  const action = player?.pendingAction;
  const runtime = action ? actionRuntimeFor(action) : null;
  const castingAllowed = state.mode === 'dungeon' || isTargetableDummy(player?.attackTarget);
  if (!isRunActive() || !castingAllowed || !runtime?.spell || player.attackTimer <= 0) {
    castBar.classList.add('is-hidden');
    return;
  }
  const total = Math.max(0.01, player.currentCastDuration || runtime.attackTimer);
  const remaining = Math.max(0, player.attackTimer);
  const progress = THREE.MathUtils.clamp(1 - remaining / total, 0, 1);
  castBar.classList.remove('is-hidden');
  castBar.style.setProperty('--cast-color', SPELL_COLOR_CSS[action] ?? '#f6b17d');
  castBarLabel.textContent = ACTION_NAMES[action].toUpperCase();
  castBarTime.textContent = `${remaining.toFixed(1)}s`;
  castBarFill.style.transform = `scaleX(${progress.toFixed(3)})`;
}

function equippedDefinition() {
  const itemId = state.equippedSlot === null ? null : state.inventory[state.equippedSlot];
  return itemId ? ITEM_DEFS[itemId] : null;
}

function actionCooldownFor(action) {
  const base = action === 'signature'
    ? (skillMods.signature?.cooldown ?? ACTIONS.signature.cooldown)
    : ACTIONS[action].cooldown;
  return effectiveActionCooldown(base, action, equippedDefinition(), skillMods);
}

function actionRangeFor(action) {
  const base = action === 'signature'
    ? (skillMods.signature?.range ?? ACTIONS.signature.range)
    : ACTIONS[action].range;
  return effectiveActionRange(base, action, skillMods);
}

function itemDamageMultiplier(action) {
  return effectiveRelicDamageMultiplier(equippedDefinition(), action, skillMods);
}

function updateInventoryUi() {
  backpackSlots.forEach((button, index) => {
    const itemId = state.inventory[index];
    const item = itemId ? ITEM_DEFS[itemId] : null;
    button.replaceChildren();
    button.dataset.slotNumber = `${index + 1}`;
    button.classList.toggle('is-equipped', index === state.equippedSlot);
    if (!item) {
      button.removeAttribute('style');
      button.title = '';
      button.setAttribute('aria-label', `Empty backpack slot ${index + 1}`);
      return;
    }
    const icon = document.createElement('span');
    icon.className = 'item-icon';
    if (ITEM_ICONS[itemId]) icon.innerHTML = ITEM_ICONS[itemId];
    else icon.textContent = item.glyph;
    icon.style.color = item.color;
    button.append(icon);
    button.style.setProperty('--item-color', item.color);
    button.title = `${item.name} · ${item.description}`;
    button.setAttribute('aria-label', `${item.name}. ${item.description}${item.kind === 'equipment' ? ' Click to equip.' : ' Click to use.'}`);
  });
  const equipped = equippedDefinition();
  equippedItem.textContent = equipped ? `${equipped.glyph} ${equipped.name}` : 'No relic equipped';
  equippedItem.style.color = equipped?.color ?? '';
}

function useInventorySlot(index) {
  const itemId = state.inventory[index];
  const item = itemId ? ITEM_DEFS[itemId] : null;
  if (!item || !canPlay() || state.mode !== 'dungeon') return;
  initAudio();
  if (item.kind === 'consumable') {
    if (state.playerHp >= state.playerMaxHp) {
      setToast('Vitality is already full.', 1100);
      return;
    }
    const restored = Math.min(effectiveConsumableHeal(skillMods), state.playerMaxHp - state.playerHp);
    state.playerHp += restored;
    state.inventory[index] = null;
    runTracker.recordHeal({
      t: runTracker.getDuration(state.elapsed),
      source: item.name,
      amount: restored,
      hpAfter: state.playerHp,
      countsForDeed: true,
    });
    spawnBurst(player.root.position, 0x8ed9a8, 14);
    spawnCombatText(player.root.position, `+${restored}`, '#9fe1bb', player.height + 0.2, 'heal');
    playSfx('pickup');
    setToast(`${item.name} restores ${restored} vitality.`);
    updateHealthUi();
  } else {
    state.equippedSlot = state.equippedSlot === index ? null : index;
    const equipped = equippedDefinition();
    player.setWeaponColor(equipped?.color ?? null);
    playSfx('equip');
    addCameraFeedback(0.035, 0.45);
    setToast(equipped ? `${equipped.name} equipped: ${equipped.description}` : `${item.name} unequipped.`);
  }
  updateInventoryUi();
}

let lootGeometries = null;
const lootMaterialsByItemId = new Map();

function ensureLootAssets() {
  if (!lootGeometries) {
    const ring = new THREE.TorusGeometry(0.34, 0.025, 8, 28);
    ring.rotateX(Math.PI / 2);
    lootGeometries = {
      equipmentCore: new THREE.OctahedronGeometry(0.25, 0),
      consumableCore: new THREE.DodecahedronGeometry(0.21, 0),
      ring,
      beam: new THREE.CylinderGeometry(0.025, 0.11, 1.45, 12, 1, true),
    };
  }
  return lootGeometries;
}

function lootMaterialsFor(itemId) {
  let cached = lootMaterialsByItemId.get(itemId);
  if (cached) return cached;
  const item = ITEM_DEFS[itemId];
  const color = new THREE.Color(item.color);
  cached = {
    core: new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.15,
      roughness: 0.35,
      metalness: item.kind === 'equipment' ? 0.65 : 0.18,
    }),
    ring: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.68 }),
    beam: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false }),
  };
  lootMaterialsByItemId.set(itemId, cached);
  return cached;
}

function createLootVisual(itemId, position) {
  const item = ITEM_DEFS[itemId];
  const zoneId = zoneAtPosition(position)?.id ?? state.currentRoomId;
  const geometries = ensureLootAssets();
  const materials = lootMaterialsFor(itemId);
  const root = new THREE.Group();
  const core = new THREE.Mesh(
    item.kind === 'equipment' ? geometries.equipmentCore : geometries.consumableCore,
    materials.core,
  );
  root.add(core);
  const ring = new THREE.Mesh(geometries.ring, materials.ring);
  root.add(ring);
  const beam = new THREE.Mesh(geometries.beam, materials.beam);
  beam.position.y = 0.72;
  root.add(beam);
  root.position.copy(position);
  root.position.y = 0.36;
  zoneRenderGroups.get(zoneId).add(root);
  const drop = {
    itemId,
    zoneId,
    root,
    position: position.clone(),
    phase: Math.random() * Math.PI * 2,
    age: 0,
    collected: false,
  };
  lootDrops.push(drop);
  return drop;
}

function spawnLootDrop(enemy) {
  if (enemy.lootDropped) return;
  enemy.lootDropped = true;
  const itemId = lootItemForProfile(enemy.profileKey);
  createLootVisual(itemId, enemy.root.position);
  spawnCombatText(enemy.root.position, 'LOOT', ITEM_DEFS[itemId].color, enemy.height + 0.55);
}

function nearestLootDrop(maxDistance = Infinity) {
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const drop of lootDrops) {
    if (drop.collected || !visibleZoneIds.has(drop.zoneId)) continue;
    const distance = player.root.position.distanceTo(drop.position);
    if (distance < nearestDistance) {
      nearest = drop;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function collectLootDrop(drop) {
  if (!drop || drop.collected) return;
  const slot = state.inventory.findIndex((itemId) => itemId === null);
  if (slot < 0) {
    setToast('Your six-slot backpack is full.', 1700);
    return;
  }
  drop.collected = true;
  state.inventory[slot] = drop.itemId;
  drop.root.removeFromParent();
  const item = ITEM_DEFS[drop.itemId];
  spawnBurst(drop.position, tempColor.set(item.color).getHex(), 16);
  playSfx('pickup');
  addCameraFeedback(0.025, 0.35);
  setToast(`${item.name} added to backpack slot ${slot + 1}.`);
  updateInventoryUi();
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
    const { itemId } = drop;
    if (!shouldAutoLoot({ itemId, kind: ITEM_DEFS[itemId].kind, inventory: state.inventory })) continue;
    collectLootDrop(drop);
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
  for (const enemy of enemies) {
    if (enemy.dead || !filter(enemy)) continue;
    enemy.hp = 0;
    enemy.dead = true;
    enemy.pendingEnemyAttack = null;
    enemy.root.visible = false;
  }
}

function gateOpenVerdict(gate) {
  const { x, z } = player.root.position;
  return evaluateGateOpen({
    gate,
    currentRoomId: state.currentRoomId,
    livingInRoomCount: livingEnemiesInRoom(state.currentRoomId).length,
    crossing: gateCrossing({ x, z, room: ZONE_BY_ID.get(state.currentRoomId), gates: state.gates }),
    seals: state.seals,
    archiveKey: state.archiveKey,
  });
}

const GATE_LOCK_KIND_BY_CODE = {
  warded: 'enemies',
  'seals-required': 'seals',
  'archive-key-required': 'archive',
};

function gateLockKind(gate) {
  const verdict = evaluateGateOpen({
    gate,
    currentRoomId: state.currentRoomId,
    livingInRoomCount: livingEnemiesInRoom(state.currentRoomId).length,
    crossing: false,
    seals: state.seals,
    archiveKey: state.archiveKey,
  });
  return GATE_LOCK_KIND_BY_CODE[verdict.code] ?? null;
}

function openGate(gate) {
  if (!canPlay() || state.mode !== 'dungeon') return;
  const verdict = gateOpenVerdict(gate);
  if (!verdict.ok) {
    if (verdict.message) setToast(verdict.message, 1800);
    return;
  }
  for (const { gate: otherGate, fromRoomId, toRoomId } of applyGateOpen(state.gates, gate, state.currentRoomId)) {
    mountGateFrameOnRoom(otherGate, fromRoomId, toRoomId);
    otherGate.root.visible = true;
    if (otherGate.blocker) otherGate.blocker.visible = true;
    gateFx?.setClosedImmediate(otherGate);
  }
  setGateWallFrameVisible(gate, gate.fromRoomId, true);
  setGateWallFrameVisible(gate, gate.toRoomId, true);
  // Keep archway visible at the opening side so the iron leaves swing into the corridor.
  moveGateAssemblyToRoom(gate, gate.fromRoomId);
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
  addCameraFeedback(0.045, 0.7);
  spawnCombatText(gate.position, 'GATE OPEN', '#c9b2f0', 2.1);
  setToast(`${destination?.label ?? 'The next chamber'} emerges from the dark.`);
}

function chestBlockReason(chest) {
  return evaluateChestBlock({ chest, enemies, roomBranch: ROOM_BRANCH });
}

// Objective ladder, first match wins. Each row is the full rule for one
// stage of the delve; adding a stage is a row, not another else-if.
const OBJECTIVE_LADDER = [
  {
    when: () => state.finished,
    title: 'Delve complete',
    detail: () => 'The crypt keeps its secrets for another day.',
  },
  {
    when: () => state.failed,
    title: 'The crypt wins',
    detail: () => 'Take a breath, then try the route again.',
  },
  {
    when: () => !state.started,
    title: 'Enter the crypt',
    detail: () => 'Clear the western and eastern branches to claim their seals.',
  },
  {
    when: () => !hasBranchSeals(state.seals),
    title: 'Claim the twin branch seals',
    detail: () => {
      const west = state.seals.west ? 'seal claimed' : `${livingEnemiesInBranch('west').length} guardians`;
      const east = state.seals.east ? 'seal claimed' : `${livingEnemiesInBranch('east').length} guardians`;
      return `West: ${west}. East: ${east}. Each reliquary opens when its branch is clear.`;
    },
  },
  {
    when: () => !state.archiveKey && archiveGuardianCount() > 0,
    title: 'Cross the Silent Archive',
    detail: () => `${archiveGuardianCount()} northern guardians stand between you and the Archive key.`,
  },
  {
    when: () => !state.archiveKey,
    title: 'Claim the Archive key',
    detail: () => 'Open the cache in the Silent Archive to continue into the Warden\'s Keep.',
  },
  {
    when: () => livingEnemiesInRoom('wardenKeep').length > 0,
    title: 'Defeat the Crypt Warden',
    detail: () => 'Dodge its slam and Soul Collapse while breaking the dead it calls back.',
  },
  {
    when: () => !chestById('warden-spoils')?.opened,
    title: 'Claim the Warden\'s spoils',
    detail: () => 'The final reliquary is no longer warded.',
  },
  {
    when: () => true,
    title: 'Return to the entrance',
    detail: () => `${state.openedChests} of ${state.chests.length} caches found. Return through the southern entrance.`,
  },
];

function updateQuestUi() {
  if (state.mode === 'town') {
    threatValue.textContent = 'SAFE';
    objective.textContent = 'Find the hunter';
    objectiveDetail.textContent = 'Speak with Ranger Rowan at the archery yard to enter the Forgotten Crypt.';
    return;
  }
  const threats = countLivingEnemies();
  threatValue.textContent = `${threats} ${threats === 1 ? 'REMAINS' : 'REMAIN'}`;
  const stage = OBJECTIVE_LADDER.find((entry) => entry.when());
  objective.textContent = stage.title;
  objectiveDetail.textContent = stage.detail();
}

// The prompt and E key use the same interaction priority.
function interactionCandidate() {
  const loot = nearestLootDrop(INTERACT_RADII.loot);
  const preferredLoot = loot && shouldAutoLoot({
    itemId: loot.itemId,
    kind: ITEM_DEFS[loot.itemId].kind,
    inventory: state.inventory,
  });
  if (preferredLoot) return { kind: 'loot', item: loot };
  const chest = nearestClosedChest(INTERACT_RADII.chest);
  if (chest && (!loot || !chestBlockReason(chest))) return { kind: 'chest', item: chest };
  const gate = nearestClosedGate(INTERACT_RADII.gate);
  if (gate && (!loot || gateOpenVerdict(gate).ok)) return { kind: 'gate', item: gate };
  return loot ? { kind: 'loot', item: loot } : null;
}

function updateInteractionUi() {
  if (!isRunActive()) {
    interaction.classList.add('is-hidden');
    return;
  }
  if (state.mode === 'town') {
    const nearbyNpc = nearestTownNpc(INTERACT_RADII.npc);
    if (state.teleporting) {
      interaction.classList.remove('is-hidden');
      interaction.textContent = 'The hunter is opening the crypt path…';
    } else if (nearbyNpc) {
      interaction.classList.remove('is-hidden');
      interaction.innerHTML = `Press <kbd>E</kbd> to speak with ${nearbyNpc.name}`;
    } else {
      interaction.classList.add('is-hidden');
    }
    return;
  }
  const candidate = interactionCandidate();
  if (!candidate) {
    interaction.classList.add('is-hidden');
    return;
  }
  interaction.classList.remove('is-hidden');
  if (candidate.kind === 'loot') {
    if (state.inventory.includes(null)) {
      interaction.innerHTML = `Press <kbd>E</kbd> to collect ${ITEM_DEFS[candidate.item.itemId].name.toLowerCase()}`;
    } else {
      interaction.textContent = 'Backpack full';
    }
  } else if (candidate.kind === 'chest') {
    interaction.innerHTML = `Press <kbd>E</kbd> to open ${candidate.item.name.toLowerCase()}`;
  } else {
    const verdict = gateOpenVerdict(candidate.item);
    if (!verdict.ok) {
      interaction.classList.toggle('is-hidden', !verdict.message);
      interaction.textContent = verdict.message;
      return;
    }
    const destinationId = candidate.item.roomIds.find((id) => id !== state.currentRoomId);
    const destination = ZONE_BY_ID.get(destinationId);
    interaction.innerHTML = `Press <kbd>E</kbd> to open the way to ${(destination?.label ?? 'the next chamber').toLowerCase()}`;
  }
}

function updateInterface(delta, force = false) {
  state.uiTimer -= delta;
  if (!force && state.uiTimer > 0) return;
  state.uiTimer = 0.1;
  updateHealthUi();
  updateActionUi();
  updateTargetUi();
  updateQuestUi();
  updateInteractionUi();
  diagnostics?.publish();
}

// Burst particles share one frozen geometry and draw from a pool of meshes.
// Each particle keeps its own material so randomized lifetimes can fade
// independently; released slots are reused, live ones never are.
let burstGeometry = null;
let sharedSpellRingGeometry = null;

function ensureSharedCombatGeometries() {
  ensureLootAssets();
  if (!burstGeometry) burstGeometry = new THREE.SphereGeometry(0.055, 6, 6);
  if (!sharedSpellRingGeometry) {
    sharedSpellRingGeometry = new THREE.TorusGeometry(1, 0.04, 8, 28);
    sharedSpellRingGeometry.rotateX(Math.PI / 2);
  }
}

const burstMeshPool = createSlotPool(() => {
  ensureSharedCombatGeometries();
  const mesh = new THREE.Mesh(burstGeometry, new THREE.MeshBasicMaterial({ transparent: true }));
  scene.add(mesh);
  return mesh;
});

function spawnBurst(position, color = 0xf0c071, count = 12) {
  for (let index = 0; index < count; index += 1) {
    const mesh = burstMeshPool.acquire();
    mesh.visible = true;
    mesh.material.color.set(color);
    mesh.material.opacity = 1;
    mesh.position.copy(position);
    mesh.position.y += 0.55;
    const angle = (index / count) * Math.PI * 2;
    const speed = 0.65 + Math.random() * 0.35;
    effects.push({
      mesh,
      life: 0.65 + Math.random() * 0.25,
      vx: Math.cos(angle) * speed,
      vy: 1.2 + Math.random() * 0.7,
      vz: Math.sin(angle) * speed,
    });
  }
}

function spellMaterial(color, opacity = 0.8) {
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  material.userData.baseOpacity = opacity;
  return material;
}

function createSpellRing(color, radius = 0.55) {
  ensureSharedCombatGeometries();
  const ring = new THREE.Mesh(sharedSpellRingGeometry, spellMaterial(color, 0.8));
  ring.scale.setScalar(radius);
  return ring;
}

function spellCastLabel(action) {
  if (action === 'signature') return (skillMods.signature?.name ?? 'SIGNATURE').toUpperCase();
  return action === 'fire'
    ? 'CAST FIRE'
    : action === 'freeze'
      ? 'CAST FROST'
      : action === 'heal'
        ? 'CAST HEAL'
        : 'RAISE WARD';
}

function spawnSpellCharge(action, duration) {
  const visualKind = action === 'signature' ? 'fire' : action;
  const sfxKind = action === 'signature' ? 'cast-fire' : `cast-${action}`;
  spellVisualPool?.spawnCharge(visualKind, duration ?? SPELL_CAST_TIMES[action] ?? 0.35, SPELL_COLORS[action], player.root);
  playSfx(sfxKind);
  if (action !== 'buff') {
    spawnCombatText(player.root.position, spellCastLabel(action), SPELL_COLOR_CSS[action] ?? '#f3d093', player.height + 0.18);
  }
}

function spellTargetPosition(target) {
  return spellTarget.copy(target.root.position).setY(target.root.position.y + target.height * 0.56).clone();
}

function spawnSpellProjectile(action, target, empower = null) {
  if (!target || target.dead) return;
  spellOrigin.set(0, 1.14, 0.66);
  player.root.localToWorld(spellOrigin);
  const destination = spellTargetPosition(target);
  const distance = spellOrigin.distanceTo(destination);
  const slot = projectilePool?.acquire(action, spellOrigin) ?? null;
  if (slot) slot.root.lookAt(destination);
  const speedPct = skillMods.abilities[action]?.projectileSpeedPct ?? 0;
  spellProjectiles.push({
    action,
    slot,
    target,
    empower,
    start: spellOrigin.clone(),
    destination,
    duration: spellFlightSeconds(action, distance, speedPct),
    life: 0,
  });
  playSfx(action === 'fire' ? 'fire-launch' : 'frost-launch');
}

function spawnSpellImpact(action, position) {
  const color = SPELL_COLORS[action];
  spellVisualPool?.spawnImpact(action, position, color);
  spawnBurst(position, color, action === 'freeze' ? 18 : 16);
  playSfx(action === 'fire' ? 'fire-impact' : action === 'freeze' ? 'frost-impact' : action === 'buff' ? 'ward-impact' : 'heal-impact');
  addCameraFeedback(action === 'freeze' ? 0.1 : 0.075, action === 'freeze' ? 1.1 : 0.8);
}

function clearWardVisual() {
  wardVisualPool?.clear();
}

function activateWardVisual() {
  wardVisualPool?.activate(player.root.position);
  spawnSpellImpact('buff', player.root.position);
}

function shaveCooldowns(actionList, seconds) {
  if (!seconds || seconds <= 0) return;
  for (const act of actionList ?? []) {
    if (state.actionCooldowns[act] !== undefined) {
      state.actionCooldowns[act] = Math.max(0, state.actionCooldowns[act] - seconds);
    }
  }
}

function healPlayerFlat(amount, source, { countsForDeed = false, text = null } = {}) {
  if (amount <= 0 || state.playerHp >= state.playerMaxHp) return 0;
  const restored = Math.min(Math.round(amount), state.playerMaxHp - state.playerHp);
  if (restored <= 0) return 0;
  state.playerHp += restored;
  runTracker.recordHeal({
    t: runTracker.getDuration(state.elapsed),
    source,
    amount: restored,
    hpAfter: state.playerHp,
    countsForDeed,
  });
  updateHealthUi();
  spawnBurst(player.root.position, 0x8ed9a8, 10);
  spawnCombatText(player.root.position, text ?? `+${restored}`, '#9fe1bb', player.height + 0.25, 'heal');
  return restored;
}

function applyBurn(target, burnDamage, burnDuration) {
  if (!target || target.dead || burnDamage <= 0 || burnDuration <= 0) return;
  target.burnTimer = burnDuration;
  target.burnDps = burnDamage / burnDuration;
  target.burnTickAccum = 0;
}

function isEnemyIsolated(target) {
  return !enemies.some((other) => (
    other !== target
    && !other.dead
    && isEnemyAccessible(other)
    && other.root.position.distanceTo(target.root.position) <= ISOLATED_RADIUS
  ));
}

function targetCombatState(target) {
  return {
    frozen: (target?.frozenTimer ?? 0) > 0,
    burning: (target?.burnTimer ?? 0) > 0,
    isolated: target?.isPracticeDummy ? true : isEnemyIsolated(target),
    hpRatio: target?.maxHp > 0 ? target.hp / target.maxHp : 1,
  };
}

function nearbyEnemies(origin, radius, exclude = null) {
  return enemies
    .filter((enemy) => enemy !== exclude && !enemy.dead && isEnemyAccessible(enemy))
    .map((enemy) => ({ enemy, d: enemy.root.position.distanceTo(origin) }))
    .filter(({ d }) => d <= radius)
    .sort((a, b) => a.d - b.d)
    .map(({ enemy }) => enemy);
}

function applyProcOutcomes(outcomes, context = {}) {
  for (const out of outcomes) {
    if (out.kind === 'empowerNext') {
      playSfx('proc-empower');
      spawnCombatText(player.root.position, `${out.procName.toUpperCase()}!`, '#ffe38a', player.height + 0.45);
    } else if (out.kind === 'speedAndHeal') {
      healPlayerFlat(out.healFlat, out.procName);
      spawnCombatText(player.root.position, 'MARCH SURGE!', '#f4cca0', player.height + 0.5);
    } else if (out.kind === 'healAndShave') {
      healPlayerFlat(out.healFlat, out.procName);
      shaveCooldowns(out.shaveActions, out.shaveSeconds);
      spawnCombatText(player.root.position, 'CAUTERIZE!', '#ffb37d', player.height + 0.5);
    } else if (out.kind === 'reflectAndShave') {
      if (context.attacker && !context.attacker.dead && out.reflectDamage > 0) {
        applyEnemyDamage(context.attacker, out.reflectDamage, 0xf2b97c, `Riposte strikes ${context.attacker.name} for ${out.reflectDamage}.`, { silentToast: true });
      }
      shaveCooldowns(out.shaveActions, out.shaveSeconds);
      spawnCombatText(player.root.position, 'RIPOSTE!', '#f4d394', player.height + 0.5);
    } else if (out.kind === 'refundAndHeal') {
      if (context.action && state.actionCooldowns[context.action] > 0) {
        state.actionCooldowns[context.action] = Math.max(
          0,
          state.actionCooldowns[context.action] * (1 - out.refundFraction),
        );
      }
      healPlayerFlat(out.healFlat, out.procName);
      spawnCombatText(player.root.position, 'SPELLBREAKER!', '#b3e8ff', player.height + 0.55);
    } else if (out.kind === 'shaveAndEmpower') {
      shaveCooldowns(out.shaveActions, out.shaveSeconds);
      playSfx('proc-empower');
      spawnCombatText(player.root.position, 'SHATTER SURGE!', '#b3ecff', player.height + 0.5);
    } else if (out.kind === 'renewalEcho') {
      spawnCombatText(player.root.position, 'ECHO READY', '#9fe1bb', player.height + 0.45);
    }
  }
}

function updateEnemyBurns(delta) {
  for (const enemy of enemies) {
    if (enemy.dead || enemy.burnTimer <= 0 || enemy.burnDps <= 0) continue;
    enemy.burnTimer = Math.max(0, enemy.burnTimer - delta);
    enemy.burnTickAccum += delta;
    while (enemy.burnTickAccum >= BURN_TICK_INTERVAL && !enemy.dead) {
      enemy.burnTickAccum -= BURN_TICK_INTERVAL;
      const tickDmg = Math.max(1, Math.round(enemy.burnDps * BURN_TICK_INTERVAL));
      applyEnemyDamage(enemy, tickDmg, 0xff8c42, `${enemy.name} burns for ${tickDmg}.`, { silentToast: true, fromBurn: true });
    }
    if (enemy.burnTimer <= 0 || enemy.dead) {
      enemy.burnTimer = 0;
      enemy.burnDps = 0;
      enemy.burnTickAccum = 0;
    }
  }
}

function updateSpellProjectiles(delta) {
  for (let index = spellProjectiles.length - 1; index >= 0; index -= 1) {
    const projectile = spellProjectiles[index];
    projectile.life += delta;
    const progress = THREE.MathUtils.clamp(projectile.life / projectile.duration, 0, 1);
    const destination = projectile.target && !projectile.target.dead
      ? spellTargetPosition(projectile.target)
      : projectile.destination;
    if (projectile.slot) {
      projectile.slot.root.position.lerpVectors(projectile.start, destination, progress);
      projectile.slot.root.lookAt(destination);
      projectile.slot.core.rotation.z += delta * 9;
      projectile.slot.core.scale.setScalar(0.92 + Math.sin(projectile.life * 28) * 0.12);
    }
    if (progress >= 1) {
      projectilePool?.release(projectile.slot);
      spellProjectiles.splice(index, 1);
      const target = projectile.target;
      const impactPosition = target && !target.dead ? target.root.position : destination;
      spawnSpellImpact(projectile.action, impactPosition);
      if (target && !target.dead) {
        const am = skillMods.abilities[projectile.action];
        const tState = targetCombatState(target);
        if (projectile.action === 'freeze') {
          const interruptedAttack = isInterruptibleAttack(target.pendingEnemyAttack) ? target.pendingEnemyAttack : null;
          const damage = playerDamage(attackDamage('freeze', target.profileKey), 'freeze', {
            targetState: tState,
            empowerDmgPct: projectile.empower?.dmgPct ?? 0,
          });
          target.frozenTimer = Math.max(
            target.frozenTimer,
            effectiveFreezeDuration('freeze', target.profileKey, skillMods),
          );
          target.pendingEnemyAttack = null;
          applyEnemyDamage(
            target,
            damage,
            0x8dcdf3,
            interruptedAttack
              ? `Interrupted ${target.name}'s ${interruptedAttack.label.toLowerCase()}!`
              : `${target.name} freezes solid.`,
          );
          if (interruptedAttack) {
            runTracker.recordInterrupt({
              t: runTracker.getDuration(state.elapsed),
              targetName: target.name,
              castLabel: interruptedAttack.label,
            });
            playSfx('interrupt');
            spawnCombatText(target.root.position, 'INTERRUPTED!', '#ffe38a', target.height + 0.9, 'boss');
            applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'interrupt' }), { action: 'freeze' });
          } else {
            spawnCombatText(target.root.position, 'FROZEN', '#bfe7fa', target.height + 0.55);
          }
          if (am.freezeSplashCount > 0 && am.freezeSplashRadius > 0) {
            const extraFrozen = nearbyEnemies(target.root.position, am.freezeSplashRadius, target).slice(0, am.freezeSplashCount);
            for (const extra of extraFrozen) {
              const dur = effectiveFreezeDuration('freeze', extra.profileKey, skillMods) * (am.freezeSplashDurationPct || 0.5);
              extra.frozenTimer = Math.max(extra.frozenTimer, dur);
              extra.pendingEnemyAttack = null;
              spawnCombatText(extra.root.position, 'FROZEN', '#bfe7fa', extra.height + 0.45);
            }
          }
        } else {
          const damage = playerDamage(attackDamage('fire', target.profileKey), 'fire', {
            targetState: tState,
            empowerDmgPct: projectile.empower?.dmgPct ?? 0,
          });
          const shattered = tState.frozen && (am.vsFrozenDmgPct ?? 0) > 0;
          let detonateBonus = 0;
          if (projectile.empower && am.empoweredDetonateBurnPct > 0 && target.burnTimer > 0 && target.burnDps > 0) {
            detonateBonus = Math.round(target.burnTimer * target.burnDps * am.empoweredDetonateBurnPct);
            target.burnTimer = 0;
            spawnCombatText(target.root.position, `DETONATE +${detonateBonus}`, '#ffbe7d', target.height + 0.7);
          }
          applyEnemyDamage(target, damage + detonateBonus, 0xf27e68, `${target.name} burns for ${damage + detonateBonus}.`);
          if (shattered) {
            playSfx('shatter');
            spawnCombatText(target.root.position, 'SHATTER!', '#b6ecff', target.height + 0.72);
            applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));
          }
          if (!target.dead && ((am.burnDamage > 0 && am.burnDuration > 0) || (detonateBonus > 0 && am.reigniteBurn))) {
            const burnDmg = am.burnDamage > 0 ? am.burnDamage : (skillMods.signature?.burnDamage ?? 20);
            const burnDur = am.burnDuration > 0 ? am.burnDuration : (skillMods.signature?.burnDuration ?? 4);
            applyBurn(target, burnDmg, burnDur);
          }
          if (am.splashPct > 0 && am.splashRadius > 0) {
            const splashed = nearbyEnemies(target.root.position, am.splashRadius, target);
            for (const extra of splashed) {
              const splashDmg = Math.max(1, Math.round(damage * am.splashPct));
              applyEnemyDamage(extra, splashDmg, 0xff8e58, `${extra.name} seared for ${splashDmg}.`, { silentToast: true });
              if (!extra.dead && am.burnDamage > 0 && am.burnDuration > 0) {
                applyBurn(extra, am.burnDamage, am.burnDuration);
              }
            }
          }
        }
      }
    }
  }
}

function updateSpellVisuals(delta) {
  spellVisualPool?.update(delta);
}

function updateWardVisual(delta) {
  wardVisualPool?.update(delta, state.playerBuffTimer, state.finished || state.failed, player.root.position);
}

function spawnCombatText(position, text, color = '#f3d093', height = 1.55, kind = 'callout') {
  combatTextPool.spawn(position, text, color, height, kind);
}

function updateCombatTexts(delta) {
  combatTextPool.update(delta, camera);
}

function updateEnemyNameplates() {
  for (const enemy of enemies) {
    const nameplate = enemy.nameplate;
    if (!nameplate) continue;
    const distance = player.root.position.distanceTo(enemy.root.position);
    if (enemy.dead || !enemy.root.visible || distance > 10.5) {
      nameplate.element.classList.add('is-hidden');
      continue;
    }
    projectedAnchor.copy(enemy.root.position);
    projectedAnchor.y += enemy.height + 0.48;
    projectedAnchor.project(camera);
    const x = (projectedAnchor.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projectedAnchor.y * 0.5 + 0.5) * window.innerHeight;
    const visible = projectedAnchor.z >= -1 && projectedAnchor.z <= 1
      && x > -70 && x < window.innerWidth + 70
      && y > 20 && y < window.innerHeight + 40;
    nameplate.element.classList.toggle('is-hidden', !visible);
    if (!visible) continue;
    nameplate.element.classList.toggle('is-alerted', enemy.awake && state.combatStarted && !enemy.evading);
    nameplate.element.classList.toggle('is-selected', selectedTarget === enemy);
    nameplate.element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    nameplate.healthFill.style.width = `${Math.max(0, enemy.hp / enemy.maxHp) * 100}%`;
    const attack = enemy.pendingEnemyAttack;
    if (!attack?.label) {
      nameplate.cast.classList.add('is-hidden');
      nameplate.cast.classList.remove('is-interruptible');
      continue;
    }
    const interruptible = isInterruptibleAttack(attack);
    const duration = attack.duration ?? attack.castDuration ?? 1;
    const remaining = attack.timer ?? attack.castRemaining ?? 0;
    const progress = THREE.MathUtils.clamp(1 - remaining / duration, 0, 1);
    nameplate.cast.classList.remove('is-hidden');
    nameplate.cast.classList.toggle('is-interruptible', interruptible);
    nameplate.castLabel.textContent = interruptible ? `${attack.label} · [3]` : attack.label;
    nameplate.castFill.style.width = `${progress * 100}%`;
  }
}

function updateTownNpcNameplates() {
  for (const npc of townNpcs) {
    const nameplate = npc.nameplate;
    if (!nameplate) continue;
    const distance = player.root.position.distanceTo(npc.root.position);
    if (state.mode !== 'town' || !npc.root.visible || distance > 15) {
      nameplate.element.classList.add('is-hidden');
      continue;
    }
    projectedAnchor.copy(npc.root.position);
    projectedAnchor.y += npc.height + 0.42;
    projectedAnchor.project(camera);
    const x = (projectedAnchor.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projectedAnchor.y * 0.5 + 0.5) * window.innerHeight;
    const visible = projectedAnchor.z >= -1 && projectedAnchor.z <= 1
      && x > -70 && x < window.innerWidth + 70
      && y > 20 && y < window.innerHeight + 40;
    nameplate.element.classList.toggle('is-hidden', !visible);
    if (!visible) continue;
    nameplate.element.classList.toggle('is-hunter', npc.role === 'Hunter');
    nameplate.element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
  }
  if (townDummy?.nameplate) {
    const nameplate = townDummy.nameplate;
    const distance = player.root.position.distanceTo(townDummy.root.position);
    if (state.mode !== 'town' || !townDummy.root.visible || distance > 16) {
      nameplate.element.classList.add('is-hidden');
      return;
    }
    projectedAnchor.copy(townDummy.root.position);
    projectedAnchor.y += townDummy.height + 0.42;
    projectedAnchor.project(camera);
    const x = (projectedAnchor.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projectedAnchor.y * 0.5 + 0.5) * window.innerHeight;
    const visible = projectedAnchor.z >= -1 && projectedAnchor.z <= 1
      && x > -70 && x < window.innerWidth + 70
      && y > 20 && y < window.innerHeight + 40;
    nameplate.element.classList.toggle('is-hidden', !visible);
    if (visible) {
      nameplate.element.classList.toggle('is-hunter', selectedTarget === townDummy);
      nameplate.element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}

function spawnTelegraph({ position, radius, duration, color, enemy, attack, onResolve }) {
  const slot = telegraphPool?.acquire({ position, radius, color }) ?? null;
  telegraphs.push({ slot, life: duration, duration, enemy, attack, onResolve });
}

function updateTelegraphs(delta) {
  for (let index = telegraphs.length - 1; index >= 0; index -= 1) {
    const telegraph = telegraphs[index];
    const canceled = telegraph.enemy.dead || telegraph.enemy.frozenTimer > 0
      || !isEnemyAccessible(telegraph.enemy)
      || telegraph.enemy.pendingEnemyAttack !== telegraph.attack;
    telegraph.life -= delta;
    if (canceled || telegraph.life <= 0) {
      telegraphPool?.release(telegraph.slot);
      telegraphs.splice(index, 1);
      if (!canceled) telegraph.onResolve();
      if (!isRunActive()) return;
      continue;
    }
    telegraph.attack.castRemaining = telegraph.life;
    const progress = 1 - Math.max(0, telegraph.life / telegraph.duration);
    if (telegraph.slot) telegraphPool.updateSlot(telegraph.slot, progress, state.elapsed);
  }
}

function updateEffects(delta) {
  for (let index = effects.length - 1; index >= 0; index -= 1) {
    const effect = effects[index];
    effect.life -= delta;
    effect.vy -= delta * 2.8;
    effect.mesh.position.x += effect.vx * delta;
    effect.mesh.position.y += effect.vy * delta;
    effect.mesh.position.z += effect.vz * delta;
    effect.mesh.material.opacity = Math.min(1, Math.max(0, effect.life));
    if (effect.life <= 0) {
      // Return the mesh to the pool; geometry and material stay alive.
      effect.mesh.visible = false;
      burstMeshPool.release(effect.mesh);
      effects.splice(index, 1);
    }
  }
}

function playerDamage(baseDamage, action, { targetState = null, empowerDmgPct = 0 } = {}) {
  return computePlayerDamage(baseDamage, {
    buffed: state.playerBuffTimer > 0,
    itemMultiplier: itemDamageMultiplier(action),
    action,
    skillMods,
    targetState,
    empowerDmgPct,
  });
}

function applyEnemyDamage(target, damage, color, message, { silentToast = false, fromBurn = false } = {}) {
  if (!target || target.dead) return;
  const wasBurning = fromBurn || target.burnTimer > 0;
  runTracker.recordPlayerDamageDealt(damage);
  target.hp = Math.max(0, target.hp - damage);
  if (!fromBurn) {
    target.attackLock = 0.28;
    target.play(['hit'], { once: true, force: true });
    hitFlash?.trigger(target);
  }
  spawnBurst(target.root.position, color, fromBurn ? 5 : 10);
  spawnCombatText(target.root.position, `${damage}`, `#${tempColor.set(color).getHexString()}`, target.height + 0.2, 'damage');
  if (!fromBurn) {
    addCameraFeedback(target.profileKey === 'warden' ? 0.16 : 0.08, target.profileKey === 'warden' ? 1.5 : 0.75);
  }
  if (target.hp <= 0) {
    target.dead = true;
    target.burnTimer = 0;
    target.burnDps = 0;
    target.slowTimer = 0;
    target.slowPct = 0;
    target.deathTimer = 0.95;
    target.deathBurstTriggered = false;
    target.play(['death'], { once: true, force: true });
    runTracker.recordEnemyDefeated();
    if (target.profileKey === 'warden') syncRimMood();
    spawnLootDrop(target);
    setToast(`${target.name} falls.`);
    applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'kill' }));
    if (wasBurning) {
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'killBurning' }));
    }
  } else if (!silentToast && message) {
    setToast(message, 1000);
  }
}

function triggerWhirlwindPulse(sig) {
  const sigMod = skillMods.abilities.signature;
  const radius = (sig?.radius ?? 3.6) + (sigMod.radiusFlat ?? 0);
  const empower = consumeEmpowerForAction(state.procState, 'signature');
  slashArcPool?.triggerWhirlwind(player.root.position, player.root.rotation.y, radius, sig?.spellColor ?? '#e59866');
  playSfx('whirlwind');
  addCameraFeedback(0.14, 1.3);
  const hits = nearbyEnemies(player.root.position, radius);
  let hitCount = 0;
  for (const foe of hits) {
    const tState = targetCombatState(foe);
    const dmg = playerDamage(attackDamage('signature', foe.profileKey, sig), 'signature', {
      targetState: tState,
      empowerDmgPct: empower?.dmgPct ?? 0,
    });
    const shattered = tState.frozen && (sigMod.vsFrozenDmgPct ?? 0) > 0;
    applyEnemyDamage(foe, dmg, 0xe59866, `Whirlwind Cleave strikes ${foe.name} for ${dmg}.`, { silentToast: hitCount > 0 });
    hitCount += 1;
    if (shattered) {
      playSfx('shatter');
      spawnCombatText(foe.root.position, 'SHATTER!', '#b6ecff', foe.height + 0.7);
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));
    }
    if (sigMod.doubleStrikePct > 0 && !foe.dead) {
      const secondDmg = Math.max(1, Math.round(dmg * sigMod.doubleStrikePct));
      applyEnemyDamage(foe, secondDmg, 0xf2b578, `Crimson Tempest hits ${foe.name} for ${secondDmg}.`, { silentToast: true });
    }
  }
  if (sigMod.extendWardOnMultiHit > 0 && state.playerBuffTimer > 0 && hitCount >= sigMod.multiHitThreshold) {
    state.playerBuffTimer += sigMod.extendWardOnMultiHit;
    spawnCombatText(player.root.position, `+${sigMod.extendWardOnMultiHit}s WARD`, '#d8b5f0', player.height + 0.45);
  }
  if (sigMod.healPerHit > 0 && hitCount > 0) {
    const healCap = sigMod.healPerHitCap || Infinity;
    healPlayerFlat(Math.min(healCap, hitCount * sigMod.healPerHit), 'Crimson Tempest');
  }
  if (hitCount === 0) setToast('Whirlwind Cleave sweeps the air.', 900);
}

function triggerPyroclasmBlast(sig, target) {
  if (!target || target.dead) return;
  const sigMod = skillMods.abilities.signature;
  const radius = (sig?.radius ?? 3.2) + (sigMod.radiusFlat ?? 0);
  const empower = consumeEmpowerForAction(state.procState, 'signature');
  spellVisualPool?.spawnAoeRing(target.root.position, radius, 0xff7a3d, { isFrost: false });
  spawnBurst(target.root.position, 0xff7a3d, 22);
  playSfx('pyroclasm');
  addCameraFeedback(0.18, 1.6);
  const blastTargets = [target, ...nearbyEnemies(target.root.position, radius, target)];
  blastTargets.forEach((foe, idx) => {
    const tState = targetCombatState(foe);
    const dmg = playerDamage(attackDamage('signature', foe.profileKey, sig), 'signature', {
      targetState: tState,
      empowerDmgPct: empower?.dmgPct ?? 0,
    });
    const shattered = tState.frozen && (sigMod.vsFrozenDmgPct ?? 0) > 0;
    let detonateBonus = 0;
    if (sigMod.detonateBurnPct > 0 && foe.burnTimer > 0 && foe.burnDps > 0) {
      detonateBonus = Math.round(foe.burnTimer * foe.burnDps * sigMod.detonateBurnPct);
      foe.burnTimer = 0;
      spawnCombatText(foe.root.position, `DETONATE +${detonateBonus}`, '#ffd18a', foe.height + 0.72);
    }
    applyEnemyDamage(foe, dmg + detonateBonus, 0xff7a3d, `Pyroclasm blasts ${foe.name} for ${dmg + detonateBonus}.`, { silentToast: idx > 0 });
    if (shattered) {
      playSfx('shatter');
      spawnCombatText(foe.root.position, 'SHATTER!', '#b6ecff', foe.height + 0.72);
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));
    }
    if (!foe.dead) {
      const burnDmg = Math.max(sig?.burnDamage ?? 0, skillMods.abilities.fire.burnDamage ?? 0);
      const burnDur = sig?.burnDuration ?? skillMods.abilities.fire.burnDuration ?? 4;
      if (burnDmg > 0) applyBurn(foe, burnDmg, burnDur);
      if (sigMod.slowDuration > 0 && sigMod.slowPct > 0) {
        foe.slowTimer = Math.max(foe.slowTimer, sigMod.slowDuration);
        foe.slowPct = Math.max(foe.slowPct, sigMod.slowPct);
      }
    }
  });
}

function triggerGlacialNovaPulse(sig, isFree = false) {
  const sigMod = skillMods.abilities.signature;
  const radius = (sig?.radius ?? 4.5) + (sigMod.radiusFlat ?? 0);
  const empower = isFree ? null : consumeEmpowerForAction(state.procState, 'signature');
  spellVisualPool?.spawnAoeRing(player.root.position, radius, 0x7ecdf2, { isFrost: true });
  spawnBurst(player.root.position, 0x99e0ff, 22);
  playSfx('glacial-nova');
  addCameraFeedback(0.14, 1.4);
  const hits = nearbyEnemies(player.root.position, radius);
  let interruptedAny = false;
  hits.forEach((foe, idx) => {
    const tState = targetCombatState(foe);
    const interruptedAttack = isInterruptibleAttack(foe.pendingEnemyAttack) ? foe.pendingEnemyAttack : null;
    const dmg = playerDamage(attackDamage('signature', foe.profileKey, sig), 'signature', {
      targetState: tState,
      empowerDmgPct: empower?.dmgPct ?? 0,
    });
    const shattered = tState.frozen && (sigMod.vsFrozenDmgPct ?? 0) > 0;
    foe.frozenTimer = Math.max(
      foe.frozenTimer,
      effectiveFreezeDuration('signature', foe.profileKey, skillMods, sig),
    );
    foe.pendingEnemyAttack = null;
    applyEnemyDamage(
      foe,
      dmg,
      0x7ecdf2,
      interruptedAttack
        ? `Glacial Nova interrupts ${foe.name}!`
        : `Glacial Nova freezes ${foe.name}.`,
      { silentToast: idx > 0 },
    );
    if (interruptedAttack) {
      interruptedAny = true;
      runTracker.recordInterrupt({
        t: runTracker.getDuration(state.elapsed),
        targetName: foe.name,
        castLabel: interruptedAttack.label,
      });
      spawnCombatText(foe.root.position, 'INTERRUPTED!', '#ffe38a', foe.height + 0.9, 'boss');
    } else if (shattered) {
      playSfx('shatter');
      spawnCombatText(foe.root.position, 'SHATTER!', '#b6ecff', foe.height + 0.72);
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));
    } else {
      spawnCombatText(foe.root.position, 'FROZEN', '#bfe7fa', foe.height + 0.5);
    }
  });
  if (interruptedAny) {
    playSfx('interrupt');
    applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'interrupt' }), { action: 'signature' });
  }
  const microWard = sig?.microWardDuration ?? 2.5;
  if (microWard > 0 && state.playerBuffTimer < microWard) {
    state.playerBuffTimer = microWard;
    activateWardVisual();
  }
  if (hits.length === 0 && !isFree) setToast('Glacial Nova pulses a frost barrier.', 1000);
}

function applyPlayerAction() {
  const action = player.pendingAction;
  const target = player.attackTarget;
  player.pendingAction = null;
  player.attackTarget = null;
  if (action === 'heal' || action === 'buff') {
    if (state.mode === 'dungeon') applySelfAction(action);
    return;
  }
  if (isTargetableDummy(target)) {
    const distance = player.root.position.distanceTo(target.root.position);
    const sig = skillMods.signature;
    const range = actionRangeFor(action);
    if (distance > range) return;
    const empower = consumeEmpowerForAction(state.procState, action);
    const tState = targetCombatState(target);
    const baseDmg = action === 'signature'
      ? attackDamage('signature', 'guard', sig)
      : attackDamage(action, 'guard');
    const damage = playerDamage(baseDmg, action, {
      targetState: tState,
      empowerDmgPct: empower?.dmgPct ?? 0,
    });
    const am = skillMods.abilities[action];
    const shattered = action !== 'freeze' && tState.frozen && (am?.vsFrozenDmgPct ?? 0) > 0;
    let totalDamage = damage;
    if (action === 'signature' && sig?.id === 'whirlwind') {
      const radius = (sig.radius ?? 3.6) + (am.radiusFlat ?? 0);
      slashArcPool?.triggerWhirlwind(player.root.position, player.root.rotation.y, radius, sig.spellColor ?? '#e59866');
      if (am.doubleStrikePct > 0) {
        totalDamage += Math.max(1, Math.round(damage * am.doubleStrikePct));
      }
    } else if (action === 'signature' && sig?.id === 'pyroclasm') {
      const radius = (sig.radius ?? 3.2) + (am.radiusFlat ?? 0);
      spellVisualPool?.spawnAoeRing(target.root.position, radius, 0xff7a3d, { isFrost: false });
      spawnBurst(target.root.position, 0xff7a3d, 20);
      const detonatePct = empower && am.empoweredDetonateBurnPct > 0 ? am.empoweredDetonateBurnPct : am.detonateBurnPct;
      if (detonatePct > 0 && target.burnTimer > 0 && target.burnDps > 0) {
        totalDamage += Math.round(target.burnTimer * target.burnDps * detonatePct);
        target.burnTimer = 0;
      }
    } else if (action === 'signature' && sig?.id === 'glacialNova') {
      const radius = (sig.radius ?? 4.5) + (am.radiusFlat ?? 0);
      spellVisualPool?.spawnAoeRing(player.root.position, radius, 0x7ecdf2, { isFrost: true });
      spawnBurst(player.root.position, 0x99e0ff, 20);
    } else if (action === 'fire' && empower && am.empoweredDetonateBurnPct > 0 && target.burnTimer > 0 && target.burnDps > 0) {
      totalDamage += Math.round(target.burnTimer * target.burnDps * am.empoweredDetonateBurnPct);
      target.burnTimer = 0;
    } else if (action === 'sword') {
      slashArcPool?.trigger(player.root.position, player.root.rotation.y, equippedDefinition()?.color ?? '#f4ddb0');
    }
    practiceMeter.recordHit(state.elapsed, totalDamage, ACTION_NAMES[action]);
    target.recoil = 0.42;
    if (action === 'fire' && ((am.burnDamage > 0 && am.burnDuration > 0) || (empower && am.reigniteBurn))) {
      const burnDmg = am.burnDamage > 0 ? am.burnDamage : (sig?.burnDamage ?? 20);
      const burnDur = am.burnDuration > 0 ? am.burnDuration : (sig?.burnDuration ?? 4);
      applyBurn(target, burnDmg, burnDur);
    } else if (action === 'signature' && sig?.id === 'pyroclasm') {
      const burnDmg = Math.max(sig.burnDamage ?? 0, skillMods.abilities.fire.burnDamage ?? 0);
      applyBurn(target, burnDmg, sig.burnDuration ?? 4);
    } else if (action === 'freeze') {
      target.frozenTimer = effectiveFreezeDuration('freeze', 'guard', skillMods);
    } else if (action === 'signature' && sig?.id === 'glacialNova') {
      target.frozenTimer = effectiveFreezeDuration('signature', 'guard', skillMods, sig);
    }
    const sfxName = action === 'sword'
      ? 'practice'
      : action === 'fire'
        ? 'fire-impact'
        : action === 'freeze'
          ? 'frost-impact'
          : sig?.id === 'pyroclasm'
            ? 'pyroclasm'
            : sig?.id === 'glacialNova'
              ? 'glacial-nova'
              : 'whirlwind';
    playSfx(sfxName);
    spawnCombatText(
      target.root.position,
      shattered ? `${totalDamage}!` : `${totalDamage}`,
      action === 'sword' ? '#f4ddb0' : (SPELL_COLOR_CSS[action] ?? '#f3d093'),
      target.height + 0.35,
      'damage',
    );
    if (shattered) {
      playSfx('shatter');
      spawnCombatText(target.root.position, 'SHATTER!', '#b6ecff', target.height + 0.72);
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));
    }
    if (action !== 'signature') {
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'cast', action }));
    }
    addCameraFeedback(0.045, 0.45);
    updateTargetUi();
    updateHealthUi();
    updateActionUi();
    return;
  }

  const sig = skillMods.signature;
  if (action === 'signature') {
    if (state.mode !== 'dungeon') return;
    if (sig?.id === 'glacialNova') {
      triggerGlacialNovaPulse(sig, false);
    } else if (sig?.id === 'pyroclasm') {
      if (isTargetableEnemy(target) && player.root.position.distanceTo(target.root.position) <= actionRangeFor('signature')) {
        triggerPyroclasmBlast(sig, target);
      }
    } else {
      triggerWhirlwindPulse(sig);
    }
    return;
  }

  if (!isTargetableEnemy(target)) return;
  const distance = player.root.position.distanceTo(target.root.position);
  if (distance > actionRangeFor(action)) return;
  // Melee resolves immediately; spells fly as projectiles that apply
  // their own impact effects on arrival (see updateSpellProjectiles).
  if (action === 'sword') {
    const empower = consumeEmpowerForAction(state.procState, 'sword');
    const am = skillMods.abilities.sword;
    const tState = targetCombatState(target);
    const damage = playerDamage(attackDamage('sword', target.profileKey), 'sword', {
      targetState: tState,
      empowerDmgPct: empower?.dmgPct ?? 0,
    });
    const shattered = tState.frozen && (am.vsFrozenDmgPct ?? 0) > 0;
    slashArcPool?.trigger(player.root.position, player.root.rotation.y, equippedDefinition()?.color ?? '#f4ddb0');
    playSfx('sword');
    applyEnemyDamage(target, damage, 0xe9b36f, `${target.name} takes ${damage} damage.`);
    if (shattered) {
      playSfx('shatter');
      spawnCombatText(target.root.position, 'SHATTER!', '#b6ecff', target.height + 0.72);
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));
    }
    if (am.cleaveCount > 0 && am.cleavePct > 0) {
      const cleaved = nearbyEnemies(target.root.position, am.cleaveRadius || 2.8, target).slice(0, am.cleaveCount);
      for (const extra of cleaved) {
        const cleaveDmg = Math.max(1, Math.round(damage * am.cleavePct));
        applyEnemyDamage(extra, cleaveDmg, 0xe5b170, `Cleave strikes ${extra.name} for ${cleaveDmg}.`, { silentToast: true });
      }
    }
    applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'cast', action: 'sword' }));
  } else {
    const empower = consumeEmpowerForAction(state.procState, action);
    spawnSpellProjectile(action, target, empower);
    applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'cast', action }));
  }
}

function applySelfAction(action) {
  if (action === 'heal') {
    const restored = Math.min(
      effectiveHealAmount(state.playerMaxHp, skillMods),
      state.playerMaxHp - state.playerHp,
    );
    state.playerHp += restored;
    if (restored > 0) {
      runTracker.recordHeal({
        t: runTracker.getDuration(state.elapsed),
        source: 'Heal',
        amount: restored,
        hpAfter: state.playerHp,
        countsForDeed: true,
      });
    }
    updateHealthUi();
    spawnSpellImpact('heal', player.root.position);
    spawnCombatText(player.root.position, `+${restored}`, '#9fe1bb', player.height + 0.2, 'heal');
    setToast(restored > 0 ? `Vitality restored by ${restored}.` : 'Vitality is already full.');
    applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'healCast' }));
  } else if (action === 'buff') {
    const duration = effectiveWardDuration(skillMods);
    state.playerBuffTimer = duration;
    activateWardVisual();
    spawnCombatText(player.root.position, 'WARD', '#d8b5f0', player.height + 0.2);
    setToast(`Arcane buff active: enemy damage is negated for ${duration.toFixed(0)}s.`);
    const buffMod = skillMods.abilities.buff;
    if (buffMod.wardOtherCooldownShave > 0) {
      shaveCooldowns(Object.keys(state.actionCooldowns).filter((k) => k !== 'buff'), buffMod.wardOtherCooldownShave);
    }
    if (buffMod.wardChillRadius > 0 && buffMod.wardChillDuration > 0) {
      spellVisualPool?.spawnAoeRing(player.root.position, buffMod.wardChillRadius, 0x8dcdf3, { isFrost: true });
      for (const foe of nearbyEnemies(player.root.position, buffMod.wardChillRadius)) {
        foe.slowTimer = Math.max(foe.slowTimer, buffMod.wardChillDuration);
        foe.slowPct = Math.max(foe.slowPct, buffMod.wardChillSlowPct || 0.35);
      }
    }
  }
}

function useAction(action, target = selectedTarget) {
  if (!canPlay()) return;
  const inTown = state.mode === 'town';
  const actionDef = ACTIONS[action];
  if (!actionDef) return;
  const runtime = actionRuntimeFor(action);
  if (!runtime) return;
  const selfAction = action === 'heal' || action === 'buff' || (!inTown && runtime.selfAoe);
  if (inTown) {
    if (state.teleporting) return;
    if (action === 'heal' || action === 'buff') {
      setToast('Heal and Ward are available inside the crypt.', 1200);
      return;
    }
    if (!isTargetableDummy(target)) {
      setToast('Click the Archery Target to practice abilities.', 1200);
      return;
    }
  } else if (!selfAction && !isTargetableEnemy(target)) {
    if (target && target !== player) clearSelectedTarget({ silent: true });
    setToast('Select a living enemy target first.', 1100);
    return;
  }
  const remaining = state.actionCooldowns[action] ?? 0;
  if (remaining > 0) {
    setToast(`${ACTION_NAMES[action]} is ready in ${remaining.toFixed(1)}s.`, 1000);
    return;
  }
  if (player.attackLock > 0 || player.attackCooldown > 0) {
    setToast('The cryptwalker is still recovering.', 1000);
    return;
  }
  if (!inTown && action === 'heal' && state.playerHp >= state.playerMaxHp) {
    setToast('Vitality is already full.', 1000);
    return;
  }
  const range = actionRangeFor(action);
  if (!selfAction) {
    if (player.root.position.distanceTo(target.root.position) > range) {
      setToast(`${target.name} is out of range.`, 1100);
      return;
    }
    if (!inTown) state.combatStarted = true;
    state.weaponReadyTimer = 4.5;
    player.setWeaponSheathed(false);
    player.attackTarget = target;
    player.face(target.root.position);
    player.play(runtime.clips ?? [runtime.castClip], { once: true, force: true });
  } else {
    if (runtime.selfAoe) {
      state.combatStarted = true;
      state.weaponReadyTimer = 4.5;
      player.setWeaponSheathed(false);
    }
    player.attackTarget = null;
    player.play(runtime.clips ?? [runtime.castClip], { once: true, force: true });
  }
  clearClickMove();
  player.attackLock = runtime.attackLock;
  player.attackCooldown = runtime.attackCooldown;
  player.attackTimer = runtime.attackTimer;
  player.currentCastDuration = runtime.attackTimer;
  player.pendingAction = action;
  if (runtime.spell) {
    if (inTown) {
      playSfx(action === 'signature' ? 'cast-fire' : `cast-${action}`);
      spawnCombatText(player.root.position, spellCastLabel(action), SPELL_COLOR_CSS[action] ?? '#f3d093', player.height + 0.18);
    } else {
      spawnSpellCharge(action, runtime.attackTimer);
    }
  }
  state.actionCooldowns[action] = actionCooldownFor(action);
  if (!inTown) state.started = true;
}

function attemptAttack() {
  if (!canPlay()) return;
  if (state.mode === 'town') {
    if (isTargetableDummy(selectedTarget)) useAction('sword', selectedTarget);
    return;
  }
  const target = isTargetableEnemy(selectedTarget) ? selectedTarget : null;
  if (!target) {
    state.started = true;
    setToast('Select an enemy target first.');
    return;
  }
  useAction('sword', target);
}

function damagePlayer(amount, sourceName, { attackLabel = 'Strike', isBossTelegraph = false, attacker = null } = {}) {
  if (state.finished || state.failed) return;
  const scaledAmount = effectiveIncomingDamage(amount, {
    difficulty: state.difficulty,
    difficulties: WORLD_DATA.difficulties,
    skillMods,
  });
  if (state.playerBuffTimer > 0) {
    runTracker.recordPlayerHit({
      t: runTracker.getDuration(state.elapsed),
      source: sourceName,
      attack: attackLabel,
      amount: scaledAmount,
      hpAfter: state.playerHp,
      absorbed: true,
      isBossTelegraph,
    });
    setToast(`${sourceName}'s hit is absorbed.`, 900);
    spawnCombatText(player.root.position, 'ABSORBED', '#d8b5f0', player.height + 0.15);
    applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'wardAbsorb' }), { attacker });
    return;
  }
  if (state.playerHp - scaledAmount <= 0) {
    const outcomes = evaluateProcEvent(skillMods, state.procState, { type: 'lethalHit' });
    const cheat = outcomes.find((out) => out.kind === 'cheatDeath');
    if (cheat) {
      state.playerHp = 1;
      state.playerBuffTimer = Math.max(state.playerBuffTimer, cheat.wardDuration ?? 4);
      activateWardVisual();
      playSfx('cheat-death');
      spawnCombatText(player.root.position, 'UNDYING BASTION!', '#9fe8ff', player.height + 0.8, 'boss');
      setToast('Undying Bastion defies death with a Glacial Nova!', 2400);
      if (cheat.freeGlacialNova) {
        triggerGlacialNovaPulse(CLASS_SKILL_TREE?.oaths?.rimeguard?.signature ?? skillMods.signature, true);
      }
      updateHealthUi();
      return;
    }
  }
  state.playerHp = Math.max(0, state.playerHp - scaledAmount);
  runTracker.recordPlayerHit({
    t: runTracker.getDuration(state.elapsed),
    source: sourceName,
    attack: attackLabel,
    amount: scaledAmount,
    hpAfter: state.playerHp,
    absorbed: false,
    isBossTelegraph,
  });
  state.weaponReadyTimer = 4.5;
  player.setWeaponSheathed(false);
  player.play(['hit'], { once: true, force: true });
  hitFlash?.trigger(player, 0.14);
  player.attackLock = Math.max(player.attackLock, 0.32);
  updateHealthUi();
  spawnCombatText(player.root.position, `-${scaledAmount}`, '#f19b87', player.height + 0.2, 'player-hit');
  playSfx('hurt');
  addCameraFeedback(0.22, 1.8);
  setToast(`${sourceName} hits for ${scaledAmount}.`, 1050);
  if (state.playerHp <= 0) {
    finishRun(false);
    return;
  }
  const echo = checkRenewalEcho(state.procState, state.playerHp, state.playerMaxHp);
  if (echo) {
    playSfx('heal-impact');
    healPlayerFlat(echo.healFlat, echo.name, { text: `ECHO +${echo.healFlat}` });
  }
}

function updatePlayer(delta) {
  if (diagnostics?.autoWalk(delta)) return;
  if (player.dead) return;
  state.footstepTimer = Math.max(0, state.footstepTimer - delta);
  if (player.attackTimer > 0) {
    player.attackTimer -= delta;
    if (player.attackTimer <= 0) applyPlayerAction();
  }
  const movingCastAllowed = player.pendingAction === 'fire' && skillMods.abilities.fire.castWhileMoving;
  if (player.attackLock <= 0 || movingCastAllowed) {
    const forwardInput = (keys.has('w') || keys.has('arrowup') ? 1 : 0)
      - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    const strafeInput = (keys.has('d') || keys.has('arrowright') ? 1 : 0)
      - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    movementDirection.set(0, 0, 0);
    const speed = effectiveMoveSpeed(player.speed, {
      buffed: state.playerBuffTimer > 0,
      skillMods,
      procSpeedPct: state.procState.speedBuff?.speedPct ?? 0,
    });
    if (forwardInput !== 0 || strafeInput !== 0) {
      clearClickMove();
      camera.getWorldDirection(cameraForward);
      cameraForward.y = 0;
      if (cameraForward.lengthSq() < 0.001) cameraForward.set(0, 0, -1);
      else cameraForward.normalize();
      cameraRight.crossVectors(cameraForward, worldUp).normalize();
      const cameraRelative = cameraRelativeDirection(cameraForward, cameraRight, forwardInput, strafeInput);
      movementDirection.set(cameraRelative.x, 0, cameraRelative.z);
      moveActorWithinMap(player, movementDirection.x * speed * delta, movementDirection.z * speed * delta, DUNGEON_ACTOR_PADDING);
      if (player.attackLock <= 0) {
        player.faceDirection(movementDirection);
        player.play(['running', 'walking']);
      }
      if (state.footstepTimer <= 0) {
        playSfx('step');
        state.footstepTimer = 0.34;
      }
    } else if (clickMoveActive && player.attackLock <= 0) {
      tempVector.set(
        clickMoveTarget.x - player.root.position.x,
        0,
        clickMoveTarget.z - player.root.position.z,
      );
      const remaining = tempVector.length();
      if (remaining <= 0.28) {
        clearClickMove();
        player.play(['idle']);
      } else {
        tempVector.multiplyScalar(1 / remaining);
        const step = Math.min(remaining, speed * delta);
        const prevX = player.root.position.x;
        const prevZ = player.root.position.z;
        moveActorWithinMap(player, tempVector.x * step, tempVector.z * step, DUNGEON_ACTOR_PADDING);
        const moved = Math.hypot(player.root.position.x - prevX, player.root.position.z - prevZ);
        if (moved < 0.001 && step > 0.005) {
          clearClickMove();
          player.play(['idle']);
        } else {
          player.faceDirection(tempVector);
          player.play(['running', 'walking']);
          if (state.footstepTimer <= 0) {
            playSfx('step');
            state.footstepTimer = 0.34;
          }
          clickMovePulse += delta;
          const marker = state.mode === 'town' ? clickMoveMarkerTown : clickMoveMarkerDungeon;
          if (marker?.visible) {
            marker.scale.setScalar(0.36 + Math.sin(clickMovePulse * 7) * 0.05);
          }
        }
      }
    } else if (player.attackLock <= 0) {
      player.play(['idle']);
    }
  }
  diagnostics?.sampleMovement();
}

function updateWeaponState(delta) {
  state.weaponReadyTimer = Math.max(0, state.weaponReadyTimer - delta);
  const nearbyThreat = enemies.some((enemy) => (
    !enemy.dead
    && enemy.awake
    && !enemy.evading
    && player.root.position.distanceToSquared(enemy.root.position) < 8 ** 2
  ));
  player.setWeaponSheathed(state.weaponReadyTimer <= 0 && !nearbyThreat && player.attackLock <= 0);
  if (state.weaponUiSheathed === player.weaponSheathed) return;
  state.weaponUiSheathed = player.weaponSheathed;
  equippedItem.dataset.weaponState = player.weaponSheathed ? 'sheathed' : 'drawn';
  equippedItem.setAttribute('aria-label', `Weapon ${player.weaponSheathed ? 'sheathed' : 'drawn'}`);
}

function moveEnemy(enemy, direction, speed, delta) {
  if (direction.lengthSq() <= 0.001) return;
  direction.normalize();
  const slowMult = enemy.slowTimer > 0 ? Math.max(0.25, 1 - (enemy.slowPct || 0.35)) : 1;
  const effectiveSpeed = speed * slowMult;
  moveActorWithinMap(enemy, direction.x * effectiveSpeed * delta, direction.z * effectiveSpeed * delta, DUNGEON_ACTOR_PADDING);
  enemy.faceDirection(direction);
  enemy.play(['running', 'walking']);
}

function startEnemyEvade(enemy) {
  enemy.evading = true;
  enemy.awake = false;
  enemy.pendingEnemyAttack = null;
  enemy.attackLock = 0;
  spawnCombatText(enemy.root.position, 'RESET', '#c7bdce', enemy.height + 0.2);
}

function updateEnemyEvade(enemy, delta) {
  tempVector.subVectors(enemy.spawnPosition, enemy.root.position).setY(0);
  if (tempVector.length() <= 0.32) {
    enemy.root.position.copy(enemy.spawnPosition);
    enemy.hp = enemy.maxHp;
    enemy.evading = false;
    enemy.attackCooldown = 1;
    enemy.play(['idle_combat', 'idle'], { force: true });
    return;
  }
  moveEnemy(enemy, tempVector, enemy.speed * 1.25, delta);
}

function startMeleeAttack(enemy, profile) {
  enemy.pendingEnemyAttack = {
    kind: 'melee',
    timer: profile.windup,
    duration: profile.windup,
    range: profile.attackRange,
    damage: profile.damage,
    label: profile.kind === 'warden' ? 'HEAVY STRIKE' : 'STRIKE',
  };
  enemy.attackCooldown = profile.attackCooldown;
  enemy.attackLock = profile.windup + 0.38;
  enemy.face(player.root.position);
  enemy.play(['1h_melee_attack', 'melee_attack', 'attack'], { once: true, force: true });
}

function startGroundAttack(enemy, profile, { wardenSlam = false, phaseTwo = false } = {}) {
  const soulCollapse = wardenSlam && phaseTwo;
  const position = soulCollapse
    ? player.root.position.clone()
    : wardenSlam
      ? enemy.root.position.clone()
      : player.root.position.clone();
  const radius = soulCollapse ? 2.35 : wardenSlam ? 3.9 : profile.radius;
  const damage = soulCollapse ? 12 : wardenSlam ? 10 : profile.damage;
  const label = soulCollapse
    ? 'SOUL COLLAPSE'
    : wardenSlam
      ? 'WARDEN SLAM'
      : profile.kind === 'support'
        ? 'GRAVE BOLT'
        : 'DEATH PULSE';
  const castDuration = soulCollapse
    ? WARDEN_GROUND_CASTS.soulCollapse.duration
    : wardenSlam
      ? WARDEN_GROUND_CASTS.slam.duration
      : profile.windup;
  const attack = { kind: 'ground', label, position, radius, damage, castDuration, castRemaining: castDuration };
  enemy.pendingEnemyAttack = attack;
  enemy.attackLock = castDuration + 0.3;
  enemy.attackCooldown = profile.attackCooldown;
  enemy.face(player.root.position);
  enemy.play(['1h_melee_attack', 'melee_attack', 'attack'], { once: true, force: true });
  spawnTelegraph({
    position,
    radius,
    duration: castDuration,
    color: soulCollapse ? 0x9a5ec1 : wardenSlam ? 0xc44743 : profile.kind === 'support' ? 0x9a69cf : 0xd57a62,
    enemy,
    attack,
    onResolve: () => {
      enemy.pendingEnemyAttack = null;
      if (player.root.position.distanceTo(position) <= radius) {
        damagePlayer(damage, enemy.name, { attackLabel: label, isBossTelegraph: wardenSlam, attacker: enemy });
      } else {
        runTracker.recordDodge({
          t: runTracker.getDuration(state.elapsed),
          source: enemy.name,
          attack: label,
        });
        spawnCombatText(player.root.position, 'DODGED', '#a9d8ef', player.height + 0.2);
      }
      if (!isRunActive()) return;
      spawnBurst(position, soulCollapse ? 0xb978da : wardenSlam ? 0xe06252 : 0xb07bd3, soulCollapse ? 22 : wardenSlam ? 28 : 16);
      if (soulCollapse) playSfx('warden-collapse');
    },
  });
}

function healWeakestAlly(enemy, profile) {
  let target = null;
  for (const ally of enemies) {
    if (ally.dead || ally === enemy || !isEnemyAccessible(ally)) continue;
    if (ally.root.position.distanceTo(enemy.root.position) > 7.5) continue;
    if (ally.hp >= ally.maxHp) continue;
    if (!target || ally.hp / ally.maxHp < target.hp / target.maxHp) target = ally;
  }
  if (!target) return false;
  const restored = Math.min(profile.heal, target.maxHp - target.hp);
  target.hp += restored;
  enemy.attackCooldown = profile.attackCooldown;
  enemy.attackLock = 0.75;
  enemy.face(target.root.position);
  enemy.play(['1h_melee_attack', 'melee_attack', 'attack'], { once: true, force: true });
  spawnBurst(target.root.position, 0x9ad3ac, 14);
  spawnCombatText(target.root.position, `+${restored}`, '#9fe1bb', target.height + 0.2, 'heal');
  setToast(`${enemy.name} restores ${target.name}.`, 1000);
  return true;
}

function startWardenPhaseTwo(enemy) {
  if (enemy.bossPhase >= 2 || enemy.dead) return;
  enemy.bossPhase = 2;
  enemy.speed *= 1.18;
  enemy.specialCooldown = 1.5;
  enemy.attackCooldown = Math.min(enemy.attackCooldown, 0.65);

  const phaseVisual = new THREE.Group();
  phaseVisual.name = 'warden-phase-two-mark';
  phaseVisual.position.y = 0.05;
  phaseVisual.add(createSpellRing(0xde7290, 1.28));
  const innerRing = createSpellRing(0x9a5ec1, 0.86);
  phaseVisual.add(innerRing);
  enemy.root.add(phaseVisual);

  scene.background.set('#110a15');
  scene.fog.color.set('#140a18');
  if (moonLight) {
    moonLight.color.set(0xe5a1bb);
    moonLight.intensity = 1.75;
  }
  syncRimMood();
  spawnBurst(enemy.root.position, 0xc45f83, 30);
  spawnCombatText(enemy.root.position, 'PHASE II', '#ef9ab2', enemy.height + 0.6, 'boss');
  addCameraFeedback(0.25, 1.8);
  playSfx('warden-phase');
  setToast('The Crypt Warden tears open the dark. Keep moving.', 2800);
}

function spawnWardenAdds(livingThrallIds) {
  if (state.wardenSummoned) return;
  state.wardenSummoned = true;
  const restoring = livingThrallIds !== undefined;
  const { enemyHpMult } = difficultyMultipliers(state.difficulty, WORLD_DATA.difficulties);
  const thrallHp = Math.max(1, Math.round(200 * enemyHpMult));
  for (const { id, x, z } of WARDEN_THRALL_SPAWNS) {
    if (restoring && !livingThrallIds.includes(id)) continue;
    const add = spawnActor({
      assetKey: 'skeletonWarrior',
      type: 'enemy',
      name: 'Warden Thrall',
      x,
      z,
      height: 1.75,
      maxHp: thrallHp,
      speed: 1.2,
      profileKey: 'rusher',
      roomId: 'wardenKeep',
    });
    add.baseMaxHp = 200;
    add.wardenThrallId = id;
    add.awake = !restoring;
    enemies.push(add);
    if (!restoring) spawnBurst(add.root.position, 0x9a73bd, 18);
  }
  if (!restoring) setToast('The Crypt Warden calls two thralls from the dust!', 2600);
}

function updatePendingMelee(enemy, delta) {
  const attack = enemy.pendingEnemyAttack;
  if (!attack || attack.kind !== 'melee') return false;
  attack.timer -= delta;
  if (attack.timer <= 0) {
    enemy.pendingEnemyAttack = null;
    if (player.root.position.distanceTo(enemy.root.position) <= attack.range) {
      damagePlayer(attack.damage, enemy.name, { attackLabel: attack.label || 'Strike', isBossTelegraph: false, attacker: enemy });
    } else {
      spawnCombatText(player.root.position, 'MISSED', '#a9d8ef', player.height + 0.2);
    }
  }
  return true;
}

function updateEnemy(enemy, delta) {
  if (enemy.dead) {
    enemy.deathTimer -= delta;
    if (enemy.deathTimer <= 0.4) {
      if (!enemy.deathBurstTriggered) {
        enemy.deathBurstTriggered = true;
        spawnBurst(enemy.root.position, 0x9ea3b8, 12);
      }
      const sink = THREE.MathUtils.clamp((0.4 - Math.max(0, enemy.deathTimer)) / 0.4, 0, 1);
      enemy.root.position.y = -1.15 * sink * sink;
    }
    if (enemy.deathTimer <= 0) {
      enemy.root.visible = false;
      enemy.root.position.y = 0;
    }
    return;
  }
  if (!state.started || !state.combatStarted || !isEnemyAccessible(enemy)) {
    enemy.face(player.root.position);
    enemy.play(['idle_combat', 'idle']);
    return;
  }
  if (enemy.evading) {
    updateEnemyEvade(enemy, delta);
    return;
  }

  const profile = ENEMY_PROFILES[enemy.profileKey] ?? ENEMY_PROFILES.guard;
  const distance = player.root.position.distanceTo(enemy.root.position);
  if (!enemy.awake && distance > (profile.attackRange + 3.2)) {
    enemy.play(['idle_combat', 'idle']);
    return;
  }
  enemy.awake = true;

  if (enemy.root.position.distanceTo(enemy.spawnPosition) > profile.leash) {
    startEnemyEvade(enemy);
    return;
  }
  if (enemy.frozenTimer > 0) {
    enemy.pendingEnemyAttack = null;
    enemy.face(player.root.position);
    enemy.play(['idle_combat', 'idle']);
    return;
  }
  if (updatePendingMelee(enemy, delta)) return;
  if (enemy.pendingEnemyAttack?.kind === 'ground') return;

  if (enemy.profileKey === 'warden') {
    if (enemy.hp <= enemy.maxHp * 0.55) spawnWardenAdds();
    if (enemy.hp <= enemy.maxHp * 0.5) startWardenPhaseTwo(enemy);
    const phaseTwo = enemy.bossPhase >= 2;
    const specialRange = phaseTwo
      ? WARDEN_GROUND_CASTS.soulCollapse.range
      : WARDEN_GROUND_CASTS.slam.range;
    if (enemy.specialCooldown <= 0 && distance <= specialRange) {
      enemy.specialCooldown = phaseTwo ? 5.2 : profile.slamCooldown;
      startGroundAttack(enemy, profile, { wardenSlam: true, phaseTwo });
      return;
    }
  }
  if (enemy.profileKey === 'support' && enemy.attackCooldown <= 0 && healWeakestAlly(enemy, profile)) return;

  if (enemy.attackLock > 0) {
    enemy.face(player.root.position);
    return;
  }

  if (profile.kind === 'pulse' || profile.kind === 'support') {
    if (distance > profile.desiredRange) {
      tempVector.subVectors(player.root.position, enemy.root.position).setY(0);
      moveEnemy(enemy, tempVector, enemy.speed, delta);
    } else if (distance < profile.desiredRange - 1.4) {
      tempVector.subVectors(enemy.root.position, player.root.position).setY(0);
      moveEnemy(enemy, tempVector, enemy.speed * 0.75, delta);
    } else {
      enemy.face(player.root.position);
      enemy.play(['idle_combat', 'idle']);
    }
    if (enemy.attackCooldown <= 0 && distance <= profile.attackRange) startGroundAttack(enemy, profile);
    return;
  }

  if (distance > profile.desiredRange) {
    tempVector.subVectors(player.root.position, enemy.root.position).setY(0);
    moveEnemy(enemy, tempVector, enemy.speed * (profile.chaseMult ?? 1), delta);
  } else {
    enemy.face(player.root.position);
    enemy.play(['idle_combat', 'idle']);
    if (enemy.attackCooldown <= 0 && distance <= profile.attackRange) startMeleeAttack(enemy, profile);
  }
}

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
  const nextFov = THREE.MathUtils.damp(camera.fov, 43 - state.cameraFovKick, 10, delta);
  if (Math.abs(nextFov - camera.fov) > 0.001) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }
  if (moonLight && state.mode === 'dungeon') {
    moonLight.position.set(player.root.position.x - 5, 12, player.root.position.z + 7);
    moonLight.target.position.set(player.root.position.x, 0, player.root.position.z);
  }
}

function openChest(chest) {
  if (!chest || chest.opened) return;
  const blockReason = chestBlockReason(chest);
  if (blockReason) {
    setToast(blockReason, 2200);
    return;
  }
  showChestOpened(chest);
  applyChestRewards(state, chest, Object.keys(state.actionCooldowns), skillMods);
  if (chest.kind === 'seal') {
    spawnCombatText(chest.position, `${chest.branch.toUpperCase()} SEAL`, '#f2cf7c', 1.8);
    setToast(`The ${chest.branch}ern branch seal is yours.`, 2400);
  } else if (chest.kind === 'archive') {
    spawnCombatText(chest.position, 'ARCHIVE KEY', '#c9b2f0', 1.8);
    setToast('The Archive key hums toward the Warden\'s Keep.', 2400);
  } else if (chest.kind === 'final') {
    spawnCombatText(chest.position, 'WARDEN’S SPOILS', '#f2cf7c', 1.8);
    setToast('The Warden’s spoils are yours. Return to the entrance.', 2400);
  } else {
    spawnCombatText(chest.position, 'RENEWED', '#9fe1bb', 1.8);
    setToast(`${chest.name} restores vitality and hastens your abilities.`);
  }
  updateHealthUi();
  updateProgression();
  updateQuestUi();
  saveCheckpoint();
}

function showChestOpened(chest) {
  chest.opened = true;
  chest.root.visible = false;
  chest.rewardRoot = createStatic('chestGold', {
    x: chest.position.x,
    z: chest.position.z,
    width: 1.35,
    height: 1.05,
    parent: zoneRenderGroups.get(chest.roomId),
    colliderWidth: 1.25,
    colliderDepth: 0.9,
  });
}

function interact() {
  if (!canPlay()) return;
  if (state.mode === 'town') {
    const nearbyNpc = nearestTownNpc(INTERACT_RADII.npc);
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
  if (candidate.kind === 'loot') collectLootDrop(candidate.item);
  else if (candidate.kind === 'chest') openChest(candidate.item);
  else openGate(candidate.item);

  const resolved = {
    loot: () => (candidate.item.collected ? { kind: 'loot', id: candidate.item.itemId } : null),
    chest: () => (candidate.item.opened ? { kind: 'chest', id: candidate.item.id } : null),
    gate: () => (candidate.item.open ? { kind: 'gate', id: candidate.item.corridorId } : null),
  }[candidate.kind]();
  if (resolved) {
    state.interactionCount += 1;
    state.lastInteraction = resolved;
  }
}

function finishRun(success) {
  if (state.finished || state.failed) return;
  if (state.skillTreeOpen) setSkillTreeOpen(false);
  state.finished = success;
  state.failed = !success;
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
      skillAllocation: cloneAllocation(state.skillAllocation),
      runStats: runTracker.snapshot(state.elapsed),
    });
  }
  clearInputState();
  controls.enabled = false;
  state.playerBuffTimer = 0;
  state.procState = createProcState();
  player.pendingAction = null;
  player.attackTarget = null;
  player.attackTimer = 0;
  for (const enemy of enemies) {
    enemy.pendingEnemyAttack = null;
    enemy.nameplate?.element.classList.add('is-hidden');
  }
  for (const projectile of spellProjectiles.splice(0)) projectilePool?.release(projectile.slot);
  for (const telegraph of telegraphs.splice(0)) telegraphPool?.release(telegraph.slot);
  clearWardVisual();
  spellVisualPool?.clear();
  frostCages?.clear();
  projectilePool?.clear();
  telegraphPool?.clear();
  slashArcPool?.clear();
  hitFlash?.clear();
  for (const effect of effects.splice(0)) {
    effect.mesh.visible = false;
    burstMeshPool.release(effect.mesh);
  }
  combatTextPool.clear();
  castBar.classList.add('is-hidden');
  const stats = runTracker.getStats(state.elapsed);
  renderRunSummary(stats);
  if (success) {
    endEyebrow.textContent = state.difficulty === 'heroic' ? 'HEROIC CRYPT CLEARED' : 'CRYPT CLEARED';
    endTitle.textContent = 'The path is clear.';
    endCopy.textContent = `Cleared as ${skillMods.oathDef?.name ?? 'Vanguard'} on ${difficultyMultipliers(state.difficulty, WORLD_DATA.difficulties).name}.`;
    restartButton.textContent = 'Run it again';
    const earnedIds = runTracker.evaluateVictoryDeeds(state.elapsed, { difficulty: state.difficulty });
    const { record, newlyUnlocked } = recordDeedProgress(saveStorage, {
      earnedIds,
      cleared: true,
      clearSeconds: stats.complete ? stats.durationSeconds : null,
      oathId: state.skillAllocation.oath,
    });
    sessionDeedRecord = record;
    const displayEarned = [...new Set([...earnedIds, ...newlyUnlocked])];
    renderEarnedDeedChips(displayEarned, newlyUnlocked);
    renderDeathRecap([]);
    renderDeedsPanel();
  } else {
    endEyebrow.textContent = 'THE CRYPT WINS';
    endTitle.textContent = 'The lanterns go dark.';
    endCopy.textContent = checkpoint
      ? 'Retry from the last chamber you entered with full vitality, or start a new delve.'
      : 'Try again and keep the dead at sword’s reach.';
    restartButton.textContent = checkpoint ? 'Retry from checkpoint' : 'Try again';
    renderEarnedDeedChips([], []);
    renderDeathRecap(runTracker.getDeathRecap());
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
  clearCheckpoint(saveStorage);
  // Stop the pagehide save from writing this run back during the reload.
  saveStorage = null;
  window.location.reload();
}

function setPaused(paused) {
  if (paused === state.paused || !runInProgress()) return;
  if (paused && state.skillTreeOpen) setSkillTreeOpen(false);
  state.paused = paused;
  clearInputState();
  controls.enabled = !paused && !state.skillTreeOpen && !renderingPaused;
  pauseScreen.classList.toggle('is-hidden', !paused);
  if (paused) {
    castBar.classList.add('is-hidden');
    setPauseTab('settings');
    applySettingsEffects();
    renderDeedsPanel();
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

async function loadAssets() {
  const entries = Object.entries(ASSETS);
  let loadedCount = 0;
  let failed = false;
  setLoading(0.08, 'Calling the cryptwalker');
  await Promise.all(entries.map(async ([key, url]) => {
    try {
      assets.set(key, await loader.loadAsync(url));
    } catch (error) {
      failed = true;
      throw error;
    }
    loadedCount += 1;
    // After one model fails, start() shows the error; later loads keep it.
    if (!failed) setLoading(0.08 + (loadedCount / entries.length) * 0.82, `Raising the crypt (${loadedCount}/${entries.length})`);
  }));
  setLoading(0.96, 'Lighting the last room');
}

function onKeyDown(event) {
  const pressed = event.key.toLowerCase();
  const target = event.target;
  const typingInField = target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable]'));
  // Leave browser and OS shortcuts such as Cmd+P and Cmd+M alone.
  const shortcut = state.loaded && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
  if (shortcut && pressed === 'escape' && state.skillTreeOpen) {
    skillTreeUi?.closeSubPanelOrModal();
    event.preventDefault();
    return;
  }
  if (shortcut && !typingInField && pressed === 'k') {
    initAudio();
    setSkillTreeOpen(!state.skillTreeOpen);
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
  if (!canPlay()) return;
  if (target instanceof Element) {
    if (typingInField) return;
    if (event.code === 'Space' && target.closest('button, a[href], [role="button"]')) return;
  }
  initAudio();
  const action = ACTION_BY_KEY.get(event.code);
  if (action && (state.mode === 'dungeon' || isTargetableDummy(selectedTarget))) {
    if (!event.repeat) useAction(action);
    event.preventDefault();
    return;
  }
  const key = event.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    state.started = true;
    state.combatStarted = true;
    keys.add(key);
    event.preventDefault();
  }
  if (key === 'e' && !event.repeat) interact();
  if (state.mode !== 'dungeon' && !isTargetableDummy(selectedTarget)) return;
  if (key === 'escape' && !event.repeat) clearSelectedTarget();
  if (event.code === 'Space') {
    if (!event.repeat) attemptAttack();
    event.preventDefault();
  }
}

function onKeyUp(event) {
  keys.delete(event.key.toLowerCase());
}

function clearInputState() {
  keys.clear();
  pointerPress = null;
  clearClickMove();
  delete canvas.dataset.hover;
}

function issueClickMove(clientX, clientY) {
  if (!canPlay() || !player || player.dead || state.teleporting) return;
  pointerNdc.set(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1,
  );
  raycaster.setFromCamera(pointerNdc, camera);
  if (!raycaster.ray.intersectPlane(groundPlane, groundClickHit)) return;
  const bounds = navigation.modeBounds();
  const targetX = THREE.MathUtils.clamp(groundClickHit.x, bounds.minX + 0.6, bounds.maxX - 0.6);
  const targetZ = THREE.MathUtils.clamp(groundClickHit.z, bounds.minZ + 0.6, bounds.maxZ - 0.6);
  if (!isWalkable(targetX, targetZ, DUNGEON_ACTOR_PADDING)) return;
  clickMoveTarget.set(targetX, 0, targetZ);
  clickMoveActive = true;
  clickMovePulse = 0;
  if (state.mode === 'dungeon') {
    state.started = true;
    state.combatStarted = true;
  }
  const marker = state.mode === 'town' ? clickMoveMarkerTown : clickMoveMarkerDungeon;
  const other = state.mode === 'town' ? clickMoveMarkerDungeon : clickMoveMarkerTown;
  if (other) other.visible = false;
  if (marker) {
    marker.position.set(targetX, 0.06, targetZ);
    marker.scale.setScalar(0.38);
    marker.visible = true;
  }
}

function updateHoverCursor(clientX, clientY) {
  if (!canPlay() || !player || pointerPress) {
    delete canvas.dataset.hover;
    return;
  }
  pointerNdc.set(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1,
  );
  raycaster.setFromCamera(pointerNdc, camera);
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
  hoverRootsScratch.length = 0;
  for (const chest of state.chests) {
    if (!chest.opened && visibleZoneIds.has(chest.roomId)) hoverRootsScratch.push(chest.root);
  }
  for (const drop of lootDrops) {
    if (!drop.collected && visibleZoneIds.has(drop.zoneId)) hoverRootsScratch.push(drop.root);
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

function updateTownActors(delta) {
  for (const npc of townNpcs) {
    npc.update(delta);
    if (!updateTownNpcPatrol(npc, delta)) {
      npc.face(player.root.position);
      npc.play(['idle', 'idle_combat']);
    }
  }
}

function animate() {
  requestAnimationFrame(animate);
  const rawDelta = clock.getDelta();
  if (renderingPaused) return;
  const frameMs = frameCadence.advance(rawDelta * 1000, settings.fpsCap);
  if (frameMs === null) return;
  const frameDelta = frameMs / 1000;
  updateAdaptiveQuality(frameDelta);
  const delta = Math.min(frameDelta, 0.05);
  if (isRunActive()) {
    state.elapsed += delta;
    state.playerBuffTimer = Math.max(0, state.playerBuffTimer - delta);
    for (const action of Object.keys(state.actionCooldowns)) {
      state.actionCooldowns[action] = Math.max(0, state.actionCooldowns[action] - delta);
    }
    tickProcState(state.procState, delta);
    player.update(delta);
    updatePlayer(delta);
    updateWeaponState(delta);
    if (state.mode === 'dungeon') {
      updateProgression();
      if (isRunVictory({
        objectivesComplete: runObjectivesComplete(),
        distanceToExit: player.root.position.distanceTo(state.exitPosition),
      })) {
        finishRun(true);
      }
      for (const enemy of enemies) {
        if (!isRunActive()) break;
        if (enemy.dead && !enemy.root.visible) continue;
        const distanceSq = player.root.position.distanceToSquared(enemy.root.position);
        const roomVisible = visibleZoneIds.has(enemy.roomId);
        const shouldRender = roomVisible && distanceSq <= ENEMY_RENDER_DISTANCE_SQ;
        if (!enemy.dead && enemy.root.visible !== shouldRender) {
          enemy.root.visible = shouldRender;
        }
        const animationInterval = !roomVisible
          ? null
          : distanceSq > FULL_ANIMATION_DISTANCE_SQ ? DISTANT_ANIMATION_INTERVAL : 0;
        enemy.update(delta, animationInterval);
        if (!roomVisible) continue;
        if (!enemy.awake && !enemy.evading && distanceSq > ENEMY_SIMULATION_DISTANCE_SQ) continue;
        updateEnemy(enemy, delta);
      }
      if (isRunActive()) {
        updateEnemyBurns(delta);
        updateEffects(delta);
        projectilePool?.updateTime(state.elapsed);
        updateSpellProjectiles(delta);
        updateSpellVisuals(delta);
        slashArcPool?.update(delta);
        hitFlash?.update(delta);
        player.weaponSparks?.update(state.elapsed);
        frostCages?.update(delta, state.elapsed, enemies, (position) => {
          spawnBurst(position, 0xbfefff, 14);
        });
        updateWardVisual(delta);
        updateLootDrops(delta);
        updateAutoLoot();
        updateTelegraphs(delta);
        if (isRunActive()) updateCombatTexts(delta);
      }
    } else {
      updateTownActors(delta);
      updateTownDummy(delta);
      updateCombatTexts(delta);
    }
  }
  if (isRunActive()) {
    updateBlobShadows();
    updateCamera(delta);
    if (state.mode === 'dungeon') {
      const wardenPhaseTwo = isWardenPhaseTwo();
      updateDungeonLightFlicker(state.elapsed);
      torchFx?.update(state.elapsed, visibleZoneIds, camera.quaternion);
      gateFx?.update(delta, state.elapsed, state.gates, gateLockKind);
      causticWater?.update(state.elapsed);
      cryptParticles?.update(state.elapsed, visibleZoneIds, wardenPhaseTwo, delta);
      floorSigils?.update(state.elapsed, {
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
      if (state.mode === 'dungeon') updateEnemyNameplates();
      else updateTownNpcNameplates();
    }
    updateMinimap(delta);
    updateInterface(delta);
    updateTargetMarker(delta);
  }
  const profile = window.__cryptProfile;
  if (profile?.active) {
    const info = renderer.info;
    profile.frames.push({
      t: performance.now(),
      calls: info.render.calls,
      tris: info.render.triangles,
      programs: info.programs?.length ?? 0,
      lights: dungeonLightPool.filter((light) => light.intensity > 0).length,
    });
  }
  renderer.render(state.mode === 'town' ? townScene : dungeonScene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer?.setSize(window.innerWidth, window.innerHeight);
  renderer?.setPixelRatio(rendererPixelRatio());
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
    if (target) selectTarget(target);
    else clearSelectedTarget();
  }
});
canvas.addEventListener('pointermove', (event) => {
  const now = performance.now();
  if (now - lastHoverCheckMs < 75) return;
  lastHoverCheckMs = now;
  updateHoverCursor(event.clientX, event.clientY);
});
canvas.addEventListener('pointerleave', () => {
  delete canvas.dataset.hover;
});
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
backpackSlots.forEach((button) => {
  button.addEventListener('click', () => useInventorySlot(Number(button.dataset.inventorySlot)));
});
restartButton.addEventListener('click', resetRun);
endNewGameButton.addEventListener('click', startNewGame);
pauseNewGameButton.addEventListener('click', startNewGame);
skillsButton?.addEventListener('click', () => {
  initAudio();
  setSkillTreeOpen(!state.skillTreeOpen);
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

// compileAsync prepares shaders only; geometry reaches the GPU the first time
// it is drawn. Draw the pooled effects parked at y = -100 once at startup, plus
// the loot shapes, so the first cast or drop does not stall a fight.
function uploadPooledGeometries(material) {
  const loot = new THREE.Group();
  for (const geometry of Object.values(ensureLootAssets())) loot.add(new THREE.Mesh(geometry, material));
  loot.position.y = -100;
  scene.add(loot);
  const warmupCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 20);
  warmupCamera.position.set(0, -98, 6);
  warmupCamera.lookAt(0, -100, 0);
  renderer.render(scene, warmupCamera);
  loot.removeFromParent();
}

async function start() {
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
    await loadAssets();
    buildWorld();
    setLoading(0.98, 'Settling the shadows');
    frostCages?.setPrewarmVisible(true);
    telegraphPool?.setPrewarmVisible(true);
    slashArcPool?.setPrewarmVisible(true);
    projectilePool?.setPrewarmVisible(true);
    spellVisualPool?.setPrewarmVisible(true);
    wardVisualPool?.setPrewarmVisible(true);
    hostileReticle?.setPrewarmVisible(true);
    gateFx?.setPrewarmVisible(state.gates, true);
    if (clickMoveMarkerDungeon) {
      clickMoveMarkerDungeon.position.set(0, -100, 0);
      clickMoveMarkerDungeon.visible = true;
    }
    const prewarmBurst = burstMeshPool.acquire();
    prewarmBurst.position.set(0, -100, 0);
    prewarmBurst.visible = true;
    cryptParticles?.update(0, new Set(['entrance', 'hub']), false);
    await renderer.compileAsync(scene, camera);
    uploadPooledGeometries(prewarmBurst.material);
    prewarmBurst.visible = false;
    burstMeshPool.release(prewarmBurst);
    if (clickMoveMarkerDungeon) clickMoveMarkerDungeon.visible = false;
    frostCages?.setPrewarmVisible(false);
    telegraphPool?.setPrewarmVisible(false);
    slashArcPool?.setPrewarmVisible(false);
    projectilePool?.setPrewarmVisible(false);
    spellVisualPool?.setPrewarmVisible(false);
    wardVisualPool?.setPrewarmVisible(false);
    hostileReticle?.setPrewarmVisible(false);
    gateFx?.setPrewarmVisible(state.gates, false);
    const prevHandVisible = player.handWeapon?.visible ?? false;
    const prevSparksVisible = player.weaponSparks?.object.visible ?? false;
    if (player.handWeapon) player.handWeapon.visible = true;
    if (player.weaponSparks) player.weaponSparks.object.visible = true;
    if (clickMoveMarkerTown) {
      clickMoveMarkerTown.position.set(0, -100, 0);
      clickMoveMarkerTown.visible = true;
    }
    await renderer.compileAsync(townScene, camera);
    if (clickMoveMarkerTown) clickMoveMarkerTown.visible = false;
    if (player.weaponSparks) player.weaponSparks.object.visible = prevSparksVisible;
    if (player.handWeapon) player.handWeapon.visible = prevHandVisible;
    state.loaded = true;
    applySettingsEffects();
    updateModeUi();
    updateInterface(0, true);
    updateInventoryUi();
    updateMinimap(0, true);
    setLoading(1, 'Ravenrest is awake');
    window.setTimeout(() => loadingScreen.classList.add('is-hidden'), 420);
    const checkpoint = readCheckpoint(saveStorage, WORLD_DATA);
    if (checkpoint) enterDungeon(checkpoint);
    else setToast('Find Ranger Rowan by the archery yard, or press K to tune your Skill Tree.');
    window.__gameReady = true;
    diagnostics?.publish(true);
  } catch (error) {
    console.error(error);
    loadingLabel.textContent = 'The asset bundle could not be opened. Check the browser console.';
    loadingFill.style.background = '#b5656b';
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
    activeLights: dungeonLightPool.filter((light) => light.intensity > 0).length,
    resolutionScale: state.resolutionScale,
    pixelRatio: renderer.getPixelRatio(),
    shadowMapEnabled: renderer.shadowMap.enabled,
    softwareRenderer,
    gpuRendererName,
  };
}

// Installed before start() so load-time errors reach the published snapshot.
const diagnostics = E2E_ENABLED ? installDiagnostics({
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
  getSkillState,
  setSkillTreeOpen,
  applySkillBuild,
  setDifficulty,
  selectTownDummy: () => selectTarget(townDummy),
  selectEnemyByName: (name) => {
    const enemy = enemies.find((candidate) => candidate.name === name);
    if (enemy) selectTarget(enemy);
    return Boolean(enemy);
  },
  clearClickMove,
  isClickMoving: () => clickMoveActive,
  countLivingEnemies,
  runObjectivesComplete,
  chestById,
  updateZoneVisibility,
  enterDungeon,
  talkToTownNpc,
  updateProgression,
  moveActorWithinMap,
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
}) : null;

start();
