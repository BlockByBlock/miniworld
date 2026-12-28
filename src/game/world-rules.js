// Pure gameplay rules shared by the rendered game (src/main.js) and the
// headless simulation (src/game/game-core.js). No THREE, no DOM, no timers:
// callers pass in plain data and counts, these functions return decisions.
// Keeping one definition here is what guarantees the headless run exercises
// the same rules as the rendered game.

export const EXIT_POSITION = { x: 0, z: 32.4 };
export const EXIT_RADIUS = 2.4;
export const DUNGEON_ENTRANCE = { x: 0, z: 26.8 };
export const WARDEN_THRALL_SPAWNS = [
  { id: 'warden-thrall-west', x: -4.2, z: -43 },
  { id: 'warden-thrall-east', x: 4.2, z: -43 },
];
export const ROOM_ENTRY_CLEARANCE = 1.1;
export const HEAL_FRACTION = 0.3;
export const CONSUMABLE_HEAL = 30;
export const AUTO_LOOT_DELAY = 0.35;

// Interaction reach per target kind, shared so both surfaces agree.
export const INTERACT_RADII = { npc: 2.45, loot: 1.9, chest: 2.1, gate: 2.4 };

export function isInterruptibleAttack(attack) {
  return Boolean(attack && attack.kind === 'ground');
}

// Seconds a projectile spell spends in the air. Interrupting a cast takes
// Frostbolt's cast time plus this, so enemy windups have to leave room for both.
export function spellFlightSeconds(action, distance, speedPct = 0) {
  const baseSpeed = action === 'fire' ? 18 : 15;
  const speed = baseSpeed * Math.max(0.5, 1 + speedPct);
  return Math.min(0.58, Math.max(0.18, distance / speed));
}

// Boss interruptible ground casts; durations leave >= 0.4 s of human reaction
// time before Frostbolt's cast and flight finish at maximum cast range.
export const WARDEN_GROUND_CASTS = Object.freeze({
  slam: Object.freeze({ duration: 1.35, range: 5.5 }),
  soulCollapse: Object.freeze({ duration: 1.48, range: 8.5 }),
});

// --- Gates ---------------------------------------------------------------

export const PROGRESSION_GATES = {
  north: { id: 'north-corridor', fromRoomId: 'hub', toRoomId: 'northHall' },
  keep: { id: 'warden-corridor', fromRoomId: 'northLibrary', toRoomId: 'wardenKeep' },
};

export function hasBranchSeals(seals) {
  return seals.west && seals.east;
}

export function evaluateGateOpen({
  gate, currentRoomId, livingInRoomCount, crossing, seals, archiveKey,
}) {
  if (!gate || gate.open) return { ok: false, code: 'unavailable', message: '' };
  if (!gate.roomIds.includes(currentRoomId)) return { ok: false, code: 'wrong-room', message: '' };
  if (crossing) {
    return { ok: false, code: 'crossing', message: 'Finish crossing before opening another gate.' };
  }
  if (livingInRoomCount > 0) {
    return {
      ok: false,
      code: 'warded',
      message: `The gate is sealed by ${livingInRoomCount} remaining guardian${livingInRoomCount === 1 ? '' : 's'}.`,
    };
  }
  const { north, keep } = PROGRESSION_GATES;
  if (currentRoomId === north.fromRoomId && gate.roomIds.includes(north.toRoomId) && !hasBranchSeals(seals)) {
    return { ok: false, code: 'seals-required', message: 'Claim both branch seals to open the northern way.' };
  }
  if (currentRoomId === keep.fromRoomId && gate.roomIds.includes(keep.toRoomId) && !archiveKey) {
    return { ok: false, code: 'archive-key-required', message: 'The Archive key opens the Warden’s Keep.' };
  }
  return { ok: true, code: 'opened', message: '' };
}

export function gateTravelsAlongZ(first, second) {
  return Math.abs(first.minZ + first.maxZ - second.minZ - second.maxZ)
    > Math.abs(first.minX + first.maxX - second.minX - second.maxX);
}

