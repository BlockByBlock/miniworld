// Checks all of src/data and hands it out as WORLD_DATA. A mistake in a level stops the
// game here, with the name of the field, and not somewhere in the middle of a run.
import worldJson from './data/index.js';
import { MOVE_TYPES } from './game/foes.js';
import {
  GEAR_EFFECTS, GEAR_KINDS, NAMES_SLOTS, STAGES, TAKES_AWAY,
} from './game/gear.js';
import {
  CHAPTERS,
  GATE_NEED_IDS,
  GIFT_EFFECTS,
  JOURNEYS,
  gateOpeningWidth,
  gateTravelsAlongZ,
  gateWallPosition,
  isInVillage,
  journeyOf,
  storyRole,
  zoneContains,
  zonesTouch,
} from './game/world-rules.js';
import { GUIDE_LINES, GUIDE_SPOTS } from './bodies/guide.js';
import { validateHeroes } from './hero-data.js';
import { DUNGEON_ACTOR_PADDING } from './movement-contracts.js';

const SECTION_SHAPES = {
  assets: 'object',
  assetDeps: 'object',
  actions: 'object',
  items: 'object',
  enemyProfiles: 'object',
  world: 'object',
  regions: 'object',
  town: 'object',
  rooms: 'array',
  corridors: 'array',
  encounters: 'object',
  chests: 'array',
  passages: 'array',
  bell: 'object',
  tales: 'array',
  guide: 'object',
  player: 'object',
  difficulties: 'object',
  heroes: 'object',
};
const TOP_LEVEL_KEYS = new Set(['version', ...Object.keys(SECTION_SHAPES)]);
const BRANCHES = new Set(['west', 'east', 'north', 'forest', 'shore', 'ravenrest']);
const CHEST_KINDS = new Set(['cache', 'seal', 'archive', 'final']);
const STANCES = new Set(['close', 'far']);
const PASSAGE_NEEDS = new Set(['warden-spoils']);
// Light, particles, and the rim on characters all know these.
const ROOM_MOODS = new Set(['hub', 'west', 'east', 'north', 'warden', 'reliquary', 'forest', 'camp', 'stones', 'road', 'shore', 'pools', 'wreckers', 'harbor', 'drowned', 'wreck', 'dawn', 'fallen', 'risen']);
const TRAP_KINDS = new Set(['vent', 'geyser', 'spikes']);
const MOVE_ACTS = new Set(['cast', 'leap', 'slam', 'strike']);
const PROFILE_FLAGS = ['boss', 'champion', 'teaches', 'ghost', 'disguised', 'hops'];
const TALE_KINDS = new Set(['note', 'person']);
const REQUIRED_DIFFICULTY_IDS = ['standard', 'heroic'];
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const BOUND_KEYS = ['minX', 'maxX', 'minZ', 'maxZ'];
const OPENING_DIRECTIONS = new Set(['north', 'south', 'east', 'west']);
const REQUIRED_ROOM_IDS = ['entrance', 'hub', 'westCourt', 'eastCourt', 'northLibrary', 'wardenKeep', 'forestRoad', 'shoreLanding', 'shoreWreck', 'shoreRoad', 'ravenRoad', 'ravenSquare'];
const RESERVED_CHESTS = {
  'west-seal': { kind: 'seal', roomId: 'westCourt', branch: 'west' },
  'east-seal': { kind: 'seal', roomId: 'eastCourt', branch: 'east' },
  'archive-key': { kind: 'archive', roomId: 'northLibrary', branch: null },
  'warden-spoils': { kind: 'final', roomId: 'wardenKeep', branch: null },
  'captain-chest': { kind: 'final', roomId: 'shoreWreck', branch: null },
  'crown-rest': { kind: 'final', roomId: 'ravenSquare', branch: null },
};
const REQUIRED_CHEST_IDS = Object.keys(RESERVED_CHESTS);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function createFailureCollector() {
  const failures = [];
  return {
    add(path, reason) {
      failures.push(`${path}: ${reason}`);
    },
    isEmpty: () => failures.length === 0,
    throwIfAny() {
      if (failures.length > 0) throw new Error(failures.join('\n'));
    },
  };
}

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

const isText = (value) => typeof value === 'string' && value.length > 0;

function validateBounds(path, bounds, errors) {
  if (!isRecord(bounds)) {
    errors.add(path, 'expected an object with minX, maxX, minZ, and maxZ');
    return false;
  }
  let valid = true;
  for (const key of BOUND_KEYS) {
    if (!isFiniteNumber(bounds[key])) {
      errors.add(`${path}.${key}`, 'expected a finite number');
      valid = false;
    }
  }
  if (valid && bounds.maxX <= bounds.minX) {
    errors.add(path, 'maxX must be greater than minX');
    valid = false;
  }
  if (valid && bounds.maxZ <= bounds.minZ) {
    errors.add(path, 'maxZ must be greater than minZ');
    valid = false;
  }
  return valid;
}

function validatePosition(path, position, errors) {
  if (!Array.isArray(position) || position.length !== 2) {
    errors.add(path, 'expected a two-element position');
    return false;
  }
  let valid = true;
  for (const [index, value] of position.entries()) {
    if (!isFiniteNumber(value)) {
      errors.add(`${path}[${index}]`, 'expected a finite number');
      valid = false;
    }
  }
  return valid;
}

function validatePositiveNumber(path, value, errors) {
  if (!isFiniteNumber(value) || value <= 0) {
    errors.add(path, 'expected a positive finite number');
    return false;
  }
  return true;
}

function validateUniqueIds(sectionName, records, errors) {
  const seen = new Set();
  for (const [index, record] of records.entries()) {
    const path = `${sectionName}[${index}]`;
    if (!isRecord(record)) {
      errors.add(path, 'expected an object');
      continue;
    }
    if (typeof record.id !== 'string' || record.id.length === 0) {
      errors.add(`${path}.id`, 'expected a non-empty string');
      continue;
    }
    if (seen.has(record.id)) errors.add(`${path}.id`, `duplicate id ${record.id}`);
    seen.add(record.id);
  }
}

