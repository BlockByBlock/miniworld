import * as THREE from 'three';
import { STAMP } from './baked-shade.js';
import { runAll } from '../in-steps.js';
import { createMeadow, createRandom } from './meadow.js';
import { FACING, TILE } from '../effects/spell-fx.js';

// Everything around Ravenrest that is only for looking at: the ground, the
// grass, the forest past the fences, ravens, lantern light, smoke, and falling
// leaves. Props a player can walk into are placements in data/village.json.

export const DUSK = 0xd9a585;
export const TOWN_GROUND = Object.freeze({ minX: -38, maxX: 38, minZ: -38, maxZ: 38 });

const BLOSSOMS = [0xf2ead8, 0xf0b93c, 0xd4573a, 0xa86bd0, 0xf2ead8];
const SUNLIGHT = { sky: 0xb79bb4, sun: 0xffb070, lamp: 0xff9c3a };

// Worn paths, widest where the village walks most. `stone` lays cobbles.
const PATHS = [
  { points: [[0, -7], [0, 3.4], [0, 14], [0, 26]], width: 4.6, stone: true },
  { points: [[-19, 3.8], [0, 3.8], [16, 3.8]], width: 3.8 },
  { points: [[-9.5, -4.4], [-6, 0], [-2, 3]], width: 2.4 },
  { points: [[9.5, -4.4], [6, 0], [2, 3]], width: 2.4 },
  { points: [[2, 9.6], [6.5, 10.4]], width: 2.6 },
  { points: [[-16, 3.8], [-30, 0], [-42, 4]], width: 3 },
];

function onPath(x, z) {
  return PATHS.some(({ points, width }) => points.slice(1).some(([toX, toZ], leg) => {
    const [fromX, fromZ] = points[leg];
    const [acrossX, acrossZ] = [toX - fromX, toZ - fromZ];
    const along = THREE.MathUtils.clamp(((x - fromX) * acrossX + (z - fromZ) * acrossZ) / (acrossX ** 2 + acrossZ ** 2), 0, 1);
    return Math.hypot(x - fromX - acrossX * along, z - fromZ - acrossZ * along) < width * 0.4;
  }));
}

function stampPaths(shade) {
  for (const { points, width, stone } of PATHS) {
    for (let leg = 1; leg < points.length; leg += 1) {
      const [[fromX, fromZ], [toX, toZ]] = [points[leg - 1], points[leg]];
      const steps = Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / 0.8);
      for (let step = 0; step <= steps; step += 1) {
        const at = { x: fromX + ((toX - fromX) * step) / steps, z: fromZ + ((toZ - fromZ) * step) / steps };
        shade.stamp({ ...at, width: width * 1.5, shape: STAMP.patch, vein: 0.5 });
        if (stone) shade.stamp({ ...at, width: width * 0.95, shape: STAMP.patch, vein: 0.86 });
      }
    }
  }
  shade.stamp({ x: 0, z: 3.6, width: 11.5, shape: STAMP.patch, vein: 1 });
}

// Where the trees beyond the fences stand. The camera looks from the
// south-east, so nothing tall stands on those two sides.
export function forestSpots(bounds) {
  const random = createRandom(41);
  const spots = [];
  for (let tries = 0; spots.length < 62 && tries < 5000; tries += 1) {
    const x = -40 + random() * 72;
    const z = -40 + random() * 66;
    const west = bounds.minX - x;
    const north = bounds.minZ - z;
    const outside = Math.max(west, north);
    if (outside < 1.4 || x > bounds.maxX + 14 || z > bounds.maxZ + 8) continue;
    // Dense by the fence, thinner in the mist.
    if (random() < outside / 26) continue;
    if (Math.abs(z - 2) < 3.4 && x < bounds.minX) continue;
    if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 2.5)) continue;
    const kind = random();
    spots.push({
      x, z, height: 5 + random() * 3.6, rotationY: random() * Math.PI * 2,
      assetKey: kind < 0.46 ? 'pineOrange' : kind < 0.86 ? 'pineYellow' : 'deadTree',
    });
  }
  return spots;
}

