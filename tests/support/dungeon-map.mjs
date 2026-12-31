import * as THREE from 'three';
import { createWorldBuilder } from '../../src/scenery/crypt-builder.js';
import { createLandmarks } from '../../src/scenery/landmarks.js';
import { gateOpeningWidth, gateTravelsAlongZ, zoneContains } from '../../src/game/world-rules.js';
import { assets } from '../../src/models.js';
import {
  DUNGEON_ACTOR_PADDING, createNavigationContext, findWalkPath, isWalkablePoint,
} from '../../src/movement-contracts.js';
import { WORLD_DATA } from '../../src/world-data.js';

const { rooms, corridors } = WORLD_DATA.map;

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
  createLandmarks({
    world: WORLD_DATA,
    createStatic: builder.createStatic,
    applyFinish: (root) => root,
    zoneRenderGroups,
    colliders: staticColliders,
    finishFor: () => ({ plain: () => new THREE.MeshBasicMaterial() }),
  });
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
  const isFree = (x, z) => isWalkablePoint({ x, z, padding, navigation })
    && (rooms.some((room) => zoneContains(room, x, z, padding)) || lanes.some((lane) => zoneContains(lane, x, z)));
  // findWalkPath asks about the same grid cells again and again, so their
  // answers are kept. Writing a key out as text cost more than the answer.
  const known = new Map();
  return (x, z) => {
    const column = x * 4;
    const row = z * 4;
    if (!Number.isInteger(column) || !Number.isInteger(row)) return isFree(x, z);
    const key = (column + 0x8000) * 0x10000 + row + 0x8000;
    let answer = known.get(key);
    if (answer === undefined) {
      answer = isFree(x, z);
      known.set(key, answer);
    }
    return answer;
  };
}

export const findPath = findWalkPath;

// Every spot someone can walk to from `start`. Answers how close to a place that gets them.
export function walkEverywhere(walkable, start, cellSize = 0.25) {
  const first = findWalkPath(walkable, start, start, { cellSize })[0];
  const reached = [first];
  const known = new Set([`${first.x},${first.z}`]);
  // Grows while it is being walked through.
  for (const { x, z } of reached) {
    for (const next of [{ x: x + cellSize, z }, { x: x - cellSize, z }, { x, z: z + cellSize }, { x, z: z - cellSize }]) {
      const key = `${next.x},${next.z}`;
      if (known.has(key) || !walkable(next.x, next.z)) continue;
      known.add(key);
      reached.push(next);
    }
  }
  return (x, z) => reached.reduce((least, spot) => Math.min(least, Math.hypot(spot.x - x, spot.z - z)), Infinity);
}