function validateRooms(rooms, errors) {
  for (const [index, room] of rooms.entries()) {
    if (!isRecord(room)) continue;
    const path = `rooms[${index}]`;
    validateBounds(`${path}.bounds`, room.bounds, errors);
    if (room.branch !== null && room.branch !== undefined && !BRANCHES.has(room.branch)) {
      errors.add(`${path}.branch`, 'must be null or west, east, north, forest, shore, or ravenrest');
    }
    if (!isRecord(room.openings)) {
      errors.add(`${path}.openings`, 'expected an object');
      continue;
    }
    for (const [direction, intervals] of Object.entries(room.openings)) {
      const openingPath = `${path}.openings.${direction}`;
      if (!OPENING_DIRECTIONS.has(direction)) {
        errors.add(openingPath, 'unknown wall direction');
        continue;
      }
      if (!Array.isArray(intervals)) {
        errors.add(openingPath, 'expected an array of intervals');
        continue;
      }
      const bounds = room.bounds;
      const min = direction === 'east' || direction === 'west' ? bounds?.minZ : bounds?.minX;
      const max = direction === 'east' || direction === 'west' ? bounds?.maxZ : bounds?.maxX;
      for (const [intervalIndex, interval] of intervals.entries()) {
        const intervalPath = `${openingPath}[${intervalIndex}]`;
        if (!Array.isArray(interval) || interval.length !== 2) {
          errors.add(intervalPath, 'expected a two-element interval');
          continue;
        }
        if (!isFiniteNumber(interval[0]) || !isFiniteNumber(interval[1])) {
          errors.add(intervalPath, 'expected finite interval endpoints');
          continue;
        }
        if (interval[1] <= interval[0]) errors.add(intervalPath, 'end must be greater than start');
        if (isFiniteNumber(min) && isFiniteNumber(max) && (interval[0] < min || interval[1] > max)) {
          errors.add(intervalPath, 'must stay within the room wall span');
        }
      }
    }
  }
}

function validateCorridors(corridors, roomsById, errors) {
  for (const [index, corridor] of corridors.entries()) {
    if (!isRecord(corridor)) continue;
    const path = `corridors[${index}]`;
    const boundsValid = validateBounds(`${path}.bounds`, corridor.bounds, errors);
    if (!Array.isArray(corridor.connects) || corridor.connects.length !== 2) {
      errors.add(`${path}.connects`, 'must contain exactly two room IDs');
      continue;
    }
    const [firstId, secondId] = corridor.connects;
    if (firstId === secondId) errors.add(`${path}.connects`, 'must reference two distinct rooms');
    const connectedRooms = corridor.connects.map((roomId, roomIndex) => {
      if (typeof roomId !== 'string' || !roomsById.has(roomId)) {
        errors.add(`${path}.connects[${roomIndex}]`, `unknown room ${roomId}`);
        return null;
      }
      return roomsById.get(roomId);
    });
    if (!boundsValid || firstId === secondId || connectedRooms.some((room) => room === null)) continue;
    const geometricNeighbors = [...roomsById.values()]
      .filter((room) => isRecord(room.bounds) && BOUND_KEYS.every((key) => isFiniteNumber(room.bounds[key])))
      .filter((room) => zonesTouch(corridor.bounds, room.bounds))
      .map((room) => room.id)
      .sort();
    const declaredNeighbors = [...new Set(corridor.connects)].sort();
    if (declaredNeighbors.length !== geometricNeighbors.length
      || declaredNeighbors.some((roomId, roomIndex) => roomId !== geometricNeighbors[roomIndex])) {
      errors.add(`${path}.connects`, `must match geometric room neighbors (${geometricNeighbors.join(', ') || 'none'})`);
      continue;
    }
    const [first, second] = connectedRooms;
    const travelsAlongZ = gateTravelsAlongZ(first.bounds, second.bounds);
    const halfUsableWidth = gateOpeningWidth(corridor.bounds, travelsAlongZ) / 2 - DUNGEON_ACTOR_PADDING;
    if (halfUsableWidth <= 0) {
      errors.add(`${path}.bounds`, 'doorway must leave enough clearance for the player');
      continue;
    }
    const doorway = gateWallPosition(corridor.bounds, first.bounds, second.bounds, travelsAlongZ);
    const center = travelsAlongZ ? doorway.x : doorway.z;
    for (const { id, bounds } of connectedRooms) {
      const roomMin = travelsAlongZ ? bounds.minX : bounds.minZ;
      const roomMax = travelsAlongZ ? bounds.maxX : bounds.maxZ;
      const passageMin = Math.max(center - halfUsableWidth, roomMin + DUNGEON_ACTOR_PADDING);
      const passageMax = Math.min(center + halfUsableWidth, roomMax - DUNGEON_ACTOR_PADDING);
      const travelOverlap = travelsAlongZ
        ? Math.min(corridor.bounds.maxZ, bounds.maxZ) - Math.max(corridor.bounds.minZ, bounds.minZ)
        : Math.min(corridor.bounds.maxX, bounds.maxX) - Math.max(corridor.bounds.minX, bounds.minX);
      if (passageMin >= passageMax || travelOverlap < 0) {
        errors.add(`${path}.bounds`, `doorway must overlap walkable space in ${id}`);
      }
    }
  }

  for (const [index, corridor] of corridors.entries()) {
    if (!isRecord(corridor)) continue;
    const path = `corridors[${index}]`;
    if (corridor.needs !== undefined && !GATE_NEED_IDS.includes(corridor.needs)) {
      errors.add(`${path}.needs`, `must be one of ${GATE_NEED_IDS.join(', ')}`);
    }
    if (corridor.opensFrom !== undefined && !corridor.connects?.includes(corridor.opensFrom)) {
      errors.add(`${path}.opensFrom`, 'must be one of the rooms it connects');
    }
    if (corridor.sign !== undefined && ![corridor.sign?.name, corridor.sign?.detail].every(isText)) {
      errors.add(`${path}.sign`, 'expected a name and a detail');
    }
  }
  for (const need of GATE_NEED_IDS) {
    if (!corridors.some((corridor) => corridor?.needs === need)) errors.add('corridors', `no gate needs ${need}`);
  }
}

