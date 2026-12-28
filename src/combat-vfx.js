import * as THREE from 'three';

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
  varying vec2 vLocal;

  void main() {
    float r = length(vLocal);
    if (r > 1.0) discard;

    float edge = 1.0 - r;
    float rimSoft = 1.0 - smoothstep(0.0, 0.22, edge);
    float rimCore = 1.0 - smoothstep(0.015, 0.055, edge);

    float inside = 1.0 - smoothstep(uFill - 0.03, uFill + 0.03, r);
    float front = 1.0 - smoothstep(0.0, 0.11, abs(r - uFill));

    // Inward-flowing warning bands over the unfilled outer area.
    float band = fract(r * 4.2 + uTime * 1.45);
    float bands = smoothstep(0.0, 0.14, band) * (1.0 - smoothstep(0.24, 0.42, band)) * (1.0 - inside * 0.65);

    float alpha = 0.11 + inside * 0.26 + front * 0.44 + rimSoft * 0.22 + rimCore * 0.62 + bands * 0.09;
    alpha += uWarn * (0.12 + inside * 0.16);

    vec3 col = uColor * (0.78 + inside * 0.34 + rimCore * 0.52)
             + uAccent * (front * 0.68 + rimCore * 0.28 + uWarn * 0.24);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
  }
`;

const WHITE_COLOR = new THREE.Color(0xffffff);

export function createTelegraphPool(scene, capacity = 6) {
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

  function updateSlot(slot, progress, elapsed) {
    sharedTime.value = elapsed;
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    slot.uniforms.uFill.value = clamped;
    const warnPhase = clamped > 0.72 ? (clamped - 0.72) / 0.28 : 0;
    slot.uniforms.uWarn.value = warnPhase * (0.55 + 0.45 * Math.sin(elapsed * 28));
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

// Curved crescent ribbon geometry for sweeping melee steel slash arcs.
function buildSlashArcGeometry(innerRadius = 0.85, outerRadius = 1.95, spanAngle = Math.PI * 0.82, segments = 22) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const angle = (u - 0.5) * spanAngle;
    // Taper arc thickness slightly at the start and tip for a sharp blade profile.
    const taper = Math.sin(u * Math.PI);
    const rOut = innerRadius + (outerRadius - innerRadius) * (0.45 + 0.55 * Math.pow(taper, 0.45));
    const rIn = innerRadius + (outerRadius - innerRadius) * 0.14 * (1 - taper);
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const lift = Math.sin(angle) * 0.12;

    positions.push(sinA * rIn, lift, cosA * rIn);
    uvs.push(u, 0);
    positions.push(sinA * rOut, lift, cosA * rOut);
    uvs.push(u, 1);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

const SLASH_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Leading-edge + wake envelope modeled after World of ClaudeCraft's steel_sweep.ts.
const SLASH_FRAG = /* glsl */ `
  precision highp float;
  uniform float uAge;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    float head = clamp(uAge / 0.62, 0.0, 1.0) * 1.24 - 0.12;
    float lead = 1.0 - smoothstep(0.035, 0.20, abs(vUv.x - head));
    float wake = smoothstep(head - 0.68, head - 0.10, vUv.x)
               * (1.0 - smoothstep(head - 0.04, head + 0.08, vUv.x));
    float sweep = lead * 1.25 + wake * 0.62;

    // Bright crisp cutting edge near outer radius (vUv.y ~ 0.85), soft inner fade.
    float bladeEdge = smoothstep(0.0, 0.78, vUv.y) * (1.0 - smoothstep(0.9, 1.0, vUv.y));
    float coreLine = 1.0 - smoothstep(0.0, 0.14, abs(vUv.y - 0.84));
    float fadeOut = 1.0 - smoothstep(0.58, 1.0, uAge);

    float intensity = sweep * (bladeEdge * 0.82 + coreLine * 0.75) * fadeOut;
    if (intensity <= 0.01) discard;

    vec3 hotCore = mix(uColor, vec3(1.0, 0.98, 0.92), clamp(coreLine * 0.7 + lead * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(hotCore * (1.1 + lead * 0.5), clamp(intensity, 0.0, 0.92));
  }
`;

export function createSlashArcPool(scene, capacity = 5) {
  const sharedGeometry = buildSlashArcGeometry();
  const slots = [];
  let swingParity = 1;

  for (let i = 0; i < capacity; i += 1) {
    const uniforms = {
      uAge: { value: 1 },
      uColor: { value: new THREE.Color(0xf4ddb0) },
    };
    const material = new THREE.ShaderMaterial({
      name: 'sword-slash-arc',
      uniforms,
      vertexShader: SLASH_VERT,
      fragmentShader: SLASH_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(sharedGeometry, material);
    mesh.name = `sword-slash-arc-${i}`;
    mesh.visible = false;
    mesh.renderOrder = 4;
    scene.add(mesh);
    slots.push({ mesh, uniforms, life: 0, duration: 0.24, active: false });
  }

  function acquireSlot() {
    return slots.find((candidate) => !candidate.active) ?? slots[0];
  }

  function trigger(origin, facingY, colorHex = 0xf4ddb0) {
    const slot = acquireSlot();
    swingParity *= -1;
    slot.active = true;
    slot.life = 0;
    slot.duration = 0.24;
    slot.uniforms.uAge.value = 0;
    slot.uniforms.uColor.value.set(colorHex ?? 0xf4ddb0);
    slot.mesh.position.set(origin.x, origin.y + 1.06, origin.z);
    slot.mesh.rotation.set(0.18 * swingParity, facingY, 0.22 * swingParity);
    slot.mesh.scale.set(swingParity, 1, 1);
    slot.mesh.visible = true;
  }

  function triggerWhirlwind(origin, facingY, radius = 3.6, colorHex = 0xe59866) {
    const scale = Math.max(1, radius / 1.95);
    for (let index = 0; index < 2; index += 1) {
      const slot = acquireSlot();
      const dir = index === 0 ? 1 : -1;
      slot.active = true;
      slot.life = 0;
      slot.duration = 0.34;
      slot.uniforms.uAge.value = 0;
      slot.uniforms.uColor.value.set(colorHex ?? 0xe59866);
      slot.mesh.position.set(origin.x, origin.y + 1.04 + index * 0.08, origin.z);
      slot.mesh.rotation.set(0.05 * dir, facingY + index * Math.PI, 0.06 * dir);
      slot.mesh.scale.set(scale * dir, 1, scale);
      slot.mesh.visible = true;
    }
  }

  function update(delta) {
    for (const slot of slots) {
      if (!slot.active) continue;
      slot.life += delta;
      const progress = slot.life / slot.duration;
      if (progress >= 1) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }
      slot.uniforms.uAge.value = progress;
    }
  }

  function clear() {
    for (const slot of slots) {
      slot.active = false;
      slot.mesh.visible = false;
    }
  }

  function setPrewarmVisible(visible) {
    const first = slots[0];
    if (!first || first.active) return;
    first.mesh.position.set(0, visible ? -100 : 0, 0);
    first.uniforms.uAge.value = 0.35;
    first.mesh.visible = visible;
  }

  return {
    trigger,
    triggerWhirlwind,
    update,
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
        // Sword blade extends along local +Y in sword_1handed.glb.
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
    float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
    float along = 1.0 - vUv.x;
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
  const coreGeometry = new THREE.IcosahedronGeometry(0.18, 1);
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
    const core = new THREE.Mesh(coreGeometry, coreMaterial);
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

  function setPrewarmVisible(visible) {
    const first = slots[0];
    if (!first || first.inUse) return;
    first.root.position.set(0, visible ? -100 : 0, 0);
    first.root.visible = visible;
  }

  return {
    acquire,
    updateTime,
    release,
    clear,
    setPrewarmVisible,
  };
}

function mergeStaticGeometries(parts) {
  const positions = [];
  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();

  for (const part of parts) {
    const nonIndexed = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    pos.set(...(part.position ?? [0, 0, 0]));
    euler.set(...(part.rotation ?? [0, 0, 0]));
    quat.setFromEuler(euler);
    scale.set(...(part.scale ?? [1, 1, 1]));
    matrix.compose(pos, quat, scale);
    const attr = nonIndexed.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < attr.count; i += 1) {
      v.fromBufferAttribute(attr, i).applyMatrix4(matrix);
      positions.push(v.x, v.y, v.z);
    }
    if (nonIndexed !== part.geometry) nonIndexed.dispose();
    part.geometry.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.computeBoundingSphere();
  return merged;
}

function buildMergedFrostImpactShards() {
  const parts = [];
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    parts.push({
      geometry: new THREE.ConeGeometry(0.055, 0.36, 5),
      position: [Math.cos(angle) * 0.35, 0.22, Math.sin(angle) * 0.35],
      rotation: [Math.sin(angle) * 0.7, 0, Math.cos(angle) * 0.7],
    });
  }
  return mergeStaticGeometries(parts);
}

function buildMergedWardPlates() {
  const parts = [];
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    parts.push({
      geometry: new THREE.OctahedronGeometry(0.13, 0),
      position: [Math.cos(angle) * 0.82, Math.sin(angle * 2) * 0.13, Math.sin(angle) * 0.82],
      scale: [1, 1.7, 0.34],
    });
  }
  return mergeStaticGeometries(parts);
}

function makeAdditiveBasicMaterial(color, opacity) {
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  material.userData.baseOpacity = opacity;
  return material;
}

// Pre-allocated charge & impact spell pools so casting never creates or
// disposes geometries/materials mid-fight (zero GC & ANGLE upload hitches).
export function createSpellVisualPool(scene, { chargeCapacity = 2, impactCapacity = 6 } = {}) {
  const ringGeometry = new THREE.TorusGeometry(0.42, 0.036, 8, 28);
  ringGeometry.rotateX(Math.PI / 2);
  const accentRingGeometry = new THREE.TorusGeometry(0.28, 0.022, 6, 24);
  accentRingGeometry.rotateX(Math.PI / 2);
  const orbGeometry = new THREE.IcosahedronGeometry(0.16, 1);
  const haloGeometry = new THREE.SphereGeometry(0.28, 12, 8);
  const frostShardsGeometry = buildMergedFrostImpactShards();

  const chargeSlots = [];
  for (let i = 0; i < chargeCapacity; i += 1) {
    const root = new THREE.Group();
    root.name = `pooled-spell-charge-${i}`;
    root.visible = false;

    const ringMat = makeAdditiveBasicMaterial(0xff7a2a, 0.8);
    const ring = new THREE.Mesh(ringGeometry, ringMat);
    root.add(ring);

    const orbMat = makeAdditiveBasicMaterial(0xff7a2a, 0.9);
    const orb = new THREE.Mesh(orbGeometry, orbMat);
    orb.position.y = 0.08;
    root.add(orb);

    const haloMat = makeAdditiveBasicMaterial(0xff7a2a, 0.14);
    const halo = new THREE.Mesh(haloGeometry, haloMat);
    halo.position.y = 0.08;
    root.add(halo);

    const accentMat = makeAdditiveBasicMaterial(0xdaf5ff, 0.8);
    const accent = new THREE.Mesh(accentRingGeometry, accentMat);
    accent.visible = false;
    root.add(accent);

    scene.add(root);
    chargeSlots.push({
      root,
      ring,
      orb,
      halo,
      accent,
      materials: [ringMat, orbMat, haloMat, accentMat],
      colorMaterials: [ringMat, orbMat, haloMat],
      accentMat,
      anchorRoot: null,
      life: 0,
      maxLife: 0.35,
      active: false,
    });
  }

  const impactSlots = [];
  for (let i = 0; i < impactCapacity; i += 1) {
    const root = new THREE.Group();
    root.name = `pooled-spell-impact-${i}`;
    root.visible = false;

    const ringMat = makeAdditiveBasicMaterial(0xff7a2a, 0.8);
    const ring = new THREE.Mesh(ringGeometry, ringMat);
    root.add(ring);

    const flashMat = makeAdditiveBasicMaterial(0xff7a2a, 0.32);
    const flash = new THREE.Mesh(haloGeometry, flashMat);
    flash.position.y = 0.58;
    root.add(flash);

    const shardsMat = makeAdditiveBasicMaterial(0xdaf5ff, 0.78);
    const shards = new THREE.Mesh(frostShardsGeometry, shardsMat);
    shards.visible = false;
    root.add(shards);

    scene.add(root);
    impactSlots.push({
      root,
      ring,
      flash,
      shards,
      materials: [ringMat, flashMat, shardsMat],
      colorMaterials: [ringMat, flashMat],
      life: 0,
      maxLife: 0.46,
      startScale: 0.55,
      endScale: 2.35,
      active: false,
    });
  }

  function setSlotOpacity(materials, scale) {
    for (const material of materials) {
      material.opacity = (material.userData.baseOpacity ?? 1) * scale;
    }
  }

  function syncChargePosition(slot) {
    const anchor = slot.anchorRoot;
    if (!anchor) return;
    const yaw = anchor.rotation.y;
    slot.root.position.set(
      anchor.position.x + Math.sin(yaw) * 0.48,
      anchor.position.y + 1.14,
      anchor.position.z + Math.cos(yaw) * 0.48,
    );
  }

  function spawnCharge(style, duration, color, anchorRoot) {
    const slot = chargeSlots.find((candidate) => !candidate.active) ?? chargeSlots[0];
    slot.active = true;
    slot.anchorRoot = anchorRoot;
    slot.life = duration;
    slot.maxLife = Math.max(0.01, duration);
    const isHeal = style === 'heal';
    const isFreeze = style === 'frost';
    slot.ring.scale.setScalar(isHeal ? 1.18 : 1);
    slot.orb.scale.setScalar(isHeal ? 0.82 : 1);
    slot.halo.scale.setScalar(isHeal ? 0.88 : 1.07);
    for (const material of slot.colorMaterials) material.color.set(color);
    slot.accent.visible = isFreeze || isHeal;
    if (isFreeze) {
      slot.accentMat.color.setHex(0xdaf5ff);
      slot.accent.position.set(0, 0, 0);
      // The geometry already lies flat, so tip it upright to cross the main ring.
      slot.accent.rotation.set(0, 0, Math.PI / 2);
    } else if (isHeal) {
      slot.accentMat.color.setHex(0xc6f5d5);
      slot.accent.position.set(0, 0.32, 0);
      slot.accent.rotation.set(0, 0, 0);
    }
    slot.root.rotation.y = 0;
    slot.root.scale.setScalar(0.86);
    setSlotOpacity(slot.materials, 1);
    syncChargePosition(slot);
    slot.root.visible = true;
  }

  function spawnImpact(style, position, color) {
    const slot = impactSlots.find((candidate) => !candidate.active) ?? impactSlots[0];
    slot.active = true;
    slot.life = 0.46;
    slot.maxLife = 0.46;
    slot.startScale = 0.55;
    slot.endScale = 2.35;
    const isFreeze = style === 'frost';
    slot.ring.scale.setScalar(isFreeze ? 1.0 : 0.82);
    slot.flash.scale.setScalar(isFreeze ? 0.78 : 0.9);
    slot.shards.visible = isFreeze;
    for (const material of slot.colorMaterials) material.color.set(color);
    slot.root.position.set(position.x, position.y + 0.045, position.z);
    slot.root.rotation.y = 0;
    slot.root.scale.setScalar(slot.startScale);
    setSlotOpacity(slot.materials, 1);
    slot.root.visible = true;
  }

  function spawnAoeRing(position, radius, color, { isFrost = false } = {}) {
    const slot = impactSlots.find((candidate) => !candidate.active) ?? impactSlots[0];
    const targetScale = Math.max(1.2, radius / 0.42);
    slot.active = true;
    slot.life = 0.52;
    slot.maxLife = 0.52;
    slot.startScale = targetScale * 0.24;
    slot.endScale = targetScale;
    slot.ring.scale.setScalar(1);
    slot.flash.scale.setScalar(0.55);
    slot.shards.visible = isFrost;
    for (const material of slot.colorMaterials) material.color.set(color);
    slot.root.position.set(position.x, position.y + 0.06, position.z);
    slot.root.rotation.y = 0;
    slot.root.scale.setScalar(slot.startScale);
    setSlotOpacity(slot.materials, 1);
    slot.root.visible = true;
  }

  function update(delta) {
    for (const slot of chargeSlots) {
      if (!slot.active) continue;
      slot.life -= delta;
      if (slot.life <= 0) {
        slot.active = false;
        slot.anchorRoot = null;
        slot.root.visible = false;
        continue;
      }
      const progress = THREE.MathUtils.clamp(1 - slot.life / slot.maxLife, 0, 1);
      syncChargePosition(slot);
      slot.root.rotation.y += delta * 2.8;
      slot.root.scale.setScalar(0.86 + Math.sin(progress * Math.PI) * 0.18);
      setSlotOpacity(slot.materials, Math.min(1, 0.25 + (1 - progress) * 0.75));
    }
    for (const slot of impactSlots) {
      if (!slot.active) continue;
      slot.life -= delta;
      if (slot.life <= 0) {
        slot.active = false;
        slot.root.visible = false;
        continue;
      }
      const progress = THREE.MathUtils.clamp(1 - slot.life / slot.maxLife, 0, 1);
      slot.root.rotation.y += delta * 1.6;
      slot.root.scale.setScalar(slot.startScale + progress * (slot.endScale - slot.startScale));
      setSlotOpacity(slot.materials, Math.max(0, 1 - progress));
    }
  }

  function clear() {
    for (const slot of chargeSlots) {
      slot.active = false;
      slot.anchorRoot = null;
      slot.root.visible = false;
    }
    for (const slot of impactSlots) {
      slot.active = false;
      slot.root.visible = false;
    }
  }

  function setPrewarmVisible(visible) {
    const charge = chargeSlots[0];
    if (charge && !charge.active) {
      charge.root.position.set(0, visible ? -100 : 0, 0);
      charge.accent.visible = visible;
      charge.root.visible = visible;
    }
    const impact = impactSlots[0];
    if (impact && !impact.active) {
      impact.root.position.set(0, visible ? -100 : 0, 0);
      impact.shards.visible = visible;
      impact.root.visible = visible;
    }
  }

  return {
    spawnCharge,
    spawnImpact,
    spawnAoeRing,
    update,
    clear,
    setPrewarmVisible,
  };
}

// Single pre-allocated Ward visual (3 draw calls via merged orbit plates)
// toggled by visibility rather than rebuilt/disposed on every Ward cast.
export function createWardVisualPool(scene, color = 0xc9a6ff) {
  const root = new THREE.Group();
  root.name = 'ward-shell';
  root.visible = false;

  const shellMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.12,
    wireframe: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  shellMat.userData.baseOpacity = 0.12;
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), shellMat);
  root.add(shell);

  const ringGeo = new THREE.TorusGeometry(0.86, 0.035, 8, 28);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = makeAdditiveBasicMaterial(color, 0.8);
  root.add(new THREE.Mesh(ringGeo, ringMat));

  const platesMat = makeAdditiveBasicMaterial(0xe7d8ff, 0.52);
  const orbit = new THREE.Mesh(buildMergedWardPlates(), platesMat);
  root.add(orbit);

  const materials = [shellMat, ringMat, platesMat];
  scene.add(root);

  let active = false;
  let phase = 0;

  function activate(anchorPosition) {
    active = true;
    phase = 0;
    root.position.set(anchorPosition.x, anchorPosition.y + 1.02, anchorPosition.z);
    root.scale.setScalar(1);
    orbit.rotation.y = 0;
    root.visible = true;
  }

  function clear() {
    active = false;
    root.visible = false;
  }

  function update(delta, buffTimer, ended, anchorPosition) {
    if (!active) return;
    if (buffTimer <= 0 || ended) {
      clear();
      return;
    }
    phase += delta;
    root.position.set(anchorPosition.x, anchorPosition.y + 1.02, anchorPosition.z);
    orbit.rotation.y = phase * 0.8;
    root.scale.setScalar(1 + Math.sin(phase * 5) * 0.035);
    const alphaScale = 0.92 + Math.min(0.18, buffTimer / 40);
    for (const material of materials) {
      material.opacity = (material.userData.baseOpacity ?? 1) * alphaScale;
    }
  }

  function setPrewarmVisible(visible) {
    if (active) return;
    root.position.set(0, visible ? -100 : 0, 0);
    root.visible = visible;
  }

  return {
    activate,
    clear,
    update,
    setPrewarmVisible,
  };
}
