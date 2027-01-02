// Headless simulation of Forgotten Crypt.
//
// The same rules that drive the rendered game (src/client) run here on
// plain JavaScript state: no THREE, no DOM, no audio, no rAF, no setTimeout,
// and no randomness — every rule is deterministic. Time passes only when the
// caller calls tick(delta); the world definition is injectable too.
//
// Agents and tests drive the simulation through semantic actions
// (talkTo / moveTo / interact / openGate / useAction) instead of keyboard,
// mouse, or physical traversal, and read structured state through describe().
// saveCheckpoint/loadCheckpoint give controlled start states mid-run.

import { WORLD_DATA } from '../world-data.js';
import {
  DUNGEON_ACTOR_PADDING,
  createNavigationContext,
  isWalkablePoint,
  stepActorWithinMap,
} from '../movement-contracts.js';
import { RUSH_STOP_DISTANCE, createCombat, createCombatState } from './combat.js';
import { COMPANION_PADDING, companionMaxHp, leftBehind, stoodIn } from './companions.js';
import { foeStrength, planRun, setStrength } from './crypt-plan.js';
import { createFoeState, createFoes, isGuardian } from './foes.js';
import {
  GEAR_KINDS, emptyGear, findIn, isDraftCount, isFind, isPiece, lootFor, pullOf, resolveGear, takeOff, takeUp,
} from './gear.js';
import {
  ABILITY_SLOTS,
  needsTarget,
  normalizeHeroChoice,
  resolveKit,
} from './heroes.js';
import {
  ULTIMATE_LEVEL, hatchLevel, learnBlock, pointsLeft, pointsSpent, progressOf, skillLevel, ultimateBlock, withoutSkill,
} from './skill-tree.js';
import {
  CHAPTERS,
  HOMECOMING,
  INTERACT_RADII,
  JOURNEYS,
  ROOM_ENTRY_CLEARANCE,
  applyChestRewards,
  applyGateOpen,
  closeOpenGates,
  bellBlock,
  canThinkAgain,
  computeZoneNeighbors,
  evaluateChestBlock,
  evaluateGateOpen,
  findRoomAt,
  findZoneAt,
  gateCrossing,
  giftBonus,
  gateTravelsAlongZ,
  gateWallPosition,
  isInVillage,
  isJourneyOver,
  isRunUnderWay,
  isTaleOpen,
  journeyComplete,
  isInterruptibleAttack,
  journeyOf,
  passageBlock,
  resolveRoomEntry,
  storyRole,
  storyStep,
  visibleZoneIdsFor,
  whoAnswers,
  zoneContains,
} from './world-rules.js';

const MOVE_ARRIVE_DISTANCE = 0.35;
const SIM_STEP_SECONDS = 0.1;
const STEP_EPSILON = 1e-9;

