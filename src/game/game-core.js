// Headless simulation of Forgotten Crypt.
//
// The same rules that drive the rendered game (src/main.js) run here on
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
import { COMPANION_PADDING, chooseVictim, companionMaxHp, leftBehind } from './companions.js';
import {
  ABILITY_SLOTS,
  needsTarget,
  normalizeHeroChoice,
  resolveKit,
} from './heroes.js';
import { experienceFrom, learnBlock, pointsSpent, progressFrom } from './skill-tree.js';
import {
  CONSUMABLE_HEAL,
  DUNGEON_ENTRANCE,
  EXIT_POSITION,
  INTERACT_RADII,
  ROOM_ENTRY_CLEARANCE,
  applyChestRewards,
  applyGateOpen,
  computeZoneNeighbors,
  difficultyMultipliers,
  evaluateChestBlock,
  evaluateGateOpen,
  findRoomAt,
  findZoneAt,
  gateCrossing,
  gateTravelsAlongZ,
  gateWallPosition,
  isDisabled,
  isRunVictory,
  lootItemForProfile,
  resolveRoomEntry,
  runObjectivesComplete,
  shouldAutoLoot,
  tickStatuses,
  visibleZoneIdsFor,
  zoneContains,
} from './world-rules.js';

const MOVE_ARRIVE_DISTANCE = 0.35;
const SIM_STEP_SECONDS = 0.1;
const STEP_EPSILON = 1e-9;

