import * as THREE from 'three';
import { STAMP } from './baked-shade.js';
import { createBarricade } from './barricade.js';
import { cameraCeiling, distanceTo } from './crypt-scenery.js';
import { createMeadow, createRandom } from './meadow.js';
import { footprint } from '../movement-contracts.js';
import { FACING, TILE } from '../effects/spell-fx.js';
import { createStandingDead } from '../bodies/standing-dead.js';
import { mergeInSteps } from './static-merge.js';

// Ravenrest on the night the dead come for the crown. It is the village of the
// first hours, but larger, because every yard and street has to hold a fight. Its
// parts follow the same rules as rooms and corridors: broken fences stand where
// walls would, and barricades bar the ways between them.

const PALETTE = {
  grass: [[0.115, 0.155, 0.045], [0.24, 0.22, 0.06], [0.3, 0.16, 0.045]],
  leaves: [[0.5, 0.12, 0.03], [0.56, 0.28, 0.05]],
  earth: [[0.23, 0.14, 0.08], [0.37, 0.24, 0.14]],
  stone: [[0.22, 0.2, 0.19], [0.4, 0.36, 0.33]],
};
const BLOSSOMS = [0xf2ead8, 0xf0b93c, 0xd4573a, 0xa86bd0];
const CHARRED = [0x7a5c40, 0x5c4430, 0x8a6a48, 0x463628, 0x6a4a34];

// x, z, how wide, and whether it is paved.
const STREETS = [
  { from: [0, -334], to: [0, -414], width: 5, isPaved: true },
  { from: [6, -367], to: [27, -367], width: 3.6 },
  { from: [-26, -395], to: [26, -395], width: 4, isPaved: true },
];
const PLACES = [
  { x: 0, z: -427.6, width: 34, depth: 27, vein: 1 },
  { x: 0, z: -395.6, width: 17, depth: 15, vein: 0.9 },
  { x: -31, z: -396, width: 22, depth: 18, vein: 0.52 },
  { x: 30, z: -396, width: 21, depth: 18, vein: 0.52 },
  { x: 30, z: -367, width: 20, depth: 18, vein: 0.5 },
  { x: 0, z: -367, width: 17, depth: 17, vein: 0.52 },
];
// Beyond the fences, where the camera sees past them.
const BUILDINGS = [
  ['townTavern', 0, -452, 5, 0], ['townHomeA', -11.6, -452.4, 4.4, 0.1], ['townHomeB', 12, -452.8, 4.4, -0.1],
  ['townHomeA', -28.6, -432, 4.4, 1.5], ['townHomeB', -28, -420, 4.4, 1.6],
  ['townChurch', 31, -417, 9, -0.2], ['townHomeA', -33, -413.6, 4.4, 0.1], ['townHomeB', -42.4, -412.6, 4.4, 0.2], ['townHomeB', -50, -396, 4.4, 1.4],
  ['townWindmill', -30, -363, 9.5, 0.9], ['townHomeA', -19.4, -349, 4.4, 1.5], ['townHomeA', 41, -413, 4.4, -0.2],
];
// Roofs that burn: x, height, z, how big.
const FIRES = [
  [-10.4, 3.5, -361.8, 1.5], [10.8, 3.5, -404.8, 1.5], [-14.4, 3.5, -438.8, 1.4], [-33, 3.6, -413.6, 1.7], [-30, 6, -363, 2], [12, 3.6, -452.8, 1.7], [41, 3.6, -413, 1.6],
];
// The Warden's grave, where the crown belongs.
const GRAVE = { x: 0, z: -434.4, width: 3.6 };
// Everyone who has got up: x, z, and which way they lay.
const GRAVES = [
  [-3.8, -370.6, 0.3], [6.4, -366, 1.2], [4.2, -374.6, 1.5],
  [27, -367.6, 0.9], [36, -363.4, 2.2],
  [-6, -391.4, 0.5], [6, -398.6, 1.4], [7, -390, 2.3],
  [-25, -392.4, 0.2], [-36.4, -391, 1.1], [-28.6, -398.6, 1.8],
  [25.4, -392, 0.4], [34.4, -390.6, 1.6], [35.4, -397.6, 2.4],
  [-6.6, -418.4, 0.6], [7.6, -419.6, 2.2], [12.8, -428.6, 1.3], [-13.6, -430.4, 1.8],
];
// The dead who stand around the square.
const CROWD = [
  [-8.8, -443.9], [-7.4, -445.6], [-5.8, -443.8], [-4, -445.4], [-2.4, -443.9], [-0.6, -445.6], [1.2, -444], [3, -445.4], [4.8, -443.8], [6.6, -445.6], [8.4, -444],
  [-19.8, -415.6], [-21.4, -417.4], [-19.7, -419.4], [-21.2, -421.4], [-19.8, -423.4], [-21.6, -425.4], [-19.9, -427.6], [-21.3, -429.6], [-19.7, -431.8], [-21.5, -433.8], [-20, -436], [-21.2, -438.4],
  [21.6, -418], [23, -420.4], [21.5, -422.8], [23.2, -425.2], [21.7, -427.6], [23, -430], [21.5, -432.4], [23.2, -434.8], [21.8, -437.2],
];
const CROWN_FROM = 2.7;
const CROWN_TO = 0.3;