export function createGameCore({
  worldData = WORLD_DATA,
  // Which crypt this is: the same seed always holds the same fights.
  seed = 1,
} = {}) {
  const map = worldData.map;
  const zones = [...map.rooms, ...map.corridors];
  const corridorZoneIds = new Set(map.corridors);
  const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
  const roomIds = new Set(map.rooms.map((room) => room.id));
  const roomBranch = worldData.roomBranch;
  const { heroes, items } = worldData;

  // Shared with the rendered game so the two can never drift.
  const zoneNeighbors = computeZoneNeighbors(zones);

  // Navmesh-level walkability: zone bounds plus corridor clearance, without
  // furniture colliders (those are presentation-layer obstacles).
  const navigation = createNavigationContext({
    getMode: () => state.mode,
    townBounds: worldData.town.bounds,
    worldBounds: worldData.world,
    mapZones: zones,
    corridorZoneIds,
    staticColliders: [],
    townStaticColliders: [],
  });

  let events = [];
  const record = (type, payload = {}) => {
    events.push({ t: Number(state.elapsed.toFixed(3)), type, ...payload });
  };

  function makeEnemyList(run) {
    return planRun(worldData, run.seed).map((spawn) => {
      const profile = worldData.enemyProfiles[spawn.profileKey];
      const foe = {
        id: spawn.id,
        name: spawn.name,
        ...createFoeState(spawn, profile),
        x: spawn.position[0],
        z: spawn.position[1],
        hp: spawn.maxHp,
        maxHp: spawn.maxHp,
        lootDropped: false,
      };
      setStrength(foe, bodyOf(foe, run.seed), foeStrength(worldData, foe, run));
      return foe;
    });
  }

  // The health and shield an enemy has before it grows with the hero.
  const bodies = new Map();
  function bodyOf({ id }, runSeed) {
    if (!bodies.has(runSeed)) {
      bodies.set(runSeed, new Map(planRun(worldData, runSeed).map((spawn) => [spawn.id, {
        baseMaxHp: spawn.maxHp, baseShield: worldData.enemyProfiles[spawn.profileKey].shield ?? 0,
      }])));
    }
    return bodies.get(runSeed).get(id);
  }

  // For the difficulty and the hero's level. The dead as well, because some of them can
  // be called again.
  function refreshStrength(run = state) {
    for (const foe of run.enemies) setStrength(foe, bodyOf(foe, run.seed), foeStrength(worldData, foe, run));
  }

  function makeState(runSeed = seed) {
    const choice = normalizeHeroChoice(heroes);
    const { maxHp } = resolveKit(heroes, choice);
    const run = { seed: runSeed, difficulty: 'standard', foeLevel: 1 };
    return {
      // `foeLevel` is the hero's level when they came into the room. Nobody grows in the
      // middle of a fight.
      ...run,
      seals: { west: false, east: false },
      mode: 'town',
      // How far the story is: see CHAPTERS.
      chapter: 'crypt',
      chartRead: false,
      started: false,
      finished: false,
      failed: false,
      playerHp: maxHp,
      playerMaxHp: maxHp,
      ...choice,
      // The level at which the egg of an ancient animal hatched. See hatchLevel().
      hatchedAt: null,
      level: 1,
      signatureUnlocked: false,
      companions: [],
      combat: createCombatState(),
      actionCooldowns: Object.fromEntries(ABILITY_SLOTS.map((slot) => [slot, 0])),
      archiveKey: false,
      discoveredRooms: ['entrance'],
      currentRoomId: 'entrance',
      currentZoneId: null,
      openedChests: 0,
      gear: emptyGear(),
      drafts: 0,
      interactionCount: 0,
      lastInteraction: null,
      elapsed: 0,
      pendingTime: 0,
      trailTimer: 0,
      playerX: worldData.player.x,
      playerZ: worldData.player.z,
      enemies: makeEnemyList(run),
      gates: map.corridors.map((corridor) => ({
        corridorId: corridor.id,
        roomIds: [...corridor.connects],
        open: false,
        fromRoomId: null,
        toRoomId: null,
      })),
      chests: worldData.chests.map((chest) => ({
        id: chest.id,
        kind: chest.kind,
        branch: chest.branch ?? null,
        roomId: chest.roomId,
        x: chest.position[0],
        z: chest.position[1],
        opened: false,
      })),
      loot: [],
      visibleZoneIds: ['entrance'],
    };
  }

  let state = makeState();
  // Which way the hero looks: along the last step, or at whoever is being hit.
  let heroTurn = 0;
  let steering = null;
  let kit = resolveKit(heroes, state);
  // What everything the hero wears adds up to.
  let bonuses = resolveGear(state.gear, items);

  // --- queries ---------------------------------------------------------------

  function livingEnemiesInRoom(roomId) {
    return state.enemies.filter((enemy) => isGuardian(enemy) && enemy.roomId === roomId);
  }
  const countLivingIn = (roomId) => livingEnemiesInRoom(roomId).length;
  const roomAtPosition = (x, z, inset = 0) => findRoomAt(map.rooms, x, z, inset);
  const zoneAtPosition = (x, z) => findZoneAt(zones, x, z);

  function isWalkable(x, z, padding = 0.55) {
    return isWalkablePoint({ x, z, padding, navigation });
  }

  function isTraversable(x, z, padding) {
    if (!isWalkable(x, z, padding)) return false;
    if (state.mode !== 'dungeon' || roomAtPosition(x, z)) return true;
    return map.corridors.some((corridor) =>
      gateByCorridor(corridor.id)?.open && zoneContains(corridor, x, z, -padding));
  }

  function recomputeVisibleZones() {
    state.visibleZoneIds = visibleZoneIdsFor({
      currentRoomId: state.currentRoomId,
      neighborIdsByZone: zoneNeighbors,
      gates: state.gates,
      isRoom: (id) => roomIds.has(id),
    });
  }

  // A fight begins once the gate has closed behind the hero.
  const enemyAccessible = (enemy) => enemy.roomId === state.currentRoomId && !enemy.dormant;
  const chestById = (id) => state.chests.find((chest) => chest.id === id) ?? null;
  const isOpened = (id) => Boolean(chestById(id)?.opened);
  const gateByCorridor = (corridorId) => state.gates.find((gate) => gate.corridorId === corridorId) ?? null;

  function gatePosition(gate) {
    const room = zoneById.get(state.currentRoomId);
    const adjoiningRoom = zoneById.get(gate.roomIds.find((id) => id !== room.id));
    return gateWallPosition(zoneById.get(gate.corridorId), room, adjoiningRoom, gateTravelsAlongZ(room, adjoiningRoom));
  }

  const progress = (run = state) => progressOf(run.enemies, worldData, run.difficulty);

  const heroPoint = () => ({ x: state.playerX, z: state.playerZ });

  function moveWithin(point, dx, dz, padding) {
    const before = { x: point.x, z: point.z };
    stepActorWithinMap(point, dx, dz, navigation.modeBounds(), isTraversable, padding);
    return Math.hypot(point.x - before.x, point.z - before.z);
  }

  // In short steps, because collisions only look at where a step ends.
  function walkInSteps(point, dx, dz) {
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.3);
    for (let step = 0; step < steps; step += 1) moveWithin(point, dx / steps, dz / steps, DUNGEON_ACTOR_PADDING);
  }

  // For whoever walls do not stop: where they end up is still inside their room.
  function keepInRoom(foe, x, z) {
    const room = zoneById.get(foe.roomId);
    foe.x = Math.min(room.maxX - 1, Math.max(room.minX + 1, x));
    foe.z = Math.min(room.maxZ - 1, Math.max(room.minZ + 1, z));
  }

  function placeCompanion(companion) {
    companion.x = state.playerX;
    companion.z = state.playerZ;
  }

  const eventNames = {
    'enemy-hit': ({ enemy, amount, slot, source, label, ability }) => ['enemy-damaged', {
      target: enemy.id, action: slot ?? label ?? source, move: slot === 'attack' ? ability?.id : undefined, damage: amount, hp: enemy.hp,
    }],
    'level-up': ({ level }) => ['level-up', { level }],
    'enemy-status': ({ enemy, status }) => ['enemy-status', { target: enemy.id, status }],
    'enemy-killed': ({ enemy }) => ['enemy-killed', { target: enemy.id, profileKey: enemy.profileKey }],
    'hero-healed': ({ amount, source }) => ['healed', { restored: amount, source }],
    'hero-hit': ({ amount, absorbed, from }) => (absorbed
      ? ['damage-absorbed', { from }]
      : ['player-damaged', { from, damage: amount, hp: state.playerHp }]),
    'companion-up': ({ companion }) => ['companion-up', { companion: companion.uid }],
    'companion-down': ({ companion }) => ['companion-down', { companion: companion.uid }],
    'companion-hit': ({ companion, amount, from }) => ['companion-damaged', { companion: companion.uid, from, damage: amount }],
    'room-cleared': ({ signatureEarned }) => ['room-cleared', { signatureEarned }],
    'shield-broken': ({ enemy }) => ['shield-broken', { target: enemy.id }],
    snared: ({ seconds }) => ['snared', { seconds }],
    interrupted: ({ enemy, attack }) => ['interrupted', { target: enemy.id, label: attack.label }],
    threat: ({ foe, attack }) => ['threat', { from: foe?.id ?? null, label: attack.label }],
    struck: ({ foe, attack, hitHero }) => ['struck', { from: foe?.id ?? null, label: attack.label, hitHero }],
    dodged: ({ attack }) => ['dodged', { label: attack.label }],
    dazed: ({ foe }) => ['dazed', { target: foe.id }],
    phase: ({ foe, phase }) => ['phase', { target: foe.id, phase }],
    wave: ({ wave, count }) => ['wave', { wave, count }],
    summoned: ({ foe, called }) => ['summoned', { from: foe.id, count: called.length }],
  };
  const report = (type, payload) => {
    if (Object.hasOwn(eventNames, type)) record(...eventNames[type](payload));
  };

  const combat = createCombat({
    getState: () => state,
    getKit: () => kit,
    renewKit: () => { kit = resolveKit(heroes, state); },
    getGear: () => bonuses,
    getLevel: () => progress().level,
    giftOf: (effect) => giftBonus(effect, { chapter: state.chapter, tales: worldData.tales, livingIn: countLivingIn }),
    difficulties: worldData.difficulties,
    listEnemies: () => state.enemies,
    canReach: enemyAccessible,
    positionOf: (entity) => (entity === 'hero' ? heroPoint() : entity),
    // Bolts land at once here; the rendered game flies them.
    launch: (slot, ability, target, arrive) => arrive(),
    companionHost: {
      move: (companion, dx, dz) => moveWithin(companion, dx, dz, COMPANION_PADDING),
      warp: placeCompanion,
      act() {},
    },
    placeCompanion,
    field: {
      moveHero(x, z) {
        const point = heroPoint();
        walkInSteps(point, x - point.x, z - point.z);
        state.playerX = point.x;
        state.playerZ = point.z;
      },
      // There is no furniture here, so any floor of the room is free.
      freeSpot(x, z) {
        const room = this.room();
        if (!room) return { x, z };
        return { x: Math.min(room.maxX - 1, Math.max(room.minX + 1, x)), z: Math.min(room.maxZ - 1, Math.max(room.minZ + 1, z)) };
      },
      blinkHero(x, z) {
        state.playerX = x;
        state.playerZ = z;
      },
      pushHero(dx, dz) {
        this.moveHero(state.playerX + dx, state.playerZ + dz);
      },
      heroTurn: () => heroTurn,
      turnHero(turn) { heroTurn = turn; },
      steering: () => steering,
      pushEnemy: (enemy, dx, dz) => walkInSteps(enemy, dx, dz),
      putCompanion: (companion, x, z) => Object.assign(companion, { x, z }),
      runCompanion: (companion, dx, dz) => walkInSteps(companion, dx, dz),
      room: () => (state.mode === 'dungeon' ? zoneById.get(state.currentRoomId) : null),
      isInRoom: (companion) => state.mode === 'dungeon' && stoodIn(zoneById.get(state.currentRoomId), companion),
    },
    emit(type, payload) {
      if (type === 'enemy-killed') spawnLoot(payload.enemy);
      if (type === 'ripped-loose') layDown({ itemId: payload.itemId, value: 0 }, payload.enemy);
      if (type === 'room-cleared') spawnFind(payload.last);
      report(type, payload);
      if (type === 'hero-down') {
        state.failed = true;
        record('run-finished', { success: false });
      }
    },
  });

  const foes = createFoes({
    getState: () => state,
    profiles: worldData.enemyProfiles,
    boundsOf: (roomId) => zoneById.get(roomId),
    trapsIn: (roomId) => zoneById.get(roomId).traps ?? [],
    listFoes: () => state.enemies,
    positionOf: (entity) => (entity === 'hero' ? heroPoint() : entity),
    combat: {
      victimsFor: combat.victimsFor,
      isCowed: combat.isCowed,
      paceOf: combat.paceOf,
      restPaceOf: combat.restPaceOf,
      hurt: (victim, amount, { attacker, ...info }) => combat.hurt(victim, amount, { ...info, attacker, from: attacker?.id ?? info.label }),
      hurtFoe: combat.hurtFoe,
      snare: combat.snare,
    },
    host: {
      move(foe, dx, dz, { ghost = false } = {}) {
        if (!ghost) return moveWithin(foe, dx, dz, DUNGEON_ACTOR_PADDING);
        keepInRoom(foe, foe.x + dx, foe.z + dz);
        return Math.hypot(dx, dz);
      },
      place: keepInRoom,
      face() {},
      act() {},
    },
    emit: report,
  });

  function cooldownWait(action) {
    const remaining = state.actionCooldowns[action];
    if (remaining <= STEP_EPSILON) return 0;
    const steps = Math.ceil((remaining - STEP_EPSILON) / SIM_STEP_SECONDS);
    return Math.max(0, steps * SIM_STEP_SECONDS - state.pendingTime);
  }

  // --- internal transitions ----------------------------------------------------

  // Everyone is as strong as the hero deserves, from the moment they walk in.
  function growFoes() {
    state.foeLevel = progress().level;
    refreshStrength();
  }

  function enterDungeon() {
    if (state.mode === 'dungeon') return;
    // Mirrors the rendered trail: the actor always arrives where the journey
    // starts, regardless of where they stood in Ravenrest.
    const { roomId, x, z } = JOURNEYS[state.chapter].entrance;
    state.mode = 'dungeon';
    state.started = false;
    state.trailTimer = 0;
    state.playerX = x;
    state.playerZ = z;
    state.currentRoomId = roomId;
    state.currentZoneId = roomId;
    growFoes();
    state.discoveredRooms = [...new Set([...(state.chapter === 'crypt' ? [] : state.discoveredRooms), roomId])];
    recomputeVisibleZones();
    combat.resetCompanions();
    record('dungeon-entered', { chapter: state.chapter, position: { x, z } });
  }

  // A journey is done. Rest heals everything, in the village or on the road.
  function comeHome() {
    state.chapter = JOURNEYS[state.chapter].then;
    state.mode = 'town';
    closeOpenGates(state.gates);
    combat.leaveBehind();
    combat.clearEffects();
    state.playerX = HOMECOMING.x;
    state.playerZ = HOMECOMING.z;
    state.playerHp = state.playerMaxHp;
    if (JOURNEYS[state.chapter]?.needsNoStop) enterDungeon();
    else record('came-home', { chapter: state.chapter });
  }

  // Zone tracking, gate closure once the actor fully entered the next room,
  // discovery and visibility. The decision comes from the shared
  // resolveRoomEntry rule; only state mutation lives here.
  function updateProgression() {
    if (state.mode !== 'dungeon') return;
    const zone = zoneAtPosition(state.playerX, state.playerZ);
    state.currentZoneId = zone?.id ?? null;
    const transition = resolveRoomEntry({
      x: state.playerX,
      z: state.playerZ,
      rooms: map.rooms,
      currentRoomId: state.currentRoomId,
      gates: state.gates,
      clearance: ROOM_ENTRY_CLEARANCE,
    });
    if (!transition.entered) {
      if (state.visibleZoneIds.length === 0) recomputeVisibleZones();
      return;
    }
    if (transition.traversedGate) {
      const traversedGate = transition.traversedGate;
      traversedGate.open = false;
      traversedGate.fromRoomId = null;
      traversedGate.toRoomId = null;
      record('gate-closed', { corridorId: traversedGate.corridorId, from: state.currentRoomId, to: transition.roomId });
    }
    state.currentRoomId = transition.roomId;
    growFoes();
    if (!state.discoveredRooms.includes(transition.roomId)) state.discoveredRooms.push(transition.roomId);
    recomputeVisibleZones();
    leftBehind(state.companions, zoneById.get(transition.roomId), (companion) => companion).forEach(placeCompanion);
    record('room-entered', { roomId: transition.roomId });
  }

  function spawnLoot(enemy) {
    if (enemy.lootDropped) return;
    enemy.lootDropped = true;
    const itemId = lootFor(enemy, worldData.enemyProfiles);
    if (itemId) layDown({ itemId, value: 0 }, enemy);
  }

  // What the room holds for whoever cleared it.
  function spawnFind(enemy) {
    const find = findIn(worldData, { seed: state.seed, roomId: enemy.roomId, enemies: state.enemies, kit, gear: state.gear });
    if (find) layDown(find, enemy);
  }

  function layDown({ itemId, value }, { x, z }, discarded = false) {
    state.loot.push({
      id: `loot-${state.loot.length}`, itemId, value, x, z, collected: false, discarded,
    });
    record('loot-dropped', { itemId, value });
  }

  // --- semantic actions ----------------------------------------------------------

  function startNewGame() {
    state = makeState();
    kit = resolveKit(heroes, state);
    bonuses = resolveGear(state.gear, items);
    events = [];
    record('game-started');
    return { ok: true };
  }

  const villagers = () => worldData.town.npcs.filter((npc) => isInVillage(npc, state));

  function talkTo(role) {
    if (state.mode !== 'town' || state.finished || state.failed) {
      return { ok: false, reason: 'not-in-town' };
    }
    if (state.trailTimer > 0) return { ok: false, reason: 'trail-pending' };
    const present = villagers();
    const npc = present.find((candidate) => candidate.role === role)
      ?? present.find((candidate) => candidate.name === role);
    if (!npc) return { ok: false, reason: 'no-such-npc' };
    const [x, z] = npc.position;
    const distance = Math.hypot(state.playerX - x, state.playerZ - z);
    if (distance > INTERACT_RADII.npc) {
      return { ok: false, reason: 'out-of-range', distance };
    }
    state.interactionCount += 1;
    state.lastInteraction = { kind: 'npc', id: npc.name };
    const step = storyStep(npc.role, state);
    if (step === 'leave') {
      // The rendered game opens the trail after a short delay; here that delay
      // is explicit state consumed by tick().
      state.trailTimer = 0.9;
      record('trail-offered', { npc: npc.name });
    } else {
      record('dialogue', { npc: npc.name, step });
    }
    if (step === 'read-chart') state.chartRead = true;
    if (step === 'finish') {
      state.finished = true;
      record('run-finished', { success: true });
    }
    return { ok: true, npc: npc.name, kind: 'npc' };
  }

  function moveTo(x, z) {
    const maxSteps = 20000;
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, reason: 'invalid-position' };
    const { mode, chapter } = state;
    const position = () => ({ x: state.playerX, z: state.playerZ });
    for (let stepIndex = 0; stepIndex < maxSteps; stepIndex += 1) {
      const point = position();
      const dx = x - point.x;
      const dz = z - point.z;
      const distance = Math.hypot(dx, dz);
      if (distance < MOVE_ARRIVE_DISTANCE) {
        updateProgression();
        checkJourney();
        return { ok: true, steps: stepIndex, position: point };
      }
      const pace = combat.moveSpeedMult();
      // Nobody walks while they stand for something else, such as a pose.
      if (pace === 0) {
        tick(SIM_STEP_SECONDS);
        if (state.failed) return { ok: false, reason: 'run-over', position: position() };
        continue;
      }
      const speed = worldData.player.speed * 1.15 * pace;
      const step = Math.min(distance, speed * SIM_STEP_SECONDS);
      stepActorWithinMap(point, (dx / distance) * step, (dz / distance) * step,
        navigation.modeBounds(), isTraversable, DUNGEON_ACTOR_PADDING);
      if (distance - Math.hypot(x - point.x, z - point.z) <= STEP_EPSILON) break;
      state.started = true;
      state.playerX = point.x;
      state.playerZ = point.z;
      heroTurn = Math.atan2(dx, dz);
      updateProgression();
      tick(SIM_STEP_SECONDS);
      // Whoever reaches the road home is where they wanted to be.
      if (mode === 'dungeon' && state.chapter !== chapter) return { ok: true, steps: stepIndex + 1, position: position() };
      if (state.mode !== mode) return { ok: false, reason: 'scene-changed', position: position() };
      if (state.failed) return { ok: false, reason: 'run-over', position: position() };
      if (state.finished) return { ok: true, steps: stepIndex + 1, position: position() };
    }
    return { ok: false, reason: 'unreachable', position: position() };
  }

  function gateOpenVerdict(gate) {
    return evaluateGateOpen({
      gate,
      corridor: gate ? zoneById.get(gate.corridorId) : null,
      currentRoomId: state.currentRoomId,
      livingIn: countLivingIn,
      tales: worldData.tales,
      crossing: gateCrossing({
        x: state.playerX, z: state.playerZ, room: zoneById.get(state.currentRoomId), gates: state.gates,
      }),
      seals: state.seals,
      archiveKey: state.archiveKey,
      isOpened,
    });
  }

  function attemptGateOpen(gate) {
    const verdict = gateOpenVerdict(gate);
    if (!verdict.ok) {
      record('gate-blocked', { corridorId: gate?.corridorId ?? null, code: verdict.code, message: verdict.message });
      return { ok: false, code: verdict.code, reason: verdict.message };
    }
    for (const { gate: closedGate } of applyGateOpen(state.gates, gate, state.currentRoomId)) {
      record('gate-closed', { corridorId: closedGate.corridorId, reason: 'another-gate-opened' });
    }
    recomputeVisibleZones();
    record('gate-opened', { corridorId: gate.corridorId });
    return { ok: true, corridorId: gate.corridorId };
  }

  function openGate(corridorId) {
    if (state.mode !== 'dungeon' || state.finished || state.failed) {
      return { ok: false, reason: 'not-in-dungeon' };
    }
    return attemptGateOpen(gateByCorridor(corridorId));
  }

  function collectLoot(drop) {
    drop.collected = true;
    const before = takeUp(state, drop, items);
    bonuses = resolveGear(state.gear, items);
    if (before) layDown(before, drop, true);
    record('loot-collected', { itemId: drop.itemId, value: drop.value });
    return { ok: true, itemId: drop.itemId, value: drop.value };
  }

  // Puts down what the hero wears of this kind. It stays there until they press E for it.
  function putDown(kind) {
    if (state.mode !== 'dungeon' || state.finished || state.failed) return { ok: false, reason: 'not-in-dungeon' };
    const piece = GEAR_KINDS.includes(kind) ? takeOff(state, kind) : null;
    if (!piece) return { ok: false, reason: 'nothing-worn' };
    bonuses = resolveGear(state.gear, items);
    layDown(piece, { x: state.playerX, z: state.playerZ }, true);
    return { ok: true, itemId: piece.itemId };
  }

  function chestBlockReason(chest) {
    return evaluateChestBlock({
      chest,
      enemies: state.enemies,
      roomBranch,
    });
  }

  function openChestOutcome(chest) {
    const blockedReason = chestBlockReason(chest);
    if (blockedReason) {
      record('chest-blocked', { chestId: chest.id, reason: blockedReason });
      return { ok: false, reason: blockedReason };
    }
    chest.opened = true;
    const summary = applyChestRewards(state, chest);
    record('chest-opened', { chestId: chest.id, kind: summary.kind, healed: summary.healed });
    return { ok: true, chestId: chest.id, summary };
  }

  // Ends beside the target, or wherever a wall stops the hero.
  function rushTo(target) {
    for (let step = 0; step < 60; step += 1) {
      const dx = target.x - state.playerX;
      const dz = target.z - state.playerZ;
      const distance = Math.hypot(dx, dz);
      if (distance <= RUSH_STOP_DISTANCE) return;
      const point = heroPoint();
      const length = Math.min(0.3, distance - RUSH_STOP_DISTANCE);
      const covered = moveWithin(point, (dx / distance) * length, (dz / distance) * length, DUNGEON_ACTOR_PADDING);
      state.playerX = point.x;
      state.playerZ = point.z;
      if (covered <= STEP_EPSILON) return;
    }
  }

  // Wind-up and recovery belong to animation, so an ability resolves at once.
  function useAction(slot, targetId = null) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (state.mode !== 'dungeon') return { ok: false, reason: 'not-in-dungeon' };
    if (!ABILITY_SLOTS.includes(slot)) return { ok: false, reason: 'unknown-action' };
    const ability = combat.abilityFor(slot);
    if (!ability) return { ok: false, reason: 'not-learned' };
    if (combat.halt(slot)) return { ok: true, action: slot, recovery: 0 };
    // Without a target, the hero goes for whoever combat.js picks, as in the client.
    const chosen = targetId === null || (slot === 'attack' && state.combat.prey) ? combat.pickTarget(slot) : state.enemies.find((enemy) => enemy.id === targetId) ?? null;
    const target = needsTarget(ability) ? combat.meantTarget(slot, chosen) : null;
    const reason = combat.blockReason(slot, target);
    if (reason === 'cooldown') {
      const remaining = cooldownWait(slot);
      record('action-blocked', { action: slot, reason, remaining });
      return { ok: false, reason, remaining };
    }
    if (reason === 'out-of-range') {
      return { ok: false, reason, distance: Math.hypot(state.playerX - target.x, state.playerZ - target.z) };
    }
    if (reason) return { ok: false, reason };
    if (ability.rush) rushTo(target);
    if (target) heroTurn = Math.atan2(target.x - state.playerX, target.z - state.playerZ);
    const recovery = combat.recoveryFor(slot);
    combat.begin(slot);
    combat.release(slot, target);
    state.started = true;
    return { ok: true, action: slot, recovery };
  }

  // What a Duelist uses the next good parry for, see PARRY_USES, or the next one in turn.
  function pickUse(use) {
    return combat.pickUse(use) ? { ok: true, picked: state.combat.picked } : { ok: false, reason: 'not-learned' };
  }

  // Every bomb a Master Assassin has dropped in this room goes off.
  function setOffBombs() {
    if (state.mode !== 'dungeon' || state.finished || state.failed) return { ok: false, reason: 'not-in-dungeon' };
    const reason = combat.setOffBombs();
    return reason ? { ok: false, reason } : { ok: true };
  }

  function setHero(heroId) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (isRunUnderWay(state) || state.trailTimer > 0) return { ok: false, reason: 'locked-in-dungeon' };
    if (!Object.hasOwn(heroes.roster, heroId)) return { ok: false, reason: 'unknown-hero' };
    Object.assign(state, normalizeHeroChoice(heroes, { heroId }), { hatchedAt: null });
    kit = resolveKit(heroes, state);
    state.playerMaxHp = kit.maxHp;
    state.playerHp = kit.maxHp;
    record('hero-chosen', { heroId });
    return { ok: true, heroId };
  }

  function noteHatching() {
    state.hatchedAt = hatchLevel(kit.hero, state.learned, { ...progress(), hatchedAt: state.hatchedAt });
  }

  // Learns the next level of a skill. The third one names a version of it, such as
  // 'parry.not_even_close'.
  function learnSkill(entry) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    const reason = learnBlock(kit.hero, { ...progress(), learned: state.learned }, entry);
    if (reason) return { ok: false, reason };
    state.learned = [...state.learned, entry];
    noteHatching();
    kit = resolveKit(heroes, state);
    combat.kitChanged();
    record('skill-learned', { skillId: entry });
    return { ok: true, skillId: entry };
  }

  // Into the animal with this body, or with the same one again back to two feet.
  function changeForm(body) {
    if (state.mode !== 'dungeon' || state.finished || state.failed) return { ok: false, reason: 'not-in-dungeon' };
    const reason = combat.changeBlock(body);
    if (reason) return { ok: false, reason };
    combat.changeForm(body);
    return { ok: true, form: kit.form?.body ?? null };
  }

  // The one ultimate of a run. It costs no points, and stays.
  function unlockUltimate(ultimateId) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    const reason = ultimateBlock(kit.hero, { ...state, level: progress().level }, ultimateId);
    if (reason) return { ok: false, reason };
    state.ultimateId = ultimateId;
    kit = resolveKit(heroes, state);
    combat.kitChanged();
    combat.fillCharge();
    record('ultimate-unlocked', { ultimateId });
    return { ok: true, ultimateId };
  }

  // Gives one level back, and whatever needed it.
  function takeBackSkill(skillId) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (!canThinkAgain(state)) return { ok: false, reason: 'settled' };
    if (skillLevel(state.learned, skillId) === 0) return { ok: false, reason: 'not-learned' };
    state.learned = withoutSkill(kit.hero, state.learned, skillId);
    noteHatching();
    kit = resolveKit(heroes, state);
    combat.kitChanged();
    record('skill-taken-back', { skillId });
    return { ok: true, skillId };
  }

  // Takes every skill back, so the points can be spent again.
  function ringBell() {
    const { roomId, position: [x, z] } = worldData.bell;
    if (state.mode !== 'dungeon' || state.finished || state.failed) return { ok: false, reason: 'not-in-dungeon' };
    if (state.currentRoomId !== roomId || Math.hypot(state.playerX - x, state.playerZ - z) > INTERACT_RADII.bell) {
      return { ok: false, reason: 'out-of-range' };
    }
    const reason = bellBlock(state);
    if (reason) return { ok: false, reason };
    state.learned = [];
    noteHatching();
    kit = resolveKit(heroes, state);
    combat.kitChanged();
    record('bell-rung');
    return { ok: true };
  }

  const passageBlockReason = (passage) => passageBlock({
    passage, living: livingEnemiesInRoom(state.currentRoomId).length, isOpened,
  });

  // Stairs join two rooms that no corridor does.
  function takePassage(passage) {
    const reason = passageBlockReason(passage);
    if (reason) return { ok: false, reason };
    const { roomId, position: [x, z] } = passage.to;
    closeOpenGates(state.gates);
    combat.leaveBehind();
    state.playerX = x;
    state.playerZ = z;
    state.currentRoomId = roomId;
    state.currentZoneId = roomId;
    growFoes();
    if (!state.discoveredRooms.includes(roomId)) state.discoveredRooms.push(roomId);
    recomputeVisibleZones();
    state.companions.filter(({ down }) => !down).forEach(placeCompanion);
    record('passage-taken', { passageId: passage.id, to: roomId });
    return { ok: true, passageId: passage.id };
  }

  function setDifficulty(difficultyId) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (isRunUnderWay(state)) return { ok: false, reason: 'locked-in-dungeon' };
    if (typeof difficultyId !== 'string' || !Object.hasOwn(worldData.difficulties ?? {}, difficultyId)) {
      return { ok: false, reason: 'unknown-difficulty' };
    }
    state.difficulty = difficultyId;
    refreshStrength();
    record('difficulty-changed', { difficulty: difficultyId });
    return { ok: true, difficulty: difficultyId };
  }

  function drink() {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (state.mode !== 'dungeon') return { ok: false, reason: 'not-in-dungeon' };
    const reason = combat.drinkDraft(items.healingDraft.name);
    return reason ? { ok: false, reason } : { ok: true, drafts: state.drafts };
  }

  // Mirrors interact()'s priority and radii exactly.
  function interact() {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (state.mode === 'town') {
      const npc = whoAnswers(villagers(), ({ position: [x, z] }) => Math.hypot(state.playerX - x, state.playerZ - z), storyRole(state));
      return npc ? talkTo(npc.role) : { ok: false, reason: 'nothing-nearby' };
    }
    state.started = true;
    const distanceTo = (x, z) => Math.hypot(state.playerX - x, state.playerZ - z);
    const pull = (drop) => pullOf(drop, state, items);
    // Interact targets in production priority order: loot, chest, gate.
    const targets = [
      {
        kind: 'loot',
        radius: INTERACT_RADII.loot,
        items: state.loot.filter((drop) => !drop.collected && pull(drop) === 2),
        position: (drop) => drop,
        act: (drop) => collectLoot(drop),
        lastInteraction: (drop) => ({ kind: 'loot', itemId: drop.itemId }),
      },
      {
        kind: 'chest',
        radius: INTERACT_RADII.chest,
        items: state.chests.filter((chest) => !chest.opened && state.visibleZoneIds.includes(chest.roomId)),
        position: (chest) => chest,
        usable: (chest) => !chestBlockReason(chest),
        act: (chest) => openChestOutcome(chest),
        lastInteraction: (chest) => ({ kind: 'chest', id: chest.id }),
      },
      {
        kind: 'gate',
        radius: INTERACT_RADII.gate,
        items: state.gates.filter((gate) => !gate.open && gate.roomIds.includes(state.currentRoomId)),
        position: gatePosition,
        usable: (gate) => gateOpenVerdict(gate).ok,
        act: (gate) => attemptGateOpen(gate),
        lastInteraction: (gate) => ({ kind: 'gate', id: gate.corridorId }),
      },
      {
        kind: 'passage',
        radius: INTERACT_RADII.passage,
        items: worldData.passages.filter(({ roomId }) => roomId === state.currentRoomId),
        position: ({ position: [x, z] }) => ({ x, z }),
        usable: (passage) => !passageBlockReason(passage),
        act: takePassage,
        lastInteraction: ({ id }) => ({ kind: 'passage', id }),
      },
      {
        kind: 'tale',
        radius: INTERACT_RADII.tale,
        items: worldData.tales.filter((tale) => isTaleOpen(tale, {
          currentRoomId: state.currentRoomId, living: livingEnemiesInRoom(state.currentRoomId).length,
        })),
        position: ({ position: [x, z] }) => ({ x, z }),
        usable: () => true,
        act: ({ id }) => {
          record('tale-told', { id });
          return { ok: true, taleId: id };
        },
        lastInteraction: ({ id }) => ({ kind: 'tale', id }),
      },
      // Something the hero has just put down.
      {
        kind: 'loot',
        radius: INTERACT_RADII.loot,
        items: state.loot.filter((drop) => !drop.collected && pull(drop) === 1),
        position: (drop) => drop,
        act: (drop) => collectLoot(drop),
        lastInteraction: (drop) => ({ kind: 'loot', itemId: drop.itemId }),
      },
    ];
    const isPutDownHere = targets.at(-1).items.some(({ x, z }) => distanceTo(x, z) <= INTERACT_RADII.loot);
    for (const { kind, radius, items, position, usable, act, lastInteraction } of targets) {
      const nearest = items
        .map((item) => {
          const { x, z } = position(item);
          return { item, d: distanceTo(x, z) };
        })
        .sort((a, b) => a.d - b.d)[0];
      if (!nearest || nearest.d > radius) continue;
      if (kind !== 'loot' && isPutDownHere && !usable(nearest.item)) continue;
      const outcome = act(nearest.item);
      if (outcome.ok) {
        state.interactionCount += 1;
        state.lastInteraction = lastInteraction(nearest.item);
      }
      return { ...outcome, kind };
    }
    record('interact-nothing-nearby');
    return { ok: false, reason: 'nothing-nearby' };
  }

  function advanceTimers(delta) {
    state.elapsed += delta;
    combat.tick(delta);
    if (state.trailTimer > 0) {
      state.trailTimer -= delta;
      if (state.trailTimer <= STEP_EPSILON) enterDungeon();
      return;
    }
    if (state.mode === 'dungeon' && !state.finished && !state.failed) {
      foes.step(delta * combat.foePace());
      if (state.failed) return;
      combat.tickWounds(delta);
      combat.updateCompanions(delta, state.enemies.filter((enemy) => !enemy.dead && enemy.awake && enemyAccessible(enemy)));
    }
  }

  function checkJourney() {
    if (state.mode !== 'dungeon' || state.finished || state.failed) return;
    if (isJourneyOver(state.chapter, { objectivesComplete: objectivesAreComplete(), x: state.playerX, z: state.playerZ })) comeHome();
  }

  function tick(delta = SIM_STEP_SECONDS) {
    if (!Number.isFinite(delta) || delta < 0 || !Number.isSafeInteger(Math.floor(delta / SIM_STEP_SECONDS))) {
      return { ok: false, reason: 'invalid-delta', elapsed: state.elapsed, finished: state.finished };
    }
    if (state.finished || state.failed) return { elapsed: state.elapsed, finished: state.finished };
    state.pendingTime += delta;
    if (state.mode === 'town' && state.trailTimer <= 0) {
      const steps = Math.floor((state.pendingTime + STEP_EPSILON) / SIM_STEP_SECONDS);
      state.elapsed += steps * SIM_STEP_SECONDS;
      state.pendingTime = Math.max(0, state.pendingTime - steps * SIM_STEP_SECONDS);
    }
    while (state.pendingTime >= SIM_STEP_SECONDS - STEP_EPSILON && !state.finished && !state.failed) {
      state.pendingTime = Math.max(0, state.pendingTime - SIM_STEP_SECONDS);
      advanceTimers(SIM_STEP_SECONDS);
      checkJourney();
    }
    if (state.finished || state.failed) state.pendingTime = 0;
    return { elapsed: state.elapsed, finished: state.finished };
  }

  // --- checkpoints -----------------------------------------------------------------
  function saveCheckpoint() {
    return structuredClone({ state, events });
  }

  // Edited fixtures can change progress. The state shape and world identities stay fixed.
  function validateCheckpointShape(candidate, template, path = 'state') {
    const invalid = () => { throw new TypeError(`Invalid checkpoint at ${path}`); };
    if (Array.isArray(template)) {
      if (!Array.isArray(candidate) || (template.length > 0 && candidate.length !== template.length)) invalid();
      template.forEach((entry, index) => validateCheckpointShape(candidate[index], entry, `${path}[${index}]`));
    } else if (template && typeof template === 'object') {
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) invalid();
      for (const [key, value] of Object.entries(template)) {
        if (!Object.hasOwn(candidate, key)) invalid();
        validateCheckpointShape(candidate[key], value, `${path}.${key}`);
      }
    } else if (template !== null && (typeof candidate !== typeof template
      || (typeof template === 'number' && !Number.isFinite(candidate)))) {
      invalid();
    }
  }

  function loadCheckpoint(checkpoint) {
    const { state: restored, events: history } = structuredClone(checkpoint ?? {});
    if (!restored || typeof restored !== 'object' || Array.isArray(restored)) {
      throw new TypeError('Invalid checkpoint state');
    }
    restored.pendingTime ??= 0;
    // Whoever has an ancient animal in an older run has waited long enough.
    restored.hatchedAt ??= 0;
    if (!Number.isInteger(restored.seed)) throw new TypeError('Invalid checkpoint seed');
    const initial = makeState(restored.seed);
    validateCheckpointShape(restored, {
      ...initial,
      discoveredRooms: [],
      visibleZoneIds: [],
      companions: [],
      heroId: '',
      learned: [],
      ultimateId: null,
      hatchedAt: 0,
    });
    if (typeof restored.difficulty !== 'string' || !Object.hasOwn(worldData.difficulties ?? {}, restored.difficulty)) {
      throw new TypeError('Invalid checkpoint difficulty');
    }
    const choice = normalizeHeroChoice(heroes, restored);
    if (['heroId', 'learned', 'ultimateId'].some((key) => JSON.stringify(choice[key]) !== JSON.stringify(restored[key]))
      || pointsSpent(heroes.roster[choice.heroId], restored.learned) > progress(restored).points
      || (restored.ultimateId && progress(restored).level < ULTIMATE_LEVEL)) {
      throw new TypeError('Invalid checkpoint hero');
    }
    restored.hatchedAt = hatchLevel(heroes.roster[choice.heroId], restored.learned, { ...progress(restored), hatchedAt: restored.hatchedAt });
    const restoredKit = resolveKit(heroes, { ...restored, level: progress(restored).level });
    // What each enemy should look like in this run, to compare with.
    initial.difficulty = restored.difficulty;
    initial.foeLevel = restored.foeLevel;
    refreshStrength(initial);
    for (const companion of restored.companions) {
      validateCheckpointShape(companion, {
        uid: '', kind: '', hp: 0, maxHp: 0, down: false, cooldown: 0, windup: 0, stuck: 0, following: false, x: 0, z: 0,
      }, 'companions');
      const { kind, hp, maxHp, remaining, cooldown, windup, stuck } = companion;
      if (!Object.hasOwn(restoredKit.companions, kind) || maxHp !== companionMaxHp(restoredKit, kind)
        || hp < 0 || hp > maxHp || cooldown < 0 || windup < 0 || stuck < 0
        || !(remaining === null || (Number.isFinite(remaining) && remaining > 0))) {
        throw new TypeError('Invalid checkpoint companion');
      }
    }
    for (const drop of restored.loot) {
      validateCheckpointShape(drop, { id: '', itemId: '', value: 0, x: 0, z: 0, collected: false, discarded: false }, 'loot');
      if (!isFind(drop, items)) throw new TypeError('Invalid checkpoint loot item');
    }
    const log = history ?? [];
    validateCheckpointShape(log, [], 'events');
    for (const event of log) validateCheckpointShape(event, { t: 0, type: '' }, 'event');
    const openGates = restored.gates.filter((gate) => gate.open);
    if (
      GEAR_KINDS.some((kind) => !isPiece(restored.gear[kind], kind, items))
      || !isDraftCount(restored.drafts)
      || !['town', 'dungeon'].includes(restored.mode)
      || !roomIds.has(restored.currentRoomId) || (restored.currentZoneId !== null && !zoneById.has(restored.currentZoneId))
      || Array.from(restored.discoveredRooms).some((id) => !roomIds.has(id))
      || Array.from(restored.visibleZoneIds).some((id) => !zoneById.has(id))
      || restored.playerMaxHp !== restoredKit.maxHp || restored.playerHp < 0 || restored.playerHp > restored.playerMaxHp
      || restored.pendingTime < 0 || restored.pendingTime >= SIM_STEP_SECONDS
      || ABILITY_SLOTS.some((slot) => restored.actionCooldowns[slot] < 0)
      || restored.enemies.length !== initial.enemies.length || restored.enemies.some((enemy, index) => {
        const expected = initial.enemies[index];
        return enemy.id !== expected.id || enemy.roomId !== expected.roomId || enemy.profileKey !== expected.profileKey
          || (!enemy.dead && enemy.maxHp !== expected.maxHp) || enemy.hp < 0 || enemy.hp > enemy.maxHp;
      })
      || restored.chests.length !== initial.chests.length || restored.chests.some((chest, index) =>
        chest.id !== initial.chests[index].id || chest.roomId !== initial.chests[index].roomId
        || chest.kind !== initial.chests[index].kind || chest.branch !== initial.chests[index].branch)
      || restored.gates.length !== initial.gates.length
      || restored.gates.some((gate, index) => gate.corridorId !== initial.gates[index].corridorId
        || Array.from(gate.roomIds).some((id, endpoint) => id !== initial.gates[index].roomIds[endpoint])
        || (gate.open
          ? gate.fromRoomId === gate.toRoomId || !gate.roomIds.includes(gate.fromRoomId) || !gate.roomIds.includes(gate.toRoomId)
          : gate.fromRoomId !== null || gate.toRoomId !== null))
      || openGates.length > 1 || openGates.some((gate) => gate.fromRoomId !== restored.currentRoomId)
    ) {
      throw new TypeError('Invalid checkpoint');
    }
    const at = CHAPTERS.indexOf(restored.chapter);
    if (at < 0 || (restored.chartRead && at === 0)
      // Every journey before this chapter is behind the hero.
      || CHAPTERS.slice(0, at).some((journey) => !objectivesAreComplete(restored, journey))
      || (restored.mode === 'town' && JOURNEYS[restored.chapter]?.needsNoStop)
      || (restored.mode === 'dungeon' && (restored.chapter === 'home'
        || (at > 0 && !restored.chartRead)
        || journeyOf(roomBranch, restored.currentRoomId) !== restored.chapter))) {
      throw new TypeError('Invalid checkpoint chapter');
    }
    if (restored.failed !== (restored.playerHp === 0) || (restored.failed && restored.mode !== 'dungeon')
      || (restored.finished && (restored.failed || restored.mode !== 'town' || restored.chapter !== 'home'))) {
      throw new TypeError('Invalid checkpoint outcome');
    }
    // Older clearRoom fixtures marked deaths without clearing vitality.
    for (const enemy of restored.enemies) {
      if (enemy.dead) enemy.hp = 0;
    }
    if (restored.mode === 'dungeon') restored.trailTimer = 0;
    seed = restored.seed;
    state = restored;
    state.level = progress().level;
    kit = restoredKit;
    bonuses = resolveGear(state.gear, items);
    events = log;
    foes.enterRoom();
    return { ok: true };
  }
  // --- structured state / debug representation ---------------------------------------

  function objectivesAreComplete(run = state, journey = run.chapter) {
    return journey === 'home' || journeyComplete(journey, {
      seals: run.seals,
      archiveKey: run.archiveKey,
      isOpened: (id) => Boolean(run.chests.find((chest) => chest.id === id)?.opened),
      enemies: run.enemies,
      roomBranch,
    });
  }

  // What someone in a fight has in view. They look several times a second, and copying
  // everything in describe() each time would take longer than the fight.
  function describeFight(roomId = state.currentRoomId) {
    const {
      aimId, animal, bombs, cheapTimer, prey, rampage, reward, shadows, swordUp, turned,
    } = state.combat;
    return {
      failed: state.failed,
      player: { x: state.playerX, z: state.playerZ, hp: state.playerHp, maxHp: state.playerMaxHp, drafts: state.drafts },
      effects: {
        aimId, animal, prey, comingKind: combat.abilityFor('attack').kind, rampage: rampage && { hits: { ...rampage.hits } }, reward, hasParried: swordUp > 0 && turned,
        shadows, hasStunned: cheapTimer > 0, bombs: bombs.map(({ x, z }) => ({ x, z })),
      },
      parryWait: state.actionCooldowns.interrupt,
      swings: foes.swings(),
      threats: foes.threats().map(({ shapes, remaining, label, byBoss }) => ({ shapes, remaining, label, byBoss })),
      standing: state.enemies.filter((enemy) => !enemy.dead && enemy.roomId === roomId)
        .map(({ id, x, z, hp, dormant, calledBy, boss, champion, profileKey, pendingEnemyAttack }) => ({
          id, x, z, hp, dormant, calledBy, boss, champion, profileKey, isCasting: isInterruptibleAttack(pendingEnemyAttack),
        })),
    };
  }

  // A copy, so nobody can change the run through it.
  function describe() {
    const learnedSoFar = progress();
    return {
      mode: state.mode,
      chapter: state.chapter,
      chartRead: state.chartRead,
      seed: state.seed,
      difficulty: state.difficulty,
      started: state.started,
      finished: state.finished,
      failed: state.failed,
      elapsed: state.elapsed,
      player: {
        x: state.playerX,
        z: state.playerZ,
        hp: state.playerHp,
        maxHp: state.playerMaxHp,
        cooldowns: Object.fromEntries(ABILITY_SLOTS.map((slot) => [slot, cooldownWait(slot)])),
        gear: structuredClone(state.gear),
        drafts: state.drafts,
      },
      hero: {
        id: state.heroId,
        learned: [...state.learned],
        ultimateId: state.ultimateId,
        hatchedAt: state.hatchedAt,
        signatureUnlocked: state.signatureUnlocked,
        ...learnedSoFar,
        pointsLeft: pointsLeft(kit.hero, state.learned, learnedSoFar.points),
      },
      companions: state.companions.map(({ uid, kind, hp, maxHp, down, x, z }) => ({ uid, kind, hp, maxHp, down, x, z })),
      effects: structuredClone(state.combat),
      room: state.currentRoomId,
      zone: state.currentZoneId,
      discoveredRooms: [...state.discoveredRooms],
      visibleZoneIds: [...state.visibleZoneIds],
      gates: state.gates.map((gate) => ({
        corridorId: gate.corridorId,
        roomIds: [...gate.roomIds],
        open: gate.open,
      })),
      chests: state.chests.map((chest) => ({
        id: chest.id,
        kind: chest.kind,
        roomId: chest.roomId,
        opened: chest.opened,
      })),
      seals: { ...state.seals },
      archiveKey: state.archiveKey,
      openedChests: state.openedChests,
      threats: structuredClone(foes.threats().map(({ shapes, remaining, label, byBoss }) => ({ shapes, remaining, label, byBoss }))),
      enemies: state.enemies.map((enemy) => ({
        id: enemy.id,
        name: enemy.name,
        profileKey: enemy.profileKey,
        roomId: enemy.roomId,
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        dead: enemy.dead,
        dormant: enemy.dormant,
        calledBy: enemy.calledBy,
        boss: enemy.boss,
        champion: enemy.champion,
        shield: enemy.shield,
        phase: enemy.phase,
        frozenTimer: enemy.frozenTimer,
        cold: enemy.cold,
        stunTimer: enemy.stunTimer,
        burnTimer: enemy.burnTimer,
        x: enemy.x,
        z: enemy.z,
      })),
      loot: structuredClone(state.loot.filter((drop) => !drop.collected)),
      objectives: {
        westSeal: state.seals.west,
        eastSeal: state.seals.east,
        archiveKey: state.archiveKey,
        wardenSpoilsOpened: isOpened('warden-spoils'),
        captainChestOpened: isOpened('captain-chest'),
        complete: objectivesAreComplete(),
      },
      interactionCount: state.interactionCount,
      lastInteraction: state.lastInteraction ? { ...state.lastInteraction } : null,
    };
  }

  const getEvents = () => structuredClone(events);

  return {
    // semantic actions
    startNewGame,
    talkTo,
    moveTo,
    interact,
    openGate,
    putDown,
    useAction,
    pickUse,
    setOffBombs,
    drink,
    setDifficulty,
    setHero,
    learnSkill,
    takeBackSkill,
    changeForm,
    unlockUltimate,
    ringBell,
    // Which way an animal should run that runs by itself: toward a point, or on ahead.
    steer(x = null, z = null) {
      steering = x === null ? null : Math.atan2(x - state.playerX, z - state.playerZ);
    },
    canStand: ({ x, z }) => isTraversable(x, z, DUNGEON_ACTOR_PADDING),
    // test affordance mirroring __cryptTest.clearRoom
    clearRoom(roomId) {
      if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
      const guardians = livingEnemiesInRoom(roomId);
      for (const enemy of state.enemies.filter((foe) => !foe.dead && foe.roomId === roomId)) {
        enemy.hp = 0;
        enemy.dead = true;
        spawnLoot(enemy);
      }
      if (guardians.length > 0) combat.roomCleared(guardians.at(-1));
      return { ok: true, roomId };
    },
    // time / checkpoints / inspection
    tick,
    saveCheckpoint,
    loadCheckpoint,
    describe,
    describeFight,
    getEvents,
  };
}
