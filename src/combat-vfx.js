import * as THREE from 'three';
import { SIGIL, sheetCell } from './spell-shapes.js';

const TELEGRAPH_VERT = /* glsl */ `
  varying vec2 vLocal;
  void main() {
    vLocal = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Radial cast-progress floor telegraph inspired by World of ClaudeCraft's
// floor_telegraph/telegraph_material.ts: expanding interior fill, crisp double
// boundary rim, bright leading wavefront, inward energy bands, and warning pulse.
const TELEGRAPH_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uFill;
  uniform float uWarn;
  uniform vec3 uColor;
  uniform vec3 uAccent;
  uniform sampler2D uSheet;
  varying vec2 vLocal;

  void main() {
    float r = length(vLocal);
    if (r > 1.0) discard;

    // The Order's eye, turning slowly and lighting up as the blow comes near.
    float turn = uTime * 0.35;
    vec2 at = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * vLocal;
    float mark = texture2D(uSheet, (${sheetCell(SIGIL.void)} + at * 0.48 + 0.5) / vec2(4.0, 3.0)).r;

    float edge = 1.0 - r;
    float rimSoft = 1.0 - smoothstep(0.0, 0.22, edge);
    float rimCore = 1.0 - smoothstep(0.015, 0.055, edge);

    float inside = 1.0 - smoothstep(uFill - 0.03, uFill + 0.03, r);
    float front = 1.0 - smoothstep(0.0, 0.11, abs(r - uFill));

    // Inward-flowing warning bands over the unfilled outer area.
    float band = fract(r * 4.2 + uTime * 1.45);
    float bands = smoothstep(0.0, 0.14, band) * (1.0 - smoothstep(0.24, 0.42, band)) * (1.0 - inside * 0.65);

    float alpha = 0.11 + inside * 0.26 + front * 0.44 + rimSoft * 0.22 + rimCore * 0.62 + bands * 0.09;
    alpha += uWarn * (0.12 + inside * 0.16) + mark * (0.2 + uFill * 0.55);

    vec3 col = uColor * (0.78 + inside * 0.34 + rimCore * 0.52)
             + uAccent * (front * 0.68 + rimCore * 0.28 + uWarn * 0.24 + mark * (0.3 + uFill * 0.6));
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
  }
`;

const WHITE_COLOR = new THREE.Color(0xffffff);