const MARGIN = 15;
const SQUARE = 21;

const wobble = (x, z) => Math.sin(x * 0.31 + Math.sin(z * 0.23) * 1.7) * 0.7 + Math.sin(z * 0.37 + Math.sin(x * 0.19) * 2.1) * 0.6;

function createCrown() {
  const points = 8;
  const outline = new THREE.CylinderGeometry(0.46, 0.4, 0.3, points * 2, 1, true);
  const pieces = new THREE.Group();
  const band = new THREE.Mesh(outline, new THREE.MeshStandardMaterial({ color: 0xffc24a, side: THREE.DoubleSide }));
  pieces.add(band);
  for (let point = 0; point < points; point += 1) {
    const angle = (point / points) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 4), new THREE.MeshStandardMaterial({ color: point % 2 ? 0xffc24a : 0xffdc80 }));
    spike.position.set(Math.sin(angle) * 0.44, 0.3, Math.cos(angle) * 0.44);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), new THREE.MeshStandardMaterial({ color: 0xe03a5a }));
    gem.position.set(Math.sin(angle) * 0.45, 0.02, Math.cos(angle) * 0.45);
    pieces.add(spike, gem);
  }
  return pieces;
}

// Every `yield` is a place to pause, because this is built while the hero is still
// on the shore's road home.
export function* createOverrun({
  scene, rooms, corridors, region, zoneRenderGroups, colliders, createStatic, shade, finish, noise,
}) {
  const zones = [...rooms, ...corridors];
  const random = createRandom(7207);
  const group = new THREE.Group();
  group.name = 'overrun';
  scene.add(group);
  const nearest = (x, z) => zones.reduce((least, zone) => Math.min(least, distanceTo(zone, x, z)), Infinity);
  const area = { minX: region.minX - MARGIN, maxX: region.maxX + MARGIN, minZ: region.minZ - MARGIN, maxZ: region.maxZ + MARGIN };

  // --- streets, firelight, and what grass is left
  for (const { from: [fromX, fromZ], to: [toX, toZ], width, isPaved } of STREETS) {
    const steps = Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / 0.8);
    for (let step = 0; step <= steps; step += 1) {
      const at = { x: fromX + ((toX - fromX) * step) / steps, z: fromZ + ((toZ - fromZ) * step) / steps };
      shade.stamp({ ...at, width: width * 1.6, shape: STAMP.patch, vein: 0.5 });
      if (isPaved) shade.stamp({ ...at, width, shape: STAMP.patch, vein: 0.88 });
    }
  }
  for (const place of PLACES) shade.stamp({ ...place, shape: STAMP.patch });
  for (const [x, , z, size] of FIRES) shade.stamp({ x, z: z + 1.5, width: size * 9, shape: STAMP.glow, pool: 0.95 });
  shade.stamp({ x: 34.6, z: -404, width: 14, shape: STAMP.glow, pool: 1 });
  for (const [x, z] of CROWD) shade.stamp({ x, z, width: 1.5, shape: STAMP.glow, shadow: 0.6 });

  const light = { sky: new THREE.Color(), sun: new THREE.Color(), lamp: new THREE.Color(0xff8030).multiplyScalar(1.35) };
  const inBuilding = (x, z) => BUILDINGS.some(([, atX, atZ, height]) => Math.hypot(x - atX, z - atZ) < height * 0.62);
  const meadow = yield* createMeadow({
    shade, noise, area, light, palette: PALETTE,
    field: {
      west: region.minX - 4, east: region.maxX + 4, north: region.minZ - 6, south: region.maxZ + 4, square: 20, tufts: 700, seed: 173, blossoms: BLOSSOMS,
      grow(x, z) {
        const distance = nearest(x, z);
        if (distance === 0) return wobble(x * 2.3, z * 2.3) > 0.35 ? 0.7 : 0;
        return inBuilding(x, z) ? 0 : 0.8 + Math.min(distance, 3) * 0.16;
      },
    },
  });
  group.add(meadow.ground, meadow.grass);
  yield;

  // --- the rest of the village
  const props = new THREE.Group();
  group.add(props);
  for (const [assetKey, x, z, height, rotationY] of BUILDINGS) {
    createStatic(assetKey, { x, y: -0.05, z, height, rotationY, parent: props });
    yield;
  }

  // Whoever cannot walk on sees why: every yard and street has a fence, or what
  // the dead have left of it.
  const inside = (x, z) => zones.some((zone) => distanceTo(zone, x, z) === 0);
  const FENCE = 2.3;
  function addFence(x, z, isLengthwise, parent) {
    const pick = random();
    const turn = (isLengthwise ? 0 : Math.PI / 2) + (random() - 0.5) * 0.24;
    if (pick < 0.7) {
      const fence = createStatic('townFence', { x, y: -0.06, z, width: FENCE, rotationY: turn, parent });
      if (pick < 0.16) {
        // Kicked over, on whichever side it fell.
        fence.rotation.order = 'YXZ';
        fence.rotation.x = random() < 0.5 ? 1.2 : -1.2;
        fence.position.y = 0.08;
      }
    } else if (pick < 0.8) createStatic('haybale', { x, y: -0.06, z, width: 1.7, rotationY: random() * 6, parent });
    else if (pick < 0.87) createStatic('boneA', { x, y: 0, z, width: 0.9, rotationY: random() * 6, parent });
    else if (pick < 0.94) createStatic('pumpkin', { x, y: 0, z, width: 0.7, rotationY: random() * 6, parent });
  }
  for (const zone of zones) {
    const { minX, maxX, minZ, maxZ } = zone;
    const sides = [[minX, minZ, maxX, minZ, 0, -1], [maxX, minZ, maxX, maxZ, 1, 0], [maxX, maxZ, minX, maxZ, 0, 1], [minX, maxZ, minX, minZ, -1, 0]];
    for (const [fromX, fromZ, toX, toZ, outX, outZ] of sides) {
      const length = Math.hypot(toX - fromX, toZ - fromZ);
      const pieces = Math.round(length / FENCE);
      for (let piece = 0; piece < pieces; piece += 1) {
        const share = (piece + 0.5) / pieces;
        const out = 0.45 + random() * 0.25;
        const x = fromX + (toX - fromX) * share + outX * out;
        const z = fromZ + (toZ - fromZ) * share + outZ * out;
        if (!inside(x, z)) addFence(x, z, outX === 0, props);
      }
      yield;
    }
  }

  // Trees where there is room for them.
  const taken = BUILDINGS.map(([, x, z, height]) => ({ x, z, gap: height * 0.62 }));
  taken.push(...CROWD.map(([x, z]) => ({ x, z, gap: 1.4 })));
  const isFree = (x, z, gap) => taken.every((spot) => Math.hypot(spot.x - x, spot.z - z) > gap + spot.gap);
  const trees = ['pineOrange', 'pineYellow', 'deadTree'];
  for (let tries = 0; tries < 2600; tries += 1) {
    if (tries % 200 === 0) yield;
    const x = area.minX + 2 + random() * (area.maxX - area.minX - 4);
    const z = area.minZ + 2 + random() * (area.maxZ - area.minZ - 4);
    const distance = nearest(x, z);
    if (distance < 1.8 || distance > MARGIN) continue;
    const height = 4.4 + random() * 3;
    if (cameraCeiling(zones, x, z) < height * 0.94 || !isFree(x, z, 1.5)) continue;
    taken.push({ x, z, gap: 1.2 });
    createStatic(trees[Math.floor(random() * trees.length)], { x, y: -0.15, z, height, rotationY: random() * 6, parent: props });
  }
  // Most of the model is a pit, which the ground would hide, so what shows is its
  // rim, with the dark inside.
  const dark = new THREE.MeshStandardMaterial({ color: 0x07050a });
  function digGrave(x, z, width, rotationY, parent) {
    const grave = createStatic('openGrave', { x, y: 0.1 - width * 0.3825, z, width, rotationY, parent });
    const inside = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.86, width * 0.86).rotateX(-Math.PI / 2), dark);
    inside.position.y = width * 0.3825 - 0.04;
    grave.add(inside);
    return grave;
  }
  for (const [x, z, turn] of GRAVES) digGrave(x, z, 2.7, turn, props);
  yield* mergeInSteps(props, finish.like, { cell: SQUARE });

  // The hero has to find this one, so it stays a thing of its own.
  const grave = digGrave(GRAVE.x, GRAVE.z, GRAVE.width, 0, group);
  yield* mergeInSteps(grave, finish.like);

  // --- the crowd, and the crown that lays it to rest
  const dead = yield* createStandingDead({ spots: CROWD, center: GRAVE, finish });
  const crown = createCrown();
  yield* mergeInSteps(crown, finish.like);
  crown.position.set(GRAVE.x, CROWN_FROM, GRAVE.z);
  crown.visible = false;
  crown.traverse((part) => { part.userData.castsNoShade = true; });
  group.add(dead.mesh, crown);
  yield;

  // --- the ways between, and the barricades on them
  const createBarricadeGate = yield* createBarricade({ height: 2.2, tones: CHARRED, colliders, finish });

  // Stands in for the walls beside a path.
  function addBank({ x, z, rotationY = 0, colliderWidth, colliderDepth, parent }) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    parent.add(root);
    const { minX, maxX, minZ, maxZ } = footprint({ x, z, rotationY, colliderWidth, colliderDepth });
    colliders.push({ root, minX, maxX, minZ, maxZ });
    const [width, depth] = [maxX - minX, maxZ - minZ];
    const isLengthwise = width > depth;
    const length = Math.max(width, depth);
    if (length < 1.2) return root;
    // The path itself has its fence already.
    if (rooms.every((room) => distanceTo(room, x, z) > 0.8)) return root;
    const pieces = Math.max(1, Math.round(length / FENCE));
    for (let piece = 0; piece < pieces; piece += 1) {
      const along = ((piece + 0.5) / pieces - 0.5) * length;
      addFence(x + (isLengthwise ? along : 0), z + (isLengthwise ? 0 : along), isLengthwise, parent);
    }
    return root;
  }

  const eyes = new THREE.Vector3();
  let fireTimer = 0;
  let smokeTimer = 0;
  let ashTimer = 0;
  let eyeTimer = 0;
  let crownTime = 0;
  let glowTimer = 0;

  return {
    group,
    grave,
    surface: finish.like,
    addHedge: addBank,
    createBrambleGate: createBarricadeGate,
    // Joins what stands beside the paths, once every gate is in place.
    * finishTrails() {
      for (const { id } of corridors) yield* mergeInSteps(zoneRenderGroups.get(id), finish.like);
    },
    lighten() {
      meadow.grass.visible = false;
    },
    setVisible(visible) {
      group.visible = visible;
    },
    // Both halves of the crown go down into the grave, and everyone lies down.
    layToRest() {
      crown.visible = true;
      dead.layToRest();
    },
    update(delta, elapsed, lights, { sprite }, hero, isCalm) {
      meadow.flatten(lights.hush);
      light.sky.copy(lights.fill.color).multiplyScalar(lights.fill.intensity * 0.86);
      light.sun.copy(lights.moon.color).multiplyScalar(lights.moon.intensity * 0.42);
      const isAtSquare = hero.z < -404;
      if (isAtSquare) dead.update(delta, isCalm ? 0 : elapsed);
      if (dead.isResting && crownTime < 1) {
        crownTime = Math.min(1, crownTime + delta / 2.4);
        const down = crownTime * crownTime * (3 - 2 * crownTime);
        crown.position.y = CROWN_FROM + (CROWN_TO - CROWN_FROM) * down;
        crown.rotation.y = elapsed * 1.4 * (1 - down);
        glowTimer -= delta;
        if (glowTimer <= 0) {
          glowTimer = 0.12;
          sprite({ tile: TILE.glow, x: crown.position.x, y: crown.position.y, z: crown.position.z, life: 0.5, size: 2.6, end: 3.4, color: 0xffd070, alpha: 0.5 });
        }
      }
      if (isCalm) return;
      meadow.sway(elapsed);

      eyeTimer -= delta;
      if (eyeTimer <= 0 && isAtSquare && !dead.isResting) {
        eyeTimer = 0.4;
        for (let index = 0; index < CROWD.length; index += 1) {
          dead.eyesOf(index, eyes);
          sprite({ tile: TILE.glow, x: eyes.x, y: eyes.y, z: eyes.z, life: 0.9, size: 0.62, end: 0.56, color: 0xd860ff, alpha: 0.9 });
        }
      }
      fireTimer -= delta;
      if (fireTimer <= 0) {
        fireTimer = 0.1;
        for (const [x, y, z, size] of FIRES) {
          if (Math.hypot(hero.x - x, hero.z - z) > 30) continue;
          // On the side of the roof that the camera sees.
          const [atX, atZ] = [x + 0.5 + (Math.random() - 0.5) * size * 1.9, z + 0.6 + (Math.random() - 0.5) * size * 1.3];
          sprite({ tile: TILE.flame, x: atX, y, z: atZ, vy: 1.9 + Math.random(), life: 0.95, size: size * 1.35, end: size * 0.4, turn: (Math.random() - 0.5) * 0.8, color: 0xffb04a, fade: 0xd83a08 });
          sprite({ tile: TILE.glow, x: atX, y, z: atZ, vy: 0.8, life: 0.7, size: size * 2.4, end: size * 1.6, color: 0xff7a28, alpha: 0.2 });
          if (Math.random() < 0.6) {
            sprite({
              tile: TILE.glow, x: atX, y: y + 0.6, z: atZ, vx: 0.6 + Math.random() * 0.8, vy: 1.8 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.8,
              life: 2.4, size: 0.14, end: 0.05, color: 0xffb850,
            });
          }
        }
      }
      smokeTimer -= delta;
      if (smokeTimer <= 0) {
        smokeTimer = 0.4;
        for (const [x, y, z, size] of FIRES) {
          if (Math.hypot(hero.x - x, hero.z - z) > 30) continue;
          sprite({
            tile: TILE.smoke, x, y: y + 1.4, z, vx: 0.8 + Math.random() * 0.3, vy: 1.3, vz: 0.2, life: 4, size, end: size * 2.6,
            turn: Math.random() * 6, spin: 0.25, color: 0x3a3238, fade: 0x241f28, alpha: 0.34, additive: 0,
          });
        }
        sprite({ tile: TILE.glow, facing: FACING.floor, x: GRAVE.x, y: 0.14, z: GRAVE.z, life: 1, size: 6, end: 6.6, color: dead.isResting ? 0xffc860 : 0xc040c8, alpha: 0.14 });
      }
      // Ash comes down everywhere.
      ashTimer -= delta;
      if (ashTimer > 0) return;
      ashTimer = 0.14;
      sprite({
        tile: TILE.glow, x: hero.x - 4 + (Math.random() - 0.5) * 26, y: 4 + Math.random() * 3, z: hero.z - 4 + (Math.random() - 0.5) * 24,
        vx: 0.7 + Math.random() * 0.5, vy: -0.7 - Math.random() * 0.3, vz: 0.2, life: 6, size: 0.12, end: 0.1, color: Math.random() < 0.3 ? 0xff9040 : 0x8a8490, alpha: 0.8,
      });
    },
  };
}