export function gateOpeningWidth(corridor, travelsAlongZ) {
  const span = travelsAlongZ ? corridor.maxX - corridor.minX : corridor.maxZ - corridor.minZ;
  return Math.min(3.6, span - 1.2);
}

// The adjoining room selects the wall even when the corridor extends into a room.
export function gateWallPosition(corridor, room, adjoiningRoom, travelsAlongZ) {
  const x = (corridor.minX + corridor.maxX) / 2;
  const z = (corridor.minZ + corridor.maxZ) / 2;
  const wallX = room.minX + room.maxX < adjoiningRoom.minX + adjoiningRoom.maxX ? room.maxX : room.minX;
  const wallZ = room.minZ + room.maxZ < adjoiningRoom.minZ + adjoiningRoom.maxZ ? room.maxZ : room.minZ;
  return {
    x: travelsAlongZ ? x : wallX,
    z: travelsAlongZ ? wallZ : z,
  };
}

export function gateCrossing({ x, z, room, gates }) {
  return gates.some((gate) => gate.open && gate.fromRoomId === room.id)
    && !zoneContains(room, x, z, ROOM_ENTRY_CLEARANCE);
}

export function applyGateOpen(gates, gate, currentRoomId) {
  // Preserve old endpoints for the rendered doorway frames before closing.
  const closed = gates.filter((other) => other.open).map((other) => ({
    gate: other, fromRoomId: other.fromRoomId, toRoomId: other.toRoomId,
  }));
  for (const { gate: other } of closed) {
    other.open = false;
    other.fromRoomId = null;
    other.toRoomId = null;
  }
  gate.open = true;
  gate.fromRoomId = currentRoomId;
  gate.toRoomId = gate.roomIds.find((id) => id !== currentRoomId) ?? null;
  return closed;
}

// --- Chests --------------------------------------------------------------

// Resolve the warding population here so callers cannot drop scope rules.
export function evaluateChestBlock({ chest, enemies, roomBranch }) {
  if (!chest || chest.opened) return '';
  const guardians = enemies.filter((enemy) => !enemy.dead);
  if (chest.kind === 'seal') {
    const count = guardians.filter((enemy) => roomBranch[enemy.roomId] === chest.branch).length;
    if (count > 0) {
      return `The ${chest.branch}ern seal remains warded by ${count} guardian${count === 1 ? '' : 's'}.`;
    }
  }
  if (chest.kind === 'archive' && guardians.some((enemy) => isArchiveGuardian(enemy, roomBranch))) {
    return 'The Archive cache remains sealed while its acolytes stand.';
  }
  if ((chest.kind === 'final' || chest.kind === 'cache')
    && guardians.some((enemy) => enemy.roomId === chest.roomId)) {
    return chest.kind === 'final'
      ? 'The Warden\'s reliquary is still bound to the living dead.'
      : 'Clear this chamber before opening its cache.';
  }
  return '';
}

export function isArchiveGuardian(enemy, roomBranch) {
  return roomBranch[enemy.roomId] === 'north' && enemy.roomId !== 'wardenKeep';
}

// Mutates plain progression state exactly as openChest() does; returns a
// summary so callers can layer presentation (text/audio/effects) on top.
export function applyChestRewards(stateLike, chest, actionKeys, skillMods = null) {
  stateLike.openedChests += 1;
  const summary = { kind: chest.kind ?? 'cache', healed: 0, cooldownRefresh: 0 };
  if (chest.kind === 'seal') {
    stateLike.seals[chest.branch] = true;
    summary.healed = 25;
  } else if (chest.kind === 'archive') {
    stateLike.archiveKey = true;
  } else if (chest.kind !== 'final') {
    summary.healed = 12 + (skillMods?.stats?.cacheHealFlat ?? 0);
    summary.cooldownRefresh = 1.5;
  }
  if (summary.healed > 0) {
    stateLike.playerHp = Math.min(stateLike.playerMaxHp, stateLike.playerHp + summary.healed);
  }
  if (summary.cooldownRefresh > 0) {
    for (const action of actionKeys) {
      stateLike.actionCooldowns[action] = Math.max(0, stateLike.actionCooldowns[action] - summary.cooldownRefresh);
    }
  }
  return summary;
}