function validateActions(actions, errors) {
  for (const [id, action] of Object.entries(actions)) {
    const path = `actions.${id}`;
    if (!isRecord(action)) {
      errors.add(path, 'expected an object');
      continue;
    }
    if (typeof action.name !== 'string' || action.name.length === 0) errors.add(`${path}.name`, 'expected a non-empty string');
    if (!Array.isArray(action.keys) || action.keys.length === 0) {
      errors.add(`${path}.keys`, 'expected a non-empty array');
    } else {
      const keys = new Set();
      for (const [index, key] of action.keys.entries()) {
        if (typeof key !== 'string' || key.length === 0) errors.add(`${path}.keys[${index}]`, 'expected a non-empty string');
        else if (keys.has(key)) errors.add(`${path}.keys[${index}]`, `duplicate key ${key}`);
        keys.add(key);
      }
    }
  }
}

function validateItems(items, actions, errors) {
  for (const [id, item] of Object.entries(items)) {
    const path = `items.${id}`;
    if (!isRecord(item)) {
      errors.add(path, 'expected an object');
      continue;
    }
    for (const field of ['name', 'kind', 'rarity', 'description']) {
      if (typeof item[field] !== 'string' || item[field].length === 0) errors.add(`${path}.${field}`, 'expected a non-empty string');
    }
    if (typeof item.color !== 'string' || !COLOR_PATTERN.test(item.color)) errors.add(`${path}.color`, 'expected a #rrggbb color');
    if (item.kind === 'draft') continue;
    if (!GEAR_KINDS.includes(item.kind)) {
      errors.add(`${path}.kind`, `expected draft, ${GEAR_KINDS.join(', ')}`);
      continue;
    }
    validateBonus(path, item, actions, errors);
  }
  // Without this, a cleared room could have nothing to give.
  for (const stage of STAGES) {
    for (const kind of GEAR_KINDS) {
      if (!Object.values(items).some((item) => item?.kind === kind && Array.isArray(item.found) && item.found.includes(stage))) {
        errors.add('items', `no ${kind} is found in the ${stage}`);
      }
    }
  }
}

// The one thing a piece of gear does, how strong it can be, and where it turns up.
function validateBonus(path, item, actions, errors) {
  const { effect, slots, min, max, found, kind, description } = item;
  if (!hasOwn(GEAR_EFFECTS, effect ?? '') || !GEAR_EFFECTS[effect].kinds.includes(kind)) {
    errors.add(`${path}.effect`, `no ${kind} can do ${effect}`);
    return;
  }
  const { needs, unit } = GEAR_EFFECTS[effect];
  for (const field of ['min', 'max', ...needs]) validatePositiveNumber(`${path}.${field}`, item[field], errors);
  if (!(min < max)) errors.add(`${path}.max`, 'must be more than min');
  if (TAKES_AWAY.includes(effect) && !(max < 1)) errors.add(`${path}.max`, 'must leave something over');
  // Nobody freezes more often than always, or gets back more than all of their vitality.
  if (['chill', 'feed'].includes(effect) && !(max <= 1)) errors.add(`${path}.max`, 'must be no more than 1');
  if (needs.includes('above') && !(item.above < 1)) errors.add(`${path}.above`, 'must be less than 1, because nobody survives such a blow');
  if (needs.includes('every') && !(Number.isInteger(item.every) && item.every >= 2)) errors.add(`${path}.every`, 'expected a whole number of at least 2');
  if (needs.includes('every') && !String(description).includes('{every')) errors.add(`${path}.description`, 'expected {every} in it');
  // The player has to be able to read what it does.
  const blank = unit === '%' ? '{value%}' : '{value}';
  if (!String(description).includes(blank)) errors.add(`${path}.description`, `expected ${blank} in it`);
  if (NAMES_SLOTS.includes(effect)) {
    if (!Array.isArray(slots) || slots.length === 0) errors.add(`${path}.slots`, 'expected at least one action');
    else for (const slot of slots) if (!hasOwn(actions, slot)) errors.add(`${path}.slots`, `unknown action ${slot}`);
    // Weapons are weighed against each other by their number alone.
    if (kind === 'weapon' && String(slots) !== 'attack') errors.add(`${path}.slots`, 'a weapon sharpens the main attack and nothing else');
  }
  if (found === undefined) return;
  if (!Array.isArray(found) || found.length === 0 || new Set(found).size < found.length || found.some((stage) => !STAGES.includes(stage))) {
    errors.add(`${path}.found`, `expected some of ${STAGES.join(', ')}, each once`);
  } else if (String(found) !== String(STAGES.filter((stage) => found.includes(stage)))) errors.add(`${path}.found`, 'expected the order of the run');
}

const MOVE_NUMBERS = ['damage', 'radius', 'inner', 'length', 'width', 'spread', 'count', 'degrees', 'range', 'minRange', 'snare', 'dazed', 'foeDamage', 'heal', 'first', 'phase'];
// What a move cannot do without.
const MOVE_SHAPES = {
  circle: ['radius'], line: ['length', 'width'], ring: ['inner', 'radius'], burst: ['radius'], leap: ['radius'],
  charge: ['length', 'width'], blink: ['radius'], summon: ['count'], heal: ['heal'], shield: [],
};

const MOVE_FLAGS = ['interruptible', 'fatal', 'hunts'];
const MOVE_FIELDS = new Set(['type', 'label', 'color', 'cooldown', 'windup', 'recovery', 'act', 'at', 'calls', ...MOVE_NUMBERS, ...MOVE_FLAGS]);

