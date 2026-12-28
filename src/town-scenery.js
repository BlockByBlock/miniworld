import * as THREE from 'three';
import { STAMP } from './baked-shade.js';
import { FACING, TILE } from './spell-fx.js';

// Everything around Ravenrest that is only for looking at: the ground, the
// grass, the forest past the fences, ravens, lantern light, smoke, and falling
// leaves. Props a player can walk into are placements in world.json.

export const DUSK = 0xd9a585;
export const TOWN_GROUND = Object.freeze({ minX: -38, maxX: 38, minZ: -38, maxZ: 38 });

const SUNLIGHT = { sky: 0xb79bb4, sun: 0xffb070, lamp: 0xff9c3a };

function createRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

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

// The ground lights itself from the baked shade instead of asking six lights at
// every pixel, because it fills most of the screen. The grass uses the same
// colors, so each blade grows out of the ground it stands on.
const MEADOW = /* glsl */ `
  uniform sampler2D uShade;
  uniform sampler2D uNoise;
  uniform vec3 uSky;
  uniform vec3 uSun;
  uniform vec3 uLamp;
  uniform float uTime;

  // Slow clouds dim the sun as they pass. Too wide to need more than a vertex.
  float cloudAt(vec2 at) {
    return smoothstep(0.34, 0.62, texture2D(uNoise, at * 0.011 + vec2(uTime * 0.0045, uTime * 0.002)).r);
  }

  vec3 daylight(vec4 baked, float cloud) {
    return uSky * (1.0 - baked.g * 0.8) + uSun * (1.0 - baked.r) * mix(0.62, 1.0, cloud) + uLamp * baked.b;
  }

  vec3 meadow(vec3 broad) {
    vec3 grass = mix(vec3(0.115, 0.155, 0.032), vec3(0.27, 0.235, 0.05), smoothstep(0.32, 0.7, broad.r));
    return mix(grass, vec3(0.33, 0.16, 0.035), smoothstep(0.62, 0.9, broad.b) * 0.55);
  }
`;

