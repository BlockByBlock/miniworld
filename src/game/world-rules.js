// Pure gameplay rules shared by the rendered game (src/client) and the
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
const EXIT_RADIUS = 2.4;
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
// a `gift` in data/tales.json is one of them.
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

// In the village between two journeys there is time to think again: any level of any
// skill can be given back there, one by one. Elsewhere that takes the bell.
export const canThinkAgain = ({ mode }) => mode === 'town';

// The hero and the difficulty are settled once the first journey has begun.
export const isRunUnderWay = ({ mode, chapter }) => mode !== 'town' || chapter !== 'crypt';

export const ROOM_ENTRY_CLEARANCE = 1.1;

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

const PROJECTILE_SPEEDS = { fire: 18, fireball: 16, frost: 17, spear: 24, iceBall: 15, pulse: 20, arrow: 24, silence: 22, thorn: 22 };
// Everything an ability can send through the air.
export const PROJECTILES = Object.freeze(Object.keys(PROJECTILE_SPEEDS));

// Seconds a bolt spends in the air. Interrupting a cast from range takes the
// ability's wind-up plus this, so enemy windups have to leave room for both.
export function projectileFlightSeconds(projectile, distance) {
  return Math.min(0.58, Math.max(0.18, distance / PROJECTILE_SPEEDS[projectile]));
}

// --- Gates ---------------------------------------------------------------

// What a corridor in data/map.json can ask for before its gate opens.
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
// says whether a chest has been opened, and `tales` are those of data/tales.json.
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

// --- World geometry -------------------------------------------------------

// Whether two zones run into each other: overlapping on both axes, or touching
// along more than a corner.
export function zonesTouch(first, second) {
  const overlapX = Math.min(first.maxX, second.maxX) - Math.max(first.minX, second.minX);
  const overlapZ = Math.min(first.maxZ, second.maxZ) - Math.max(first.minZ, second.minZ);
  return overlapX >= -0.05 && overlapZ >= -0.05 && (overlapX > 0.5 || overlapZ > 0.5);
}

// Geometric zone adjacency used at build time by the rendered game and on
// every run by the headless core. Zones are neighbors when their bounds
// overlap on both axes past a small epsilon.
export function computeZoneNeighbors(zones) {
  return new Map(zones.map((zone) => {
    const neighbors = zones
      .filter((candidate) => candidate !== zone && zonesTouch(zone, candidate))
      .map((candidate) => candidate.id);
    return [zone.id, neighbors];
  }));
}

// --- Difficulty -----------------------------------------------------------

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

// --- How enemies grow -------------------------------------------------------

// What an enemy's numbers in `enemyProfiles` are multiplied by, for a hero of some
// levels, and in between for those between them. The first levels are for learning.
//   hp         its health
//   fury       how hard it hits the hero
//   might      how hard it hits a beast, whose health never grows; it heals half as much more
//   marks      how much harder still it hits with what it marks on the floor
//   haste      how much sooner it strikes again
//   markHaste  how much sooner it marks the floor again
const GROWTH = {
  ordinary: {
    hp: [[1, 0.85], [4, 1.1], [7, 3.4], [15, 8.4], [30, 18.5]],
    fury: [[1, 1], [4, 1.05], [7, 4], [15, 6.3], [30, 7.8]],
    might: [[1, 1], [4, 1.05], [7, 5], [30, 12]],
    marks: [[4, 1], [7, 2], [30, 2.5]],
    haste: [[4, 1], [7, 1.3], [30, 1.6]],
    markHaste: [[4, 1], [7, 1.8], [30, 2.4]],
  },
  boss: {
    hp: [[1, 1.2], [5, 1.6], [9, 2.5], [18, 4], [30, 7]],
    fury: [[1, 1.35], [5, 1.5], [9, 2.3], [18, 3], [30, 4.6]],
    might: [[1, 1.15], [5, 1.3], [9, 3], [30, 8]],
    marks: [[1, 1]],
    haste: [[5, 1], [9, 1.15]],
    markHaste: [[5, 1], [9, 1.15]],
  },
};

function valueAt(points, level) {
  const next = points.findIndex(([at]) => at >= level);
  if (next < 0) return points.at(-1)[1];
  if (next === 0) return points[0][1];
  const [[from, low], [to, high]] = [points[next - 1], points[next]];
  return low + ((high - low) * (level - from)) / (to - from);
}

export const foeGrowth = (isBoss, level) => Object.fromEntries(
  Object.entries(GROWTH[isBoss ? 'boss' : 'ordinary']).map(([key, points]) => [key, valueAt(points, level)]));

// However much an enemy has grown, one blow never costs more of the hero's health than
// this, before the difficulty counts. A room full of them has to wear the hero down.
export const mostFromOneBlow = ({ boss }) => (boss ? 0.4 : 0.2);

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

// --- The lessons at the bell -------------------------------------------------

// Below this share of their vitality, a draft is not wasted on the hero.
const THIRSTY_BELOW = 0.6;

// What to show the hero next, one thing at a time, or null: how to drink as soon as they
// are hurt, then what a skill point is for, then what the Bell Keeper dropped, and then
// where to look at it. Each is over once the hero has done it.
export function nextLesson({ vitality, drafts, hasDrunk, canLearn, learned, hasDrops, wearsFirstFind, hasSeenGear }) {
  if (drafts > 0 && !hasDrunk && vitality < THIRSTY_BELOW) return 'drink';
  if (canLearn && learned.length === 0) return 'learn';
  if (hasDrops) return 'pick-up';
  return wearsFirstFind && !hasSeenGear ? 'look' : null;
}

// --- The bell --------------------------------------------------------------

// Why the bell cannot take the hero's skills back, or null when it can.
export const bellBlock = ({ learned }) => (learned.length === 0 ? 'You have no skills to give back yet.' : null);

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
