import * as THREE from 'three';

// Open ground with grass on it, for the village and the forest. Both use the same
// two shaders in other colors, so the second one costs nothing to compile.

// The same numbers in the same order every time, so a place never changes.
export function createRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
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
  uniform vec3 uGrass[3];

  // Slow clouds dim the sun as they pass. Too wide to need more than a vertex.
  float cloudAt(vec2 at) {
    return smoothstep(0.34, 0.62, texture2D(uNoise, at * 0.011 + vec2(uTime * 0.0045, uTime * 0.002)).r);
  }

  vec3 daylight(vec4 baked, float cloud) {
    return uSky * (1.0 - baked.g * 0.8) + uSun * (1.0 - baked.r) * mix(0.62, 1.0, cloud) + uLamp * baked.b;
  }

  vec3 meadow(vec3 broad) {
    vec3 grass = mix(uGrass[0], uGrass[1], smoothstep(0.32, 0.7, broad.r));
    return mix(grass, uGrass[2], smoothstep(0.62, 0.9, broad.b) * 0.55);
  }
`;

function createGround(uniforms, { minX, maxX, minZ, maxZ }) {
  const material = new THREE.ShaderMaterial({
    name: 'meadow-ground',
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
      uniform vec3 uLeaves[2];
      uniform vec3 uEarth[2];
      uniform vec3 uStone[2];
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
        color = mix(color, mix(uLeaves[0], uLeaves[1], broad.b), leaf);

        // Rough edges, so grass creeps into the path.
        float worn = smoothstep(0.2, 0.34, baked.a + (fine.r - 0.5) * 0.34 + (broad.b - 0.5) * 0.16);
        vec3 earth = mix(uEarth[0], uEarth[1], fine.r) * (0.82 + broad.b * 0.36);
        color = mix(color, earth, worn);

        float cobbled = smoothstep(0.62, 0.74, baked.a + (fine.b - 0.5) * 0.3);
        if (cobbled > 0.01) {
          vec4 cobble = texture2D(uNoise, vAt * 0.21);
          float gap = smoothstep(0.05, 0.2, cobble.g);
          vec3 stone = mix(uStone[0], uStone[1], cobble.r + (fine.b - 0.5) * 0.5) * (0.8 + smoothstep(0.1, 0.55, cobble.g) * 0.28);
          color = mix(color, mix(uEarth[0] * 0.5, stone, gap), cobbled);
        }
        gl_FragColor = vec4(color * daylight(baked, vCloud), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry((maxX - minX) * 2, (maxZ - minZ) * 2, 80, 80).rotateX(-Math.PI / 2), material);
  ground.name = 'meadow-ground';
  ground.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  ground.userData.castsNoShade = true;
  // After everything that stands on it, so nobody pays for ground that is hidden.
  ground.renderOrder = 1;
  return ground;
}

// Tufts sway together as gusts cross the field. The vertex shader hides those
// that would stand on a path. `grow(x, z)` says how tall grass gets at a spot,
// where 1 is usual and 0 is none.
function* createGrass(uniforms, { west: fromX, east: toX, north: fromZ, south: toZ, square, tufts, seed, blossoms: petals, grow }) {
  const random = createRandom(seed);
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
    name: 'meadow-grass',
    fog: true,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aRoot;    // x, z, height, turn
      attribute vec4 aBlossom; // rgb, 1 for a flower
      attribute float aHead;
      uniform vec4 uShadeArea;
      uniform float uFlat;
      varying vec3 vColor;
      #include <common>
      #include <fog_pars_vertex>
      ${MEADOW}
      void main() {
        vec4 baked = texture2D(uShade, (aRoot.xy - uShadeArea.xy) * uShadeArea.zw);
        vec4 broad = texture2D(uNoise, aRoot.xy * 0.031);
        float size = aRoot.z * (1.0 - smoothstep(0.1, 0.24, baked.a)) * (1.0 - smoothstep(0.8, 0.96, baked.g));
        float c = cos(aRoot.w);
        float s = sin(aRoot.w);
        vec3 at = position * mix(1.0, aBlossom.w, aHead);
        at.xz = mat2(c, s, -s, c) * at.xz;
        at *= vec3(size * 1.25, size * (1.0 - uFlat), size * 1.25);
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
  group.name = 'meadow-grass';
  const color = new THREE.Color();
  // In squares, so only the field in view is drawn.
  for (let west = fromX; west < toX; west += square) {
    for (let north = fromZ; north < toZ; north += square) {
      const roots = [];
      const blossoms = [];
      for (let tuft = 0; tuft < tufts; tuft += 1) {
        const [x, z] = [west + random() * square, north + random() * square];
        // Grass grows in drifts, not evenly.
        const drift = Math.sin(x * 0.55 + Math.sin(z * 0.4) * 1.6) + Math.sin(z * 0.62 + Math.sin(x * 0.33) * 1.9);
        if (drift < -0.75 + random() * 1.5) continue;
        const height = grow(x, z);
        if (height === 0) continue;
        const flower = drift > 1.05 && random() < 0.3;
        roots.push(x, z, ((flower ? 0.55 : 0.42) + random() * 0.36) * height, random() * Math.PI * 2);
        color.setHex(petals[Math.floor(random() * petals.length)]);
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
      yield;
    }
  }
  return group;
}

// `palette` holds linear colors: three for grass, two each for fallen leaves, bare
// earth, and paving. `light` holds the sky, the sun or moon, and the lamps. Every
// `yield` is a place to pause.
export function* createMeadow({ shade, noise, area, light, palette, field }) {
  const time = { value: 0 };
  const colors = (list) => ({ value: list.map((color) => new THREE.Vector3(...color)) });
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    ...shade.uniforms,
    uNoise: { value: noise },
    uSky: { value: light.sky },
    uSun: { value: light.sun },
    uLamp: { value: light.lamp },
    uTime: time,
    uGrass: colors(palette.grass),
    uLeaves: colors(palette.leaves),
    uEarth: colors(palette.earth),
    uStone: colors(palette.stone),
    uFlat: { value: 0 },
  };
  const ground = createGround(uniforms, area);
  yield;
  const grass = yield* createGrass(uniforms, field);
  return {
    ground,
    grass,
    sway(elapsed) {
      time.value = elapsed;
    },
    // From 0 to 1, when none of it stands and none of it is drawn.
    flatten(amount) {
      uniforms.uFlat.value = amount;
      for (const field of grass.children) field.visible = amount < 1;
    },
  };
}
