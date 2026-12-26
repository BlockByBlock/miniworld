import * as THREE from 'three';
import { createWorldBuilder } from '../../src/crypt-builder.js';
import { gateOpeningWidth, gateTravelsAlongZ, zoneContains } from '../../src/game/world-rules.js';
import { assets } from '../../src/models.js';
import { DUNGEON_ACTOR_PADDING, createNavigationContext, isWalkablePoint } from '../../src/movement-contracts.js';
import { WORLD_DATA } from '../../src/world-data.js';

const { rooms, corridors } = WORLD_DATA.map;
const CELL = 0.25;

// Builds the shipped rooms with unit cubes standing in for the glTF models.
// Collider sizes come from the placement data, so they match the real game.
export function buildRooms() {
  for (const key of Object.keys(WORLD_DATA.assets)) {
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    assets.set(key, { scene });
  }
  const staticColliders = [];
  const zoneRenderGroups = new Map();
  const builder = createWorldBuilder({
    scene: new THREE.Scene(), staticColliders, zoneRenderGroups, recordZoneLight() {},
  });
  for (const room of rooms) {
    builder.buildZoneRenderGroup(room, () => {
      builder.buildRoomWalls(room);
      builder.decorateRoom(room);
    });
  }
  for (const { position: [x, z] } of WORLD_DATA.chests) {
    builder.createStatic('chest', { x, z, width: 1.35, height: 1.05, colliderWidth: 1.25, colliderDepth: 0.9 });
  }
  return { staticColliders, zoneRenderGroups };
}

// Walkability with every gate open: the client's collision rule for rooms,
// and the gap between the side walls for corridors.
export function createWalkable(padding = DUNGEON_ACTOR_PADDING) {
  const navigation = createNavigationContext({
    getMode: () => 'dungeon',
    worldBounds: WORLD_DATA.world,
    mapZones: [...rooms, ...corridors],
    corridorZoneIds: new Set(corridors),
    staticColliders: buildRooms().staticColliders,
  });
  const lanes = corridors.map((corridor) => {
    const [first, second] = corridor.connects.map((id) => rooms.find((room) => room.id === id));
    const alongZ = gateTravelsAlongZ(first, second);
    const reach = gateOpeningWidth(corridor, alongZ) / 2 - padding;
    const x = (corridor.minX + corridor.maxX) / 2;
    const z = (corridor.minZ + corridor.maxZ) / 2;
    return alongZ
      ? { minX: x - reach, maxX: x + reach, minZ: corridor.minZ - 1, maxZ: corridor.maxZ + 1 }
      : { minX: corridor.minX - 1, maxX: corridor.maxX + 1, minZ: z - reach, maxZ: z + reach };
  });
  const known = new Map();
  return (x, z) => {
    const key = `${x},${z}`;
    if (!known.has(key)) {
      known.set(key, isWalkablePoint({ x, z, padding, navigation })
        && (rooms.some((room) => zoneContains(room, x, z, padding)) || lanes.some((lane) => zoneContains(lane, x, z))));
    }
    return known.get(key);
  };
}

// Breadth-first walk over a grid. Returns the path to the target, or to the
// closest point on foot when the target sits inside furniture such as a chest.
export function findPath(walkable, from, to) {
  const cell = ({ x, z }) => ({ x: Math.round(x / CELL) * CELL, z: Math.round(z / CELL) * CELL });
  const key = ({ x, z }) => `${x},${z}`;
  const distance = ({ x, z }) => Math.hypot(x - to.x, z - to.z);
  const start = cell(from);
  const cameFrom = new Map([[key(start), null]]);
  const queue = [start];
  let closest = start;
  for (const point of queue) {
    if (distance(point) < distance(closest)) closest = point;
    if (distance(point) <= CELL) break;
    for (const [dx, dz] of [[CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]]) {
      const next = { x: point.x + dx, z: point.z + dz };
      if (cameFrom.has(key(next)) || !walkable(next.x, next.z)) continue;
      cameFrom.set(key(next), point);
      queue.push(next);
    }
  }
  const path = [];
  for (let point = closest; point; point = cameFrom.get(key(point))) path.unshift(point);
  return path;
}