function createGround(uniforms) {
  const { minX, maxX, minZ, maxZ } = TOWN_GROUND;
  const material = new THREE.ShaderMaterial({
    name: 'town-ground',
    fog: true,
    uniforms,
    vertexShader: /* glsl */ `
      uniform vec4 uShadeArea;
      varying vec2 vAt;
      varying vec2 vShadeUv;
      varying float vCloud;
      varying vec3 vBroad;
      #include <fog_pars_vertex>
      ${MEADOW}
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vAt = world.xz;
        vShadeUv = (world.xz - uShadeArea.xy) * uShadeArea.zw;
        vCloud = cloudAt(vAt);
        vBroad = texture2D(uNoise, vAt * 0.031).rgb;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vAt;
      varying vec2 vShadeUv;
      varying float vCloud;
      varying vec3 vBroad;
      #include <common>
      #include <fog_pars_fragment>
      ${MEADOW}
      void main() {
        // Past the edge of the baked picture lies open meadow in the sun.
        vec2 inside = step(abs(vShadeUv - 0.5), vec2(0.5));
        vec4 baked = texture2D(uShade, vShadeUv) * inside.x * inside.y;
        vec3 broad = vBroad;
        vec4 fine = texture2D(uNoise, vAt * 0.19 + 0.4);
        vec3 color = meadow(broad) * (0.74 + fine.b * 0.55);
        // Fallen leaves, one here and there.
        vec4 litter = texture2D(uNoise, vAt * 0.83);
        float leaf = smoothstep(0.79, 0.82, litter.r + (broad.r - 0.5) * 0.22) * step(baked.a, 0.6);
        color = mix(color, mix(vec3(0.55, 0.13, 0.025), vec3(0.62, 0.32, 0.05), broad.b), leaf);

        // Rough edges, so grass creeps into the path.
        float worn = smoothstep(0.2, 0.34, baked.a + (fine.r - 0.5) * 0.34 + (broad.b - 0.5) * 0.16);
        vec3 earth = mix(vec3(0.27, 0.155, 0.075), vec3(0.42, 0.265, 0.135), fine.r) * (0.82 + broad.b * 0.36);
        color = mix(color, earth, worn);

        float cobbled = smoothstep(0.62, 0.74, baked.a + (fine.b - 0.5) * 0.3);
        if (cobbled > 0.01) {
          vec4 cobble = texture2D(uNoise, vAt * 0.21);
          float gap = smoothstep(0.05, 0.2, cobble.g);
          vec3 stone = mix(vec3(0.24, 0.215, 0.19), vec3(0.42, 0.38, 0.33), cobble.r + (fine.b - 0.5) * 0.5) * (0.8 + smoothstep(0.1, 0.55, cobble.g) * 0.28);
          color = mix(color, mix(vec3(0.13, 0.085, 0.05), stone, gap), cobbled);
        }
        gl_FragColor = vec4(color * daylight(baked, vCloud), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry((maxX - minX) * 2, (maxZ - minZ) * 2, 80, 80).rotateX(-Math.PI / 2), material);
  ground.name = 'town-ground';
  ground.userData.castsNoShade = true;
  return ground;
}

const BLOSSOMS = [0xf2ead8, 0xf0b93c, 0xd4573a, 0xa86bd0, 0xf2ead8];

// Tufts sway together as gusts cross the field. The vertex shader hides those
// that would stand on a path.
function createGrass(uniforms, blockers) {
  const random = createRandom(311);
  const corners = [];
  const isHead = [];
  const faces = [];
  const BLADES = 4;
  for (let blade = 0; blade < BLADES; blade += 1) {
    const angle = (blade / BLADES) * Math.PI * 2 + random();
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    const reach = 0.05 + random() * 0.09;
    const lean = 0.16 + random() * 0.24;
    faces.push(corners.length / 3, corners.length / 3 + 1, corners.length / 3 + 2);
    corners.push(
      x * reach - z * 0.07, 0, z * reach + x * 0.07,
      x * reach + z * 0.07, 0, z * reach - x * 0.07,
      x * (reach + lean), 0.62 + random() * 0.38, z * (reach + lean),
    );
    isHead.push(0, 0, 0);
  }
  // A small blossom, folded away on plain grass.
  const bloom = corners.length / 3;
  corners.push(0.15, 1.02, 0, 0, 1.1, 0.15, -0.15, 1.05, 0, 0, 0.98, -0.15);
  isHead.push(1, 1, 1, 1);
  faces.push(bloom, bloom + 1, bloom + 2, bloom, bloom + 2, bloom + 3);
  const material = new THREE.ShaderMaterial({
    name: 'town-grass',
    fog: true,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aRoot;    // x, z, height, turn
      attribute vec4 aBlossom; // rgb, 1 for a flower
      attribute float aHead;
      uniform vec4 uShadeArea;
      varying vec3 vColor;
      #include <common>
      #include <fog_pars_vertex>
      ${MEADOW}
      void main() {
        vec4 baked = texture2D(uShade, (aRoot.xy - uShadeArea.xy) * uShadeArea.zw);
        vec4 broad = texture2D(uNoise, aRoot.xy * 0.031);
        float size = aRoot.z * smoothstep(0.24, 0.1, baked.a) * smoothstep(0.96, 0.8, baked.g);
        float c = cos(aRoot.w);
        float s = sin(aRoot.w);
        vec3 at = position * mix(1.0, aBlossom.w, aHead);
        at.xz = mat2(c, s, -s, c) * at.xz;
        at *= vec3(size * 1.25, size, size * 1.25);
        float gust = texture2D(uNoise, aRoot.xy * 0.016 - vec2(uTime * 0.035, uTime * 0.02)).r - 0.38;
        float bend = position.y * position.y * size * (gust * 0.95 + sin(uTime * 2.6 + aRoot.x * 1.7 + aRoot.y) * 0.07);
        at.xz += vec2(0.82, 0.4) * bend;
        vec3 blade = meadow(broad.rgb) * mix(0.72, 2.1 + gust * 1.1, position.y);
        vColor = mix(blade, aBlossom.rgb, aHead) * daylight(baked, cloudAt(aRoot.xy));
        vec4 mvPosition = viewMatrix * vec4(aRoot.x + at.x, at.y, aRoot.y + at.z, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(vColor, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const group = new THREE.Group();
  group.name = 'town-grass';
  const color = new THREE.Color();
  // In squares, so only the field in view is drawn.
  const square = 13;
  for (let west = -34; west < 26; west += square) {
    for (let north = -32; north < 26; north += square) {
      const roots = [];
      const blossoms = [];
      for (let tuft = 0; tuft < 580; tuft += 1) {
        const [x, z] = [west + random() * square, north + random() * square];
        // Grass grows in drifts, not evenly.
        const drift = Math.sin(x * 0.55 + Math.sin(z * 0.4) * 1.6) + Math.sin(z * 0.62 + Math.sin(x * 0.33) * 1.9);
        if (drift < -0.75 + random() * 1.5) continue;
        if (onPath(x, z)) continue;
        if (blockers.some((box) => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ)) continue;
        const flower = drift > 1.05 && random() < 0.3;
        roots.push(x, z, (flower ? 0.55 : 0.42) + random() * 0.36, random() * Math.PI * 2);
        color.setHex(BLOSSOMS[Math.floor(random() * BLOSSOMS.length)]);
        blossoms.push(color.r, color.g, color.b, flower ? 1 : 0);
      }
      if (roots.length === 0) continue;
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
      geometry.setIndex(faces);
      geometry.setAttribute('aHead', new THREE.Float32BufferAttribute(isHead, 1));
      geometry.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(roots), 4));
      geometry.setAttribute('aBlossom', new THREE.InstancedBufferAttribute(new Float32Array(blossoms), 4));
      geometry.instanceCount = roots.length / 4;
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(west + square / 2, 0.3, north + square / 2), square * 0.76);
      const field = new THREE.Mesh(geometry, material);
      field.userData.castsNoShade = true;
      group.add(field);
    }
  }
  return group;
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

// Ravens circle the crypt road and the church.
function createRavens() {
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

  function update(elapsed) {
    let cursor = 0;
    for (const { centerX, centerZ, radius, height, speed, phase, beat } of birds) {
      const angle = phase + elapsed * speed;
      // They glide for a while between wing beats.
      const effort = Math.max(0, Math.sin(elapsed * 0.7 + phase * 3));
      const flap = Math.sin(elapsed * beat + phase) * 0.42 * effort + 0.1;
      const [x, z] = [centerX + Math.cos(angle) * radius, centerZ + Math.sin(angle) * radius];
      const y = height + Math.sin(elapsed * 0.5 + phase) * 0.8;
      // Along the circle, leaning into the turn.
      const [forwardX, forwardZ] = [-Math.sin(angle), Math.cos(angle)];
      for (const face of RAVEN_FACES) {
        for (const corner of face) {
          const [across, up, along] = RAVEN_CORNERS[corner];
          const lift = Math.abs(across) > 0.5 ? flap + across * 0.28 : 0;
          positions[cursor] = x + forwardX * along + forwardZ * across;
          positions[cursor + 1] = y + up + lift;
          positions[cursor + 2] = z + forwardZ * along - forwardX * across;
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

  const time = { value: 0 };
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    ...shade.uniforms,
    uNoise: { value: noise },
    uSky: { value: new THREE.Color(SUNLIGHT.sky).multiplyScalar(0.78) },
    uSun: { value: new THREE.Color(SUNLIGHT.sun).multiplyScalar(1.22) },
    uLamp: { value: new THREE.Color(SUNLIGHT.lamp).multiplyScalar(1.5) },
    uTime: time,
  };
  const ravens = createRavens();
  const grass = createGrass(uniforms, blockers);
  group.add(createGround(uniforms), grass, ravens.mesh);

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
      grass.visible = false;
    },
    // Wind, clouds, sails, and birds.
    sway(elapsed) {
      time.value = elapsed;
      ravens.update(elapsed);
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