// --- Loot ----------------------------------------------------------------

export function lootItemForProfile(profileKey) {
  if (profileKey === 'warden') return 'wardenRelic';
  if (profileKey === 'support') return 'emberCharm';
  if (profileKey === 'pulser') return 'frostRune';
  if (profileKey === 'guard') return 'ossuaryEdge';
  return 'healingDraft';
}

// Relics cannot be dropped, so walking over a duplicate must not spend one of
// the six slots, and a duplicate on the floor yields E-key priority to usable
// chests and gates. Collecting it by hand stays the player's choice.
export function shouldAutoLoot({ itemId, kind, inventory }) {
  return inventory.includes(null) && (kind !== 'equipment' || !inventory.includes(itemId));
}

// --- World geometry -------------------------------------------------------

// Geometric zone adjacency used at build time by the rendered game and on
// every run by the headless core. Zones are neighbors when their bounds
// overlap on both axes past a small epsilon.
export function computeZoneNeighbors(zones) {
  return new Map(zones.map((zone) => {
    const neighbors = zones
      .filter((candidate) => candidate !== zone)
      .filter((candidate) => {
        const overlapX = Math.min(zone.maxX, candidate.maxX) - Math.max(zone.minX, candidate.minX);
        const overlapZ = Math.min(zone.maxZ, candidate.maxZ) - Math.max(zone.minZ, candidate.minZ);
        return overlapX >= -0.05 && overlapZ >= -0.05 && (overlapX > 0.5 || overlapZ > 0.5);
      })
      .map((candidate) => candidate.id);
    return [zone.id, neighbors];
  }));
}

// --- Shared Skill, Relic, Combat & Difficulty Math -----------------------

export function difficultyMultipliers(difficultyId, difficulties) {
  const def = difficulties?.[difficultyId] ?? difficulties?.standard;
  return {
    id: difficulties?.[difficultyId] ? difficultyId : 'standard',
    name: def?.name ?? 'Standard',
    enemyHpMult: def?.enemyHpMult ?? 1,
    enemyDamageMult: def?.enemyDamageMult ?? 1,
  };
}

export function effectiveRelicDamageMultiplier(equippedItem, action, skillMods = null) {
  const base = equippedItem?.damage?.[action] ?? 1;
  if (base === 1) return 1;
  const relicScale = 1 + (skillMods?.stats?.relicPowerPct ?? 0);
  return 1 + (base - 1) * relicScale;
}

export function effectiveRelicCooldownMultiplier(equippedItem, action, skillMods = null) {
  const base = equippedItem?.cooldown?.[action] ?? 1;
  if (base === 1) return 1;
  const relicScale = 1 + (skillMods?.stats?.relicPowerPct ?? 0);
  return Math.max(0.35, 1 - (1 - base) * relicScale);
}

export function effectiveActionCooldown(baseCooldown, action, equippedItem = null, skillMods = null) {
  const am = skillMods?.abilities?.[action];
  const cdPct = Math.max(0.35, 1 + (am?.cooldownPct ?? 0));
  const relicCd = effectiveRelicCooldownMultiplier(equippedItem, action, skillMods);
  const flat = am?.cooldownFlat ?? 0;
  return Math.max(0.3, baseCooldown * cdPct * relicCd + flat);
}

export function effectiveCastTime(baseCastTime, action, skillMods = null) {
  if (!Number.isFinite(baseCastTime) || baseCastTime <= 0) return 0;
  const am = skillMods?.abilities?.[action];
  return Math.max(0.12, baseCastTime * Math.max(0.35, 1 + (am?.castTimePct ?? 0)));
}

export function effectiveActionRange(baseRange, action, skillMods = null) {
  const am = skillMods?.abilities?.[action];
  return Math.max(0, baseRange + (am?.rangeFlat ?? 0));
}

export function effectiveMaxHp(baseMaxHp, skillMods = null) {
  return Math.max(1, Math.round(baseMaxHp + (skillMods?.stats?.maxHpFlat ?? 0)));
}

