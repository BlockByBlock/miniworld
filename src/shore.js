import * as THREE from 'three';
import { STAMP } from './baked-shade.js';
import { cameraCeiling, distanceTo } from './crypt-scenery.js';
import { createBell } from './landmarks.js';
import { createMeadow, createRandom } from './meadow.js';
import { assets } from './models.js';
import { FACING, TILE } from './spell-fx.js';
import { footprint } from './movement-contracts.js';
import { mergeInSteps } from './static-merge.js';

// Saltgrave Shore, the way around the bay to the wreck. Its coves and the paths
// between them follow the same rules as rooms and corridors. Rocks and dune grass
// stand where walls would, and heaps of driftwood bar the paths. A pier leads from
// the harbor, where a ship lies moored, across open water.

const PALETTE = {
  // Sand where other places have grass, and pale marram growing out of it.
  grass: [[0.27, 0.19, 0.115], [0.4, 0.3, 0.185], [0.2, 0.17, 0.115]],
  // Shells and pebbles instead of fallen leaves.
  leaves: [[0.52, 0.46, 0.4], [0.24, 0.18, 0.15]],
  earth: [[0.11, 0.085, 0.062], [0.19, 0.145, 0.1]],
  stone: [[0.17, 0.145, 0.12], [0.31, 0.27, 0.22]],
};
const SHELLS = [0xffe4c4, 0xffc4b0, 0xd8f0ff, 0xf4e8a0];

const SEA_LEVEL = -0.3;
// The pier crosses this water, and the ship lies in it.
const PIER = 'coast-graveyard';
const BASIN = { minX: 47, maxX: 70, minZ: -281, maxZ: -264.7 };
const SHIP = { x: 58.4, z: -273, turn: 1.75, height: 12.5 };
const WRECK = { x: -27, z: -318.5, turn: 1.3, height: 14 };
const BELL = { x: -28, z: -307.6, height: 3.4 };
const CAMPFIRE = { x: -4, z: -253 };
// Lights of the drowned: x, z, how wide.
const GHOST_LIGHTS = [
  [60, -301, 6], [74.6, -289.6, 5], [35, -295, 7], [6, -304, 5], [12, -286.6, 5], [-28, -305.4, 8], [-42, -300, 5], [-15.4, -300, 5],
];

const MARGIN = 15;
const SQUARE = 21;
const CELL = 2;
// How far the outermost row of the sea is pulled out, past where anyone sees.
const HORIZON = 90;
const DRIFTWOOD_WIDTH = 4;

const wobble = (x, z) => Math.sin(x * 0.31 + Math.sin(z * 0.23) * 1.7) * 0.7 + Math.sin(z * 0.37 + Math.sin(x * 0.19) * 2.1) * 0.6;

// How deep the water is at a spot, in meters out from the waterline. Below zero
// is dry sand.
function createCoast(zones) {
  const land = zones.filter(({ id }) => id !== PIER);
  return (x, z) => {
    const nearest = land.reduce((least, zone) => Math.min(least, distanceTo(zone, x, z)), Infinity);
    const out = nearest - 3.1 - wobble(x, z);
    const { minX, maxX, minZ, maxZ } = BASIN;
    const inBasin = Math.min(x - minX, maxX - x, z - minZ, maxZ - z);
    // The quay drops straight into the harbor.
    return nearest > 0 && inBasin > 0 ? Math.max(out, Math.min(6, inBasin * 2)) : out;
  };
}

