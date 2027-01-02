// Builds the village and each journey out of the level data, and takes a journey down again.
import * as THREE from 'three';
import { Actor } from '../bodies/actor.js';
import { cryptAssets, pinnedAssets, ravenrestAssets, shoreAssets } from '../asset-order.js';
import { playSfx } from '../audio.js';
import { createBakedShade, releaseShadeShaders } from '../scenery/baked-shade.js';
import { createBerserkerProps } from '../effects/berserker-props.js';
import { createBladeTrail } from '../effects/blade-trail.js';
import { createBlobShadows } from '../bodies/blob-shadows.js';
import { createHitFlashController, createHostileReticle, setCharacterRimMood } from '../bodies/character-fx.js';
import { createCombatShow } from '../effects/combat-show.js';
import { createProjectilePool, createTelegraphPool } from '../effects/combat-vfx.js';
import { createCausticWaterMaterial, createCryptParticles, createFloorSigils } from '../scenery/crypt-atmosphere.js';
import { createWorldBuilder } from '../scenery/crypt-builder.js';
import { createMoodLighting, moodFor } from '../scenery/crypt-moods.js';
import { createCryptScenery } from '../scenery/crypt-scenery.js';
import { DUNGEON_LIGHT_POOL_SIZE } from '../scenery/dungeon-lights.js';
import { dressFoe } from '../bodies/foe-bodies.js';
import { createFoeShow } from '../effects/foe-show.js';
import { createGuide } from '../bodies/guide.js';
import { createForest } from '../scenery/forest.js';
import { createFrostCages } from '../effects/frost-cage.js';
import { isActive } from '../game/companions.js';
import { planRun } from '../game/crypt-plan.js';
import { createFoeState } from '../game/foes.js';
import { journeyOf, JOURNEYS, zoneContains } from '../game/world-rules.js';
import { DUNGEON_ACTOR_PADDING } from '../movement-contracts.js';
import { createGateFxController } from '../effects/gate-fx.js';
import { createGates } from '../scenery/gates.js';
import { createGhostPack } from '../effects/ghost-pack.js';
import { createHuntProps } from '../effects/hunt-props.js';
import { createJob, runAll } from '../in-steps.js';
import { createKnightProps } from '../effects/knight-props.js';
import { createLandmarks } from '../scenery/landmarks.js';
import { createMageProps } from '../effects/mage-props.js';
import { createMinimap } from '../ui/minimap.js';
import { assets } from '../models.js';
import { PERFORMANCE_BUDGET } from '../optimization-contracts.js';
import { createOverrun } from '../scenery/overrun.js';
import { showDeeds } from '../ui/run-panels.js';
import { createRogueProps } from '../effects/rogue-props.js';
import { createAsuraStage } from '../effects/asura-stage.js';
import { createSeaProps, SEA_MODELS } from '../effects/sea-props.js';
import { createSeaMaterial, createShore } from '../scenery/shore.js';
import { createSnowDome } from '../effects/snow-dome.js';
import { createSpellFx } from '../effects/spell-fx.js';
import { createSpellShow } from '../effects/spell-show.js';
import { mergeInSteps, mergeStatics } from '../scenery/static-merge.js';
import { createStoneFinish } from '../scenery/stone-finish.js';
import { createTales } from '../bodies/tales.js';
import { createTorchFx } from '../effects/torch-fx.js';
import { createTownScenery, forestSpots, TOWN_GROUND } from '../scenery/town-scenery.js';
import { createUltimateProps } from '../effects/ultimate-props.js';
import { createUltimateShow } from '../effects/ultimate-show.js';
import { createPracticeTarget, createVillageFolk, dye } from '../bodies/village-folk.js';
import { WORLD_DATA } from '../world-data.js';
import { findCardRoot, minimap } from './page.js';
import {
  ENEMY_PROFILES, isOnJourney, JOURNEY_REGIONS, MAP, MOON_DIRECTION, regionOf, REGIONS, ROOM_BRANCH, ROOM_IDS,
  SUN_DIRECTION, TOWN_WORLD, ZONE_BY_ID, ZONE_NEIGHBORS, zonesIn,
} from './world.js';
import {
  behind, enemies, lootDrops, runTracker, sessionDeedRecord, settings, state, staticColliders, townStaticColliders,
  visibleZoneIds, zoneRenderGroups,
} from './session.js';
import {
  combatFxRoot, dungeonLights, dungeonScene, renderer, scene, softwareRenderer, townScene,
} from './stage.js';
import { hideDialogue, setToast, showDialogue, wordsShown } from './messages.js';
import { growFoes } from './options.js';
import { buildHeroActors, buildHeroShapes, player, showHeroActor, syncHeroPresentation } from './hero.js';
import { isOpened, zoneAtPosition } from './zones.js';
import { setLoading } from './journeys.js';
import { isWalkable, livingEnemiesInRoom, moveActorWithinMap } from './targeting.js';
import { sayBreaker, updateHealthUi } from './hud.js';
import { hasDrunk, isAtBell, lesson } from './gear.js';
import { livingIn } from './places.js';
import { updateQuestUi } from './goals.js';
import { spinHero } from './ability-visuals.js';
import { isDisguised, spawnCombatText } from './overhead.js';
import { combat, positionOf } from './combat-effects.js';
import { buildCompanionActors } from './companions.js';
import { flashRoom } from './actions.js';
import { addCameraFeedback, aimCameraAtHero } from './camera.js';
import { loadModels, noiseTexture, spellTextures, unloadModels } from './models.js';
import { prepareJourneyGraphics } from './warmup.js';
import { diagnostics } from './test-hooks.js';