export function effectiveMoveSpeed(baseSpeed, { buffed = false, skillMods = null, procSpeedPct = 0 } = {}) {
  const passiveSpeed = 1 + (skillMods?.stats?.moveSpeedPct ?? 0) + (procSpeedPct ?? 0);
  return baseSpeed * passiveSpeed * (buffed ? 1.25 : 1);
}

export function effectiveHealAmount(maxHp, skillMods = null) {
  const fraction = HEAL_FRACTION + (skillMods?.abilities?.heal?.healFractionBonus ?? 0);
  return Math.round(maxHp * fraction);
}

export function effectiveConsumableHeal(skillMods = null) {
  return Math.round(CONSUMABLE_HEAL * (1 + (skillMods?.stats?.consumableHealPct ?? 0)));
}

export function effectiveWardDuration(skillMods = null) {
  return 8 + (skillMods?.abilities?.buff?.wardDurationFlat ?? 0);
}

export function effectiveFreezeDuration(action, targetProfileKey, skillMods = null, signatureDef = null) {
  const warden = targetProfileKey === 'warden';
  const am = skillMods?.abilities?.[action];
  const base = action === 'signature'
    ? (warden ? (signatureDef?.wardenFreezeDuration ?? 2.5) : (signatureDef?.freezeDuration ?? 3.5))
    : (warden ? 3.5 : 6);
  const bonus = warden ? (am?.freezeWardenDurationFlat ?? 0) : (am?.freezeDurationFlat ?? 0);
  return base + bonus;
}

export function effectiveIncomingDamage(rawDamage, { difficulty = 'standard', difficulties = null, skillMods = null } = {}) {
  const { enemyDamageMult } = difficultyMultipliers(difficulty, difficulties);
  const reduction = Math.min(0.6, Math.max(0, skillMods?.stats?.damageTakenReductionPct ?? 0));
  return Math.max(1, Math.round(rawDamage * enemyDamageMult * (1 - reduction)));
}

// A target counts as isolated when no other living enemy is this close to it.
export const ISOLATED_RADIUS = 4.5;

const BURN_TICK_SECONDS = 0.5;
const BURN_EPSILON = 1e-6;

export function igniteTarget(target, burnDamage, burnDuration) {
  if (!target || target.dead || !(burnDamage > 0) || !(burnDuration > 0)) return;
  target.burnTimer = burnDuration;
  target.burnDps = burnDamage / burnDuration;
  target.burnTickAccum = 0;
  target.burnCarry = 0;
}

export function clearBurn(target) {
  target.burnTimer = 0;
  target.burnDps = 0;
  target.burnTickAccum = 0;
  target.burnCarry = 0;
}

// Advances a burn and returns the whole damage due this step (0 between ticks).
// Fractions carry over to the next tick, so a full burn deals exactly the
// damage its description promises.
export function advanceBurn(target, delta) {
  if (target.dead || !(target.burnTimer > 0) || !(target.burnDps > 0)) return 0;
  const elapsed = Math.min(delta, target.burnTimer);
  target.burnTimer -= elapsed;
  target.burnTickAccum += elapsed;
  const ended = target.burnTimer <= BURN_EPSILON;
  const due = ended
    ? target.burnTickAccum
    : Math.floor((target.burnTickAccum + BURN_EPSILON) / BURN_TICK_SECONDS) * BURN_TICK_SECONDS;
  target.burnTickAccum = Math.max(0, target.burnTickAccum - due);
  target.burnCarry += due * target.burnDps;
  const damage = Math.floor(target.burnCarry + BURN_EPSILON);
  target.burnCarry -= damage;
  if (ended) clearBurn(target);
  return damage;
}

export function canModifySkillsInState({ mode, currentRoomId, enemies }) {
  if (mode !== 'dungeon') return { ok: true, reason: '' };
  const awakeInRoom = enemies.some((enemy) => !enemy.dead && enemy.roomId === currentRoomId && enemy.awake);
  if (awakeInRoom) {
    return { ok: false, reason: 'Cannot change skills while guardians are engaged in this chamber.' };
  }
  return { ok: true, reason: '' };
}

