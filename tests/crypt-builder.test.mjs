import { strict as assert } from 'node:assert';
import test from 'node:test';
import { ROOM_DECORATIONS } from '../src/game/room-decorations.js';
import {
  DUNGEON_ENTRANCE, INTERACT_RADII, WARDEN_THRALL_SPAWNS, gateOpeningWidth, gateTravelsAlongZ, gateWallPosition, zoneContains,
} from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';
import { buildRooms, createWalkable, findPath } from './support/dungeon-map.mjs';

test('every room prop is placed inside its own room', () => {
  const { zoneRenderGroups } = buildRooms();
  for (const room of WORLD_DATA.map.rooms) {
    for (const { position: { x, z } } of zoneRenderGroups.get(room.id).children) {
      assert.ok(zoneContains(room, x, z), `${room.id} has a prop at (${x}, ${z}), outside its bounds`);
    }
  }
});

test('an entry with several spots places one prop at each of them', () => {
  const { zoneRenderGroups } = buildRooms();
  for (const [roomId, entries] of Object.entries(ROOM_DECORATIONS)) {
    const placed = zoneRenderGroups.get(roomId).children;
    for (const { op, spots = [], rotations } of entries) {
      spots.forEach(([x, z], index) => {
        const prop = placed.find(({ position }) => position.x === x && position.z === z);
        assert.ok(prop, `${roomId} is missing its ${op} at (${x}, ${z})`);
        if (rotations) assert.equal(prop.rotation.y, rotations[index]);
      });
    }
  }
});

test('nothing stands in front of a gate', () => {
  // These lie flat, hang on a wall, or line the side walls.
  const harmless = new Set(['brokenFloor', 'water', 'light', 'torch', 'bookcases']);
  const { rooms, corridors } = WORLD_DATA.map;
  for (const corridor of corridors) {
    const ends = corridor.connects.map((id) => rooms.find((room) => room.id === id));
    const alongZ = gateTravelsAlongZ(...ends);
    for (const [room, adjoining] of [ends, [...ends].reverse()]) {
      const wall = gateWallPosition(corridor, room, adjoining, alongZ);
      for (const { op, asset, x, z, spots = [[x, z]] } of ROOM_DECORATIONS[room.id]) {
        if (harmless.has(op)) continue;
        for (const [propX, propZ] of spots) {
          const [aside, ahead] = alongZ ? [propX - wall.x, propZ - wall.z] : [propZ - wall.z, propX - wall.x];
          assert.ok(
            Math.abs(aside) >= gateOpeningWidth(corridor, alongZ) / 2 || Math.abs(ahead) >= 2.5,
            `${asset ?? op} at (${propX}, ${propZ}) hides ${corridor.id} in ${room.id}`,
          );
        }
      }
    }
  }
});

test('furniture leaves every chest and guardian reachable from the entrance', () => {
  const walkable = createWalkable();
  const reach = (x, z) => {
    const end = findPath(walkable, DUNGEON_ENTRANCE, { x, z }).at(-1);
    return Math.hypot(end.x - x, end.z - z);
  };
  for (const { id, position: [x, z] } of WORLD_DATA.chests) {
    assert.ok(reach(x, z) <= INTERACT_RADII.chest, `${id} cannot be reached on foot`);
  }
  const spawns = WORLD_DATA.enemySpawns.map(({ id, position: [x, z] }) => ({ id, x, z }));
  for (const { id, x, z } of [...spawns, ...WARDEN_THRALL_SPAWNS]) {
    assert.ok(walkable(x, z), `${id} spawns inside furniture`);
    assert.ok(reach(x, z) <= WORLD_DATA.heroes.roster.knight.abilities.attack.range, `${id} cannot be reached on foot`);
  }
});
