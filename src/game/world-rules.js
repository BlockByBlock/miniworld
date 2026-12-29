// Pure gameplay rules shared by the rendered game (src/main.js) and the
// headless simulation (src/game/game-core.js). No THREE, no DOM, no timers:
// callers pass in plain data and counts, these functions return decisions.
// Keeping one definition here is what guarantees the headless run exercises
// the same rules as the rendered game.

// --- The story --------------------------------------------------------------

// One run is three journeys: out of Ravenrest through the crypt and the forest,
// after a stop in the village along the shore, and then through the village itself,
// because the dead got there first. `then` is the chapter that starts at the end of
// each. A journey with `needsNoStop` begins the moment the one before it is over.
export const JOURNEYS = Object.freeze({
  crypt: {
    entrance: { roomId: 'entrance', x: 0, z: 26.8 },
    exit: { roomId: 'forestRoad', x: -9, z: -172 },
    then: 'shore',
  },
  shore: {
    entrance: { roomId: 'shoreLanding', x: 28, z: -219 },
    exit: { roomId: 'shoreRoad', x: -67, z: -296 },
    then: 'ravenrest',
  },
  ravenrest: {
    entrance: { roomId: 'ravenRoad', x: 0, z: -339 },
    // The grave where the crown goes back. Nobody has to walk any farther than that.
    exit: { roomId: 'ravenSquare', x: 0, z: -432.4, radius: 99 },
    needsNoStop: true,
    then: 'home',
  },
});
export const CHAPTERS = Object.freeze(['crypt', 'shore', 'ravenrest', 'home']);
export const EXIT_RADIUS = 2.4;
// Where someone who comes home stands in the village.
export const HOMECOMING = Object.freeze({ x: -3, z: 6 });

// Which journey a room belongs to.
export const journeyOf = (roomBranch, roomId) => (Object.hasOwn(JOURNEYS, roomBranch[roomId] ?? '') ? roomBranch[roomId] : 'crypt');

// Who in the village the story needs next. Nobody, while the dead are in it.
export function storyRole({ chapter, chartRead }) {
  if (chapter === 'home') return 'Lost hero';
  if (chapter === 'crypt') return 'Hunter';
  if (chapter === 'ravenrest') return null;
  return chartRead ? 'Town guard' : 'Artificer';
}

// Most villagers are always there. One with a `chapter` only is while it lasts.
export const isInVillage = (npc, { chapter }) => npc.chapter === undefined || npc.chapter === chapter;

// What speaking with someone in the village does to the story, or null when it is
// only talk: 'leave' for the next journey, 'read-chart', or 'finish' the run.
export function storyStep(role, { chapter, chartRead }) {
  if (role !== storyRole({ chapter, chartRead })) return null;
  if (chapter === 'home') return 'finish';
  return chapter === 'shore' && !chartRead ? 'read-chart' : 'leave';
}

// The guard's round leads through the whole village. As long as the coast road is
// what matters, the guard stands by it, so nobody has to run after them.
export const staysAtPost = (role, { chapter }) => role === 'Town guard' && chapter === 'shore';

// A note or somebody in a room, for whoever wants to know more. Nobody reads or
// talks in the middle of a fight.
export const isTaleOpen = (tale, { currentRoomId, living }) => tale.roomId === currentRoomId && living === 0;

// Three villagers are hiding in Ravenrest, each in a room full of the dead. One is
// safe as soon as that room is clear, and helps the hero from then on. A tale with
// a `gift` in world.json is one of them.
export const GIFT_EFFECTS = Object.freeze({
  damagePct: 'more damage dealt', shelterPct: 'less damage taken', cooldownPct: 'less waiting for abilities',
});
export const isSafe = (tale, livingIn) => livingIn(tale.roomId) === 0;

// How much the ones who are safe add up to, as a share of one.
export function giftBonus(effect, { chapter, tales, livingIn }) {
  let bonus = 0;
  if (chapter !== 'ravenrest') return bonus;
  for (const tale of tales) if (tale.gift?.effect === effect && isSafe(tale, livingIn)) bonus += tale.gift.amount;
  return bonus;
}

// The hero and the difficulty are settled once the first journey has begun.
export const isRunUnderWay = ({ mode, chapter }) => mode !== 'town' || chapter !== 'crypt';

export const ROOM_ENTRY_CLEARANCE = 1.1;
export const CONSUMABLE_HEAL = 30;
export const AUTO_LOOT_DELAY = 0.35;

// Interaction reach per target kind, shared so both surfaces agree.
export const INTERACT_RADII = { npc: 2.45, loot: 1.9, chest: 2.1, gate: 2.4, passage: 2.6, bell: 2.6, tale: 2.3 };

// Who answers in the village: the closest one in reach. But whoever the hero is
// looking for comes first, so nobody walking past gets in between.
export function whoAnswers(npcs, distanceTo, wanted = 'Hunter') {
  const near = npcs.map((npc) => ({ npc, distance: distanceTo(npc) }))
    .filter(({ distance }) => distance <= INTERACT_RADII.npc)
    .sort((first, second) => first.distance - second.distance);
  return (near.find(({ npc }) => npc.role === wanted) ?? near[0])?.npc ?? null;
}

