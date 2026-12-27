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
import {
  checkRenewalEcho,
  cloneAllocation,
  computeSkillModifiers,
  consumeEmpowerForAction,
  createProcState,
  defaultAllocation,
  emptyAllocation,
  evaluateProcEvent,
  getClassSkillTree,
  importSkillBuild as parseImportedSkillBuild,
  pointsSpent,
  switchOathStaging,
  tickProcState,
  validateAllocation,
} from './skill-tree.js';
import {
  DUNGEON_ENTRANCE,
  EXIT_POSITION,
  ROOM_ENTRY_CLEARANCE,
  applyChestRewards,
  applyGateOpen,
  attackDamage,
  canModifySkillsInState,
  computeZoneNeighbors,
  difficultyMultipliers,
  effectiveActionCooldown,
  effectiveActionRange,
  effectiveConsumableHeal,
  effectiveFreezeDuration,
  effectiveHealAmount,
  effectiveIncomingDamage,
  effectiveMaxHp,
  effectiveMoveSpeed,
  effectiveRelicDamageMultiplier,
  effectiveWardDuration,
  evaluateChestBlock,
  findRoomAt,
  findZoneAt,
  evaluateGateOpen,
  gateCrossing,
  gateTravelsAlongZ,
  gateWallPosition,
  INTERACT_RADII,
  isRunVictory,
  lootItemForProfile,
  playerDamage,
  resolveRoomEntry,
  runObjectivesComplete,
  shouldAutoLoot,
  visibleZoneIdsFor,
  zoneContains,
} from './world-rules.js';
const MOVE_ARRIVE_DISTANCE = 0.35;
const SIM_STEP_SECONDS = 0.1;
const STEP_EPSILON = 1e-9;
const BURN_TICK_INTERVAL = 0.5;
const ISOLATED_RADIUS = 4.5;