const RAVENS = 9;
// Nose, tail, and wing tips of one bird, flying towards +z.
const RAVEN_CORNERS = [[0, 0, 0.42], [0.09, 0, -0.1], [-0.09, 0, -0.1], [0, 0.03, -0.42], [0.72, 0, -0.12], [-0.72, 0, -0.12], [0.1, 0, 0.16], [-0.1, 0, 0.16]];
const RAVEN_FACES = [[0, 1, 2], [2, 1, 3], [6, 4, 1], [7, 2, 5]].flatMap(([a, b, c]) => [[a, b, c], [a, c, b]]);

// Their wings are black, and right in front of the camera one would fill the window. So
// they shrink as they come near, and are gone at the first of these distances.
const RAVEN_GONE = 4;
const RAVEN_WHOLE = 9;

// Ravens circle the crypt road and the church.
export function createRavens() {
  const random = createRandom(13);
  const birds = Array.from({ length: RAVENS }, (_, index) => ({
    centerX: index < 5 ? -15 : -5, centerZ: index < 5 ? -3 : -17, radius: 4 + random() * 8,
    height: 7.5 + random() * 3.5, speed: 0.2 + random() * 0.12, phase: random() * Math.PI * 2, beat: 7 + random() * 3,
  }));
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(RAVENS * RAVEN_FACES.length * 9);
  const colors = new Float32Array(positions.length);
  for (let index = 0; index < colors.length; index += 1) colors[index] = [0.02, 0.018, 0.035][index % 3];
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-10, 8, -9), 30);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
  mesh.name = 'town-ravens';
  mesh.userData.castsNoShade = true;

  function update(elapsed, eye = null) {
    let cursor = 0;
    for (const { centerX, centerZ, radius, height, speed, phase, beat } of birds) {
      const angle = phase + elapsed * speed;
      // They glide for a while between wing beats.
      const effort = Math.max(0, Math.sin(elapsed * 0.7 + phase * 3));
      const flap = Math.sin(elapsed * beat + phase) * 0.42 * effort + 0.1;
      const [x, z] = [centerX + Math.cos(angle) * radius, centerZ + Math.sin(angle) * radius];
      const y = height + Math.sin(elapsed * 0.5 + phase) * 0.8;
      const distance = eye ? Math.hypot(x - eye.x, y - eye.y, z - eye.z) : RAVEN_WHOLE;
      const size = THREE.MathUtils.clamp((distance - RAVEN_GONE) / (RAVEN_WHOLE - RAVEN_GONE), 0, 1);
      // Along the circle, leaning into the turn.
      const [forwardX, forwardZ] = [-Math.sin(angle), Math.cos(angle)];
      for (const face of RAVEN_FACES) {
        for (const corner of face) {
          const [across, up, along] = RAVEN_CORNERS[corner];
          const lift = Math.abs(across) > 0.5 ? flap + across * 0.28 : 0;
          positions[cursor] = x + (forwardX * along + forwardZ * across) * size;
          positions[cursor + 1] = y + (up + lift) * size;
          positions[cursor + 2] = z + (forwardZ * along - forwardX * across) * size;
          cursor += 3;
        }
      }
    }
    geometry.attributes.position.needsUpdate = true;
  }
  update(0);
  return { mesh, update };
}

// Spell effects are placed for the crypt, where tiles stand higher than feet. The
// village draws them this much lower, on the ground.
export const EFFECT_DROP = 0.16;