export function isInterruptibleAttack(attack) {
  return Boolean(attack?.interruptible);
}

const PROJECTILE_SPEEDS = { fire: 18, frost: 15, arrow: 24, silence: 22 };

// Seconds a bolt spends in the air. Interrupting a cast from range takes the
// ability's wind-up plus this, so enemy windups have to leave room for both.
export function projectileFlightSeconds(projectile, distance) {
  return Math.min(0.58, Math.max(0.18, distance / PROJECTILE_SPEEDS[projectile]));
}

// --- Gates ---------------------------------------------------------------

// What a corridor in world.json can ask for before its gate opens.
const GATE_NEEDS = {
  'both-seals': {
    met: ({ seals }) => hasBranchSeals(seals),
    message: 'Claim both branch seals to open the northern way.',
  },
  'west-seal': { met: ({ seals }) => seals.west, message: 'Take the western seal before you go.' },
  'east-seal': { met: ({ seals }) => seals.east, message: 'Take the eastern seal before you go.' },
  'archive-key': { met: ({ archiveKey }) => archiveKey, message: 'The Archive key opens this gate.' },
  'both-halves': {
    met: ({ isOpened }) => isOpened('captain-chest'),
    message: 'The other half of the crown is still here. Open the captain\'s chest first.',
  },
  'everyone-safe': {
    met: ({ missing }) => missing.length === 0,
    message: ({ missing }) => `Somebody is still out there: ${missing.join(' and ')}.`,
  },
};
export const GATE_NEED_IDS = Object.freeze(Object.keys(GATE_NEEDS));

export function hasBranchSeals(seals) {
  return seals.west && seals.east;
}

