import * as THREE from 'three';
import { STAMP } from './baked-shade.js';

// Everything in the crypt that nobody can walk into: moonlight falling through
// broken windows, the glow in the floor, and the cavern the crypt was dug into.
// All of it is computed at startup, so it adds nothing to the download.

// How the moon enters each room: where the light lands and how big it is.
const MOONLIGHT = {
  entrance: [[-3.4, 25.4, 4.2], [3.6, 29.6, 3.6]],
  hub: [[-6.4, 8, 4.6], [5.8, 3, 5.2], [0.4, 12.4, 4.2], [-5, -2, 3.4]],
  westGate: [[-24, 9.4, 4.2]],
  westBurial: [[-53.6, 9, 4.6], [-46, 13.6, 3.6]],
  westOssuary: [[-43.4, -8.2, 4.6]],
  westCourt: [[-26, -9.4, 5.4]],
  slagPit: [[-47, -25.4, 4.4]],
  eastGate: [[30.4, 9, 3.6]],
  eastFlooded: [[43.6, 8, 4.2], [54, 10.2, 4.8]],
  eastCistern: [[49, -7, 4.4], [57, -11, 4.8]],
  eastCourt: [[28, -9, 6]],
  reliquary: [[53, -28.6, 6.2]],
  northHall: [[-5.6, -20, 4.2], [5.4, -18, 4.2]],
  northLibrary: [[-29, -25.6, 4.6], [-25, -34.4, 5]],
  northEcho: [[-7, -41, 4], [4, -37.4, 4.6]],
  webCellar: [[28, -39, 5]],
  wardenKeep: [[-7.4, -60, 5.2], [8, -60.6, 5.2], [0, -54.4, 4.2], [0, -66.4, 4.4]],
};

// Where the floor has split open and glows: x, z, width, strength.
const VEINS = {
  westGate: [[-31, 8, 8, 0.7], [-20.6, 12, 7, 0.65]],
  westBurial: [[-52, 6, 9, 1], [-44, 14, 9, 1], [-54, 13, 9, 1], [-41, 7, 8, 0.8]],
  westOssuary: [[-53, -9, 11, 1], [-47, -12.6, 11, 1], [-40.4, -6.4, 9, 0.85]],
  westCourt: [[-26, -10, 15, 1], [-30, -14, 8, 1], [-22, -13, 8, 1], [-22, -3, 8, 0.7]],
  slagPit: [[-47, -31, 15, 1], [-52, -25, 8, 1], [-42, -33, 8, 1], [-41, -23, 8, 0.8]],
  reliquary: [[53, -32, 11, 0.5], [46.4, -28, 6, 0.4], [59.8, -28, 6, 0.4]],
  northHall: [[-9.6, -21, 7, 0.4], [9.6, -16, 6, 0.4]],
  northLibrary: [[-31, -31, 8, 0.45], [-24, -37, 7, 0.5]],
  northEcho: [[-8, -36, 7, 0.5], [0, -42, 8, 0.55], [8, -36, 7, 0.5]],
  webCellar: [[29, -39, 12, 0.5]],
  wardenKeep: [[0, -62, 15, 0.75], [-13, -67, 7, 0.6], [13, -54, 7, 0.6]],
};

// Colors the cavern takes on under each wing.
const WINGS = [
  { x: 0, z: 14, reach: 26, rock: 0x3a3852, glow: 0x5a6cff },
  { x: -46, z: -8, reach: 34, rock: 0x4a2f30, glow: 0xff4d12 },
  { x: 48, z: 0, reach: 30, rock: 0x24424f, glow: 0x18c8e8 },
  { x: 54, z: -30, reach: 18, rock: 0x4a4230, glow: 0xffb030 },
  { x: 0, z: -32, reach: 26, rock: 0x382f58, glow: 0x8a3dff },
  { x: 0, z: -64, reach: 22, rock: 0x43254a, glow: 0xff2f9a },
];

const CELL = 2.3;
const MARGIN = 24;
// The camera sits to the south-east and this much above the floor per meter.
const TO_CAMERA = { x: 0.656, z: 0.755, rise: 0.62 };

function createRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const lattice = (x, z) => {
  const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

function drift(x, z) {
  const [column, row] = [Math.floor(x), Math.floor(z)];
  const ease = (value) => value * value * (3 - 2 * value);
  const [across, down] = [ease(x - column), ease(z - row)];
  const top = lattice(column, row) + (lattice(column + 1, row) - lattice(column, row)) * across;
  const bottom = lattice(column, row + 1) + (lattice(column + 1, row + 1) - lattice(column, row + 1)) * across;
  return top + (bottom - top) * down;
}

export const distanceTo = ({ minX, maxX, minZ, maxZ }, x, z) => Math.hypot(
  Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ),
);

// The highest anything at this spot may stand without hiding a room from the
// camera. Behind the rooms there is no limit.
export function cameraCeiling(zones, x, z) {
  for (let step = 1.2; step < 16; step += 1.2) {
    const [atX, atZ] = [x - TO_CAMERA.x * step, z - TO_CAMERA.z * step];
    if (zones.some((zone) => distanceTo(zone, atX, atZ) < 0.8)) return step * TO_CAMERA.rise - 0.4;
  }
  return Infinity;
}

// Rock rises behind each room and stays low in front of it.
function groundHeight(zones, x, z) {
  const distance = zones.reduce((least, zone) => Math.min(least, distanceTo(zone, x, z)), Infinity);
  // Rooms nobody has opened yet are still out of sight, over a dark pit.
  if (distance === 0) return -4.6 - drift(x * 0.4, z * 0.4) * 1.6;
  const ridges = drift(x * 0.11, z * 0.11) * 0.75 + drift(x * 0.31 + 9, z * 0.31) * 0.35;
  const cliffs = Math.min(1, (distance - 0.9) / 7);
  const height = -2.6 + cliffs * (ridges * 14.5 - 2.4) + (lattice(Math.round(x * 3), Math.round(z * 3)) - 0.5) * 1.1;
  // Rifts run between the ridges, down to where the glow comes from.
  const rift = 1 - Math.min(1, Math.abs(drift(x * 0.085 + 40, z * 0.085 + 17) - 0.5) / 0.055);
  return Math.min(height - rift * 6.5 * Math.min(1, distance / 3), cameraCeiling(zones, x, z));
}

function wingColors(x, z, rock, glow, scratch) {
  let total = 0;
  rock.setRGB(0, 0, 0);
  glow.setRGB(0, 0, 0);
  for (const wing of WINGS) {
    const weight = Math.exp(-(((x - wing.x) ** 2 + (z - wing.z) ** 2) / wing.reach ** 2) * 1.6) + 1e-4;
    total += weight;
    rock.add(scratch.setHex(wing.rock).multiplyScalar(weight));
    glow.add(scratch.setHex(wing.glow).multiplyScalar(weight));
  }
  rock.multiplyScalar(1 / total);
  glow.multiplyScalar(1 / total);
}

// Faces are lit once here and never again. `toLight` is the moon.
function createFacets(toLight) {
  const light = toLight.clone().normalize();
  const [a, b, c, normal, edge, middle] = Array.from({ length: 6 }, () => new THREE.Vector3());
  const [rock, glow, scratch, shade] = Array.from({ length: 4 }, () => new THREE.Color());
  const positions = [];
  const colors = [];
  const lamps = [];
  return {
    positions,
    colors,
    lamps,
    face(first, second, third, { crystal = 0 } = {}) {
      a.fromArray(first);
      b.fromArray(second);
      c.fromArray(third);
      normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
      middle.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      wingColors(middle.x, middle.z, rock, glow, scratch);
      const moonlit = Math.max(0, normal.dot(light));
      const grain = 0.86 + lattice(middle.x * 1.7, middle.z * 1.3) * 0.28;
      for (const corner of [a, b, c]) {
        if (crystal > 0) {
          shade.copy(glow).lerp(scratch.setRGB(1, 1, 1), moonlit * 0.045).multiplyScalar(crystal * (0.26 + moonlit * 0.62));
        } else {
          shade.copy(rock).multiplyScalar((0.1 + moonlit * 0.52 + Math.max(0, normal.y) * 0.05) * grain);
          // The deeper, the closer to the light below.
          const depth = Math.min(1, Math.exp(-(corner.y + 5.6) * 0.75)) * drift(corner.x * 0.42, corner.z * 0.42) ** 2;
          shade.add(scratch.copy(glow).multiplyScalar(depth * 0.8));
          for (const lamp of lamps) {
            const away = (corner.x - lamp.x) ** 2 + (corner.y - lamp.y) ** 2 + (corner.z - lamp.z) ** 2;
            if (away < 20) shade.add(scratch.copy(glow).multiplyScalar(0.26 * (1 - away / 20) ** 2));
          }
        }
        positions.push(corner.x, corner.y, corner.z);
        colors.push(shade.r, shade.g, shade.b);
      }
    },
  };
}