export function createTelegraphPool(scene, sigils, capacity = 6) {
  const sharedGeometry = new THREE.PlaneGeometry(2, 2);
  sharedGeometry.rotateX(-Math.PI / 2);
  const sharedTime = { value: 0 };
  const slots = [];

  for (let i = 0; i < capacity; i += 1) {
    const uniforms = {
      uTime: sharedTime,
      uFill: { value: 0 },
      uWarn: { value: 0 },
      uColor: { value: new THREE.Color(0xc44743) },
      uAccent: { value: new THREE.Color(0xffbfa8) },
      uSheet: { value: sigils },
    };
    const material = new THREE.ShaderMaterial({
      name: 'combat-telegraph-shader',
      uniforms,
      vertexShader: TELEGRAPH_VERT,
      fragmentShader: TELEGRAPH_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(sharedGeometry, material);
    mesh.name = `combat-telegraph-${i}`;
    mesh.visible = false;
    mesh.renderOrder = 2;
    scene.add(mesh);
    slots.push({ mesh, uniforms, inUse: false });
  }

  function acquire({ position, radius, color }) {
    const slot = slots.find((candidate) => !candidate.inUse);
    if (!slot) return null;
    slot.inUse = true;
    slot.uniforms.uFill.value = 0;
    slot.uniforms.uWarn.value = 0;
    slot.uniforms.uColor.value.set(color);
    slot.uniforms.uAccent.value.set(color).lerp(WHITE_COLOR, 0.58);
    slot.mesh.position.set(position.x, 0.174, position.z);
    slot.mesh.scale.set(radius, 1, radius);
    slot.mesh.visible = true;
    return slot;
  }

  // `steady` keeps the final warning from pulsing.
  function updateSlot(slot, progress, elapsed, steady = false) {
    sharedTime.value = elapsed;
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    slot.uniforms.uFill.value = clamped;
    const warnPhase = clamped > 0.72 ? (clamped - 0.72) / 0.28 : 0;
    slot.uniforms.uWarn.value = warnPhase * (steady ? 0.8 : 0.55 + 0.45 * Math.sin(elapsed * 28));
  }

  function release(slot) {
    if (!slot) return;
    slot.inUse = false;
    slot.mesh.visible = false;
  }

  function clear() {
    for (const slot of slots) release(slot);
  }

  function setPrewarmVisible(visible) {
    const first = slots[0];
    if (!first || first.inUse) return;
    first.mesh.position.set(0, visible ? -100 : 0, 0);
    first.mesh.visible = visible;
  }

  return {
    acquire,
    updateSlot,
    release,
    clear,
    setPrewarmVisible,
  };
}

// Lightweight 16-spark GPU particle strip attached to the drawn sword blade
// whenever an equipment relic is active.
export function createRelicBladeSparks() {
  const count = 16;
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    seeds[i * 3] = i / count;
    seeds[i * 3 + 1] = ((i * 73) % 100) / 100;
    seeds[i * 3 + 2] = ((i * 41) % 100) / 100;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 3));

  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xf4ddb0) },
  };
  const material = new THREE.ShaderMaterial({
    name: 'relic-blade-sparks',
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      varying float vAlpha;
      void main() {
        float life = fract(uTime * 1.15 + aSeed.x);
        float angle = aSeed.y * 6.2831853 + uTime * 3.4;
        float radius = 0.05 + life * 0.14;
        // Climbs local +Y. The actor turns that to point along its weapon.
        vec3 p = vec3(
          cos(angle) * radius,
          0.2 + aSeed.z * 0.95 + life * 0.18,
          sin(angle) * radius
        );
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(44.0 / max(1.0, -mv.z), 2.0, 9.0);
        vAlpha = sin(3.14159265 * life) * 0.9;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float core = pow(1.0 - d, 2.0);
        vec3 col = mix(uColor, vec3(1.0), core * 0.55);
        gl_FragColor = vec4(col * 1.3, core * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'relic-blade-sparks';
  points.visible = false;
  points.frustumCulled = false;
  points.renderOrder = 4;

  return {
    object: points,
    setColor(color) {
      if (!color) {
        points.visible = false;
        return;
      }
      uniforms.uColor.value.set(color);
      points.visible = true;
    },
    update(elapsed) {
      if (points.visible) uniforms.uTime.value = elapsed;
    },
  };
}

// Crossed tapered ribbon wake for pooled Fire & Frostbolt projectiles (1 draw).
function buildProjectileTrailGeometry(length = 1.6, width = 0.34) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const planes = [
    [1, 0],
    [0, 1],
  ];
  let vertexBase = 0;
  for (const [ax, ay] of planes) {
    // u = 0 at core (z = 0), u = 1 at tail tip (z = -length).
    // Taper width to a sharp point at the tail.
    const halfHead = width * 0.5;
    const halfTail = width * 0.08;
    positions.push(
      -ax * halfHead, -ay * halfHead, 0,
      ax * halfHead, ay * halfHead, 0,
      -ax * halfTail, -ay * halfTail, -length,
      ax * halfTail, ay * halfTail, -length,
    );
    uvs.push(0, 0, 0, 1, 1, 0, 1, 1);
    indices.push(
      vertexBase, vertexBase + 1, vertexBase + 2,
      vertexBase + 1, vertexBase + 3, vertexBase + 2,
    );
    vertexBase += 4;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

const TRAIL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TRAIL_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  varying vec2 vUv;

  void main() {
    float across = max(1.0 - abs(vUv.y * 2.0 - 1.0), 0.0);
    float along = max(1.0 - vUv.x, 0.0);
    float flutter = 0.72 + 0.28 * sin(vUv.x * 16.0 - uTime * 24.0 + vUv.y * 5.0);
    float shape = pow(across, 1.35) * pow(along, 1.45) * flutter;
    if (shape <= 0.01) discard;
    vec3 col = mix(uColor, uCoreColor, clamp(pow(across * along, 1.2) * 1.4, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.3, clamp(shape * 0.92, 0.0, 0.95));
  }
`;

const PROJECTILE_PALETTES = {
  fire: { core: 0xffe49a, shell: 0xff6e1f, trail: 0xff7a22, trailCore: 0xfff0b3 },
  frost: { core: 0xe8f9ff, shell: 0x62cbff, trail: 0x5cc4ff, trailCore: 0xecfbff },
  arrow: { core: 0xfff1cf, shell: 0xd8b98a, trail: 0xcaa873, trailCore: 0xfff6df },
  silence: { core: 0xe4fff4, shell: 0x5fd6b0, trail: 0x58c9a5, trailCore: 0xe9fff7 },
};

export function createProjectilePool(scene, capacity = 4) {
  const shapes = {
    fire: new THREE.IcosahedronGeometry(0.2, 1),
    frost: new THREE.OctahedronGeometry(0.17, 0).scale(1, 1, 3),
    // A crossbow bolt, pointing along its flight.
    arrow: new THREE.ConeGeometry(0.045, 0.75, 5).rotateX(Math.PI / 2),
  };
  shapes.silence = shapes.arrow;
  const trailGeometry = buildProjectileTrailGeometry();
  const sharedTime = { value: 0 };
  const slots = [];

  for (let i = 0; i < capacity; i += 1) {
    const root = new THREE.Group();
    root.name = `pooled-spell-projectile-${i}`;
    root.visible = false;

    const coreMaterial = new THREE.MeshBasicMaterial({
      color: 0xffe49a,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(shapes.fire, coreMaterial);
    core.renderOrder = 4;
    root.add(core);

    const trailUniforms = {
      uTime: sharedTime,
      uColor: { value: new THREE.Color(0xff7a22) },
      uCoreColor: { value: new THREE.Color(0xfff0b3) },
    };
    const trailMaterial = new THREE.ShaderMaterial({
      name: 'spell-projectile-trail',
      uniforms: trailUniforms,
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const trail = new THREE.Mesh(trailGeometry, trailMaterial);
    trail.renderOrder = 3;
    root.add(trail);

    scene.add(root);
    slots.push({
      root,
      core,
      coreMaterial,
      trailUniforms,
      inUse: false,
    });
  }

  function acquire(projectile, startPosition) {
    const slot = slots.find((candidate) => !candidate.inUse);
    if (!slot) return null;
    const palette = PROJECTILE_PALETTES[projectile];
    slot.inUse = true;
    slot.core.geometry = shapes[projectile];
    slot.coreMaterial.color.setHex(palette.core);
    slot.trailUniforms.uColor.value.setHex(palette.trail);
    slot.trailUniforms.uCoreColor.value.setHex(palette.trailCore);
    slot.root.position.copy(startPosition);
    slot.root.scale.setScalar(1);
    slot.root.visible = true;
    return slot;
  }

  function updateTime(elapsed) {
    sharedTime.value = elapsed;
  }

  function release(slot) {
    if (!slot) return;
    slot.inUse = false;
    slot.root.visible = false;
  }

  function clear() {
    for (const slot of slots) release(slot);
  }

  // Shows one slot per shape, so none is uploaded in the middle of a fight.
  function setPrewarmVisible(visible) {
    Object.values(shapes).forEach((shape, index) => {
      const slot = slots[index];
      if (slot.inUse) return;
      slot.core.geometry = shape;
      slot.root.position.set(0, visible ? -100 : 0, 0);
      slot.root.visible = visible;
    });
  }

  return {
    acquire,
    updateTime,
    release,
    clear,
    setPrewarmVisible,
  };
}