// The sea lights itself the way the sand does, so both turn with the hour. It is
// drawn once and never blended, because it fills much of the screen.
export function createSeaMaterial(noise) {
  return new THREE.ShaderMaterial({
    name: 'shore-sea',
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uNoise: { value: noise },
      uSky: { value: new THREE.Color() },
      uSun: { value: new THREE.Color() },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aDepth;
      varying float vDepth;
      varying vec2 vAt;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vAt = world.xz;
        vDepth = aDepth;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform vec3 uSky;
      uniform vec3 uSun;
      uniform float uTime;
      varying float vDepth;
      varying vec2 vAt;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec4 slow = texture2D(uNoise, vAt * 0.034 + vec2(uTime * 0.006, uTime * 0.004));
        vec4 quick = texture2D(uNoise, vAt * 0.11 + vec2(-uTime * 0.016, uTime * 0.011) + slow.rb * 0.12);
        float depth = max(0.0, vDepth);
        vec3 color = mix(vec3(0.12, 0.34, 0.33), vec3(0.018, 0.085, 0.13), smoothstep(0.0, 6.5, depth + (slow.r - 0.5) * 3.0));
        color *= 0.7 + quick.r * 0.62;
        // Swell runs in and breaks on the sand.
        float swell = sin(depth * 1.9 + uTime * 0.85 + slow.b * 7.0);
        float breaker = smoothstep(0.82, 0.97, swell) * (1.0 - smoothstep(1.2, 5.2, depth)) * smoothstep(0.3, 0.6, quick.r);
        float edge = 1.0 - smoothstep(0.1, 0.55, depth + (quick.b - 0.5) * 0.9 + swell * 0.14);
        float foam = min(1.0, breaker * 0.6 + edge * 0.85);
        color = mix(color, vec3(0.62, 0.72, 0.72), foam);
        vec3 light = uSky + uSun;
        // The moon breaks up into sparks.
        float spark = smoothstep(0.74, 0.86, quick.r * 0.62 + slow.r * 0.5) * (1.0 - foam);
        gl_FragColor = vec4(color * light + uSun * spark * 0.5, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

// One grid for the sand and one for the water, bent where the coast is, so the
// waterline lies where the two cross.
function* createCoastline({ minX, maxX, minZ, maxZ }, depthAt) {
  const [columns, rows] = [Math.ceil((maxX - minX) / CELL), Math.ceil((maxZ - minZ) / CELL)];
  const depths = new Float32Array((columns + 1) * (rows + 1));
  const sand = new Float32Array(depths.length * 3);
  const water = new Float32Array(depths.length * 3);
  for (let row = 0; row <= rows; row += 1) {
    if (row % 12 === 0) yield;
    for (let column = 0; column <= columns; column += 1) {
      const at = row * (columns + 1) + column;
      const [x, z] = [minX + column * CELL, minZ + row * CELL];
      const depth = depthAt(x, z);
      depths[at] = depth;
      sand.set([x, depth <= -1.4 ? 0 : -((depth + 1.4) * 0.21), z], at * 3);
      const farX = column === 0 ? -HORIZON : column === columns ? HORIZON : 0;
      const farZ = row === 0 ? -HORIZON : row === rows ? HORIZON : 0;
      water.set([x + farX, SEA_LEVEL, z + farZ], at * 3);
    }
  }
  const meshOf = (positions, keeps, attributes = {}) => {
    const indices = [];
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const a = row * (columns + 1) + column;
        const [b, c, d] = [a + 1, a + columns + 1, a + columns + 2];
        if ([a, b, c, d].some((corner) => keeps(depths[corner]))) indices.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  };
  return {
    // Nobody sees the bottom through the water, so it ends a little way out.
    sand: meshOf(sand, (depth) => depth < 1.4),
    water: meshOf(water, (depth) => depth > -0.6, { aDepth: new THREE.BufferAttribute(depths, 1) }),
  };
}

// Bleached branches and broken planks thrown over each other. Every gate on the
// shore is this one heap, stretched a little to fit.
function* heapDriftwood(height) {
  const random = createRandom(41);
  const spread = (reach) => (random() - 0.5) * 2 * reach;
  const heap = new THREE.Group();
  const tones = [0xb8a488, 0x9a8468, 0x857058, 0xc8b898, 0x6c5a48];
  const wood = tones.map((color) => new THREE.MeshStandardMaterial({ color }));
  for (let piece = 0; piece < 34; piece += 1) {
    if (piece % 8 === 0) yield;
    const isPlank = piece % 3 === 0;
    const length = 1.5 + random() * 1.7;
    const thick = 0.07 + random() * 0.08;
    const geometry = isPlank
      ? new THREE.BoxGeometry(0.24 + random() * 0.12, length, 0.06)
      : new THREE.CylinderGeometry(thick * 0.45, thick, length, 6, 3);
    if (!isPlank) {
      // Nothing the sea gives back is straight.
      const { position } = geometry.attributes;
      const bend = spread(0.22);
      for (let index = 0; index < position.count; index += 1) {
        const along = position.getY(index) / length;
        position.setX(index, position.getX(index) + bend * (1 - along * along * 4));
      }
      geometry.computeVertexNormals();
    }
    const stick = new THREE.Mesh(geometry, wood[piece % wood.length]);
    const lean = spread(1.15);
    const reach = Math.abs(Math.sin(lean)) * length * 0.5;
    const across = (-0.5 + (piece + random()) / 34) * DRIFTWOOD_WIDTH;
    stick.position.set(
      THREE.MathUtils.clamp(across, -DRIFTWOOD_WIDTH / 2 + reach, DRIFTWOOD_WIDTH / 2 - reach),
      0.1 + Math.cos(lean) * length * 0.45 + random() * Math.max(0, height - length * 1.05),
      spread(0.42),
    );
    stick.rotation.set(spread(0.35), random() * 3, lean, 'ZXY');
    heap.add(stick);
  }
  yield* mergeInSteps(heap, () => wood[0]);
  return heap.children[0].geometry;
}

// Every `yield` is a place to pause, because this is built while the hero is back
// in the village.
export function* createShore({
  scene, rooms, corridors, region, zoneRenderGroups, colliders, createStatic, shade, finish, noise, seaMaterial,
}) {
  const zones = [...rooms, ...corridors];
  const random = createRandom(5081);
  const group = new THREE.Group();
  group.name = 'shore';
  scene.add(group);
  const nearest = (x, z) => zones.reduce((least, zone) => Math.min(least, distanceTo(zone, x, z)), Infinity);
  const depthAt = createCoast(zones);
  const area = { minX: region.minX - MARGIN, maxX: region.maxX + MARGIN, minZ: region.minZ - MARGIN, maxZ: region.maxZ + MARGIN };

  // --- sand, sea, and dune grass
  const light = { sky: new THREE.Color(), sun: new THREE.Color(), lamp: new THREE.Color(0xff8a34).multiplyScalar(1.3) };
  // Wet sand along the waterline, and planks and trodden sand where people were.
  for (let x = area.minX; x <= area.maxX; x += 2) {
    if (Math.round(x - area.minX) % 32 === 0) yield;
    for (let z = area.minZ; z <= area.maxZ; z += 2) {
      const depth = depthAt(x, z);
      if (depth > -1.1 && depth < 1) shade.stamp({ x, z, width: 4.6, shape: STAMP.patch, vein: 0.5 });
    }
  }
  shade.stamp({ ...CAMPFIRE, width: 10, shape: STAMP.patch, vein: 0.54 });
  shade.stamp({ ...CAMPFIRE, width: 17, shape: STAMP.glow, pool: 1 });
  shade.stamp({ x: 65, z: -251, width: 26, depth: 21, shape: STAMP.patch, vein: 1 });
  shade.stamp({ x: -28, z: -300, width: 18, shape: STAMP.patch, vein: 1 });
  for (const [x, z, width] of GHOST_LIGHTS) shade.stamp({ x, z, width: width * 1.6, shape: STAMP.glow, pool: 0.22 });

  const meadow = yield* createMeadow({
    shade, noise, area, light, palette: PALETTE,
    field: {
      west: region.minX - 4, east: region.maxX + 4, north: region.minZ - 4, south: region.maxZ + 4, square: 21, tufts: 620, seed: 131, blossoms: SHELLS,
      grow(x, z) {
        if (depthAt(x, z) > -1.5) return 0;
        const distance = nearest(x, z);
        // Marram holds the dunes together. Few blades stand where people walk.
        if (distance === 0) return wobble(x * 2.3, z * 2.3) > 0.55 ? 0.6 : 0;
        return 0.95 + Math.min(distance, 2.5) * 0.24;
      },
    },
  });
  const coast = yield* createCoastline(area, depthAt);
  meadow.ground.geometry.dispose();
  meadow.ground.geometry = coast.sand;
  meadow.ground.position.set(0, -0.02, 0);
  seaMaterial.uniforms.uSky.value = light.sky;
  seaMaterial.uniforms.uSun.value = light.sun;
  const sea = new THREE.Mesh(coast.water, seaMaterial);
  sea.name = 'shore-sea';
  sea.userData.castsNoShade = true;
  group.add(meadow.ground, meadow.grass, sea);
  yield;

  // --- what grows, lies, and floats around the coves
  // The three rocks were painted from the same picture, so they can be joined, and
  // cooled down a little: they come from a desert.
  const stonePicture = pictureOf('seaRockA');
  const stonePictures = new Set(['seaRockA', 'seaRockB', 'seaRockC'].map(pictureOf));
  const surface = (material) => (stonePictures.has(material.map) ? finish.tinted({ map: stonePicture }, 0x9aa0b4) : finish.like(material));
  const props = new THREE.Group();
  const palms = new THREE.Group();
  const wreck = new THREE.Group();
  group.add(props, palms, wreck);
  const taken = [];
  const isFree = (x, z, gap) => taken.every((spot) => Math.hypot(spot.x - x, spot.z - z) > gap + spot.gap);
  const rocks = ['seaRockA', 'seaRockB', 'seaRockC'];
  const addRock = (x, z, height, parent, y = -0.12) => createStatic(rocks[Math.floor(random() * 3)], {
    x, y, z, height, rotationY: random() * 6, parent,
  });

  // Every cove and path gets an edge: whoever cannot walk on sees why.
  const inside = (x, z) => zones.some((zone) => distanceTo(zone, x, z) === 0);
  for (const zone of zones) {
    if (zone.id === PIER) continue;
    const { minX, maxX, minZ, maxZ } = zone;
    const sides = [
      [minX, minZ, maxX, minZ, 0, -1], [maxX, minZ, maxX, maxZ, 1, 0], [maxX, maxZ, minX, maxZ, 0, 1], [minX, maxZ, minX, minZ, -1, 0],
    ];
    for (const [fromX, fromZ, toX, toZ, outX, outZ] of sides) {
      const length = Math.hypot(toX - fromX, toZ - fromZ);
      for (let along = 0.4; along < length; along += 1.3 + random() * 0.9) {
        const out = 0.2 + random() * 0.9;
        const x = fromX + ((toX - fromX) * along) / length + outX * out;
        const z = fromZ + ((toZ - fromZ) * along) / length + outZ * out;
        if (inside(x, z) || depthAt(x, z) > 0.4) continue;
        // Whatever stands between the camera and a cove has to stay low.
        const low = outX + outZ > 0;
        addRock(x, z, low ? 0.35 + random() * 0.3 : 0.5 + random() * random() * 2.1, props);
      }
      yield;
    }
  }
  // Palms on dry sand, and rocks out in the surf.
  for (let tries = 0; tries < 5200; tries += 1) {
    if (tries % 200 === 0) yield;
    const x = area.minX + 2 + random() * (area.maxX - area.minX - 4);
    const z = area.minZ + 2 + random() * (area.maxZ - area.minZ - 4);
    const distance = nearest(x, z);
    if (distance < 1.3 || distance > MARGIN) continue;
    const depth = depthAt(x, z);
    const ceiling = cameraCeiling(zones, x, z);
    if (depth < -0.5) {
      const height = 4.8 + random() * 3.4;
      if (ceiling < height * 0.94 || !isFree(x, z, 1.9)) continue;
      taken.push({ x, z, gap: 1.3 });
      createStatic(['palmA', 'palmB', 'palmC'][Math.floor(random() * 3)], { x, y: -0.15, z, height, rotationY: random() * 6, parent: palms });
    } else if (depth > 0.8 && depth < 9 && random() < 0.16) {
      const height = 0.9 + random() * 1.9;
      if (ceiling < height || !isFree(x, z, 2.6) || distanceTo(BASIN, x, z) === 0 || distanceTo(byId(zones, PIER), x, z) < 4) continue;
      taken.push({ x, z, gap: 1.4 });
      addRock(x, z, height, props, SEA_LEVEL - 0.35);
    }
  }

  // --- the pier, the quay, and the ship
  const planks = [0x8a7358, 0x7a6450, 0x968068, 0x6c5a48].map((color) => new THREE.MeshStandardMaterial({ color }));
  const beam = (x, y, z, width, height, depth, turn = 0) => {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), planks[Math.floor(random() * planks.length)]);
    piece.position.set(x, y, z);
    piece.rotation.y = turn;
    props.add(piece);
  };
  const pier = byId(corridors, PIER);
  const pierMiddle = (pier.minX + pier.maxX) / 2;
  // It starts and ends on the sand, so no gap shows.
  for (let z = pier.minZ - 0.8; z < pier.maxZ + 0.8; z += 0.52) {
    beam(pierMiddle, -0.045 - random() * 0.03, z, pier.maxX - pier.minX - 0.3 + random() * 0.5, 0.1, 0.46, (random() - 0.5) * 0.02);
  }
  for (let z = pier.minZ + 1.4; z < pier.maxZ; z += 3.4) {
    for (const x of [pier.minX + 0.3, pier.maxX - 0.3]) beam(x, -0.35, z, 0.34, 2, 0.34, random());
  }
  yield;
  // The quay along the harbor's north side.
  for (let x = BASIN.minX + 3.4; x < BASIN.maxX; x += 0.52) beam(x, -0.06 - random() * 0.03, BASIN.maxZ - 0.5, 0.46, 0.1, 2.6 + random() * 0.4);
  for (let x = BASIN.minX + 4; x < BASIN.maxX; x += 3.2) beam(x, -0.2, BASIN.maxZ - 1.7, 0.32, 1.7, 0.32, random());
  // A jetty out to the ship.
  for (let z = BASIN.maxZ - 1.6; z > SHIP.z + 2.9; z -= 0.52) beam(52.6, -0.08, z, 2.6 + random() * 0.3, 0.1, 0.46);
  for (const [x, z] of [[51.4, -267.4], [53.8, -267.4], [51.4, -270], [53.8, -270]]) beam(x, -0.3, z, 0.3, 1.9, 0.3, 0.3);
  createStatic('barrelStack', { x: 52.6, y: -0.05, z: -268.8, width: 1.5, rotationY: 0.4, parent: props });
  createStatic('dock', { x: 88, y: -0.7, z: -246, width: 7, rotationY: 0, parent: props });
  createStatic('dockBroken', { x: 83.5, y: -0.6, z: -262, width: 6, rotationY: 1.2, parent: props });
  createStatic('dockBroken', { x: 49, y: -0.7, z: -300, width: 5.4, rotationY: 0.4, parent: props });
  createStatic('hullHouse', { x: 44.6, y: -0.6, z: -267.4, width: 3.6, rotationY: 0.5, parent: props });
  createStatic('rowboat', { x: 65.4, y: SEA_LEVEL - 0.15, z: -268.2, width: 3.2, rotationY: 1.2, parent: props });
  createStatic('rowboat', { x: 84, y: SEA_LEVEL - 0.15, z: -252, width: 3.2, rotationY: 0.4, parent: props });
  createStatic('longboat', { x: 82, y: -0.7, z: -311, width: 7, rotationY: 2.2, parent: props });
  yield;

  // She sways at her moorings, so she is the one thing here that is not joined.
  const ship = createStatic('sailingShip', { x: SHIP.x, y: SEA_LEVEL - 0.75, z: SHIP.z, height: SHIP.height, rotationY: SHIP.turn, parent: group });
  ship.traverse((part) => { if (part.isMesh) part.material = finish.like(part.material); });

  // The other bell's ship, on her side in the surf, with half of her under water.
  const lost = createStatic('sailingShip', { x: WRECK.x, y: -2.7, z: WRECK.z, height: WRECK.height, rotationY: WRECK.turn, parent: wreck });
  lost.rotation.order = 'YXZ';
  lost.rotation.z = 0.5;
  lost.rotation.x = -0.2;
  const spar = createStatic('sailingShip', { x: 66, y: -3.6, z: -315, height: 13, rotationY: 0.5, parent: wreck });
  spar.rotation.order = 'YXZ';
  spar.rotation.z = -0.66;

  yield* mergeInSteps(props, surface, { cell: SQUARE });
  yield* mergeInSteps(palms, finish.like, { cell: SQUARE });
  yield* mergeInSteps(wreck, (material) => finish.tinted(material, 0x5f8f8c), { cell: SQUARE });

  // --- the captain's bell
  const bell = createBell(finish, { bronze: 0x4fa890 });
  bell.root.position.set(BELL.x, BELL.height, BELL.z);
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 0.44), finish.plain(0x4c4238));
  yoke.position.set(BELL.x, BELL.height + 0.12, BELL.z);
  group.add(bell.root, yoke);
  yield;

  // --- paths and their gates
  const driftwood = yield* heapDriftwood(2.3);
  yield;

  // Stands in for the walls beside a path. On the pier, only the water is there.
  function addBank({ x, z, rotationY = 0, colliderWidth, colliderDepth, parent }) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    parent.add(root);
    const { minX, maxX, minZ, maxZ } = footprint({ x, z, rotationY, colliderWidth, colliderDepth });
    colliders.push({ root, minX, maxX, minZ, maxZ });
    const [width, depth] = [maxX - minX, maxZ - minZ];
    const lengthwise = width > depth;
    const [length, across] = lengthwise ? [width, depth] : [depth, width];
    if (length < 0.4) return root;
    const onPier = distanceTo(pier, x, z) === 0;
    if (onPier && !lengthwise) {
      // Posts with a rail along the side where people walk.
      const railX = x < pierMiddle ? maxX - 0.1 : minX + 0.1;
      for (let along = minZ + 0.4; along <= maxZ; along += 2.2) addPost(railX, along, parent);
      addRail(railX, minZ, maxZ, parent);
      return root;
    }
    for (let along = -length / 2 + 0.4; along <= length / 2; along += 0.95) {
      const side = (random() - 0.5) * Math.max(0, across - 0.8);
      const [offsetX, offsetZ] = lengthwise ? [along, side] : [side, along];
      addRock(x + offsetX, z + offsetZ, 0.45 + random() * 0.6, parent);
    }
    return root;
  }

  const paint = planks[0];
  const post = new THREE.CylinderGeometry(0.11, 0.13, 1.1, 6);
  function addPost(x, z, parent) {
    const mesh = new THREE.Mesh(post, paint);
    mesh.position.set(x, 0.5, z);
    parent.add(mesh);
  }
  function addRail(x, fromZ, toZ, parent) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, toZ - fromZ), planks[2]);
    rail.position.set(x, 0.86, (fromZ + toZ) / 2);
    parent.add(rail);
  }

  function createDriftwoodGate({ x, z, travelsAlongZ, span, parent }) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = travelsAlongZ ? 0 : Math.PI / 2;
    const heap = new THREE.Mesh(driftwood, finish.like({}));
    heap.name = 'driftwood';
    heap.scale.x = (span * 0.96) / DRIFTWOOD_WIDTH;
    heap.userData.height = 2.8;
    heap.userData.castsNoShade = true;
    const blocker = new THREE.Object3D();
    root.add(heap, blocker);
    parent.add(root);
    const [width, depth] = travelsAlongZ ? [span, 0.65] : [0.65, span];
    const collider = { root: blocker, minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
    // It sinks into the sand the way brambles draw back into the ground.
    Object.assign(root.userData, { staticCollider: collider, gateBlocker: blocker, gateBrambles: heap });
    colliders.push(collider);
    return root;
  }

  let emberTimer = 0;
  let sprayTimer = 0;
  let ghostTimer = 0;
  let isSilent = false;
  const shipAt = ship.position.y;

  return {
    group,
    surface,
    addHedge: addBank,
    createBrambleGate: createDriftwoodGate,
    // Joins what stands beside the paths, once every gate is in place.
    * finishTrails() {
      for (const { id } of corridors) yield* mergeInSteps(zoneRenderGroups.get(id), surface);
    },
    lighten() {
      meadow.grass.visible = false;
    },
    setVisible(visible) {
      group.visible = visible;
    },
    toll() {
      if (!isSilent) bell.ring();
    },
    // The captain rings no more.
    silence() {
      isSilent = true;
    },
    update(delta, elapsed, lights, { sprite }, hero, isCalm) {
      light.sky.copy(lights.fill.color).multiplyScalar(lights.fill.intensity * 0.86);
      light.sun.copy(lights.moon.color).multiplyScalar(lights.moon.intensity * 0.42);
      bell.update(delta);
      if (isCalm) return;
      meadow.sway(elapsed);
      seaMaterial.uniforms.uTime.value = elapsed;
      ship.position.y = shipAt + Math.sin(elapsed * 0.7) * 0.09;
      ship.rotation.z = Math.sin(elapsed * 0.52) * 0.022;
      emberTimer -= delta;
      if (emberTimer <= 0) {
        emberTimer = 0.09;
        if (Math.hypot(hero.x - CAMPFIRE.x, hero.z - CAMPFIRE.z) < 24) {
          const [x, z] = [CAMPFIRE.x + (Math.random() - 0.5) * 0.8, CAMPFIRE.z + (Math.random() - 0.5) * 0.8];
          sprite({ tile: TILE.flame, x, y: 0.5, z, vy: 1.7 + Math.random(), life: 0.7, size: 0.9, end: 0.25, turn: Math.random() * 6, color: 0xffb04a, fade: 0xd83a08 });
          sprite({ tile: TILE.glow, x, y: 0.9, z, vx: (Math.random() - 0.5) * 0.8, vy: 2 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.8, life: 1.9, size: 0.12, end: 0.04, color: 0xffc060 });
        }
      }
      // Wind carries spray and sand across the coves.
      sprayTimer -= delta;
      if (sprayTimer <= 0) {
        sprayTimer = 0.3;
        sprite({
          tile: TILE.smoke, x: hero.x - 6 + (Math.random() - 0.5) * 24, y: 0.4 + Math.random() * 1.2, z: hero.z - 3 + (Math.random() - 0.5) * 22,
          vx: 1.7 + Math.random(), vy: 0.12, vz: 0.7, life: 3.4, size: 0.7, end: 2.4, turn: Math.random() * 6, spin: 0.2, color: 0xb8c8c8, fade: 0x8aa0a8, alpha: 0.1, additive: 0,
        });
      }
      ghostTimer -= delta;
      if (ghostTimer > 0 || isSilent) return;
      ghostTimer = 0.5;
      for (const [x, z, width] of GHOST_LIGHTS) {
        if (Math.hypot(hero.x - x, hero.z - z) > 22) continue;
        sprite({ tile: TILE.glow, facing: FACING.floor, x, y: 0.12, z, life: 1.6, size: width, end: width * 1.06, color: 0x3ad8b8, alpha: 0.1 });
        sprite({
          tile: TILE.glow, x: x + (Math.random() - 0.5) * width * 0.7, y: 0.3 + Math.random() * 0.6, z: z + (Math.random() - 0.5) * width * 0.7,
          vy: 0.42, life: 3.2, size: 0.17, end: 0.08, color: 0x8affe0,
        });
      }
    },
  };
}

const byId = (zones, id) => zones.find((zone) => zone.id === id);

function pictureOf(assetKey) {
  let picture = null;
  assets.get(assetKey).scene.traverse(({ material }) => { picture ??= material?.map ?? null; });
  return picture;
}