export function createGameCore({
  worldData = WORLD_DATA,
} = {}) {
  const map = worldData.map;
  const zones = [...map.rooms, ...map.corridors];
  const corridorZoneIds = new Set(map.corridors);
  const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
  const roomIds = new Set(map.rooms.map((room) => room.id));
  const roomBranch = worldData.roomBranch;
  const { heroes } = worldData;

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

  function makeEnemyList(difficultyId) {
    const { enemyHpMult } = difficultyMultipliers(difficultyId, worldData.difficulties);
    return worldData.enemySpawns.map((spawn) => {
      const profile = worldData.enemyProfiles[spawn.profileKey];
      const scaledMaxHp = Math.round(spawn.maxHp * enemyHpMult);
      return {
        id: spawn.id,
        name: spawn.name,
        profileKey: spawn.profileKey,
        roomId: spawn.roomId,
        x: spawn.position[0],
        z: spawn.position[1],
        hp: scaledMaxHp,
        maxHp: scaledMaxHp,
        dead: false,
        lootDropped: false,
        awake: false,
        frozenTimer: 0,
        burnTimer: 0,
        burnDps: 0,
        burnTickAccum: 0,
        burnCarry: 0,
        stunTimer: 0,
        slowTimer: 0,
        // The headless core never fills this in; combat.js looks at it when an
        // ability interrupts.
        pendingEnemyAttack: null,
        // First swing comes after the profile windup, like production.
        attackTimer: profile?.windup ?? 0,
      };
    });
  }

  function makeState() {
    const choice = normalizeHeroChoice(heroes);
    const { maxHp } = resolveKit(heroes, choice);
    return {
      mode: 'town',
      difficulty: 'standard',
      started: false,
      finished: false,
      failed: false,
      playerHp: maxHp,
      playerMaxHp: maxHp,
      playerBuffTimer: 0,
      ...choice,
      level: 1,
      signatureUnlocked: false,
      companions: [],
      combat: createCombatState(),
      actionCooldowns: Object.fromEntries(ABILITY_SLOTS.map((slot) => [slot, 0])),
      seals: { west: false, east: false },
      archiveKey: false,
      discoveredRooms: ['entrance'],
      currentRoomId: 'entrance',
      currentZoneId: null,
      openedChests: 0,
      inventory: Array(6).fill(null),
      equippedSlot: null,
      interactionCount: 0,
      lastInteraction: null,
      elapsed: 0,
      pendingTime: 0,
      trailTimer: 0,
      playerX: worldData.player.x,
      playerZ: worldData.player.z,
      enemies: makeEnemyList('standard'),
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
  let kit = resolveKit(heroes, state);

  // --- queries ---------------------------------------------------------------

  function livingEnemiesInRoom(roomId) {
    return state.enemies.filter((enemy) => !enemy.dead && enemy.roomId === roomId);
  }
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

  const enemyAccessible = (enemy) => state.visibleZoneIds.includes(enemy.roomId);
  const chestById = (id) => state.chests.find((chest) => chest.id === id) ?? null;
  const gateByCorridor = (corridorId) => state.gates.find((gate) => gate.corridorId === corridorId) ?? null;

  function gatePosition(gate) {
    const room = zoneById.get(state.currentRoomId);
    const adjoiningRoom = zoneById.get(gate.roomIds.find((id) => id !== room.id));
    return gateWallPosition(zoneById.get(gate.corridorId), room, adjoiningRoom, gateTravelsAlongZ(room, adjoiningRoom));
  }

  function equippedDefinition() {
    const itemId = state.equippedSlot === null ? null : state.inventory[state.equippedSlot];
    return itemId ? worldData.items[itemId] : null;
  }

  const progress = (run = state) => progressFrom(heroes.levels, experienceFrom(run.enemies, { ...worldData, difficulty: run.difficulty }));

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

  function placeCompanion(companion) {
    companion.x = state.playerX;
    companion.z = state.playerZ;
  }

  const eventNames = {
    'enemy-hit': ({ enemy, amount, slot, source, label }) => ['enemy-damaged', {
      target: enemy.id, action: slot ?? label ?? source, damage: amount, hp: enemy.hp,
    }],
    'level-up': ({ level }) => ['level-up', { level }],
    'last-stand': () => ['last-stand', {}],
    'enemy-status': ({ enemy, status }) => ['enemy-status', { target: enemy.id, status }],
    'enemy-killed': ({ enemy }) => ['enemy-killed', { target: enemy.id, profileKey: enemy.profileKey }],
    'hero-healed': ({ amount, source }) => ['healed', { restored: amount, source }],
    warded: ({ seconds }) => ['buff-active', { duration: seconds }],
    'hero-hit': ({ amount, absorbed, from }) => (absorbed
      ? ['damage-absorbed', { from }]
      : ['player-damaged', { from, damage: amount, hp: state.playerHp }]),
    'companion-up': ({ companion }) => ['companion-up', { companion: companion.uid }],
    'companion-down': ({ companion }) => ['companion-down', { companion: companion.uid }],
    'companion-hit': ({ companion, amount, from }) => ['companion-damaged', { companion: companion.uid, from, damage: amount }],
    'room-cleared': ({ signatureEarned }) => ['room-cleared', { signatureEarned }],
  };

  const combat = createCombat({
    getState: () => state,
    getKit: () => kit,
    getRelic: equippedDefinition,
    getLevel: () => progress().level,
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
      pushEnemy: (enemy, dx, dz) => walkInSteps(enemy, dx, dz),
      putCompanion: (companion, x, z) => Object.assign(companion, { x, z }),
      heading: () => null,
    },
    emit(type, payload) {
      if (type === 'enemy-killed') spawnLoot(payload.enemy);
      if (Object.hasOwn(eventNames, type)) record(...eventNames[type](payload));
      if (type === 'hero-down') {
        state.failed = true;
        record('run-finished', { success: false });
      }
    },
  });

  function cooldownWait(action) {
    const remaining = state.actionCooldowns[action];
    if (remaining <= STEP_EPSILON) return 0;
    const steps = Math.ceil((remaining - STEP_EPSILON) / SIM_STEP_SECONDS);
    return Math.max(0, steps * SIM_STEP_SECONDS - state.pendingTime);
  }

  // --- internal transitions ----------------------------------------------------

  function enterDungeon() {
    if (state.mode === 'dungeon') return;
    state.mode = 'dungeon';
    state.started = false;
    state.trailTimer = 0;
    // Mirrors the rendered trail: the actor always arrives at the entrance
    // vault door, regardless of where they stood in Ravenrest.
    state.playerX = DUNGEON_ENTRANCE.x;
    state.playerZ = DUNGEON_ENTRANCE.z;
    state.currentRoomId = 'entrance';
    state.currentZoneId = 'entrance';
    state.discoveredRooms = ['entrance'];
    recomputeVisibleZones();
    combat.resetCompanions();
    record('dungeon-entered', { position: { x: state.playerX, z: state.playerZ } });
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
    if (!state.discoveredRooms.includes(transition.roomId)) state.discoveredRooms.push(transition.roomId);
    recomputeVisibleZones();
    leftBehind(state.companions, zoneById.get(transition.roomId), (companion) => companion).forEach(placeCompanion);
    record('room-entered', { roomId: transition.roomId });
  }

  function spawnLoot(enemy) {
    if (enemy.lootDropped) return;
    enemy.lootDropped = true;
    const itemId = lootItemForProfile(enemy.profileKey);
    const drop = {
      id: `${enemy.id}-loot`,
      itemId,
      x: enemy.x,
      z: enemy.z,
      collected: false,
    };
    state.loot.push(drop);
    record('loot-dropped', { itemId, from: enemy.id });
  }

  // --- semantic actions ----------------------------------------------------------

  function startNewGame() {
    state = makeState();
    kit = resolveKit(heroes, state);
    events = [];
    record('game-started');
    return { ok: true };
  }

  function talkTo(role) {
    if (state.mode !== 'town' || state.finished || state.failed) {
      return { ok: false, reason: 'not-in-town' };
    }
    if (state.trailTimer > 0) return { ok: false, reason: 'trail-pending' };
    const npc = worldData.town.npcs.find((candidate) => candidate.role === role)
      ?? worldData.town.npcs.find((candidate) => candidate.name === role);
    if (!npc) return { ok: false, reason: 'no-such-npc' };
    const [x, z] = npc.position;
    const distance = Math.hypot(state.playerX - x, state.playerZ - z);
    if (distance > INTERACT_RADII.npc) {
      return { ok: false, reason: 'out-of-range', distance };
    }
    state.interactionCount += 1;
    state.lastInteraction = { kind: 'npc', id: npc.name };
    if (npc.role === 'Hunter') {
      // The rendered game opens the trail after a short delay; here that delay
      // is explicit state consumed by tick().
      state.trailTimer = 0.9;
      record('trail-offered', { npc: npc.name });
    } else {
      record('dialogue', { npc: npc.name });
    }
    return { ok: true, npc: npc.name, kind: 'npc' };
  }

  function moveTo(x, z) {
    const maxSteps = 20000;
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, reason: 'invalid-position' };
    const mode = state.mode;
    const position = () => ({ x: state.playerX, z: state.playerZ });
    for (let stepIndex = 0; stepIndex < maxSteps; stepIndex += 1) {
      const point = position();
      const dx = x - point.x;
      const dz = z - point.z;
      const distance = Math.hypot(dx, dz);
      if (distance < MOVE_ARRIVE_DISTANCE) {
        updateProgression();
        checkVictory();
        return { ok: true, steps: stepIndex, position: point };
      }
      const speed = worldData.player.speed * 1.15 * combat.moveSpeedMult();
      const step = Math.min(distance, speed * SIM_STEP_SECONDS);
      stepActorWithinMap(point, (dx / distance) * step, (dz / distance) * step,
        navigation.modeBounds(), isTraversable, DUNGEON_ACTOR_PADDING);
      if (distance - Math.hypot(x - point.x, z - point.z) <= STEP_EPSILON) break;
      state.started = true;
      state.playerX = point.x;
      state.playerZ = point.z;
      updateProgression();
      tick(SIM_STEP_SECONDS);
      if (state.mode !== mode) return { ok: false, reason: 'scene-changed', position: position() };
      if (state.failed) return { ok: false, reason: 'run-over', position: position() };
      if (state.finished) return { ok: true, steps: stepIndex + 1, position: position() };
    }
    return { ok: false, reason: 'unreachable', position: position() };
  }

  function gateOpenVerdict(gate) {
    return evaluateGateOpen({
      gate,
      currentRoomId: state.currentRoomId,
      livingInRoomCount: livingEnemiesInRoom(state.currentRoomId).length,
      crossing: gateCrossing({
        x: state.playerX, z: state.playerZ, room: zoneById.get(state.currentRoomId), gates: state.gates,
      }),
      seals: state.seals,
      archiveKey: state.archiveKey,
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
    const slot = state.inventory.findIndex((itemId) => itemId === null);
    if (slot < 0) {
      record('loot-blocked', { dropId: drop.id, reason: 'backpack-full' });
      return { ok: false, reason: 'backpack-full' };
    }
    drop.collected = true;
    state.inventory[slot] = drop.itemId;
    record('loot-collected', { itemId: drop.itemId, slot });
    return { ok: true, itemId: drop.itemId, slot };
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
    if (summary.kind === 'seal') combat.revive('seal');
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
    // Without a target, the hero goes for whoever combat.js picks, as in the client.
    const chosen = targetId === null ? combat.pickTarget(slot) : state.enemies.find((enemy) => enemy.id === targetId) ?? null;
    const target = needsTarget(ability) ? chosen : null;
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
    combat.begin(slot);
    combat.release(slot, target);
    state.started = true;
    return { ok: true, action: slot };
  }

  function setHero(heroId, { signatureId = null } = {}) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (state.mode !== 'town' || state.trailTimer > 0) return { ok: false, reason: 'locked-in-dungeon' };
    if (!Object.hasOwn(heroes.roster, heroId)) return { ok: false, reason: 'unknown-hero' };
    Object.assign(state, normalizeHeroChoice(heroes, { heroId, signatureId }));
    kit = resolveKit(heroes, state);
    state.playerMaxHp = kit.maxHp;
    state.playerHp = kit.maxHp;
    record('hero-chosen', { heroId, signatureId: state.signatureId });
    return { ok: true, heroId };
  }

  function learnSkill(skillId) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    const reason = learnBlock(kit.hero, { learned: state.learned, points: progress().points }, skillId);
    if (reason) return { ok: false, reason };
    state.learned = [...state.learned, skillId];
    kit = resolveKit(heroes, state);
    combat.kitChanged();
    record('skill-learned', { skillId });
    return { ok: true, skillId };
  }

  function setDifficulty(difficultyId) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (state.mode !== 'town') return { ok: false, reason: 'locked-in-dungeon' };
    if (typeof difficultyId !== 'string' || !Object.hasOwn(worldData.difficulties ?? {}, difficultyId)) {
      return { ok: false, reason: 'unknown-difficulty' };
    }
    state.difficulty = difficultyId;
    state.enemies = makeEnemyList(difficultyId);
    record('difficulty-changed', { difficulty: difficultyId });
    return { ok: true, difficulty: difficultyId };
  }

  function equip(slot) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (!Number.isInteger(slot) || slot < 0 || slot >= state.inventory.length) {
      return { ok: false, reason: 'invalid-slot' };
    }
    const itemId = state.inventory[slot];
    if (!itemId) return { ok: false, reason: 'empty-slot' };
    // Mirrors useInventorySlot(): consumables are drunk, not equipped.
    if (worldData.items[itemId]?.kind !== 'equipment') {
      return { ok: false, reason: 'not-equipment', itemId };
    }
    // Production toggles the slot on re-select.
    state.equippedSlot = state.equippedSlot === slot ? null : slot;
    record('equipped', { itemId, slot });
    return { ok: true, itemId, slot };
  }

  // Puts an item on the floor, where it stays until someone asks for it.
  function discard(slot) {
    if (state.mode !== 'dungeon' || state.finished || state.failed) return { ok: false, reason: 'not-in-dungeon' };
    if (!Number.isInteger(slot) || slot < 0 || slot >= state.inventory.length) return { ok: false, reason: 'invalid-slot' };
    const itemId = state.inventory[slot];
    if (!itemId) return { ok: false, reason: 'empty-slot' };
    state.inventory[slot] = null;
    if (state.equippedSlot === slot) state.equippedSlot = null;
    state.loot.push({
      id: `discarded-${state.loot.length}`, itemId, x: state.playerX, z: state.playerZ, collected: false, discarded: true,
    });
    record('item-discarded', { itemId, slot });
    return { ok: true, itemId, slot };
  }

  function consume(slot) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (!Number.isInteger(slot) || slot < 0 || slot >= state.inventory.length) {
      return { ok: false, reason: 'invalid-slot' };
    }
    const itemId = state.inventory[slot];
    const item = itemId ? worldData.items[itemId] : null;
    if (!item || item.kind !== 'consumable') return { ok: false, reason: 'not-consumable' };
    if (state.playerHp >= state.playerMaxHp) return { ok: false, reason: 'hp-full' };
    const restored = Math.min(CONSUMABLE_HEAL, state.playerMaxHp - state.playerHp);
    state.playerHp += restored;
    state.inventory[slot] = null;
    record('consumed', { itemId, restored, slot });
    return { ok: true, itemId, restored };
  }

  // Mirrors interact()'s priority and radii exactly.
  function interact() {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (state.mode === 'town') {
      // Production talks to the nearest NPC of any role, not just the hunter.
      const npc = worldData.town.npcs
        .map((candidate) => ({
          candidate,
          d: Math.hypot(state.playerX - candidate.position[0], state.playerZ - candidate.position[1]),
        }))
        .sort((a, b) => a.d - b.d)[0];
      if (npc && npc.d <= INTERACT_RADII.npc) return talkTo(npc.candidate.role);
      return { ok: false, reason: 'nothing-nearby' };
    }
    state.started = true;
    const distanceTo = (x, z) => Math.hypot(state.playerX - x, state.playerZ - z);
    let blockedLoot = null;
    // Interact targets in production priority order: loot, chest, gate.
    const targets = [
      {
        kind: 'loot',
        radius: INTERACT_RADII.loot,
        items: state.loot.filter((drop) => !drop.collected),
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
    ];
    for (const { kind, radius, items, position, usable, act, lastInteraction } of targets) {
      const nearest = items
        .map((item) => {
          const { x, z } = position(item);
          return { item, d: distanceTo(x, z) };
        })
        .sort((a, b) => a.d - b.d)[0];
      if (!nearest || nearest.d > radius) continue;
      if (kind === 'loot' && !shouldAutoLoot({
        itemId: nearest.item.itemId,
        kind: worldData.items[nearest.item.itemId].kind,
        inventory: state.inventory,
        discarded: nearest.item.discarded,
      })) {
        blockedLoot = nearest.item;
        continue;
      }
      if (blockedLoot && !usable(nearest.item)) continue;
      const outcome = act(nearest.item);
      if (outcome.ok) {
        state.interactionCount += 1;
        state.lastInteraction = lastInteraction(nearest.item);
      }
      return { ...outcome, kind };
    }
    if (blockedLoot) return { ...collectLoot(blockedLoot), kind: 'loot' };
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
      for (const enemy of state.enemies) if (!enemy.dead) tickStatuses(enemy, delta);
      combat.tickBurns(delta);
      combat.updateCompanions(delta, state.enemies.filter((enemy) => !enemy.dead && enemy.awake && enemyAccessible(enemy)));
    }
    simulateEnemyAttacks(delta);
  }

  // Deterministic defense model: enemies hold their spawn position, wake inside
  // leash range, and swing on their profile cooldown at whoever is closest once
  // that victim stands within attack range. A fallen hero fails the run, so the
  // loss path is exercisable.
  function simulateEnemyAttacks(delta) {
    if (state.mode !== 'dungeon' || state.finished || state.failed) return;
    for (const enemy of state.enemies) {
      if (enemy.dead || !enemyAccessible(enemy)) continue;
      const profile = worldData.enemyProfiles[enemy.profileKey];
      const victim = chooseVictim(
        enemy,
        combat.victimsFor(enemy),
        (entity) => (entity === 'hero' ? heroPoint() : entity),
      );
      const point = victim === 'hero' ? heroPoint() : victim;
      const distance = Math.hypot(point.x - enemy.x, point.z - enemy.z);
      if (distance > profile.leash) {
        enemy.awake = false;
        continue;
      }
      enemy.awake = true;
      if (isDisabled(enemy) || distance > profile.attackRange) continue;
      enemy.attackTimer -= delta;
      if (enemy.attackTimer > STEP_EPSILON) continue;
      enemy.attackTimer += profile.attackCooldown;
      combat.hurt(victim, profile.damage, { from: enemy.id, attacker: enemy });
      if (state.failed) return;
    }
  }

  function checkVictory() {
    if (state.mode !== 'dungeon' || state.finished || state.failed) return;
    const objectivesComplete = objectivesAreComplete();
    const distanceToExit = Math.hypot(state.playerX - EXIT_POSITION.x, state.playerZ - EXIT_POSITION.z);
    if (isRunVictory({ objectivesComplete, distanceToExit })) {
      state.finished = true;
      record('run-finished', { success: true, objectivesComplete, distanceToExit });
    }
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
      checkVictory();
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
    restored.difficulty ??= 'standard';
    const initial = makeState();
    validateCheckpointShape(restored, {
      ...initial,
      discoveredRooms: [],
      visibleZoneIds: [],
      companions: [],
      heroId: '',
      signatureId: '',
      learned: [],
    });
    if (typeof restored.difficulty !== 'string' || !Object.hasOwn(worldData.difficulties ?? {}, restored.difficulty)) {
      throw new TypeError('Invalid checkpoint difficulty');
    }
    const choice = normalizeHeroChoice(heroes, restored);
    if (['heroId', 'signatureId', 'learned'].some((key) => JSON.stringify(choice[key]) !== JSON.stringify(restored[key]))
      || pointsSpent(heroes.roster[choice.heroId], restored.learned) > progress(restored).points) {
      throw new TypeError('Invalid checkpoint hero');
    }
    const restoredKit = resolveKit(heroes, restored);
    const { enemyHpMult, enemyDamageMult } = difficultyMultipliers(restored.difficulty, worldData.difficulties);
    for (const companion of restored.companions) {
      validateCheckpointShape(companion, {
        uid: '', kind: '', hp: 0, maxHp: 0, down: false, cooldown: 0, windup: 0, stuck: 0, following: false, x: 0, z: 0,
      }, 'companions');
      const { kind, hp, maxHp, remaining, cooldown, windup, stuck } = companion;
      if (!Object.hasOwn(restoredKit.companions, kind) || maxHp !== companionMaxHp(restoredKit, kind, enemyDamageMult)
        || hp < 0 || hp > maxHp || cooldown < 0 || windup < 0 || stuck < 0
        || !(remaining === null || (Number.isFinite(remaining) && remaining > 0))) {
        throw new TypeError('Invalid checkpoint companion');
      }
    }
    for (const drop of restored.loot) {
      validateCheckpointShape(drop, { id: '', itemId: '', x: 0, z: 0, collected: false }, 'loot');
      if (!Object.hasOwn(worldData.items, drop.itemId)) throw new TypeError('Invalid checkpoint loot item');
    }
    const log = history ?? [];
    validateCheckpointShape(log, [], 'events');
    for (const event of log) validateCheckpointShape(event, { t: 0, type: '' }, 'event');
    const equipped = restored.equippedSlot;
    const openGates = restored.gates.filter((gate) => gate.open);
    if (
      (equipped !== null && (!Number.isInteger(equipped) || equipped < 0 || equipped >= restored.inventory.length
        || worldData.items[restored.inventory[equipped]]?.kind !== 'equipment'))
      || Array.from(restored.inventory).some((itemId) =>
        itemId !== null && (typeof itemId !== 'string' || !Object.hasOwn(worldData.items, itemId)))
      || !['town', 'dungeon'].includes(restored.mode)
      || !roomIds.has(restored.currentRoomId) || (restored.currentZoneId !== null && !zoneById.has(restored.currentZoneId))
      || Array.from(restored.discoveredRooms).some((id) => !roomIds.has(id))
      || Array.from(restored.visibleZoneIds).some((id) => !zoneById.has(id))
      || restored.playerMaxHp !== restoredKit.maxHp || restored.playerHp < 0 || restored.playerHp > restored.playerMaxHp
      || restored.pendingTime < 0 || restored.pendingTime >= SIM_STEP_SECONDS
      || ABILITY_SLOTS.some((slot) => restored.actionCooldowns[slot] < 0)
      || restored.enemies.length !== initial.enemies.length || restored.enemies.some((enemy, index) => {
        const expectedEnemyMaxHp = Math.round(worldData.enemySpawns[index].maxHp * enemyHpMult);
        return enemy.id !== initial.enemies[index].id || enemy.roomId !== initial.enemies[index].roomId
          || enemy.profileKey !== initial.enemies[index].profileKey || enemy.maxHp !== expectedEnemyMaxHp
          || enemy.hp < 0 || enemy.hp > enemy.maxHp;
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
    if (restored.failed !== (restored.playerHp === 0)
      || ((restored.failed || restored.finished) && restored.mode !== 'dungeon')
      || (restored.finished && (restored.failed || !isRunVictory({
        objectivesComplete: objectivesAreComplete(restored),
        distanceToExit: Math.hypot(restored.playerX - EXIT_POSITION.x, restored.playerZ - EXIT_POSITION.z),
      })))) {
      throw new TypeError('Invalid checkpoint outcome');
    }
    // Older clearRoom fixtures marked deaths without clearing vitality.
    for (const enemy of restored.enemies) {
      if (enemy.dead) enemy.hp = 0;
    }
    if (restored.mode === 'dungeon') restored.trailTimer = 0;
    state = restored;
    state.level = progress().level;
    kit = restoredKit;
    events = log;
    return { ok: true };
  }
  // --- structured state / debug representation ---------------------------------------

  function objectivesAreComplete(run = state) {
    return runObjectivesComplete({
      seals: run.seals,
      archiveKey: run.archiveKey,
      wardenSpoilsOpened: run.chests.find((chest) => chest.id === 'warden-spoils')?.opened,
      livingEnemyCount: run.enemies.filter((enemy) => !enemy.dead).length,
    });
  }

  function describe() {
    return structuredClone({
      mode: state.mode,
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
        buffTimer: state.playerBuffTimer,
        cooldowns: Object.fromEntries(ABILITY_SLOTS.map((slot) => [slot, cooldownWait(slot)])),
        inventory: [...state.inventory],
        equippedSlot: state.equippedSlot,
      },
      hero: {
        id: state.heroId,
        signatureId: state.signatureId,
        learned: [...state.learned],
        signatureUnlocked: state.signatureUnlocked,
        ...progress(),
        pointsLeft: progress().points - pointsSpent(kit.hero, state.learned),
      },
      companions: state.companions.map(({ uid, kind, hp, maxHp, down, x, z }) => ({ uid, kind, hp, maxHp, down, x, z })),
      effects: { ...state.combat },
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
      enemies: state.enemies.map((enemy) => ({
        id: enemy.id,
        name: enemy.name,
        profileKey: enemy.profileKey,
        roomId: enemy.roomId,
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        dead: enemy.dead,
        frozenTimer: enemy.frozenTimer,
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
        wardenRelicObtained: state.inventory.includes('wardenRelic'),
        wardenSpoilsOpened: Boolean(chestById('warden-spoils')?.opened),
        complete: objectivesAreComplete(),
      },
      interactionCount: state.interactionCount,
      lastInteraction: state.lastInteraction ? { ...state.lastInteraction } : null,
    });
  }

  const getEvents = () => structuredClone(events);

  return {
    // semantic actions
    startNewGame,
    talkTo,
    moveTo,
    interact,
    openGate,
    useAction,
    discard,
    equip,
    consume,
    setDifficulty,
    setHero,
    learnSkill,
    // test affordance mirroring __cryptTest.clearRoom
    clearRoom(roomId) {
      if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
      const guardians = livingEnemiesInRoom(roomId);
      for (const enemy of guardians) {
        enemy.hp = 0;
        enemy.dead = true;
        spawnLoot(enemy);
      }
      if (guardians.length > 0) combat.roomCleared();
      return { ok: true, roomId };
    },
    // time / checkpoints / inspection
    tick,
    saveCheckpoint,
    loadCheckpoint,
    describe,
    getEvents,
  };
}
