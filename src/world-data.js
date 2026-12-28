import worldJson from './data/world.json' with { type: 'json' };
import {
  PROGRESSION_GATES,
  gateOpeningWidth,
  gateTravelsAlongZ,
  gateWallPosition,
} from './game/world-rules.js';
import { DUNGEON_ACTOR_PADDING } from './movement-contracts.js';

const SECTION_SHAPES = {
  assets: 'object',
  actions: 'object',
  items: 'object',
  enemyProfiles: 'object',
  world: 'object',
  town: 'object',
  rooms: 'array',
  corridors: 'array',
  enemySpawns: 'array',
  chests: 'array',
  player: 'object',
  difficulties: 'object',
  skillTree: 'object',
};
const TOP_LEVEL_KEYS = new Set(['version', ...Object.keys(SECTION_SHAPES)]);
const BRANCHES = new Set(['west', 'east', 'north']);
const CHEST_KINDS = new Set(['cache', 'seal', 'archive', 'final']);
const PROFILE_KINDS = new Set(['melee', 'pulse', 'support', 'warden']);
const SKILL_SHAPES = new Set(['active', 'passive', 'choice', 'keystone']);
const SIGNATURE_TARGET_MODES = new Set(['selfAoe', 'targetAoe']);
const PROC_TRIGGERS = new Set(['castNth', 'kill', 'killBurning', 'wardAbsorb', 'interrupt', 'healCast', 'shatter', 'lethalHit']);
const PROC_RESPONSES = new Set([
  'empowerNext',
  'speedAndHeal',
  'reflectAndShave',
  'healAndShave',
  'refundAndHeal',
  'renewalEcho',
  'shaveAndEmpower',
  'cheatDeath',
]);
const REQUIRED_DIFFICULTY_IDS = ['standard', 'heroic'];
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const BOUND_KEYS = ['minX', 'maxX', 'minZ', 'maxZ'];
const OPENING_DIRECTIONS = new Set(['north', 'south', 'east', 'west']);
const REQUIRED_ROOM_IDS = ['entrance', 'hub', 'westOssuary', 'eastReliquary', 'northLibrary', 'wardenKeep'];
const RESERVED_CHESTS = {
  'west-seal': { kind: 'seal', roomId: 'westOssuary', branch: 'west' },
  'east-seal': { kind: 'seal', roomId: 'eastReliquary', branch: 'east' },
  'archive-key': { kind: 'archive', roomId: 'northLibrary', branch: null },
  'warden-spoils': { kind: 'final', roomId: 'wardenKeep', branch: null },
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
    throwIfAny() {
      if (failures.length > 0) throw new Error(failures.join('\n'));
    },
  };
}

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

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
      errors.add(`${path}.branch`, 'must be null or west, east, or north');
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
      .filter((room) => {
        const overlapX = Math.min(corridor.bounds.maxX, room.bounds.maxX)
          - Math.max(corridor.bounds.minX, room.bounds.minX);
        const overlapZ = Math.min(corridor.bounds.maxZ, room.bounds.maxZ)
          - Math.max(corridor.bounds.minZ, room.bounds.minZ);
        return overlapX >= -0.05 && overlapZ >= -0.05 && (overlapX > 0.5 || overlapZ > 0.5);
      })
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

  for (const { id, fromRoomId, toRoomId } of Object.values(PROGRESSION_GATES)) {
    const corridor = corridors.find((candidate) => candidate?.id === id);
    if (!corridor) {
      errors.add('corridors', `missing progression corridor ${id}`);
    } else if (!Array.isArray(corridor.connects)
      || !corridor.connects.includes(fromRoomId) || !corridor.connects.includes(toRoomId)) {
      errors.add(`corridors (${id}).connects`, `must connect ${fromRoomId} and ${toRoomId}`);
    }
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
    validatePositiveNumber(`${path}.cooldown`, action.cooldown, errors);
    if (!isFiniteNumber(action.range) || action.range < 0) errors.add(`${path}.range`, 'expected a non-negative finite number');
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
    if (action.spellColor !== undefined && (typeof action.spellColor !== 'string' || !COLOR_PATTERN.test(action.spellColor))) {
      errors.add(`${path}.spellColor`, 'expected a #rrggbb color');
    }
    if (action.castTime !== undefined) validatePositiveNumber(`${path}.castTime`, action.castTime, errors);
  }
}

