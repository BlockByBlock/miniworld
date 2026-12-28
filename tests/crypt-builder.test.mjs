import { strict as assert } from 'node:assert';
import test from 'node:test';
import { ROOM_DECORATIONS } from '../src/game/room-decorations.js';
import {
  DUNGEON_ENTRANCE, INTERACT_RADII, WARDEN_THRALL_SPAWNS, gateOpeningWidth, gateTravelsAlongZ, gateWallPosition, zoneContains,
} from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';
import { createWalker, stepActorWithinMap } from '../src/movement-contracts.js';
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

test('a hero who walks on their own gets around the furniture to anyone in the room', () => {
  const walkable = createWalkable();
  const { rooms } = WORLD_DATA.map;
  const spawns = WORLD_DATA.enemySpawns.map(({ id, roomId, position: [x, z] }) => ({ id, roomId, x, z }));
  let trips = 0;
  for (const room of rooms) {
    const corners = [[room.minX, room.minZ], [room.maxX, room.minZ], [room.minX, room.maxZ], [room.maxX, room.maxZ]]
      .map(([x, z]) => ({ x: x + Math.sign((room.minX + room.maxX) / 2 - x) * 2.4, z: z + Math.sign((room.minZ + room.maxZ) / 2 - z) * 2.4 }))
      .filter(({ x, z }) => walkable(x, z));
    const places = spawns.filter(({ roomId }) => roomId === room.id);
    for (const start of [...corners, ...places]) {
      for (const goal of places) {
        const point = { x: start.x, z: start.z };
        const walker = createWalker(walkable);
        const straight = Math.hypot(goal.x - point.x, goal.z - point.z);
        let walked = 0;
        while (Math.hypot(goal.x - point.x, goal.z - point.z) > 1.5) {
          const next = walker.next(point, goal);
          const left = Math.hypot(next.x - point.x, next.z - point.z);
          const step = Math.min(left, 0.21);
          stepActorWithinMap(point, ((next.x - point.x) / left) * step, ((next.z - point.z) / left) * step, WORLD_DATA.world, walkable, 0.65);
          walked += 0.21;
          assert.ok(walked < straight * 1.8 + 6, `stuck in ${room.id} on the way from (${start.x}, ${start.z}) to ${goal.id}`);
        }
        trips += 1;
      }
    }
  }
  assert.ok(trips > 150, `only ${trips} trips`);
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

test('a hero pressed against a chest still finds the way', () => {
  // Beside the Drowned Gallery cache, where the closest cells all count as blocked.
  const path = findPath(createWalkable(0.8), { x: 46.02, z: 8.95 }, { x: 47, z: 3.3 });
  const { x, z } = path.at(-1);
  assert.ok(Math.hypot(x - 47, z - 3.3) < 0.5, `the way ends at (${x}, ${z})`);
});