export function playerDamage(baseDamage, {
  buffed = false,
  itemMultiplier = 1,
  action = null,
  skillMods = null,
  targetState = null,
  empowerDmgPct = 0,
} = {}) {
  const am = action ? skillMods?.abilities?.[action] : null;
  const wardMult = buffed ? (1.4 + (skillMods?.abilities?.buff?.wardDamageMultBonus ?? 0)) : 1;
  let bonusPct = (am?.dmgPct ?? 0) + (empowerDmgPct ?? 0);
  if (buffed) bonusPct += am?.whileWardDmgPct ?? 0;
  if (targetState?.frozen) bonusPct += am?.vsFrozenDmgPct ?? 0;
  if (targetState?.burning) bonusPct += am?.vsBurningDmgPct ?? 0;
  if (targetState?.isolated) bonusPct += am?.vsIsolatedDmgPct ?? 0;
  if (
    targetState?.hpRatio !== undefined
    && am?.executeThreshold > 0
    && targetState.hpRatio < am.executeThreshold
  ) {
    bonusPct += am.executeDmgPct ?? 0;
  }
  return Math.round(baseDamage * (1 + bonusPct) * wardMult * itemMultiplier);
}

// Base damage per action/target mirroring applyPlayerAction() and the spell
// impact rules. `warden` targets take reduced damage.
export function attackDamage(action, targetProfileKey, signatureDef = null) {
  const warden = targetProfileKey === 'warden';
  switch (action) {
    case 'sword': return warden ? 16 : 22;
    case 'fire': return warden ? 24 : 34;
    case 'freeze': return warden ? 7 : 10;
    case 'signature': return signatureDef ? (warden ? signatureDef.wardenDamage : signatureDef.damage) : 0;
    default: return 0;
  }
}

// --- Run objectives / win condition --------------------------------------

export function runObjectivesComplete({ seals, archiveKey, wardenSpoilsOpened, livingEnemyCount }) {
  return hasBranchSeals(seals) && archiveKey && Boolean(wardenSpoilsOpened) && livingEnemyCount === 0;
}

// --- Zone geometry ---------------------------------------------------------

export function zoneContains(zone, x, z, inset = 0) {
  return x >= zone.minX + inset && x <= zone.maxX - inset
    && z >= zone.minZ + inset && z <= zone.maxZ - inset;
}

// `zones` must be ordered rooms-before-corridors so room priority is
// preserved when scanning.
export function findRoomAt(rooms, x, z, inset = 0) {
  return rooms.find((room) => zoneContains(room, x, z, inset)) ?? null;
}

export function findZoneAt(zones, x, z) {
  return zones.find((zone) => zoneContains(zone, x, z)) ?? null;
}

// --- Zone visibility / room transitions -----------------------------------

// Zones currently rendered/active for a room: the room itself plus its
// non-room neighbors, plus every open gate and the rooms it connects.
export function visibleZoneIdsFor({ currentRoomId, neighborIdsByZone, gates, isRoom }) {
  const visible = new Set([currentRoomId]);
  for (const neighborId of neighborIdsByZone.get(currentRoomId) ?? []) {
    if (!isRoom(neighborId)) visible.add(neighborId);
  }
  for (const gate of gates) {
    if (!gate.open) continue;
    visible.add(gate.corridorId);
    gate.roomIds.forEach((id) => visible.add(id));
  }
  return [...visible];
}

// Pure room-transition decision used by updateProgression() on both sides.
// Returns which room (if any) the actor fully entered at (x, z) given the
// entry clearance, and which traversed gate should close as a consequence.
export function resolveRoomEntry({ x, z, rooms, currentRoomId, gates, clearance = 0 }) {
  const room = findRoomAt(rooms, x, z, clearance);
  if (!room || room.id === currentRoomId) return { entered: false };
  return {
    entered: true,
    roomId: room.id,
    label: room.label ?? null,
    traversedGate: gates.find((gate) => (
      gate.open && gate.fromRoomId === currentRoomId && gate.toRoomId === room.id
    )) ?? null,
  };
}


export function isRunVictory({ objectivesComplete, distanceToExit }) {
  return objectivesComplete && distanceToExit < EXIT_RADIUS;
}
