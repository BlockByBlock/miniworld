// Which enemies wait where in one run. Rooms never move, but each draws one of
// its hand-made groups, picked by the run's seed, so the same seed always gives
// the same crypt. No THREE, no DOM.

import { difficultyMultipliers } from './world-rules.js';

// Enemies in the second wing have had time to wake up.
const SECOND_WING = Object.freeze({ hp: 1.3, might: 1.25 });

// One of `count` choices. Scrambles the seed with the room's place in the list, so
// rooms do not all change together.
export function draw(seed, index, count) {
  let value = Math.imul((seed | 0) ^ Math.imul(index + 1, 0x9e3779b1), 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return ((value ^ (value >>> 16)) >>> 0) % count;
}

export function groupFor(world, seed, roomId) {
  const index = world.rooms.findIndex(({ id }) => id === roomId);
  const groups = world.encounters[roomId];
  return groups[draw(seed, index, groups.length)];
}

export function planRun(world, seed) {
  const spawns = [];
  for (const room of world.rooms) {
    if (!world.encounters[room.id]) continue;
    const { foes } = groupFor(world, seed, room.id);
    const center = { x: (room.minX + room.maxX) / 2, z: (room.minZ + room.maxZ) / 2 };
    foes.forEach(([profileKey, x, z, wave = 1], index) => {
      const add = (id, key, extra) => {
        const { name, assetKey, height, maxHp, speed, weapons } = world.enemyProfiles[key];
        spawns.push({
          id, name, assetKey, height, speed, weapons, profileKey: key, roomId: room.id,
          position: [center.x + x, center.z + z], maxHp: Math.round(maxHp * (room.strength ?? 1)), ...extra,
        });
      };
      const id = `${room.id}:${index}`;
      add(id, profileKey, { wave });
      // Everyone this enemy may call up is made beforehand and waits out of sight.
      for (const { type, calls, count } of world.enemyProfiles[profileKey].moves ?? []) {
        if (type !== 'summon') continue;
        for (let call = 0; call < count; call += 1) add(`${id}/${calls}-${call}`, calls, { calledBy: id });
      }
    });
  }
  return spawns;
}

// Only while exactly one seal is claimed does the other wing count as second:
// before that neither is, and after it both are empty.
const isSecondWing = (branch, seals) => (branch === 'west' && seals.east && !seals.west)
  || (branch === 'east' && seals.west && !seals.east);

const holdsChampion = ({ corridors }, roomId) => corridors.some(({ sign, connects }) => sign && connects[1] === roomId);

// How tough an enemy in this room is, compared to its numbers in the plan.
export function foeStrength(world, roomId, { seals, difficulty }) {
  const { enemyHpMult } = difficultyMultipliers(difficulty, world.difficulties);
  // Champions are as strong whenever they are met, because nobody has to.
  const second = isSecondWing(world.roomBranch[roomId], seals) && !holdsChampion(world, roomId);
  const { might = 1 } = world.roomById.get(roomId);
  return {
    hp: enemyHpMult * (second ? SECOND_WING.hp : 1),
    might: might * (second ? SECOND_WING.might : 1),
  };
}

// Gives an enemy its health and strength. One who is already hurt keeps the
// same share of it.
export function setStrength(foe, { baseMaxHp, baseShield = 0 }, strength) {
  const share = foe.maxHp > 0 ? foe.hp / foe.maxHp : 1;
  foe.maxHp = Math.max(1, Math.round(baseMaxHp * strength.hp));
  foe.hp = foe.dead ? 0 : Math.max(1, Math.round(foe.maxHp * share));
  foe.maxShield = Math.round(baseShield * strength.hp);
  foe.shield = foe.dead ? 0 : foe.maxShield;
  foe.might = strength.might;
}
