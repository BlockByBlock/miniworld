import { strict as assert } from 'node:assert';
import test from 'node:test';
import { ROOM_DECORATIONS } from '../src/game/room-decorations.js';
import {
  INTERACT_RADII, JOURNEYS, gateOpeningWidth, gateTravelsAlongZ, gateWallPosition, zoneContains,
} from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';
import { createWalker, stepActorWithinMap } from '../src/movement-contracts.js';
import { buildRooms, createWalkable, findPath, walkEverywhere } from './support/dungeon-map.mjs';

// Every enemy of every group a room can draw, once per spot.
const spawns = WORLD_DATA.map.rooms.flatMap((room) => {
  const spots = new Map();
  const center = { x: (room.minX + room.maxX) / 2, z: (room.minZ + room.maxZ) / 2 };
  for (const { name, foes } of WORLD_DATA.encounters[room.id] ?? []) {
    for (const [profileKey, x, z] of foes) {
      spots.set(`${x},${z}`, { id: `${profileKey} of "${name}" in ${room.id}`, roomId: room.id, x: center.x + x, z: center.z + z });
    }
  }
  return [...spots.values()];
});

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
  const harmless = new Set(['brokenFloor', 'water', 'light', 'torch']);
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
  let trips = 0;
  let detours = 0;
  for (const room of rooms) {
    const corners = [[room.minX, room.minZ], [room.maxX, room.minZ], [room.minX, room.maxZ], [room.maxX, room.maxZ]]
      .map(([x, z]) => ({ x: x + Math.sign((room.minX + room.maxX) / 2 - x) * 2.4, z: z + Math.sign((room.minZ + room.maxZ) / 2 - z) * 2.4 }))
      .filter(({ x, z }) => walkable(x, z));
    const places = spawns.filter(({ roomId }) => roomId === room.id);
    // From every corner to everyone, and from each of them to the next few.
    const trails = places.flatMap((goal, index) => [
      ...corners, ...[1, 4, 7].map((step) => places[(index + step) % places.length]),
    ].map((start) => [start, goal]));
    for (const [start, goal] of trails) {
      const point = { x: start.x, z: start.z };
      const walker = createWalker(walkable);
      trips += 1;
      // Nothing is in the way.
      if (walker.next(point, goal) === goal) continue;
      detours += 1;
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
    }
  }
  assert.ok(trips > 900 && detours > 200, `only ${trips} trips, and ${detours} around something`);
});

test('furniture leaves every chest, guardian, and landmark reachable', () => {
  const walkable = createWalkable();
  // Nobody walks from one of these places to the next, so each has its own way in.
  const forestStart = WORLD_DATA.passages.find(({ to }) => to.roomId === 'forestEdge').to.position;
  const [crypt, forest, shore, ravenrest] = [
    JOURNEYS.crypt.entrance, { x: forestStart[0], z: forestStart[1] }, JOURNEYS.shore.entrance, JOURNEYS.ravenrest.entrance,
  ].map((start) => walkEverywhere(walkable, start));
  const reach = (x, z) => (z < -330 ? ravenrest : z < -200 ? shore : z < -100 ? forest : crypt)(x, z);
  for (const { id, position: [x, z] } of WORLD_DATA.chests) {
    assert.ok(reach(x, z) <= INTERACT_RADII.chest, `${id} cannot be reached on foot`);
  }
  for (const { id, position: [x, z], to } of WORLD_DATA.passages) {
    assert.ok(reach(x, z) <= INTERACT_RADII.passage, `${id} cannot be reached on foot`);
    assert.ok(walkable(...to.position), `${id} leads into furniture`);
  }
  const [bellX, bellZ] = WORLD_DATA.bell.position;
  assert.ok(reach(bellX, bellZ) <= INTERACT_RADII.bell, 'the bell cannot be reached on foot');
  for (const [name, { exit }] of Object.entries(JOURNEYS)) assert.ok(reach(exit.x, exit.z) < 0.5, `the road home from the ${name} is blocked`);
  for (const { id, x, z } of spawns) {
    assert.ok(walkable(x, z), `${id} spawns inside furniture`);
    assert.ok(reach(x, z) <= WORLD_DATA.heroes.roster.knight.abilities.attack.range, `${id} cannot be reached on foot`);
  }
});

test('a hero pressed against furniture still finds the way', () => {
  // Beside a pillar of the Cinder Court, where the closest cells all count as blocked.
  const path = findPath(createWalkable(0.8), { x: -29.1, z: -4.6 }, { x: -26, z: -14 });
  const { x, z } = path.at(-1);
  assert.ok(Math.hypot(x + 26, z + 14) < 0.5, `the way ends at (${x}, ${z})`);
  // One step from a column, the way must not begin inside it.
  const walkable = createWalkable();
  const [first] = findPath(walkable, { x: -42.47, z: 6.11 }, { x: -53, z: 6 });
  assert.equal(walkable(first.x, first.z), true);
});

test('no trap opens under furniture, a chest, or a doorway', () => {
  const walkable = createWalkable();
  const { rooms } = WORLD_DATA.map;
  let traps = 0;
  for (const room of rooms) {
    for (const { x, z } of room.traps ?? []) {
      assert.ok(walkable(x, z), `a trap in ${room.id} at (${x}, ${z}) lies under something`);
      traps += 1;
    }
  }
  assert.ok(traps >= 10);
});