function validateMove(path, move, phaseCount, profiles, errors) {
  if (!isRecord(move) || !MOVE_TYPES.includes(move.type)) {
    errors.add(`${path}.type`, `must be one of ${MOVE_TYPES.join(', ')}`);
    return;
  }
  validatePositiveNumber(`${path}.cooldown`, move.cooldown, errors);
  for (const field of MOVE_SHAPES[move.type]) validatePositiveNumber(`${path}.${field}`, move[field], errors);
  for (const field of MOVE_NUMBERS) {
    if (move[field] !== undefined) validatePositiveNumber(`${path}.${field}`, move[field], errors);
  }
  for (const field of MOVE_FLAGS) {
    if (move[field] !== undefined && typeof move[field] !== 'boolean') errors.add(`${path}.${field}`, 'expected true or false');
  }
  for (const field of Object.keys(move)) {
    if (!MOVE_FIELDS.has(field)) errors.add(`${path}.${field}`, 'unknown field');
  }
  if (move.recovery !== undefined) validatePositiveNumber(`${path}.recovery`, move.recovery, errors);
  if (move.act !== undefined && !MOVE_ACTS.has(move.act)) errors.add(`${path}.act`, `must be one of ${[...MOVE_ACTS].join(', ')}`);
  if (move.at !== undefined && move.at !== 'self') errors.add(`${path}.at`, 'must be self, or left out');
  if (move.type === 'ring' && !(move.inner < move.radius)) errors.add(`${path}.inner`, 'must be smaller than the radius');
  if ((move.phase ?? 0) > phaseCount) errors.add(`${path}.phase`, `there are only ${phaseCount} phases, so this never happens`);
  if ((move.count ?? 1) > 1 && ['circle', 'line'].includes(move.type)) {
    validatePositiveNumber(`${path}.${move.type === 'circle' ? 'spread' : 'degrees'}`, move.type === 'circle' ? move.spread : move.degrees, errors);
  }
  if (move.type === 'summon' && !hasOwn(profiles, move.calls)) errors.add(`${path}.calls`, `unknown enemy ${move.calls}`);
  if (['heal', 'shield'].includes(move.type)) return;
  validatePositiveNumber(`${path}.windup`, move.windup, errors);
  if (!isText(move.label)) errors.add(`${path}.label`, 'expected a non-empty string');
  if (!COLOR_PATTERN.test(move.color)) errors.add(`${path}.color`, 'expected a #rrggbb color');
}

function validateEnemyProfiles(profiles, assets, items, errors) {
  for (const [id, profile] of Object.entries(profiles)) {
    const path = `enemyProfiles.${id}`;
    if (!isRecord(profile)) {
      errors.add(path, 'expected an object');
      continue;
    }
    if (!STANCES.has(profile.stands)) errors.add(`${path}.stands`, 'must be close or far');
    if (!isText(profile.name)) errors.add(`${path}.name`, 'expected a non-empty string');
    if (!hasOwn(assets, profile.assetKey)) errors.add(`${path}.assetKey`, `unknown asset ${profile.assetKey}`);
    if (!isFiniteNumber(profile.xp) || profile.xp < 0) errors.add(`${path}.xp`, 'expected a non-negative finite number');
    for (const field of ['height', 'maxHp', 'speed', 'desiredRange', 'attackRange']) {
      validatePositiveNumber(`${path}.${field}`, profile[field], errors);
    }
    for (const field of ['shield', 'chaseMult', 'sight', 'floats']) {
      if (profile[field] !== undefined) validatePositiveNumber(`${path}.${field}`, profile[field], errors);
    }
    // Whoever strikes at arm's length needs to know how hard and how often.
    if (profile.damage !== undefined) {
      for (const field of ['damage', 'attackCooldown', 'windup']) validatePositiveNumber(`${path}.${field}`, profile[field], errors);
    } else if (!profile.moves?.length) errors.add(path, 'can do no harm: give it damage or moves');
    for (const field of ['loot', 'treasure']) {
      if (profile[field] !== undefined && !hasOwn(items, profile[field])) errors.add(`${path}.${field}`, `unknown item ${profile[field]}`);
    }
    if (hasOwn(items, profile.loot ?? '') && items[profile.loot].kind !== 'draft') errors.add(`${path}.loot`, `${profile.loot} is no draft`);
    if (profile.treasure !== undefined) {
      if (items[profile.treasure]?.kind === 'draft') errors.add(`${path}.treasure`, `${profile.treasure} is no gear`);
      if (!profile.boss && !profile.teaches) errors.add(`${path}.treasure`, 'only a boss, or whoever teaches, carries a treasure');
    }
    if (profile.boss && !isText(profile.title)) errors.add(`${path}.title`, 'a boss needs a title');
    for (const flag of PROFILE_FLAGS) {
      if (profile[flag] !== undefined && typeof profile[flag] !== 'boolean') errors.add(`${path}.${flag}`, 'expected true or false');
    }
    if (profile.blow !== undefined && !isText(profile.blow)) errors.add(`${path}.blow`, 'expected a non-empty string');
    const phases = profile.phases ?? [];
    for (const [index, move] of (profile.moves ?? []).entries()) validateMove(`${path}.moves[${index}]`, move, phases.length, profiles, errors);
    for (const [index, phase] of phases.entries()) {
      const at = `${path}.phases[${index}]`;
      if (!(phase.below > 0 && phase.below < (phases[index - 1]?.below ?? 1))) errors.add(`${at}.below`, 'must be between 0 and the phase before');
      if (!isText(phase.label)) errors.add(`${at}.label`, 'expected a non-empty string');
      for (const field of ['haste', 'shield']) {
        if (phase[field] !== undefined) validatePositiveNumber(`${at}.${field}`, phase[field], errors);
      }
    }
  }
}

// Enemies stand at offsets from the middle of their room.
function validateEncounters(encounters, roomsById, profiles, errors) {
  for (const [roomId, groups] of Object.entries(encounters)) {
    const path = `encounters.${roomId}`;
    const bounds = roomsById.get(roomId)?.bounds;
    if (!bounds) {
      errors.add(path, `unknown room ${roomId}`);
      continue;
    }
    if (!Array.isArray(groups) || groups.length === 0) {
      errors.add(path, 'expected at least one group');
      continue;
    }
    for (const [index, group] of groups.entries()) {
      if (!isText(group?.name)) errors.add(`${path}[${index}].name`, 'expected a non-empty string');
      if (!Array.isArray(group?.foes) || group.foes.length === 0) {
        errors.add(`${path}[${index}].foes`, 'expected at least one enemy');
        continue;
      }
      for (const [at, [key, x, z, wave = 1]] of group.foes.entries()) {
        const spot = `${path}[${index}].foes[${at}]`;
        if (!hasOwn(profiles, key)) errors.add(spot, `unknown enemy ${key}`);
        if (!isFiniteNumber(x) || !isFiniteNumber(z)
          || !zoneContains(bounds, (bounds.minX + bounds.maxX) / 2 + x, (bounds.minZ + bounds.maxZ) / 2 + z, 1)) {
          errors.add(spot, 'must stand inside its room');
        }
        if (!Number.isInteger(wave) || wave < 1) errors.add(spot, 'wave must be a whole number from 1');
      }
      if (!group.foes.some(([, , , wave = 1]) => wave === 1)) errors.add(`${path}[${index}].foes`, 'nobody is there to begin with');
    }
  }
}