function validateItems(items, actions, errors) {
  for (const [id, item] of Object.entries(items)) {
    const path = `items.${id}`;
    if (!isRecord(item)) {
      errors.add(path, 'expected an object');
      continue;
    }
    for (const field of ['name', 'kind', 'rarity', 'glyph', 'description']) {
      if (typeof item[field] !== 'string' || item[field].length === 0) errors.add(`${path}.${field}`, 'expected a non-empty string');
    }
    if (typeof item.color !== 'string' || !COLOR_PATTERN.test(item.color)) errors.add(`${path}.color`, 'expected a #rrggbb color');
    for (const field of ['damage', 'cooldown']) {
      if (item[field] === undefined) continue;
      if (!isRecord(item[field])) {
        errors.add(`${path}.${field}`, 'expected an object');
        continue;
      }
      for (const [actionId, multiplier] of Object.entries(item[field])) {
        if (!hasOwn(actions, actionId)) errors.add(`${path}.${field}.${actionId}`, `unknown action ${actionId}`);
        validatePositiveNumber(`${path}.${field}.${actionId}`, multiplier, errors);
      }
    }
  }
}

function validateEnemyProfiles(profiles, errors) {
  for (const [id, profile] of Object.entries(profiles)) {
    const path = `enemyProfiles.${id}`;
    if (!isRecord(profile)) {
      errors.add(path, 'expected an object');
      continue;
    }
    if (!PROFILE_KINDS.has(profile.kind)) errors.add(`${path}.kind`, 'must be melee, pulse, support, or warden');
    for (const field of ['damage', 'desiredRange', 'attackRange', 'attackCooldown', 'windup', 'leash']) {
      validatePositiveNumber(`${path}.${field}`, profile[field], errors);
    }
    for (const field of ['chaseMult', 'radius', 'heal', 'slamCooldown']) {
      if (profile[field] !== undefined) validatePositiveNumber(`${path}.${field}`, profile[field], errors);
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
  }
}

function validateActionList(path, list, actions, errors) {
  if (!Array.isArray(list) || list.length === 0) {
    errors.add(path, 'expected a non-empty action array');
    return;
  }
  for (const [index, actionId] of list.entries()) {
    if (typeof actionId !== 'string' || !hasOwn(actions, actionId)) {
      errors.add(`${path}[${index}]`, `unknown action ${actionId}`);
    }
  }
}

function validateSkillEffect(path, effect, actions, errors) {
  if (!isRecord(effect)) {
    errors.add(path, 'expected an effect object');
    return;
  }
  if (effect.stats !== undefined) {
    if (!isRecord(effect.stats)) {
      errors.add(`${path}.stats`, 'expected an object');
    } else {
      for (const [key, value] of Object.entries(effect.stats)) {
        if (!isFiniteNumber(value)) errors.add(`${path}.stats.${key}`, 'expected a finite number');
      }
    }
  }
  if (effect.abilities !== undefined) {
    if (!isRecord(effect.abilities)) {
      errors.add(`${path}.abilities`, 'expected an object');
    } else {
      for (const [actionId, mod] of Object.entries(effect.abilities)) {
        if (!hasOwn(actions, actionId)) errors.add(`${path}.abilities.${actionId}`, `unknown action ${actionId}`);
        if (!isRecord(mod)) {
          errors.add(`${path}.abilities.${actionId}`, 'expected an object');
          continue;
        }
        for (const [key, value] of Object.entries(mod)) {
          if (typeof value !== 'boolean' && !isFiniteNumber(value)) {
            errors.add(`${path}.abilities.${actionId}.${key}`, 'expected a finite number or boolean');
          }
        }
      }
    }
  }
  if (effect.procs !== undefined) {
    if (!Array.isArray(effect.procs)) {
      errors.add(`${path}.procs`, 'expected an array');
    } else {
      for (const [index, proc] of effect.procs.entries()) {
        const procPath = `${path}.procs[${index}]`;
        if (!isRecord(proc)) {
          errors.add(procPath, 'expected an object');
          continue;
        }
        for (const field of ['id', 'name']) {
          if (typeof proc[field] !== 'string' || proc[field].length === 0) errors.add(`${procPath}.${field}`, 'expected a non-empty string');
        }
        if (!isRecord(proc.trigger) || !PROC_TRIGGERS.has(proc.trigger.on)) {
          errors.add(`${procPath}.trigger.on`, 'unknown proc trigger');
        } else {
          if (proc.trigger.on === 'castNth') {
            if (!Number.isInteger(proc.trigger.n) || proc.trigger.n < 2) errors.add(`${procPath}.trigger.n`, 'expected integer >= 2');
            validateActionList(`${procPath}.trigger.actions`, proc.trigger.actions, actions, errors);
          }
          if (proc.trigger.icd !== undefined) validatePositiveNumber(`${procPath}.trigger.icd`, proc.trigger.icd, errors);
        }
        if (!isRecord(proc.response) || !PROC_RESPONSES.has(proc.response.kind)) {
          errors.add(`${procPath}.response.kind`, 'unknown proc response');
        } else {
          if (proc.response.actions !== undefined) validateActionList(`${procPath}.response.actions`, proc.response.actions, actions, errors);
          if (proc.response.shaveActions !== undefined) validateActionList(`${procPath}.response.shaveActions`, proc.response.shaveActions, actions, errors);
          if (proc.response.empowerActions !== undefined) validateActionList(`${procPath}.response.empowerActions`, proc.response.empowerActions, actions, errors);
        }
      }
    }
  }
}

function validateSkillTree(skillTree, actions, errors) {
  if (!isRecord(skillTree)) return;
  if (skillTree.version !== 1) errors.add('skillTree.version', 'must equal 1');
  if (!isRecord(skillTree.classes) || Object.keys(skillTree.classes).length === 0) {
    errors.add('skillTree.classes', 'expected a non-empty object');
    return;
  }
  if (typeof skillTree.defaultClass !== 'string' || !hasOwn(skillTree.classes, skillTree.defaultClass)) {
    errors.add('skillTree.defaultClass', `unknown class ${skillTree.defaultClass}`);
  }
  for (const [classId, cls] of Object.entries(skillTree.classes)) {
    const cPath = `skillTree.classes.${classId}`;
    if (!isRecord(cls)) {
      errors.add(cPath, 'expected an object');
      continue;
    }
    if (typeof cls.name !== 'string' || cls.name.length === 0) errors.add(`${cPath}.name`, 'expected a non-empty string');
    if (!Number.isInteger(cls.pointBudget) || cls.pointBudget < 1) errors.add(`${cPath}.pointBudget`, 'expected a positive integer');
    if (!Array.isArray(cls.tierGates) || cls.tierGates.length === 0) {
      errors.add(`${cPath}.tierGates`, 'expected a non-empty array');
    } else {
      let prev = -1;
      for (const [index, gate] of cls.tierGates.entries()) {
        if (!Number.isInteger(gate) || gate < 0 || gate < prev) {
          errors.add(`${cPath}.tierGates[${index}]`, 'expected non-decreasing non-negative integers');
        }
        prev = gate;
      }
    }

    const oaths = isRecord(cls.oaths) ? cls.oaths : null;
    if (!oaths || Object.keys(oaths).length === 0) {
      errors.add(`${cPath}.oaths`, 'expected a non-empty object');
    } else {
      for (const [oathId, oath] of Object.entries(oaths)) {
        const oPath = `${cPath}.oaths.${oathId}`;
        if (!isRecord(oath)) {
          errors.add(oPath, 'expected an object');
          continue;
        }
        if (oath.id !== oathId) errors.add(`${oPath}.id`, `must match key ${oathId}`);
        for (const field of ['name', 'title', 'description', 'icon']) {
          if (typeof oath[field] !== 'string' || oath[field].length === 0) errors.add(`${oPath}.${field}`, 'expected a non-empty string');
        }
        if (typeof oath.color !== 'string' || !COLOR_PATTERN.test(oath.color)) errors.add(`${oPath}.color`, 'expected a #rrggbb color');
        if (!isRecord(oath.mastery)) {
          errors.add(`${oPath}.mastery`, 'expected an object');
        } else {
          for (const field of ['name', 'description']) {
            if (typeof oath.mastery[field] !== 'string' || oath.mastery[field].length === 0) {
              errors.add(`${oPath}.mastery.${field}`, 'expected a non-empty string');
            }
          }
          validateSkillEffect(`${oPath}.mastery.effect`, oath.mastery.effect, actions, errors);
        }
        if (!isRecord(oath.signature)) {
          errors.add(`${oPath}.signature`, 'expected an object');
        } else {
          const sig = oath.signature;
          for (const field of ['id', 'name', 'description', 'icon']) {
            if (typeof sig[field] !== 'string' || sig[field].length === 0) errors.add(`${oPath}.signature.${field}`, 'expected a non-empty string');
          }
          for (const field of ['cooldown', 'range', 'radius', 'damage', 'wardenDamage']) {
            validatePositiveNumber(`${oPath}.signature.${field}`, sig[field], errors);
          }
          if (sig.castTime !== undefined) validatePositiveNumber(`${oPath}.signature.castTime`, sig.castTime, errors);
          if (!SIGNATURE_TARGET_MODES.has(sig.targetMode)) errors.add(`${oPath}.signature.targetMode`, 'must be selfAoe or targetAoe');
          if (typeof sig.spellColor !== 'string' || !COLOR_PATTERN.test(sig.spellColor)) {
            errors.add(`${oPath}.signature.spellColor`, 'expected a #rrggbb color');
          }
        }
      }
    }

    const branches = Array.isArray(cls.branches) ? cls.branches : [];
    if (branches.length === 0) errors.add(`${cPath}.branches`, 'expected a non-empty array');
    validateUniqueIds(`${cPath}.branches`, branches, errors);
    const branchById = new Map();
    for (const [index, branch] of branches.entries()) {
      const bPath = `${cPath}.branches[${index}]`;
      if (!isRecord(branch)) continue;
      if (typeof branch.id === 'string') branchById.set(branch.id, branch);
      for (const field of ['name', 'subtitle']) {
        if (typeof branch[field] !== 'string' || branch[field].length === 0) errors.add(`${bPath}.${field}`, 'expected a non-empty string');
      }
      if (typeof branch.color !== 'string' || !COLOR_PATTERN.test(branch.color)) errors.add(`${bPath}.color`, 'expected a #rrggbb color');
      if (branch.oathId !== null && (typeof branch.oathId !== 'string' || !oaths || !hasOwn(oaths, branch.oathId))) {
        errors.add(`${bPath}.oathId`, `unknown oath ${branch.oathId}`);
      }
      if (!Number.isInteger(branch.tiers) || branch.tiers < 1) errors.add(`${bPath}.tiers`, 'expected a positive integer');
    }

    const nodes = Array.isArray(cls.nodes) ? cls.nodes : [];
    if (nodes.length === 0) errors.add(`${cPath}.nodes`, 'expected a non-empty array');
    validateUniqueIds(`${cPath}.nodes`, nodes, errors);
    const nodeById = new Map();
    for (const node of nodes) {
      if (isRecord(node) && typeof node.id === 'string') nodeById.set(node.id, node);
    }

    for (const [index, node] of nodes.entries()) {
      const nPath = `${cPath}.nodes[${index}]`;
      if (!isRecord(node)) continue;
      const branch = typeof node.branch === 'string' ? branchById.get(node.branch) : null;
      if (!branch) errors.add(`${nPath}.branch`, `unknown branch ${node.branch}`);
      if (!Number.isInteger(node.tier) || node.tier < 1 || (branch && node.tier > branch.tiers)) {
        errors.add(`${nPath}.tier`, 'expected tier within branch bounds');
      }
      if (!isFiniteNumber(node.col) || node.col < 0) errors.add(`${nPath}.col`, 'expected a non-negative finite number');
      if (!Number.isInteger(node.pointsGate) || node.pointsGate < 0) errors.add(`${nPath}.pointsGate`, 'expected a non-negative integer');
      if (typeof node.oathOnly !== 'boolean') errors.add(`${nPath}.oathOnly`, 'expected a boolean');
      if (node.oathOnly && branch && branch.oathId === null) errors.add(`${nPath}.oathOnly`, 'core branch nodes cannot be oathOnly');
      if (!SKILL_SHAPES.has(node.shape)) errors.add(`${nPath}.shape`, 'must be active, passive, choice, or keystone');
      if (!Number.isInteger(node.maxRank) || node.maxRank < 1) errors.add(`${nPath}.maxRank`, 'expected a positive integer');
      if ((node.shape === 'choice' || node.shape === 'keystone') && node.maxRank !== 1) {
        errors.add(`${nPath}.maxRank`, `${node.shape} nodes must have maxRank 1`);
      }
      for (const field of ['name', 'icon']) {
        if (typeof node[field] !== 'string' || node[field].length === 0) errors.add(`${nPath}.${field}`, 'expected a non-empty string');
      }
      if (node.requiresMode !== undefined && !['all', 'any'].includes(node.requiresMode)) {
        errors.add(`${nPath}.requiresMode`, 'must be all or any');
      }
      if (!Array.isArray(node.requires)) {
        errors.add(`${nPath}.requires`, 'expected an array');
      } else {
        const seenReq = new Set();
        for (const [reqIndex, reqId] of node.requires.entries()) {
          if (typeof reqId !== 'string' || !nodeById.has(reqId)) {
            errors.add(`${nPath}.requires[${reqIndex}]`, `unknown prerequisite node ${reqId}`);
          } else if (reqId === node.id) {
            errors.add(`${nPath}.requires[${reqIndex}]`, 'node cannot require itself');
          } else if (seenReq.has(reqId)) {
            errors.add(`${nPath}.requires[${reqIndex}]`, `duplicate prerequisite ${reqId}`);
          }
          seenReq.add(reqId);
        }
      }
      if (node.shape === 'choice') {
        if (!Array.isArray(node.options) || node.options.length < 2) {
          errors.add(`${nPath}.options`, 'choice nodes require at least two options');
        } else {
          validateUniqueIds(`${nPath}.options`, node.options, errors);
          for (const [optIndex, opt] of node.options.entries()) {
            const optPath = `${nPath}.options[${optIndex}]`;
            if (!isRecord(opt)) continue;
            for (const field of ['name', 'description', 'icon']) {
              if (typeof opt[field] !== 'string' || opt[field].length === 0) errors.add(`${optPath}.${field}`, 'expected a non-empty string');
            }
            validateSkillEffect(`${optPath}.effect`, opt.effect, actions, errors);
          }
        }
      } else {
        if (!Array.isArray(node.rankDescriptions) || node.rankDescriptions.length !== node.maxRank) {
          errors.add(`${nPath}.rankDescriptions`, 'must match maxRank length');
        } else {
          for (const [rIndex, desc] of node.rankDescriptions.entries()) {
            if (typeof desc !== 'string' || desc.length === 0) errors.add(`${nPath}.rankDescriptions[${rIndex}]`, 'expected a non-empty string');
          }
        }
        if (!Array.isArray(node.rankEffects) || node.rankEffects.length !== node.maxRank) {
          errors.add(`${nPath}.rankEffects`, 'must match maxRank length');
        } else {
          for (const [rIndex, eff] of node.rankEffects.entries()) {
            validateSkillEffect(`${nPath}.rankEffects[${rIndex}]`, eff, actions, errors);
          }
        }
      }
    }

    // Strict DAG cycle detection across node prerequisites.
    const visitState = new Map();
    const hasCycle = (nodeId) => {
      const current = visitState.get(nodeId) ?? 0;
      if (current === 1) return true;
      if (current === 2) return false;
      visitState.set(nodeId, 1);
      const node = nodeById.get(nodeId);
      for (const reqId of node?.requires ?? []) {
        if (nodeById.has(reqId) && hasCycle(reqId)) return true;
      }
      visitState.set(nodeId, 2);
      return false;
    };
    for (const nodeId of nodeById.keys()) {
      if (hasCycle(nodeId)) {
        errors.add(`${cPath}.nodes`, `prerequisite cycle involving ${nodeId}`);
        break;
      }
    }

    // Validate presets against point budget, oaths, tier gates, and prerequisites.
    const presets = isRecord(cls.presets) ? cls.presets : null;
    if (!presets || Object.keys(presets).length === 0) {
      errors.add(`${cPath}.presets`, 'expected a non-empty object');
    } else {
      if (typeof cls.defaultPreset !== 'string' || !hasOwn(presets, cls.defaultPreset)) {
        errors.add(`${cPath}.defaultPreset`, `unknown preset ${cls.defaultPreset}`);
      }
      for (const [presetId, preset] of Object.entries(presets)) {
        const pPath = `${cPath}.presets.${presetId}`;
        if (!isRecord(preset)) {
          errors.add(pPath, 'expected an object');
          continue;
        }
        for (const field of ['name', 'description']) {
          if (typeof preset[field] !== 'string' || preset[field].length === 0) errors.add(`${pPath}.${field}`, 'expected a non-empty string');
        }
        if (typeof preset.oath !== 'string' || !oaths || !hasOwn(oaths, preset.oath)) {
          errors.add(`${pPath}.oath`, `unknown oath ${preset.oath}`);
        }
        if (!isRecord(preset.ranks)) {
          errors.add(`${pPath}.ranks`, 'expected an object');
          continue;
        }
        const choices = isRecord(preset.choices) ? preset.choices : {};
        let spent = 0;
        const pointsByBranch = new Map();
        const pointsByBranchTier = new Map();
        for (const [nodeId, rank] of Object.entries(preset.ranks)) {
          const node = nodeById.get(nodeId);
          if (!node) {
            errors.add(`${pPath}.ranks.${nodeId}`, `unknown node ${nodeId}`);
            continue;
          }
          if (!Number.isInteger(rank) || rank < 1 || rank > node.maxRank) {
            errors.add(`${pPath}.ranks.${nodeId}`, `rank must be between 1 and ${node.maxRank}`);
            continue;
          }
          if (node.oathOnly && branchById.get(node.branch)?.oathId !== preset.oath) {
            errors.add(`${pPath}.ranks.${nodeId}`, `requires oath ${branchById.get(node.branch)?.oathId}`);
          }
          if (node.shape === 'choice') {
            const picked = choices[nodeId];
            if (!node.options?.some((opt) => opt.id === picked)) {
              errors.add(`${pPath}.choices.${nodeId}`, `invalid choice option ${picked}`);
            }
          }
          spent += rank;
          pointsByBranch.set(node.branch, (pointsByBranch.get(node.branch) ?? 0) + rank);
          const tierMap = pointsByBranchTier.get(node.branch) ?? new Map();
          tierMap.set(node.tier, (tierMap.get(node.tier) ?? 0) + rank);
          pointsByBranchTier.set(node.branch, tierMap);
        }
        if (spent > cls.pointBudget) {
          errors.add(`${pPath}.ranks`, `preset spends ${spent} points, exceeding budget ${cls.pointBudget}`);
        }
        for (const [nodeId, rank] of Object.entries(preset.ranks)) {
          const node = nodeById.get(nodeId);
          if (!node || !Number.isInteger(rank) || rank < 1) continue;
          let priorBranchPts = 0;
          const tierMap = pointsByBranchTier.get(node.branch);
          for (const [tier, pts] of tierMap?.entries() ?? []) {
            if (tier < node.tier) priorBranchPts += pts;
          }
          if (priorBranchPts < node.pointsGate) {
            errors.add(`${pPath}.ranks.${nodeId}`, `needs ${node.pointsGate} earlier branch points, has ${priorBranchPts}`);
          }
          if (node.requires.length > 0) {
            const satisfied = node.requiresMode === 'any'
              ? node.requires.some((reqId) => (preset.ranks[reqId] ?? 0) >= 1)
              : node.requires.every((reqId) => (preset.ranks[reqId] ?? 0) >= 1);
            if (!satisfied) errors.add(`${pPath}.ranks.${nodeId}`, `unmet prerequisite for ${nodeId}`);
          }
        }
      }
    }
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
  const enemySpawns = Array.isArray(raw.enemySpawns) ? raw.enemySpawns : [];
  const chests = Array.isArray(raw.chests) ? raw.chests : [];
  const town = isRecord(raw.town) ? raw.town : null;
  const placements = town?.placements;
  const npcs = town?.npcs;

  validateUniqueIds('rooms', rooms, errors);
  validateUniqueIds('corridors', corridors, errors);
  validateUniqueIds('enemySpawns', enemySpawns, errors);
  validateUniqueIds('chests', chests, errors);

  validateActions(actions, errors);
  validateItems(items, actions, errors);
  validateEnemyProfiles(profiles, errors);
  validateDifficulties(raw.difficulties, errors);
  validateSkillTree(raw.skillTree, actions, errors);
  validateBounds('world', raw.world, errors);
  if (isRecord(raw.town)) validateBounds('town.bounds', town.bounds, errors);
  if (!Array.isArray(placements)) errors.add('town.placements', 'expected an array');
  if (!Array.isArray(npcs)) errors.add('town.npcs', 'expected an array');
  validateRooms(rooms, errors);
  const roomsById = new Map(rooms.filter(isRecord).filter((room) => typeof room.id === 'string').map((room) => [room.id, room]));
  validateCorridors(corridors, roomsById, errors);

  for (const [index, spawn] of enemySpawns.entries()) {
    const path = `enemySpawns[${index}]`;
    validateActorRecord(path, spawn, assets, errors);
    if (!isRecord(spawn)) continue;
    if (typeof spawn.profileKey !== 'string' || !hasOwn(profiles, spawn.profileKey)) errors.add(`${path}.profileKey`, `unknown profile ${spawn.profileKey}`);
    if (typeof spawn.roomId !== 'string' || !roomsById.has(spawn.roomId)) errors.add(`${path}.roomId`, `unknown room ${spawn.roomId}`);
    for (const field of ['maxHp', 'speed']) validatePositiveNumber(`${path}.${field}`, spawn[field], errors);
  }

  const chestRoomIds = new Set(roomsById.keys());
  for (const [index, chest] of chests.entries()) {
    const path = `chests[${index}]`;
    if (!isRecord(chest)) continue;
    if (typeof chest.name !== 'string' || chest.name.length === 0) errors.add(`${path}.name`, 'expected a non-empty string');
    validatePosition(`${path}.position`, chest.position, errors);
    if (typeof chest.roomId !== 'string' || !chestRoomIds.has(chest.roomId)) errors.add(`${path}.roomId`, `unknown room ${chest.roomId}`);
    if (!CHEST_KINDS.has(chest.kind)) errors.add(`${path}.kind`, 'must be cache, seal, archive, or final');
    if (chest.branch !== null && chest.branch !== undefined && !BRANCHES.has(chest.branch)) errors.add(`${path}.branch`, 'must be null or west, east, or north');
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

  if (isRecord(raw.player)) {
    const playerPath = 'player';
    if (typeof raw.player.assetKey !== 'string' || !hasOwn(assets, raw.player.assetKey)) errors.add(`${playerPath}.assetKey`, `unknown asset ${raw.player.assetKey}`);
    if (!isFiniteNumber(raw.player.x)) errors.add(`${playerPath}.x`, 'expected a finite number');
    if (!isFiniteNumber(raw.player.z)) errors.add(`${playerPath}.z`, 'expected a finite number');
    if (typeof raw.player.name !== 'string' || raw.player.name.length === 0) errors.add(`${playerPath}.name`, 'expected a non-empty string');
    for (const field of ['height', 'maxHp', 'speed']) validatePositiveNumber(`${playerPath}.${field}`, raw.player[field], errors);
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
  validateAssetReferences(assets, assetPaths instanceof Set ? assetPaths : undefined, errors);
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