let areAllCompanionsBuilt = false;

export const {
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

export const villageFolk = createVillageFolk({
  colliders: townStaticColliders,
  state,
  hero: () => player,
  spawnPerson: (person) => spawnPerson(person, townScene),
  spawnActor: (animal) => spawnActor({ ...animal, sceneRoot: townScene }),
  move: moveActorWithinMap,
});
export const townNpcs = villageFolk.people;

export const updateMinimap = createMinimap({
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

export let townDummy = null;
export let moodLighting = null;
export let blobShadows = null;
export let townWorldGroup = null;
export let townScenery = null;
export let spellFx = null;
export let spellShow = null;
// Baked shadows, materials, and surroundings, by region.
const shades = {};
export const finishes = {};
export const sceneries = {};
// What lies outside the village is built behind the loading card, before anyone can take
// a step. One journey at a time: the shore waits for the crypt to be over.
export let building = null;
export let isBuildingHurried = false;
export const isJourneyReady = () => building?.isReady === true;
export let seaMaterial = null;
export let townShade = null;
let townFinish = null;
export let torchFx = null;
export let frostCages = null;
export let causticWater = null;
export let cryptParticles = null;
export let floorSigils = null;
export let landmarks = null;
export let foeShow = null;
export let gateFx = null;
export let telegraphPool = null;
export let bladeTrail = null;
export let ghostPack = null;
export let berserkerProps = null;
export let knightProps = null;
export let mageProps = null;
export let snowDome = null;
export let huntProps = null;
export let seaProps = null;
export let ultimateProps = null;
export let ultimateShow = null;
export let rogueProps = null;
export let asuraStage = null;
export let combatShow = null;
export let projectilePool = null;
export let hitFlash = null;
export let hostileReticle = null;

export const finishFor = (zoneId) => finishes[regionOf(zoneId)];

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

export function spawnActor({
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

export const gateFrames = createGates({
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

export const foesOn = (journey) => planRun(WORLD_DATA, state.seed).filter(({ roomId }) => journeyOf(ROOM_BRANCH, roomId) === journey);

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

export function isWardenPhaseTwo() {
  return enemies.some((enemy) => ['warden', 'risenWarden'].includes(enemy.profileKey) && !enemy.dead && enemy.phase >= 1);
}

export const moodKeyFor = (roomId) => WORLD_DATA.roomById.get(roomId)?.mood ?? ROOM_BRANCH[roomId] ?? 'hub';

export function syncRimMood() {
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

export function restoreShade() {
  for (const shade of [...Object.values(shades), townShade]) shade?.restore(renderer);
  if (building?.isReady) releaseShadeShaders();
}

// For what stands apart from the merged props: gates, chests, and sails.
export function applyFinish(root, finish) {
  root.traverse((part) => {
    const { material } = part;
    if (!part.isMesh || !material.isMeshStandardMaterial || material.transparent) return;
    part.material = material.map ? finish.like(material) : finish.plain(material.color.getHex());
  });
  return root;
}

export const tales = createTales({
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

// The rooms Rowan walks through. Once the hero has seen another one, they are gone.
const GUIDED_ROOMS = new Set([JOURNEYS.crypt.entrance.roomId, WORLD_DATA.bell.roomId]);
export const guide = createGuide({
  ...WORLD_DATA.guide,
  hero: () => player,
  look(facts, { x, z }) {
    const bellRoom = WORLD_DATA.bell.roomId;
    const here = livingEnemiesInRoom(bellRoom);
    const openGate = state.gates.find(({ open }) => open);
    facts.isHere = state.mode === 'dungeon' && state.chapter === 'crypt' && [...state.discoveredRooms].every((id) => GUIDED_ROOMS.has(id));
    facts.isAtBell = isAtBell();
    facts.knowsBell = state.discoveredRooms.has(bellRoom);
    facts.hasStarted = state.started;
    facts.isGateOpen = openGate !== undefined;
    facts.isLeaving = openGate !== undefined && !openGate.roomIds.every((id) => GUIDED_ROOMS.has(id));
    facts.isCutOff = !openGate && !zoneContains(ZONE_BY_ID.get(state.currentRoomId), x, z);
    facts.isFight = facts.isAtBell && here.length > 0;
    facts.isClear = facts.isAtBell && here.length === 0;
    // Whoever the bell wakes comes after the first one.
    facts.isKeeperUp = here.some(({ wave }) => wave === 1);
    facts.isFirstWaveUp = here.some(({ wave, dormant }) => wave === 2 && !dormant);
    facts.isAnyoneUp = here.some(({ dormant }) => !dormant);
    facts.lesson = lesson;
    facts.drafts = state.drafts;
    facts.hasDrunk = hasDrunk;
    facts.dangers.length = 0;
    facts.dangers.push(player);
    for (const enemy of here) if (facts.isAtBell && !enemy.dormant) facts.dangers.push(enemy);
  },
  isSeen: (position) => visibleZoneIds.has(zoneAtPosition(position)?.id),
  canStand: (x, z) => isWalkable(x, z, DUNGEON_ACTOR_PADDING),
  move: (actor, dx, dz) => moveActorWithinMap(actor, dx, dz, DUNGEON_ACTOR_PADDING),
  card: {
    say: (line) => showDialogue(WORLD_DATA.guide.name, line, 3000 + line.length * 55),
    hush: hideDialogue,
    words: wordsShown,
    // Two relics side by side.
    isTaken: () => !findCardRoot.classList.contains('is-hidden'),
  },
});

// A bomb stands out a little in the dark, because where it lies matters.
function bombModel() {
  let shape;
  let material;
  const { scene } = assets.get('assassinBomb');
  scene.updateMatrixWorld(true);
  scene.traverse((part) => {
    if (!part.isMesh) return;
    shape = part.geometry.clone().applyMatrix4(part.matrixWorld);
    material = finishes.crypt.glowing(part.material, 0xa82a10);
  });
  return { shape, material };
}

// Ravenrest, the heroes, and everything they can show in front of the practice
// target. Enough to start playing.
export function buildVillage() {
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
    isTold: (line) => guide.willSay(line),
    recordDodge: (source, attack) => runTracker.recordDodge({ t: runTracker.getDuration(state.elapsed), source, attack }),
    onPhase: syncRimMood,
    sayBreaker,
  });
  bladeTrail = createBladeTrail();
  ghostPack = createGhostPack(noiseTexture);
  projectilePool = createProjectilePool(combatFxRoot);
  frostCages = createFrostCages({ parent: combatFxRoot, noise: noiseTexture });
  knightProps = createKnightProps({ parent: combatFxRoot, noise: noiseTexture });
  mageProps = createMageProps({ parent: combatFxRoot, noise: noiseTexture });
  snowDome = createSnowDome({ parent: combatFxRoot });
  huntProps = createHuntProps({ parent: combatFxRoot, noise: noiseTexture });
  seaProps = createSeaProps({ parent: combatFxRoot, noise: noiseTexture });
  berserkerProps = createBerserkerProps({
    parent: combatFxRoot, modelOf: (key) => assets.get(key).scene.clone(true), finish: (material) => finishes.crypt.glowing(material, 0x3d3026),
  });
  rogueProps = createRogueProps({ parent: combatFxRoot, ...bombModel() });
  ultimateProps = createUltimateProps(noiseTexture);
  asuraStage = createAsuraStage(spellTextures.asura);
  ultimateShow = createUltimateShow({
    fx: spellFx, props: ultimateProps, wolves: ghostPack, sea: seaProps, show: spellShow, stage: asuraStage,
    flash: flashRoom, shake: addCameraFeedback, playSfx, isReducedMotion: () => settings.reducedMotion,
  });
  combatShow = createCombatShow({
    show: spellShow,
    arms: berserkerProps,
    light: { ...knightProps, isGiant: () => state.combat.giant > 0 },
    magic: mageProps,
    dome: snowDome,
    hunt: huntProps,
    sea: seaProps,
    bombs: rogueProps,
    text: spawnCombatText,
    playSfx,
    shake: addCameraFeedback,
    spin: spinHero,
    hero: () => player,
    grown: () => state.companions.filter((companion) => isActive(companion) && combat.isAlpha(companion)),
    spotOf: positionOf,
  });
  combatFxRoot.add(spellFx.group, bladeTrail.mesh, ghostPack.group, ultimateProps.group, asuraStage.mesh);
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
  if (journey === 'crypt') {
    guide.build(spawnPerson({ ...WORLD_DATA.guide, position: [0, 0] }, dungeonScene));
    // For the name over them, and the shadow under them.
    tales.people.push(guide.actor);
  }
  for (const { id } of zones) if (!ROOM_IDS.has(id)) applyFinish(zoneRenderGroups.get(id), finishFor(id));
  yield;
  if (!areAllCompanionsBuilt) {
    yield* buildCompanionActors({ early: false });
    buildHeroShapes();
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

export function startBuilding(journey) {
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
export function leaveJourney(journey, nextJourney = null) {
  behind.foes.push(...enemies.map(({ id, profileKey, roomId, calledBy, champion, dead }) => ({ id, profileKey, roomId, calledBy, champion, dead })));
  behind.openedChests.push(...state.chests.filter(({ opened }) => opened).map(({ id }) => id));
  const roots = [...enemies, ...tales.people].map(({ root }) => root);
  for (const { nameplate } of [...enemies, ...tales.people]) nameplate.element.remove();
  tales.clear();
  guide.clear();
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
  const nextAssets = nextJourney && JOURNEY_ASSETS[nextJourney] ? JOURNEY_ASSETS[nextJourney](WORLD_DATA) : [];
  unloadModels(pinnedAssets(WORLD_DATA, nextAssets), { extraKeptGeometries: [gateFx.sharedGeometry] });
}

// Nothing else happens meanwhile, so all the time goes into what comes next. The card goes
// on `from` as far as it has come.
export async function hurryJourney(from, label) {
  isBuildingHurried = true;
  building.progress.onChange = ({ share, part }) => setLoading(from + (1 - from) * share, part.label ?? label);
  try {
    await building.job.finish();
    await building.done;
  } finally {
    isBuildingHurried = false;
  }
}