function validateTraps(rooms, errors) {
  for (const [index, room] of rooms.entries()) {
    for (const field of ['strength', 'might']) {
      if (room?.[field] !== undefined) validatePositiveNumber(`rooms[${index}].${field}`, room[field], errors);
    }
    if (room?.mood !== undefined && !ROOM_MOODS.has(room.mood)) errors.add(`rooms[${index}].mood`, `unknown mood ${room.mood}`);
    if (room?.traps !== undefined && !Array.isArray(room.traps)) {
      errors.add(`rooms[${index}].traps`, 'expected an array');
      continue;
    }
    for (const [at, trap] of (room?.traps ?? []).entries()) {
      const path = `rooms[${index}].traps[${at}]`;
      if (!isRecord(trap)) {
        errors.add(path, 'expected an object');
        continue;
      }
      if (!TRAP_KINDS.has(trap.kind)) errors.add(`${path}.kind`, `must be one of ${[...TRAP_KINDS].join(', ')}`);
      if (!isText(trap.label)) errors.add(`${path}.label`, 'expected a non-empty string');
      if (!COLOR_PATTERN.test(trap.color)) errors.add(`${path}.color`, 'expected a #rrggbb color');
      for (const field of ['radius', 'every', 'warn', 'damage', 'foeDamage']) validatePositiveNumber(`${path}.${field}`, trap[field], errors);
      if (trap.first !== undefined) validatePositiveNumber(`${path}.first`, trap.first, errors);
      if (!isRecord(room.bounds) || !zoneContains(room.bounds, trap.x, trap.z, 1)) errors.add(path, 'must lie inside its room');
    }
  }
}

function isInRoom(roomsById, roomId, position) {
  const bounds = roomsById.get(roomId)?.bounds;
  return isRecord(bounds) && Array.isArray(position) && position.length === 2 && position.every(isFiniteNumber)
    && zoneContains(bounds, position[0], position[1]);
}

function validatePassages(passages, bell, roomsById, errors) {
  const inRoom = (roomId, position) => isInRoom(roomsById, roomId, position);
  for (const [index, passage] of passages.entries()) {
    const path = `passages[${index}]`;
    if (!isRecord(passage)) continue;
    if (!isText(passage.name)) errors.add(`${path}.name`, 'expected a non-empty string');
    if (!inRoom(passage.roomId, passage.position)) errors.add(`${path}.position`, 'must lie inside its room');
    if (!inRoom(passage.to?.roomId, passage.to?.position) || passage.to.roomId === passage.roomId) errors.add(`${path}.to`, 'must lead inside another room');
    if (passage.needs !== undefined && !PASSAGE_NEEDS.has(passage.needs)) errors.add(`${path}.needs`, 'must be warden-spoils');
  }
  // The crypt has one way out, and it opens after the Warden.
  if (!passages.some((passage) => passage?.needs === 'warden-spoils')) errors.add('passages', 'nothing opens with the Warden\'s spoils');
  if (!inRoom(bell.roomId, bell.position)) errors.add('bell', 'must hang inside its room');
}

// What there is to read, and who there is to talk to, between the fights.
function validateTales(tales, roomsById, assets, encounters, errors) {
  for (const [index, tale] of tales.entries()) {
    const path = `tales[${index}]`;
    if (!isRecord(tale)) {
      errors.add(path, 'expected an object');
      continue;
    }
    if (!TALE_KINDS.has(tale.kind)) errors.add(`${path}.kind`, `must be one of ${[...TALE_KINDS].join(', ')}`);
    if (!isText(tale.name)) errors.add(`${path}.name`, 'expected a non-empty string');
    if (!isInRoom(roomsById, tale.roomId, tale.position)) errors.add(`${path}.position`, 'must lie inside its room');
    if (tale.from !== undefined && !isInRoom(roomsById, tale.roomId, tale.from)) errors.add(`${path}.from`, 'must lie inside its room');
    if (!Array.isArray(tale.lines) || tale.lines.length === 0 || !tale.lines.every(isText)) errors.add(`${path}.lines`, 'expected one or more texts');
    if (tale.kind !== 'person') continue;
    if (!hasOwn(assets, tale.assetKey)) errors.add(`${path}.assetKey`, `unknown asset ${tale.assetKey}`);
    if (!isText(tale.role)) errors.add(`${path}.role`, 'expected a non-empty string');
    validatePositiveNumber(`${path}.height`, tale.height, errors);
    validateTint(path, tale, errors);
    if (tale.gift !== undefined) validateGift(`${path}.gift`, tale, encounters, errors);
  }
}