function growCrystals(facets, random, x, y, z, size) {
  const stems = 3 + Math.floor(random() * 3);
  for (let stem = 0; stem < stems; stem += 1) {
    const lean = random() * Math.PI * 2;
    const tilt = stem === 0 ? 0.1 : 0.35 + random() * 0.35;
    const length = size * (stem === 0 ? 1 : 0.4 + random() * 0.4);
    const width = length * (0.13 + random() * 0.05);
    const up = new THREE.Vector3(Math.sin(lean) * tilt, 1, Math.cos(lean) * tilt).normalize();
    const side = new THREE.Vector3(1, 0, 0).cross(up).normalize();
    const other = side.clone().cross(up);
    const ring = (along, radius) => Array.from({ length: 5 }, (_, index) => {
      const angle = (index / 5) * Math.PI * 2;
      return [0, 1, 2].map((axis) => [x, y, z][axis] + up.getComponent(axis) * along
        + (side.getComponent(axis) * Math.cos(angle) + other.getComponent(axis) * Math.sin(angle)) * radius);
    });
    const foot = ring(-0.3, width * 0.8);
    const waist = ring(length * 0.72, width);
    const tip = [0, 1, 2].map((axis) => [x, y, z][axis] + up.getComponent(axis) * length);
    for (let index = 0; index < 5; index += 1) {
      const next = (index + 1) % 5;
      facets.face(foot[index], waist[next], foot[next], { crystal: 0.9 });
      facets.face(foot[index], waist[index], waist[next], { crystal: 0.9 });
      facets.face(waist[index], tip, waist[next], { crystal: 1.35 });
    }
  }
}

function growSpire(facets, random, x, y, z, height) {
  const sides = 6;
  const rings = 4;
  const turn = random() * 3;
  const reach = height * (0.2 + random() * 0.08);
  const level = Array.from({ length: rings + 1 }, (_, ring) => {
    const along = ring / rings;
    const radius = reach * (1 - along) ** 1.35 * (0.85 + random() * 0.3);
    return Array.from({ length: sides }, (__, index) => {
      const angle = turn + (index / sides) * Math.PI * 2 + ring * 0.25;
      const wobble = 0.8 + random() * 0.4;
      return [x + Math.cos(angle) * radius * wobble, y - 0.6 + along * height, z + Math.sin(angle) * radius * wobble];
    });
  });
  for (let ring = 0; ring < rings; ring += 1) {
    for (let index = 0; index < sides; index += 1) {
      const next = (index + 1) % sides;
      facets.face(level[ring][index], level[ring + 1][index], level[ring][next]);
      if (ring < rings - 1) facets.face(level[ring + 1][index], level[ring + 1][next], level[ring][next]);
    }
  }
}

// Each room stands on cut stone that widens towards the rock below: how far
// every course stands out, and how high.
const FOOTING = [[0.24, 0.02], [0.5, -0.45], [0.42, -1.6], [1.1, -2.1], [1, -6]];

function layFooting(facets, { minX, maxX, minZ, maxZ }) {
  const courses = FOOTING.map(([out, y]) => [
    [minX - out, y, maxZ + out], [maxX + out, y, maxZ + out], [maxX + out, y, minZ - out], [minX - out, y, minZ - out],
  ]);
  const between = (start, end, along) => start.map((value, axis) => value + (end[axis] - value) * along);
  for (let course = 1; course < courses.length; course += 1) {
    const [upper, lower] = [courses[course - 1], courses[course]];
    for (let side = 0; side < 4; side += 1) {
      const next = (side + 1) % 4;
      // Short lengths, so each catches the light of its own patch of rock.
      const lengths = Math.ceil(Math.max(maxX - minX, maxZ - minZ) / 4);
      for (let part = 0; part < lengths; part += 1) {
        const [here, there] = [part / lengths, (part + 1) / lengths];
        const [topLeft, topRight] = [between(upper[side], upper[next], here), between(upper[side], upper[next], there)];
        const [lowLeft, lowRight] = [between(lower[side], lower[next], here), between(lower[side], lower[next], there)];
        facets.face(topLeft, lowLeft, topRight);
        facets.face(topRight, lowLeft, lowRight);
      }
    }
  }
}