export function createGameCore({
  worldData = WORLD_DATA,
} = {}) {
  const map = worldData.map;
  const zones = [...map.rooms, ...map.corridors];
  const corridorZoneIds = new Set(map.corridors);
  const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
  const roomIds = new Set(map.rooms.map((room) => room.id));
  const roomBranch = worldData.roomBranch;
  const classTree = getClassSkillTree(worldData);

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

  const actions = worldData.actions;
  const actionKeys = Object.keys(actions);

  let events = [];
  const record = (type, payload = {}) => {
    events.push({ t: Number(state.elapsed.toFixed(3)), type, ...payload });
  };

  let skillMods = computeSkillModifiers(classTree, defaultAllocation(classTree));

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
        slowTimer: 0,
        // First swing comes after the profile windup, like production.
        attackTimer: profile?.windup ?? 0,
      };
    });
  }

  function makeState() {
    const initialAllocation = defaultAllocation(classTree);
    const initialMods = computeSkillModifiers(classTree, initialAllocation);
    const maxHp = effectiveMaxHp(worldData.player.maxHp, initialMods);
    return {
      mode: 'town',
      difficulty: 'standard',
      started: false,
      finished: false,
      failed: false,
      playerHp: maxHp,
      playerMaxHp: maxHp,
      playerBuffTimer: 0,
      skillAllocation: initialAllocation,
      procState: createProcState(),
      actionCooldowns: Object.fromEntries(actionKeys.map((key) => [key, 0])),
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

  // Equipment & skill rules (mirrors main.js): equipped relics and precomputed
  // flat skillMods scale damage, cooldowns, ranges, and vitality identically.
  function equippedDefinition() {
    const itemId = state.equippedSlot === null ? null : state.inventory[state.equippedSlot];
    return itemId ? worldData.items[itemId] : null;
  }
  const itemDamageMultiplier = (action) => effectiveRelicDamageMultiplier(equippedDefinition(), action, skillMods);
  function baseCooldownFor(action) {
    if (action === 'signature') return skillMods.signature?.cooldown ?? actions.signature.cooldown;
    return actions[action].cooldown;
  }
  const actionCooldownFor = (action) => effectiveActionCooldown(baseCooldownFor(action), action, equippedDefinition(), skillMods);
  function actionRangeFor(action) {
    if (action === 'signature') {
      const base = skillMods.signature?.range ?? actions.signature.range;
      return effectiveActionRange(base, 'signature', skillMods);
    }
    return effectiveActionRange(actions[action].range, action, skillMods);
  }

  function recomputeSkills({ preserveHpRatio = true } = {}) {
    skillMods = computeSkillModifiers(classTree, state.skillAllocation);
    const oldMax = Math.max(1, state.playerMaxHp);
    const nextMax = effectiveMaxHp(worldData.player.maxHp, skillMods);
    state.playerMaxHp = nextMax;
    if (preserveHpRatio && state.playerHp > 0) {
      state.playerHp = Math.min(nextMax, Math.max(1, Math.round((state.playerHp / oldMax) * nextMax)));
    } else {
      state.playerHp = Math.min(nextMax, state.playerHp);
    }
    for (const key of actionKeys) {
      if (state.actionCooldowns[key] > 0) {
        state.actionCooldowns[key] = Math.min(state.actionCooldowns[key], actionCooldownFor(key));
      }
    }
  }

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
    skillMods = computeSkillModifiers(classTree, state.skillAllocation);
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
      const speed = effectiveMoveSpeed(worldData.player.speed * 1.15, {
        buffed: state.playerBuffTimer > 0,
        skillMods,
        procSpeedPct: state.procState.speedBuff?.speedPct ?? 0,
      });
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
    const summary = applyChestRewards(state, chest, actionKeys, skillMods);
    record('chest-opened', { chestId: chest.id, kind: summary.kind, healed: summary.healed });
    return { ok: true, chestId: chest.id, summary };
  }

  function shaveCooldowns(actionList, seconds) {
    for (const act of actionList ?? []) {
      if (state.actionCooldowns[act] !== undefined) {
        state.actionCooldowns[act] = Math.max(0, state.actionCooldowns[act] - seconds);
      }
    }
  }

  function healPlayerFlat(amount, source) {
    if (amount <= 0 || state.playerHp >= state.playerMaxHp) return 0;
    const restored = Math.min(amount, state.playerMaxHp - state.playerHp);
    state.playerHp += restored;
    record('healed', { restored, source });
    return restored;
  }

  function applyBurn(target, burnDamage, burnDuration) {
    if (!target || target.dead || burnDamage <= 0 || burnDuration <= 0) return;
    target.burnTimer = burnDuration;
    target.burnDps = burnDamage / burnDuration;
    target.burnTickAccum = 0;
  }

  function applyProcOutcomes(outcomes, context = {}) {
    for (const out of outcomes) {
      record('proc-triggered', { procId: out.procId, kind: out.kind });
      if (out.kind === 'speedAndHeal') {
        healPlayerFlat(out.healFlat, out.procName);
      } else if (out.kind === 'healAndShave') {
        healPlayerFlat(out.healFlat, out.procName);
        shaveCooldowns(out.shaveActions, out.shaveSeconds);
      } else if (out.kind === 'reflectAndShave') {
        if (context.attacker && !context.attacker.dead && out.reflectDamage > 0) {
          killEnemy(context.attacker, 'riposte', out.reflectDamage);
        }
        shaveCooldowns(out.shaveActions, out.shaveSeconds);
      } else if (out.kind === 'refundAndHeal') {
        if (context.action && state.actionCooldowns[context.action] > 0) {
          state.actionCooldowns[context.action] = Math.max(
            0,
            state.actionCooldowns[context.action] * (1 - out.refundFraction),
          );
        }
        healPlayerFlat(out.healFlat, out.procName);
      } else if (out.kind === 'shaveAndEmpower') {
        shaveCooldowns(out.shaveActions, out.shaveSeconds);
      }
    }
  }

  function isEnemyIsolated(target) {
    return !state.enemies.some((other) => (
      other !== target
      && !other.dead
      && enemyAccessible(other)
      && Math.hypot(other.x - target.x, other.z - target.z) <= ISOLATED_RADIUS
    ));
  }

  function targetCombatState(target) {
    return {
      frozen: target.frozenTimer > STEP_EPSILON,
      burning: target.burnTimer > STEP_EPSILON,
      isolated: isEnemyIsolated(target),
      hpRatio: target.maxHp > 0 ? target.hp / target.maxHp : 1,
    };
  }

  function nearbyEnemies(centerX, centerZ, radius, exclude = null) {
    return state.enemies
      .filter((enemy) => enemy !== exclude && !enemy.dead && enemyAccessible(enemy))
      .map((enemy) => ({ enemy, d: Math.hypot(enemy.x - centerX, enemy.z - centerZ) }))
      .filter(({ d }) => d <= radius)
      .sort((a, b) => a.d - b.d)
      .map(({ enemy }) => enemy);
  }

  function killEnemy(target, action, damage) {
    const wasBurning = target.burnTimer > STEP_EPSILON;
    target.hp = Math.max(0, target.hp - damage);
    record('enemy-damaged', { target: target.id, action, damage, hp: target.hp });
    if (target.hp > 0) return false;
    target.dead = true;
    target.frozenTimer = 0;
    target.burnTimer = 0;
    target.burnDps = 0;
    target.slowTimer = 0;
    record('enemy-killed', { target: target.id, profileKey: target.profileKey });
    spawnLoot(target);
    applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'kill' }));
    if (wasBurning) {
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'killBurning' }));
    }
    return true;
  }

  function triggerGlacialNovaPulse(sig, isFree = false) {
    const radius = (sig?.radius ?? 4.5) + (skillMods.abilities.signature.radiusFlat ?? 0);
    const hits = nearbyEnemies(state.playerX, state.playerZ, radius);
    const empower = isFree ? null : consumeEmpowerForAction(state.procState, 'signature');
    for (const foe of hits) {
      const tState = targetCombatState(foe);
      const dmg = playerDamage(attackDamage('signature', foe.profileKey, sig), {
        buffed: state.playerBuffTimer > 0,
        itemMultiplier: itemDamageMultiplier('signature'),
        action: 'signature',
        skillMods,
        targetState: tState,
        empowerDmgPct: empower?.dmgPct ?? 0,
      });
      const shattered = tState.frozen && (skillMods.abilities.signature.vsFrozenDmgPct ?? 0) > 0;
      foe.frozenTimer = Math.max(
        foe.frozenTimer,
        effectiveFreezeDuration('signature', foe.profileKey, skillMods, sig),
      );
      killEnemy(foe, 'signature', dmg);
      if (shattered) {
        applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));
      }
    }
    const microWard = sig?.microWardDuration ?? 2.5;
    if (microWard > 0 && state.playerBuffTimer < microWard) {
      state.playerBuffTimer = microWard;
    }
    return hits.length;
  }

  function useAction(action, targetId = null) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (state.mode !== 'dungeon') return { ok: false, reason: 'not-in-dungeon' };
    if (typeof action !== 'string' || !Object.hasOwn(actions, action)) {
      return { ok: false, reason: 'unknown-action' };
    }
    const sig = skillMods.signature;
    const isSelfAoeSig = action === 'signature' && sig?.targetMode === 'selfAoe';
    const selfAction = action === 'heal' || action === 'buff' || isSelfAoeSig;
    let target = null;
    if (!selfAction) {
      target = state.enemies.find((enemy) => enemy.id === targetId) ?? null;
      if (!target || target.dead || !enemyAccessible(target)) {
        return { ok: false, reason: 'invalid-target' };
      }
    }
    const remaining = cooldownWait(action);
    if (remaining > 0) {
      record('action-blocked', { action, reason: 'cooldown', remaining });
      return { ok: false, reason: 'cooldown', remaining };
    }
    if (action === 'heal' && state.playerHp >= state.playerMaxHp) {
      return { ok: false, reason: 'hp-full' };
    }
    const effectiveRange = actionRangeFor(action);
    if (!selfAction) {
      const distance = Math.hypot(state.playerX - target.x, state.playerZ - target.z);
      if (distance > effectiveRange) {
        return { ok: false, reason: 'out-of-range', distance };
      }
    }

    if (action === 'heal') {
      const restored = Math.min(
        effectiveHealAmount(state.playerMaxHp, skillMods),
        state.playerMaxHp - state.playerHp,
      );
      state.playerHp += restored;
      record('healed', { restored, source: 'Heal' });
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'healCast' }));
    } else if (action === 'buff') {
      const duration = effectiveWardDuration(skillMods);
      state.playerBuffTimer = duration;
      record('buff-active', { duration });
      const buffMod = skillMods.abilities.buff;
      if (buffMod.wardOtherCooldownShave > 0) {
        shaveCooldowns(actionKeys.filter((k) => k !== 'buff'), buffMod.wardOtherCooldownShave);
      }
      if (buffMod.wardChillRadius > 0 && buffMod.wardChillDuration > 0) {
        for (const foe of nearbyEnemies(state.playerX, state.playerZ, buffMod.wardChillRadius)) {
          foe.slowTimer = Math.max(foe.slowTimer, buffMod.wardChillDuration);
        }
      }
    } else if (isSelfAoeSig) {
      if (sig.id === 'glacialNova') {
        triggerGlacialNovaPulse(sig, false);
      } else {
        // Whirlwind Cleave
        const sigMod = skillMods.abilities.signature;
        const radius = sig.radius + (sigMod.radiusFlat ?? 0);
        const empower = consumeEmpowerForAction(state.procState, 'signature');
        const hits = nearbyEnemies(state.playerX, state.playerZ, radius);
        let hitCount = 0;
        for (const foe of hits) {
          const tState = targetCombatState(foe);
          const dmg = playerDamage(attackDamage('signature', foe.profileKey, sig), {
            buffed: state.playerBuffTimer > 0,
            itemMultiplier: itemDamageMultiplier('signature'),
            action: 'signature',
            skillMods,
            targetState: tState,
            empowerDmgPct: empower?.dmgPct ?? 0,
          });
          const shattered = tState.frozen && (sigMod.vsFrozenDmgPct ?? 0) > 0;
          killEnemy(foe, 'signature', dmg);
          hitCount += 1;
          if (shattered) applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));
          if (sigMod.doubleStrikePct > 0 && !foe.dead) {
            const secondDmg = Math.max(1, Math.round(dmg * sigMod.doubleStrikePct));
            killEnemy(foe, 'signature', secondDmg);
          }
        }
        if (sigMod.extendWardOnMultiHit > 0 && state.playerBuffTimer > 0 && hitCount >= sigMod.multiHitThreshold) {
          state.playerBuffTimer += sigMod.extendWardOnMultiHit;
        }
        if (sigMod.healPerHit > 0 && hitCount > 0) {
          healPlayerFlat(Math.min(sigMod.healPerHitCap || Infinity, hitCount * sigMod.healPerHit), 'Crimson Tempest');
        }
      }
    } else if (action === 'signature' && sig?.targetMode === 'targetAoe') {
      // Pyroclasm
      const sigMod = skillMods.abilities.signature;
      const radius = sig.radius + (sigMod.radiusFlat ?? 0);
      const empower = consumeEmpowerForAction(state.procState, 'signature');
      const blastTargets = [target, ...nearbyEnemies(target.x, target.z, radius, target)];
      for (const foe of blastTargets) {
        const tState = targetCombatState(foe);
        const dmg = playerDamage(attackDamage('signature', foe.profileKey, sig), {
          buffed: state.playerBuffTimer > 0,
          itemMultiplier: itemDamageMultiplier('signature'),
          action: 'signature',
          skillMods,
          targetState: tState,
          empowerDmgPct: empower?.dmgPct ?? 0,
        });
        const shattered = tState.frozen && (sigMod.vsFrozenDmgPct ?? 0) > 0;
        let detonateBonus = 0;
        if (sigMod.detonateBurnPct > 0 && foe.burnTimer > STEP_EPSILON && foe.burnDps > 0) {
          detonateBonus = Math.round(foe.burnTimer * foe.burnDps * sigMod.detonateBurnPct);
          foe.burnTimer = 0;
        }
        killEnemy(foe, 'signature', dmg + detonateBonus);
        if (shattered) applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));
        if (!foe.dead) {
          const burnDmg = Math.max(sig.burnDamage ?? 0, skillMods.abilities.fire.burnDamage ?? 0);
          const burnDur = sig.burnDuration ?? skillMods.abilities.fire.burnDuration ?? 4;
          if (burnDmg > 0) applyBurn(foe, burnDmg, burnDur);
          if (sigMod.slowDuration > 0) foe.slowTimer = Math.max(foe.slowTimer, sigMod.slowDuration);
        }
      }
    } else {
      // Sword, Fire, or Frostbolt
      const empower = consumeEmpowerForAction(state.procState, action);
      const am = skillMods.abilities[action];
      const tState = targetCombatState(target);
      const damage = playerDamage(attackDamage(action, target.profileKey), {
        buffed: state.playerBuffTimer > 0,
        itemMultiplier: itemDamageMultiplier(action),
        action,
        skillMods,
        targetState: tState,
        empowerDmgPct: empower?.dmgPct ?? 0,
      });
      const shattered = action !== 'freeze' && tState.frozen && (am?.vsFrozenDmgPct ?? 0) > 0;
      let detonateBonus = 0;
      if (action === 'fire' && empower && am.empoweredDetonateBurnPct > 0 && target.burnTimer > STEP_EPSILON) {
        detonateBonus = Math.round(target.burnTimer * target.burnDps * am.empoweredDetonateBurnPct);
        target.burnTimer = 0;
      }
      if (action === 'freeze') {
        target.frozenTimer = Math.max(
          target.frozenTimer,
          effectiveFreezeDuration('freeze', target.profileKey, skillMods),
        );
      }
      killEnemy(target, action, damage + detonateBonus);
      if (shattered) applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'shatter' }));

      if (action === 'sword' && am.cleaveCount > 0 && am.cleavePct > 0) {
        const cleaved = nearbyEnemies(target.x, target.z, am.cleaveRadius || 2.8, target).slice(0, am.cleaveCount);
        for (const extra of cleaved) {
          killEnemy(extra, 'sword', Math.max(1, Math.round(damage * am.cleavePct)));
        }
      }
      if (action === 'fire') {
        if (!target.dead && ((am.burnDamage > 0 && am.burnDuration > 0) || (detonateBonus > 0 && am.reigniteBurn))) {
          const burnDmg = am.burnDamage > 0 ? am.burnDamage : (skillMods.signature?.burnDamage ?? 20);
          const burnDur = am.burnDuration > 0 ? am.burnDuration : (skillMods.signature?.burnDuration ?? 4);
          applyBurn(target, burnDmg, burnDur);
        }
        if (am.splashPct > 0 && am.splashRadius > 0) {
          const splashed = nearbyEnemies(target.x, target.z, am.splashRadius, target);
          for (const extra of splashed) {
            killEnemy(extra, 'fire', Math.max(1, Math.round(damage * am.splashPct)));
            if (!extra.dead && am.burnDamage > 0 && am.burnDuration > 0) {
              applyBurn(extra, am.burnDamage, am.burnDuration);
            }
          }
        }
      }
      if (action === 'freeze' && am.freezeSplashCount > 0 && am.freezeSplashRadius > 0) {
        const extraFrozen = nearbyEnemies(target.x, target.z, am.freezeSplashRadius, target).slice(0, am.freezeSplashCount);
        for (const extra of extraFrozen) {
          const dur = effectiveFreezeDuration('freeze', extra.profileKey, skillMods) * (am.freezeSplashDurationPct || 0.5);
          extra.frozenTimer = Math.max(extra.frozenTimer, dur);
        }
      }
      applyProcOutcomes(evaluateProcEvent(skillMods, state.procState, { type: 'cast', action }));
    }

    state.actionCooldowns[action] = actionCooldownFor(action);
    state.started = true;
    return { ok: true, action };
  }

  function applySkillBuild(allocation) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    const gate = canModifySkillsInState({
      mode: state.mode,
      currentRoomId: state.currentRoomId,
      enemies: state.enemies,
    });
    if (!gate.ok) return { ok: false, reason: gate.reason };
    const verdict = validateAllocation(classTree, allocation);
    if (!verdict.ok) {
      return { ok: false, reason: verdict.errors[0] ?? 'Build has dormant or invalid nodes.' };
    }
    const prevIcds = state.mode === 'dungeon' ? { ...(state.procState?.icds ?? {}) } : {};
    state.skillAllocation = cloneAllocation(allocation);
    state.procState = createProcState();
    state.procState.icds = prevIcds;
    recomputeSkills({ preserveHpRatio: true });
    record('skills-applied', { oath: state.skillAllocation.oath, spent: pointsSpent(state.skillAllocation) });
    return { ok: true, oath: state.skillAllocation.oath, spent: pointsSpent(state.skillAllocation) };
  }

  function setOath(oathId) {
    const next = switchOathStaging(classTree, state.skillAllocation, oathId);
    if (next.oath !== oathId) return { ok: false, reason: 'unknown-oath' };
    return applySkillBuild(next);
  }

  function respecSkills() {
    return applySkillBuild(emptyAllocation(classTree, state.skillAllocation.oath));
  }

  function importSkillBuild(encoded) {
    const parsed = parseImportedSkillBuild(encoded, worldData);
    if (!parsed.ok) return parsed;
    return applySkillBuild(parsed.allocation);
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

  function consume(slot) {
    if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
    if (!Number.isInteger(slot) || slot < 0 || slot >= state.inventory.length) {
      return { ok: false, reason: 'invalid-slot' };
    }
    const itemId = state.inventory[slot];
    const item = itemId ? worldData.items[itemId] : null;
    if (!item || item.kind !== 'consumable') return { ok: false, reason: 'not-consumable' };
    if (state.playerHp >= state.playerMaxHp) return { ok: false, reason: 'hp-full' };
    const restored = Math.min(effectiveConsumableHeal(skillMods), state.playerMaxHp - state.playerHp);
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
    tickProcState(state.procState, delta);
    for (const action of actionKeys) {
      const remaining = state.actionCooldowns[action] - delta;
      state.actionCooldowns[action] = remaining > STEP_EPSILON ? remaining : 0;
    }
    const buffRemaining = state.playerBuffTimer - delta;
    state.playerBuffTimer = buffRemaining > STEP_EPSILON ? buffRemaining : 0;
    if (state.trailTimer > 0) {
      state.trailTimer -= delta;
      if (state.trailTimer <= STEP_EPSILON) enterDungeon();
      return;
    }
    if (state.mode === 'dungeon' && !state.finished && !state.failed) {
      for (const enemy of state.enemies) {
        if (enemy.dead) continue;
        if (enemy.frozenTimer > 0) {
          enemy.frozenTimer = enemy.frozenTimer - delta > STEP_EPSILON ? enemy.frozenTimer - delta : 0;
        }
        if (enemy.slowTimer > 0) {
          enemy.slowTimer = enemy.slowTimer - delta > STEP_EPSILON ? enemy.slowTimer - delta : 0;
        }
        if (enemy.burnTimer > 0 && enemy.burnDps > 0) {
          enemy.burnTimer = enemy.burnTimer - delta > STEP_EPSILON ? enemy.burnTimer - delta : 0;
          enemy.burnTickAccum += delta;
          while (enemy.burnTickAccum >= BURN_TICK_INTERVAL - STEP_EPSILON && !enemy.dead) {
            enemy.burnTickAccum = Math.max(0, enemy.burnTickAccum - BURN_TICK_INTERVAL);
            const tickDmg = Math.max(1, Math.round(enemy.burnDps * BURN_TICK_INTERVAL));
            killEnemy(enemy, 'burn', tickDmg);
          }
          if (enemy.burnTimer <= STEP_EPSILON) {
            enemy.burnDps = 0;
            enemy.burnTickAccum = 0;
          }
        }
      }
    }
    simulateEnemyAttacks(delta);
  }

  // Deterministic defense model: enemies hold their spawn position, wake
  // inside leash range of the player, and swing on their profile cooldown
  // whenever the player stands within attack range. The ward absorbs hits,
  // and a fallen player fails the run — so the loss path is exercisable.
  function simulateEnemyAttacks(delta) {
    if (state.mode !== 'dungeon' || state.finished || state.failed) return;
    for (const enemy of state.enemies) {
      if (enemy.dead || !enemyAccessible(enemy)) continue;
      const profile = worldData.enemyProfiles[enemy.profileKey];
      if (!profile) continue;
      const distance = Math.hypot(state.playerX - enemy.x, state.playerZ - enemy.z);
      if (distance > (profile.leash ?? Infinity)) {
        enemy.awake = false;
        continue;
      }
      enemy.awake = true;
      if (enemy.frozenTimer > STEP_EPSILON) continue;
      if (distance > profile.attackRange) continue;
      enemy.attackTimer -= delta;
      if (enemy.attackTimer > STEP_EPSILON) continue;
      enemy.attackTimer += profile.attackCooldown;
      if (state.playerBuffTimer > 0) {
        record('damage-absorbed', { from: enemy.id });
        applyProcOutcomes(
          evaluateProcEvent(skillMods, state.procState, { type: 'wardAbsorb' }),
          { attacker: enemy },
        );
        continue;
      }
      const incoming = effectiveIncomingDamage(profile.damage, {
        difficulty: state.difficulty,
        difficulties: worldData.difficulties,
        skillMods,
      });
      if (state.playerHp - incoming <= 0) {
        const cheatOutcomes = evaluateProcEvent(skillMods, state.procState, { type: 'lethalHit' });
        const cheat = cheatOutcomes.find((out) => out.kind === 'cheatDeath');
        if (cheat) {
          state.playerHp = 1;
          state.playerBuffTimer = Math.max(state.playerBuffTimer, cheat.wardDuration ?? 4);
          record('cheat-death', { from: enemy.id, procId: cheat.procId });
          if (cheat.triggerNova && skillMods.signature?.id === 'glacialNova') {
            triggerGlacialNovaPulse(skillMods.signature, true);
          }
          continue;
        }
      }
      state.playerHp = Math.max(0, state.playerHp - incoming);
      record('player-damaged', { from: enemy.id, damage: incoming, hp: state.playerHp });
      if (state.playerHp <= 0) {
        state.failed = true;
        record('run-finished', { success: false });
        return;
      }
      const echo = checkRenewalEcho(state.procState, state.playerHp, state.playerMaxHp);
      if (echo) {
        healPlayerFlat(echo.healFlat, echo.name);
        record('proc-triggered', { procId: echo.id, kind: 'renewalEchoTriggered' });
      }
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
    restored.skillAllocation ??= defaultAllocation(classTree);
    restored.procState ??= createProcState();
    if (Array.isArray(restored.enemies)) {
      for (const enemy of restored.enemies) {
        if (!enemy || typeof enemy !== 'object') continue;
        enemy.frozenTimer ??= 0;
        enemy.burnTimer ??= 0;
        enemy.burnDps ??= 0;
        enemy.burnTickAccum ??= 0;
        enemy.slowTimer ??= 0;
      }
    }
    const initial = makeState();
    validateCheckpointShape(restored, {
      ...initial,
      discoveredRooms: [],
      visibleZoneIds: [],
      skillAllocation: null,
      procState: null,
    });
    if (typeof restored.difficulty !== 'string' || !Object.hasOwn(worldData.difficulties ?? {}, restored.difficulty)) {
      throw new TypeError('Invalid checkpoint difficulty');
    }
    if (!validateAllocation(classTree, restored.skillAllocation).ok) {
      throw new TypeError('Invalid checkpoint skill allocation');
    }
    if (!restored.procState || typeof restored.procState !== 'object' || Array.isArray(restored.procState)) {
      throw new TypeError('Invalid checkpoint procState');
    }
    for (const drop of restored.loot) {
      validateCheckpointShape(drop, { id: '', itemId: '', x: 0, z: 0, collected: false }, 'loot');
      if (!Object.hasOwn(worldData.items, drop.itemId)) throw new TypeError('Invalid checkpoint loot item');
    }
    const log = history ?? [];
    validateCheckpointShape(log, [], 'events');
    for (const event of log) validateCheckpointShape(event, { t: 0, type: '' }, 'event');
    const restoredMods = computeSkillModifiers(classTree, restored.skillAllocation);
    const expectedMaxHp = effectiveMaxHp(worldData.player.maxHp, restoredMods);
    const { enemyHpMult } = difficultyMultipliers(restored.difficulty, worldData.difficulties);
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
      || restored.playerMaxHp !== expectedMaxHp || restored.playerHp < 0 || restored.playerHp > restored.playerMaxHp
      || restored.pendingTime < 0 || restored.pendingTime >= SIM_STEP_SECONDS
      || actionKeys.some((action) => restored.actionCooldowns[action] < 0)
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
    skillMods = restoredMods;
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
        cooldowns: Object.fromEntries(actionKeys.map((action) => [action, cooldownWait(action)])),
        inventory: [...state.inventory],
        equippedSlot: state.equippedSlot,
      },
      skills: {
        oath: state.skillAllocation.oath,
        signature: skillMods.signature?.id ?? null,
        spent: pointsSpent(state.skillAllocation),
        budget: classTree?.pointBudget ?? 15,
        allocation: cloneAllocation(state.skillAllocation),
        empower: state.procState.empower ? { ...state.procState.empower } : null,
        speedBuff: state.procState.speedBuff ? { ...state.procState.speedBuff } : null,
        echo: state.procState.echo ? { ...state.procState.echo } : null,
      },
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
        burnTimer: enemy.burnTimer,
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
    equip,
    consume,
    setDifficulty,
    setOath,
    applySkillBuild,
    respecSkills,
    importSkillBuild,
    // test affordance mirroring __cryptTest.clearRoom
    clearRoom(roomId) {
      if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
      const guardians = livingEnemiesInRoom(roomId);
      for (const enemy of guardians) {
        enemy.hp = 0;
        enemy.dead = true;
        spawnLoot(enemy);
      }
      if (guardians.length > 0) record('room-cleared', { roomId });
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