// Who goes with the hero to the bell, with a line for every moment and somewhere to stand.
function validateGuide(guide, bellRoomId, roomsById, assets, errors) {
  for (const field of ['name', 'role']) if (!isText(guide[field])) errors.add(`guide.${field}`, 'expected a non-empty string');
  if (!hasOwn(assets, guide.assetKey)) errors.add('guide.assetKey', `unknown asset ${guide.assetKey}`);
  validatePositiveNumber('guide.height', guide.height, errors);
  for (const field of Object.keys(guide)) if (!['name', 'role', 'assetKey', 'height', 'spots', 'lines'].includes(field)) errors.add(`guide.${field}`, 'unknown field');
  for (const name of Object.keys(guide.spots ?? {})) if (!GUIDE_SPOTS.includes(name)) errors.add(`guide.spots.${name}`, 'nobody ever stands there');
  const lines = isRecord(guide.lines) ? guide.lines : {};
  for (const id of GUIDE_LINES) if (!isText(lines[id])) errors.add(`guide.lines.${id}`, 'expected a non-empty string');
  for (const id of Object.keys(lines)) if (!GUIDE_LINES.includes(id)) errors.add(`guide.lines.${id}`, 'nobody ever says this');
  for (const name of GUIDE_SPOTS) {
    const spots = guide.spots?.[name];
    const roomId = name === 'gate' ? JOURNEYS.crypt.entrance.roomId : bellRoomId;
    if (!Array.isArray(spots) || spots.length === 0 || !spots.every((spot) => isInRoom(roomsById, roomId, spot))) errors.add(`guide.spots.${name}`, `expected one or more places inside ${roomId}`);
  }
}

// Whoever has a gift is saved by clearing the room, so somebody has to be in it.
function validateGift(path, { gift, roomId }, encounters, errors) {
  if (!isRecord(gift)) {
    errors.add(path, 'expected an object');
    return;
  }
  for (const field of ['name', 'text']) if (!isText(gift[field])) errors.add(`${path}.${field}`, 'expected a non-empty string');
  if (!hasOwn(GIFT_EFFECTS, gift.effect)) errors.add(`${path}.effect`, `must be one of ${Object.keys(GIFT_EFFECTS).join(', ')}`);
  if (!(isFiniteNumber(gift.amount) && gift.amount > 0 && gift.amount < 1)) errors.add(`${path}.amount`, 'must be more than 0 and less than 1');
  if (!hasOwn(encounters, roomId)) errors.add(path, 'nobody guards the room, so there is nobody to save from');
}

function validateTint(path, { tint }, errors) {
  if (tint !== undefined && !COLOR_PATTERN.test(tint)) errors.add(`${path}.tint`, 'expected a #rrggbb color');
}

// Every journey starts and ends somewhere, and nobody wanders from one into another.
function validateJourneys(rooms, corridors, passages, roomsById, errors) {
  const branches = Object.fromEntries(rooms.filter(isRecord).map(({ id, branch }) => [id, branch]));
  const ways = [
    ...corridors.map((corridor, index) => [`corridors[${index}].connects`, corridor?.connects]),
    ...passages.map((passage, index) => [`passages[${index}].to`, [passage?.roomId, passage?.to?.roomId]]),
  ].filter(([, ends]) => Array.isArray(ends) && ends.length === 2 && ends.every((id) => roomsById.has(id)));
  for (const [path, [first, second]] of ways) {
    if (journeyOf(branches, first) !== journeyOf(branches, second)) errors.add(path, 'must not join two journeys');
  }
  for (const [index, room] of rooms.entries()) {
    if (!isRecord(room)) continue;
    for (const place of ['shore', 'ravenrest']) {
      if ((room.branch === place) !== (room.region === place)) errors.add(`rooms[${index}].region`, `a room of the ${place} journey has both that branch and that region`);
    }
  }
  for (const [name, { entrance, exit }] of Object.entries(JOURNEYS)) {
    for (const { roomId, x, z } of [entrance, exit]) {
      const bounds = roomsById.get(roomId)?.bounds;
      if (!isRecord(bounds) || !zoneContains(bounds, x, z, 1)) errors.add('rooms', `the ${name} journey starts and ends inside ${roomId}`);
    }
    const reached = new Set([entrance.roomId]);
    // A set also visits what is added on the way.
    for (const roomId of reached) {
      for (const [, ends] of ways) if (ends.includes(roomId)) ends.forEach((id) => reached.add(id));
    }
    for (const roomId of roomsById.keys()) {
      if (journeyOf(branches, roomId) === name && !reached.has(roomId)) errors.add('rooms', `no way leads to ${roomId}`);
    }
  }
}

function validateAssetReferences(assets, assetPaths, errors) {
  for (const [id, assetPath] of Object.entries(assets)) {
    const path = `assets.${id}`;
    if (typeof assetPath !== 'string' || !assetPath.startsWith('/assets/') || assetPath.includes('..')) {
      errors.add(path, 'path must start with /assets/ and contain no ..');
      continue;
    }
    if (assetPaths !== undefined && !assetPaths.has(assetPath)) errors.add(path, `path does not exist: ${assetPath}`);
  }
}

function validateAssetDeps(assetDeps, assets, errors) {
  if (!isRecord(assetDeps)) return;
  for (const [id, deps] of Object.entries(assetDeps)) {
    const path = `assetDeps.${id}`;
    if (!hasOwn(assets, id)) {
      errors.add(path, `unknown asset ${id}`);
      continue;
    }
    if (!Array.isArray(deps) || deps.length === 0) {
      errors.add(path, 'expected a non-empty array of lender asset keys');
      continue;
    }
    const seen = new Set();
    for (const [index, dep] of deps.entries()) {
      if (typeof dep !== 'string' || !hasOwn(assets, dep)) {
        errors.add(`${path}[${index}]`, `unknown lender asset ${dep}`);
      } else if (dep === id) {
        errors.add(`${path}[${index}]`, 'asset cannot depend on itself');
      } else if (seen.has(dep)) {
        errors.add(`${path}[${index}]`, `duplicate lender asset ${dep}`);
      } else {
        seen.add(dep);
      }
    }
  }
  // Reject cycles so withLenders() and lender disposal have a well-defined graph.
  const state = new Map();
  const visit = (key) => {
    const mark = state.get(key);
    if (mark === 1) return true;
    if (mark === 2) return false;
    state.set(key, 1);
    const deps = assetDeps[key];
    if (Array.isArray(deps)) {
      for (const dep of deps) {
        if (typeof dep === 'string' && hasOwn(assets, dep) && visit(dep)) {
          errors.add(`assetDeps.${key}`, `cyclic dependency through ${dep}`);
          state.set(key, 2);
          return false;
        }
      }
    }
    state.set(key, 2);
    return false;
  };
  for (const key of Object.keys(assetDeps)) visit(key);
}