// `lamps` are world positions of lantern flames, `blockers` the ground under
// buildings, and `sails` the windmill's wheel.
export function createTownScenery({ group, lamps, smokes, blockers, sails, shade, noise }) {
  stampPaths(shade);
  for (const { x, z } of lamps) shade.stamp({ x, z, width: 9.5, shape: STAMP.glow, pool: 0.95 });
  shade.stamp({ x: 9.4, z: 6.2, width: 7, shape: STAMP.glow, pool: 0.8 });

  const ravens = createRavens();
  const meadow = runAll(createMeadow({
    shade,
    noise,
    area: TOWN_GROUND,
    light: {
      sky: new THREE.Color(SUNLIGHT.sky).multiplyScalar(0.78),
      sun: new THREE.Color(SUNLIGHT.sun).multiplyScalar(1.22),
      lamp: new THREE.Color(SUNLIGHT.lamp).multiplyScalar(1.5),
    },
    palette: {
      grass: [[0.115, 0.155, 0.032], [0.27, 0.235, 0.05], [0.33, 0.16, 0.035]],
      leaves: [[0.55, 0.13, 0.025], [0.62, 0.32, 0.05]],
      earth: [[0.27, 0.155, 0.075], [0.42, 0.265, 0.135]],
      stone: [[0.24, 0.215, 0.19], [0.42, 0.38, 0.33]],
    },
    field: {
      west: -34, east: 26, north: -32, south: 26, square: 13, tufts: 580, seed: 311, blossoms: BLOSSOMS,
      grow: (x, z) => (onPath(x, z) || blockers.some((box) => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ) ? 0 : 1),
    },
  }));
  group.add(meadow.ground, meadow.grass, ravens.mesh);

  // Lamps and chimneys are measured in the world, not from the lowered effects.
  const raise = ({ x, y, z }) => ({ x, y: y + EFFECT_DROP, z });
  const lampLights = lamps.map(raise);
  const smokeTops = smokes.map(raise);
  let leafTimer = 0;
  let glowTimer = 0;
  let smokeTimer = 0;

  return {
    // For computers that cannot keep up.
    lighten() {
      meadow.grass.visible = false;
    },
    // Wind, clouds, sails, and birds.
    sway(elapsed, eye) {
      meadow.sway(elapsed);
      ravens.update(elapsed, eye);
      if (sails) sails.rotation.z = elapsed * 0.45;
    },
    // Emits a few sprites at a time around the hero.
    update(delta, { sprite }, hero) {
      leafTimer -= delta;
      if (leafTimer <= 0) {
        leafTimer = 0.11;
        sprite({
          tile: TILE.flame, x: hero.x - 6 + (Math.random() - 0.5) * 30, y: 5 + Math.random() * 4, z: hero.z - 5 + (Math.random() - 0.5) * 26,
          vx: 1 + Math.random() * 0.9, vy: -0.85 - Math.random() * 0.4, vz: 0.3 + Math.random() * 0.6,
          life: 6, size: 0.24, end: 0.2, turn: Math.random() * 6, spin: 1.5 + Math.random() * 3, additive: 0, alpha: 2.4,
          color: [0xd9682a, 0xe8a53a, 0xb8442a, 0xf0c04e][Math.floor(Math.random() * 4)],
        });
      }
      glowTimer -= delta;
      if (glowTimer <= 0) {
        glowTimer = 0.4;
        for (const { x, y, z } of lampLights) {
          sprite({ tile: TILE.glow, x, y, z, life: 1.3, size: 1.5, end: 1.7, color: 0xffb04a, alpha: 0.34 + Math.random() * 0.1 });
          sprite({ tile: TILE.glow, facing: FACING.floor, x, y: 0.2, z, life: 1.3, size: 5, end: 5.4, color: 0xff9a3c, alpha: 0.07 });
          if (Math.random() < 0.5) {
            sprite({
              tile: TILE.glow, x: x + (Math.random() - 0.5) * 3, y: 0.7 + Math.random() * 1.6, z: z + (Math.random() - 0.5) * 3,
              vx: (Math.random() - 0.5) * 0.5, vy: 0.14, vz: (Math.random() - 0.5) * 0.5, life: 2.6, size: 0.12, end: 0.09, color: 0xffe08a,
            });
          }
        }
      }
      smokeTimer -= delta;
      if (smokeTimer > 0) return;
      smokeTimer = 0.34;
      for (const { x, y, z } of smokeTops) {
        sprite({
          tile: TILE.smoke, x, y, z, vx: 0.4 + Math.random() * 0.2, vy: 0.85, vz: 0.15, life: 4.4, size: 0.5, end: 2.3,
          turn: Math.random() * 6, spin: 0.25, color: 0xe6d2c6, fade: 0xc9a898, alpha: 0.3, additive: 0,
        });
      }
    },
  };
}