// `livingIn(roomId)` counts the guardians still standing in a room, `isOpened(chestId)`
// says whether a chest has been opened, and `tales` are those of world.json.
export function evaluateGateOpen({
  gate, corridor, currentRoomId, livingIn, crossing, seals, archiveKey, isOpened, tales,
}) {
  if (!gate || gate.open) return { ok: false, code: 'unavailable', message: '' };
  if (!gate.roomIds.includes(currentRoomId)) return { ok: false, code: 'wrong-room', message: '' };
  if (crossing) {
    return { ok: false, code: 'crossing', message: 'Finish crossing before opening another gate.' };
  }
  const living = livingIn(currentRoomId);
  if (living > 0) {
    return {
      ok: false,
      code: 'warded',
      message: `The gate is sealed by ${living} remaining guardian${living === 1 ? '' : 's'}.`,
    };
  }
  // A shortcut stays shut until someone comes through it from the far side.
  const { opensFrom, needs } = corridor;
  if (opensFrom && currentRoomId !== opensFrom && livingIn(opensFrom) > 0) {
    return { ok: false, code: 'other-side', message: 'This gate opens from the other side.' };
  }
  const need = GATE_NEEDS[needs];
  if (!need) return { ok: true, code: 'opened', message: '' };
  const missing = tales.filter((tale) => tale.gift && !isSafe(tale, livingIn)).map(({ name }) => name);
  if (!need.met({ seals, archiveKey, isOpened, missing })) {
    return { ok: false, code: needs, message: typeof need.message === 'function' ? need.message({ missing }) : need.message };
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

// Closes whatever stands open, and returns the old endpoints for the rendered
// doorway frames.
export function closeOpenGates(gates) {
  const closed = gates.filter((other) => other.open).map((other) => ({
    gate: other, fromRoomId: other.fromRoomId, toRoomId: other.toRoomId,
  }));
  for (const { gate: other } of closed) {
    other.open = false;
    other.fromRoomId = null;
    other.toRoomId = null;
  }
  return closed;
}

export function applyGateOpen(gates, gate, currentRoomId) {
  const closed = closeOpenGates(gates);
  gate.open = true;
  gate.fromRoomId = currentRoomId;
  gate.toRoomId = gate.roomIds.find((id) => id !== currentRoomId) ?? null;
  return closed;
}

// --- Chests --------------------------------------------------------------

const STILL_GUARDED = {
  'warden-spoils': 'The Warden\'s reliquary is still bound to the living dead.',
  'captain-chest': 'The captain\'s chest is still guarded by the drowned.',
  'crown-rest': 'The Warden will not let you near the grave.',
};

// Resolve the warding population here so callers cannot drop scope rules.
export function evaluateChestBlock({ chest, enemies, roomBranch }) {
  if (!chest || chest.opened) return '';
  const guardians = enemies.filter((enemy) => !enemy.dead && !enemy.calledBy);
  if (chest.kind === 'seal') {
    // A champion in a side room guards nobody's seal.
    const count = guardians.filter((enemy) => roomBranch[enemy.roomId] === chest.branch && !enemy.champion).length;
    if (count > 0) {
      return `The ${chest.branch}ern seal remains warded by ${count} guardian${count === 1 ? '' : 's'}.`;
    }
  }
  if (chest.kind !== 'seal'
    && guardians.some((enemy) => enemy.roomId === chest.roomId)) {
    return STILL_GUARDED[chest.id] ?? 'Clear this chamber before opening its cache.';
  }
  return '';
}

// Mutates plain progression state exactly as openChest() does; returns a
// summary so callers can layer presentation (text/audio/effects) on top.
export function applyChestRewards(stateLike, chest) {
  stateLike.openedChests += 1;
  const summary = { kind: chest.kind ?? 'cache', healed: 0, cooldownRefresh: 0 };
  if (chest.kind === 'seal') {
    stateLike.seals[chest.branch] = true;
    summary.healed = 25;
  } else if (chest.kind === 'archive') {
    stateLike.archiveKey = true;
  } else if (chest.kind !== 'final') {
    summary.healed = 12;
    summary.cooldownRefresh = 1.5;
  }
  if (summary.healed > 0) {
    stateLike.playerHp = Math.min(stateLike.playerMaxHp, stateLike.playerHp + summary.healed);
  }
  if (summary.cooldownRefresh > 0) {
    for (const action of Object.keys(stateLike.actionCooldowns)) {
      stateLike.actionCooldowns[action] = Math.max(0, stateLike.actionCooldowns[action] - summary.cooldownRefresh);
    }
  }
  return summary;
}

// --- Loot ----------------------------------------------------------------

// What falls from an enemy, or null. Small fry and whatever was called up carry
// nothing.
export function lootFor(enemy, profiles) {
  return enemy.calledBy ? null : profiles[enemy.profileKey].loot ?? null;
}

// Relics cannot be dropped, so walking over a duplicate must not spend one of
// the six slots, and a duplicate on the floor yields E-key priority to usable
// chests and gates. Collecting it by hand stays the player's choice.
export function shouldAutoLoot({ itemId, kind, inventory, discarded = false }) {
  return !discarded && inventory.includes(null) && (kind !== 'equipment' || !inventory.includes(itemId));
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

// --- Difficulty and status effects ---------------------------------------

export function difficultyMultipliers(difficultyId, difficulties) {
  const def = difficulties?.[difficultyId] ?? difficulties?.standard;
  return {
    id: difficulties?.[difficultyId] ? difficultyId : 'standard',
    name: def?.name ?? 'Standard',
    enemyHpMult: def?.enemyHpMult ?? 1,
    enemyDamageMult: def?.enemyDamageMult ?? 1,
    xpMult: def?.xpMult ?? 1,
  };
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

// Counts down the effects that keep an enemy from acting normally.
export function tickStatuses(enemy, delta) {
  enemy.frozenTimer = Math.max(0, enemy.frozenTimer - delta);
  enemy.stunTimer = Math.max(0, enemy.stunTimer - delta);
  enemy.slowTimer = Math.max(0, (enemy.slowTimer ?? 0) - delta);
}

// How fast a slowed enemy walks.
export const SLOWED_PACE = 0.45;

export function isDisabled(enemy) {
  return enemy.frozenTimer > 0 || enemy.stunTimer > 0;
}

// --- Run objectives / win condition --------------------------------------

const JOURNEY_GOALS = {
  crypt: ({ seals, archiveKey, isOpened }) => hasBranchSeals(seals) && archiveKey && isOpened('warden-spoils'),
  shore: ({ isOpened }) => isOpened('captain-chest'),
  // It ends when both halves of the crown are back.
  ravenrest: ({ isOpened }) => isOpened('crown-rest'),
};

// Whether everything on a journey is done. Champions may be left alone, so only
// the guardians on the way count.
export function journeyComplete(journey, { seals, archiveKey, isOpened, enemies, roomBranch }) {
  return Boolean(JOURNEY_GOALS[journey]({ seals, archiveKey, isOpened })) && !enemies.some((enemy) => !enemy.dead && !enemy.calledBy && !enemy.champion
    && journeyOf(roomBranch, enemy.roomId) === journey);
}

// Whether the hero has reached the road home with everything done.
export function isJourneyOver(journey, { objectivesComplete, x, z }) {
  const { exit } = JOURNEYS[journey];
  return objectivesComplete && Math.hypot(x - exit.x, z - exit.z) < (exit.radius ?? EXIT_RADIUS);
}

// --- Stairs ----------------------------------------------------------------

// Why the hero cannot take these stairs yet, or null when they can.
// `living` counts the guardians in the hero's room.
export function passageBlock({ passage, living, isOpened }) {
  if (living > 0) return 'The stairs are sealed while guardians stand.';
  return passage.needs && !isOpened(passage.needs) ? 'Take the Warden\'s spoils first. They hold up the stairs.' : null;
}

// --- The bell --------------------------------------------------------------

// Why the bell cannot take the hero's skills back, or null when it can.
export function bellBlock({ bellRung, learned }) {
  if (bellRung) return 'The bell has already rung for you.';
  return learned.length === 0 ? 'You have no skills to give back yet.' : null;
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