function validateActorRecord(path, record, assets, errors) {
  if (!isRecord(record)) {
    errors.add(path, 'expected an object');
    return;
  }
  if (typeof record.assetKey !== 'string' || !hasOwn(assets, record.assetKey)) errors.add(`${path}.assetKey`, `unknown asset ${record.assetKey}`);
  validatePosition(`${path}.position`, record.position, errors);
  validatePositiveNumber(`${path}.height`, record.height, errors);
}

function validateDifficulties(difficulties, errors) {
  if (!isRecord(difficulties)) return;
  for (const id of REQUIRED_DIFFICULTY_IDS) {
    if (!hasOwn(difficulties, id)) errors.add('difficulties', `missing required difficulty ${id}`);
  }
  for (const [id, def] of Object.entries(difficulties)) {
    const path = `difficulties.${id}`;
    if (!isRecord(def)) {
      errors.add(path, 'expected an object');
      continue;
    }
    for (const field of ['name', 'description']) {
      if (typeof def[field] !== 'string' || def[field].length === 0) errors.add(`${path}.${field}`, 'expected a non-empty string');
    }
    validatePositiveNumber(`${path}.enemyHpMult`, def.enemyHpMult, errors);
    validatePositiveNumber(`${path}.enemyDamageMult`, def.enemyDamageMult, errors);
    if (def.xpMult !== undefined) validatePositiveNumber(`${path}.xpMult`, def.xpMult, errors);
  }
}