function* buildCavern({ zones, zoneRenderGroups, world, toLight, material }) {
  const random = createRandom(97);
  const [minX, minZ] = [world.minX - MARGIN, world.minZ - MARGIN];
  const columns = Math.ceil((world.maxX + 14 - minX) / CELL);
  const rows = Math.ceil((world.maxZ + 10 - minZ) / CELL);
  const corner = [];
  for (let row = 0; row <= rows; row += 1) {
    yield;
    for (let column = 0; column <= columns; column += 1) {
      const x = minX + (column + (lattice(column, row) - 0.5) * 0.55) * CELL;
      const z = minZ + (row + (lattice(row + 31, column) - 0.5) * 0.55) * CELL;
      corner.push([x, groundHeight(zones, x, z), z]);
    }
  }
  const at = (column, row) => corner[row * (columns + 1) + column];

  // Decide where things stand first, so the rock around them can catch their light.
  const crystals = [];
  const spires = [];
  for (let tries = 0; tries < 6000 && crystals.length + spires.length < 230; tries += 1) {
    if (tries % 200 === 0) yield;
    const [x, y, z] = at(1 + Math.floor(random() * (columns - 2)), 1 + Math.floor(random() * (rows - 2)));
    const distance = zones.reduce((least, zone) => Math.min(least, distanceTo(zone, x, z)), Infinity);
    if (distance < 1.6 || distance > 17 || y < -4.4) continue;
    if ([...crystals, ...spires].some((other) => Math.hypot(other.x - x, other.z - z) < 3.4)) continue;
    const headroom = cameraCeiling(zones, x, z) - y;
    if (random() < 0.42) {
      const size = Math.min(3, 1 + random() * 2.4, headroom);
      if (size > 0.7) crystals.push({ x, y, z, size });
    } else {
      const height = Math.min(2.5 + random() * 5, headroom);
      if (height > 1.6) spires.push({ x, y, z, height });
    }
  }

  const group = new THREE.Group();
  group.name = 'cavern';
  const add = (facets, parent = group) => {
    if (facets.positions.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(facets.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(facets.colors, 3));
    geometry.computeBoundingSphere();
    const rock = new THREE.Mesh(geometry, material);
    rock.name = 'cavern-rock';
    rock.userData.castsNoShade = true;
    parent.add(rock);
  };
  for (const zone of zones) {
    const footing = createFacets(toLight);
    layFooting(footing, zone);
    add(footing, zoneRenderGroups.get(zone.id));
    yield;
  }
  // In squares, so only the rock near the hero is drawn.
  const block = 20;
  for (let rowStart = 0; rowStart < rows; rowStart += block) {
    for (let columnStart = 0; columnStart < columns; columnStart += block) {
      const facets = createFacets(toLight);
      const inBlock = ({ x, z }) => x >= minX + columnStart * CELL && x < minX + (columnStart + block) * CELL
        && z >= minZ + rowStart * CELL && z < minZ + (rowStart + block) * CELL;
      facets.lamps.push(...crystals.filter(({ x, z }) => x > minX + (columnStart - 3) * CELL && x < minX + (columnStart + block + 3) * CELL
        && z > minZ + (rowStart - 3) * CELL && z < minZ + (rowStart + block + 3) * CELL)
        .map((lamp) => ({ ...lamp, y: lamp.y + lamp.size * 0.5 })));
      for (let row = rowStart; row < Math.min(rowStart + block, rows); row += 1) {
        if (row % 4 === 0) yield;
        for (let column = columnStart; column < Math.min(columnStart + block, columns); column += 1) {
          const [northWest, northEast] = [at(column, row), at(column + 1, row)];
          const [southWest, southEast] = [at(column, row + 1), at(column + 1, row + 1)];
          facets.face(northWest, southWest, northEast);
          facets.face(northEast, southWest, southEast);
        }
      }
      yield;
      for (const { x, y, z, size } of crystals.filter(inBlock)) growCrystals(facets, random, x, y, z, size);
      yield;
      for (const { x, y, z, height } of spires.filter(inBlock)) growSpire(facets, random, x, y, z, height);
      yield;
      add(facets);
    }
  }
  return group;
}

// Light in the dusty air above each pool. One flat strip per beam, turned
// around the beam's axis to face the camera.
function createBeams(toLight, noise) {
  const material = new THREE.ShaderMaterial({
    name: 'moonbeams',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uAxis: { value: toLight.clone().normalize() },
      uTint: { value: new THREE.Color() },
      uTime: { value: 0 },
      uNoise: { value: noise },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aFoot;
      uniform vec3 uAxis;
      varying vec2 vAt;
      varying float vSeed;
      void main() {
        vec3 along = aFoot + uAxis * (position.y * 9.5 - 0.6);
        // Seen along its own axis, a beam has no side to turn; any will do.
        vec3 side = cross(uAxis, cameraPosition - along);
        side = dot(side, side) > 1e-4 ? normalize(side) : vec3(1.0, 0.0, 0.0);
        vAt = position.xy;
        vSeed = aFoot.x * 0.37 + aFoot.z * 0.21;
        gl_Position = projectionMatrix * viewMatrix * vec4(along + side * position.x * position.z, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uTime;
      uniform sampler2D uNoise;
      varying vec2 vAt;
      varying float vSeed;
      void main() {
        float across = 1.0 - vAt.x * vAt.x;
        float dust = texture2D(uNoise, vec2(vAt.x * 0.32 + vSeed, vAt.y * 0.5 - uTime * 0.012)).r;
        float streaks = texture2D(uNoise, vec2(vAt.x * 0.55 + vSeed * 1.7 + uTime * 0.004, 0.3)).r;
        float glow = across * across * smoothstep(0.0, 0.3, vAt.y) * pow(max(1.0 - vAt.y, 0.0), 1.1) * 0.62;
        gl_FragColor = vec4(uTint * glow * (0.35 + dust * 0.65) * (0.35 + streaks * 0.9), 1.0);
      }
    `,
  });
  return {
    material,
    // position holds side (-1..1), height (0..1), and half the beam's width.
    build(pools) {
      const positions = [];
      const feet = [];
      const indices = [];
      for (const [x, z, size] of pools) {
        const base = positions.length / 3;
        for (const [side, height] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
          positions.push(side, height, size * 0.42);
          feet.push(x, 0.1, z);
        }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('aFoot', new THREE.Float32BufferAttribute(feet, 3));
      geometry.setIndex(indices);
      const beams = new THREE.Mesh(geometry, material);
      beams.name = 'moonbeams';
      beams.userData.castsNoShade = true;
      // Drawn from a direction the bounds do not know about.
      beams.frustumCulled = false;
      beams.renderOrder = 3;
      return beams;
    },
  };
}

// Every `yield` is a place to pause, because this is built while the village is open.
export function* createCryptScenery({ scene, shade, zones, rooms, zoneRenderGroups, world, toLight, noise }) {
  const windowTurn = -Math.atan2(-toLight.x, toLight.z);
  for (const room of rooms) {
    for (const [x, z, size] of MOONLIGHT[room.id] ?? []) {
      shade.stamp({ x, z, width: size, depth: size * 1.7, turn: windowTurn, shape: STAMP.window, pool: 0.9 });
      shade.stamp({ x, z, width: size * 2.6, shape: STAMP.glow, pool: 0.16 });
    }
    for (const [x, z, width, vein] of VEINS[room.id] ?? []) shade.stamp({ x, z, width, shape: STAMP.patch, vein });
  }
  const cavernMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const cavern = yield* buildCavern({ zones, zoneRenderGroups, world, toLight, material: cavernMaterial });
  scene.add(cavern);
  const beams = createBeams(toLight, noise);
  for (const room of rooms) {
    if (MOONLIGHT[room.id]) zoneRenderGroups.get(room.id).add(beams.build(MOONLIGHT[room.id]));
  }
  return {
    group: cavern,
    // The cavern shades nothing: light only falls in where a window is.
    castsNoShade: true,
    // The cavern is far from the forest.
    setVisible(visible) {
      cavern.visible = visible;
    },
    // For computers that cannot keep up.
    lighten() {
      beams.material.visible = false;
    },
    // `around` dims the rock.
    update(elapsed, tint, around) {
      cavernMaterial.color.copy(around);
      beams.material.uniforms.uTime.value = elapsed;
      beams.material.uniforms.uTint.value.copy(tint);
    },
  };
}