function validateWorldDataInternal(raw, options, errors) {
  if (!isRecord(raw)) {
    errors.add('world', 'expected an object');
    return;
  }
  if (raw.version !== 1) errors.add('version', 'must equal 1');
  for (const key of Object.keys(raw)) {
    if (!TOP_LEVEL_KEYS.has(key)) errors.add(key, 'unknown top-level section');
  }
  for (const [section, shape] of Object.entries(SECTION_SHAPES)) {
    if (!hasOwn(raw, section)) {
      errors.add(section, 'is required');
      continue;
    }
    const validShape = shape === 'array' ? Array.isArray(raw[section]) : isRecord(raw[section]);
    if (!validShape) errors.add(section, `expected an ${shape}`);
  }

  const assets = isRecord(raw.assets) ? raw.assets : {};
  const actions = isRecord(raw.actions) ? raw.actions : {};
  const items = isRecord(raw.items) ? raw.items : {};
  const profiles = isRecord(raw.enemyProfiles) ? raw.enemyProfiles : {};
  const rooms = Array.isArray(raw.rooms) ? raw.rooms : [];
  const corridors = Array.isArray(raw.corridors) ? raw.corridors : [];
  const encounters = isRecord(raw.encounters) ? raw.encounters : {};
  const passages = Array.isArray(raw.passages) ? raw.passages : [];
  const chests = Array.isArray(raw.chests) ? raw.chests : [];
  const tales = Array.isArray(raw.tales) ? raw.tales : [];
  const town = isRecord(raw.town) ? raw.town : null;
  const placements = town?.placements;
  const npcs = town?.npcs;

  validateUniqueIds('rooms', rooms, errors);
  validateUniqueIds('corridors', corridors, errors);
  validateUniqueIds('passages', passages, errors);
  validateUniqueIds('chests', chests, errors);
  validateUniqueIds('tales', tales, errors);

  validateActions(actions, errors);
  validateItems(items, actions, errors);
  validateEnemyProfiles(profiles, assets, items, errors);
  validateDifficulties(raw.difficulties, errors);
  validateBounds('world', raw.world, errors);
  for (const [id, bounds] of Object.entries(isRecord(raw.regions) ? raw.regions : {})) validateBounds(`regions.${id}`, bounds, errors);
  if (isRecord(raw.town)) validateBounds('town.bounds', town.bounds, errors);
  if (!Array.isArray(placements)) errors.add('town.placements', 'expected an array');
  if (!Array.isArray(npcs)) errors.add('town.npcs', 'expected an array');
  validateRooms(rooms, errors);
  const roomsById = new Map(rooms.filter(isRecord).filter((room) => typeof room.id === 'string').map((room) => [room.id, room]));
  validateCorridors(corridors, roomsById, errors);

  validateEncounters(encounters, roomsById, profiles, errors);
  validateTraps(rooms, errors);
  validatePassages(passages, isRecord(raw.bell) ? raw.bell : {}, roomsById, errors);
  validateTales(tales, roomsById, assets, encounters, errors);
  if (isRecord(raw.guide)) validateGuide(raw.guide, isRecord(raw.bell) ? raw.bell.roomId : null, roomsById, assets, errors);
  validateJourneys(rooms, corridors, passages, roomsById, errors);
  for (const [index, room] of rooms.entries()) {
    if (isRecord(room) && !hasOwn(raw.regions ?? {}, room.region ?? 'crypt')) errors.add(`rooms[${index}].region`, `unknown region ${room.region}`);
  }

  const chestRoomIds = new Set(roomsById.keys());
  for (const [index, chest] of chests.entries()) {
    const path = `chests[${index}]`;
    if (!isRecord(chest)) continue;
    if (typeof chest.name !== 'string' || chest.name.length === 0) errors.add(`${path}.name`, 'expected a non-empty string');
    validatePosition(`${path}.position`, chest.position, errors);
    if (typeof chest.roomId !== 'string' || !chestRoomIds.has(chest.roomId)) errors.add(`${path}.roomId`, `unknown room ${chest.roomId}`);
    if (!CHEST_KINDS.has(chest.kind)) errors.add(`${path}.kind`, 'must be cache, seal, archive, or final');
    if (chest.branch !== null && chest.branch !== undefined && !BRANCHES.has(chest.branch)) errors.add(`${path}.branch`, 'must be null or west, east, north, forest, shore, or ravenrest');
    if (chest.kind === 'seal' && !['west', 'east'].includes(chest.branch)) errors.add(`${path}.branch`, 'seal chests require a west or east branch');
    if (chest.kind !== 'seal' && chest.branch !== null && chest.branch !== undefined) errors.add(`${path}.branch`, 'only seal chests may have a branch');
  }

  if (Array.isArray(placements)) {
    for (const [index, placement] of placements.entries()) {
      const path = `town.placements[${index}]`;
      validateActorRecord(path, placement, assets, errors);
      if (!isRecord(placement)) continue;
      for (const field of ['width', 'height', 'colliderWidth', 'colliderDepth']) {
        if (placement[field] !== undefined) validatePositiveNumber(`${path}.${field}`, placement[field], errors);
      }
      if (placement.rotationY !== undefined && !isFiniteNumber(placement.rotationY)) errors.add(`${path}.rotationY`, 'expected a finite number');
    }
  }
  if (Array.isArray(npcs)) {
    for (const [index, npc] of npcs.entries()) {
      const path = `town.npcs[${index}]`;
      validateActorRecord(path, npc, assets, errors);
      if (!isRecord(npc)) continue;
      if (typeof npc.name !== 'string' || npc.name.length === 0) errors.add(`${path}.name`, 'expected a non-empty string');
      if (npc.role !== undefined && typeof npc.role !== 'string') errors.add(`${path}.role`, 'expected a string');
      if (npc.chapter !== undefined && !CHAPTERS.includes(npc.chapter)) errors.add(`${path}.chapter`, `must be one of ${CHAPTERS.join(', ')}`);
      validateTint(path, npc, errors);
      if (npc.patrol !== undefined) {
        if (!isRecord(npc.patrol)) {
          errors.add(`${path}.patrol`, 'expected an object');
        } else {
          if (!Array.isArray(npc.patrol.waypoints) || npc.patrol.waypoints.length < 2) errors.add(`${path}.patrol.waypoints`, 'expected at least two positions');
          else npc.patrol.waypoints.forEach((position, waypointIndex) => validatePosition(`${path}.patrol.waypoints[${waypointIndex}]`, position, errors));
          validatePositiveNumber(`${path}.patrol.speed`, npc.patrol.speed, errors);
          if (!isFiniteNumber(npc.patrol.pause) || npc.patrol.pause < 0) errors.add(`${path}.patrol.pause`, 'expected a non-negative finite number');
        }
      }
    }
  }

  // The run stops for good where nobody can move the story on.
  for (const story of [{ chapter: 'crypt' }, { chapter: 'shore', chartRead: false }, { chapter: 'shore', chartRead: true }, { chapter: 'home', chartRead: true }]) {
    const role = storyRole(story);
    if (Array.isArray(npcs) && !npcs.some((npc) => npc?.role === role && isInVillage(npc, story))) errors.add('town.npcs', `nobody is the ${role} in chapter ${story.chapter}`);
  }

  if (isRecord(raw.player)) {
    const playerPath = 'player';
    if (!isFiniteNumber(raw.player.x)) errors.add(`${playerPath}.x`, 'expected a finite number');
    if (!isFiniteNumber(raw.player.z)) errors.add(`${playerPath}.z`, 'expected a finite number');
    if (typeof raw.player.name !== 'string' || raw.player.name.length === 0) errors.add(`${playerPath}.name`, 'expected a non-empty string');
    validatePositiveNumber(`${playerPath}.speed`, raw.player.speed, errors);
  }

  for (const roomId of REQUIRED_ROOM_IDS) if (!roomsById.has(roomId)) errors.add('rooms', `missing progression room ${roomId}`);
  for (const chestId of REQUIRED_CHEST_IDS) {
    const chestIndex = chests.findIndex((chest) => isRecord(chest) && chest.id === chestId);
    if (chestIndex < 0) {
      errors.add('chests', `missing progression chest ${chestId}`);
      continue;
    }
    const chest = chests[chestIndex];
    const expected = RESERVED_CHESTS[chestId];
    for (const field of ['kind', 'roomId', 'branch']) {
      if (chest[field] !== expected[field]) {
        errors.add(`chests[${chestIndex}] (${chestId}).${field}`, `must equal ${expected[field] ?? 'null'} for reserved progression chest ${chestId}`);
      }
    }
  }

  const assetPaths = options?.assetPaths;
  if (assetPaths !== undefined && !(assetPaths instanceof Set)) errors.add('options.assetPaths', 'expected a Set when supplied');
  const knownPaths = assetPaths instanceof Set ? assetPaths : undefined;
  validateAssetReferences(assets, knownPaths, errors);
  validateAssetDeps(raw.assetDeps, assets, errors);
  // The most champions that any run can hold, and whoever else is worth a skill point.
  const pointsOf = (foes) => foes.filter(([key] = []) => profiles[key]?.champion === true).length
    + new Set(foes.filter(([key] = []) => profiles[key]?.teaches === true).map(([, , , wave = 1]) => wave)).size;
  const champions = Object.values(encounters).filter(Array.isArray).reduce((sum, groups) => (
    sum + Math.max(0, ...groups.map((group) => (Array.isArray(group?.foes) ? pointsOf(group.foes) : 0)))), 0);
  validateHeroes(raw.heroes, assets, errors, { assetPaths: knownPaths, champions, passed: options?.passedHeroes });
}

export function validateWorldData(raw, options = {}) {
  const errors = createFailureCollector();
  validateWorldDataInternal(raw, options, errors);
  errors.throwIfAny();
}

function normalizeBounds({ bounds: { minX, maxX, minZ, maxZ }, ...record }) {
  return { ...record, minX, maxX, minZ, maxZ };
}

export function loadWorldData(raw) {
  validateWorldData(raw);
  const rooms = raw.rooms.map(normalizeBounds);
  const corridors = raw.corridors.map(normalizeBounds);
  const map = { rooms, corridors };
  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const corridorById = new Map(corridors.map((corridor) => [corridor.id, corridor]));
  const roomBranch = Object.fromEntries(raw.rooms
    .filter((room) => room.branch !== null && room.branch !== undefined)
    .map((room) => [room.id, room.branch]));
  return {
    ...raw,
    raw,
    rooms,
    corridors,
    map,
    roomById,
    corridorById,
    roomBranch,
  };
}

export const WORLD_DATA = loadWorldData(worldJson);
