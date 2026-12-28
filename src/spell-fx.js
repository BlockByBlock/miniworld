import * as THREE from 'three';

// The particle engine behind every ability effect.
//
// All sprites share one draw call and one 31 KB texture, and all crystals and
// rocks share a second. A particle is written to the GPU once, when it is
// emitted; the vertex shader moves it from there, so nothing is allocated or
// recalculated per frame. When a buffer is full the oldest particle is replaced.

const SPRITE_CAPACITY = 700;
const CHUNK_CAPACITY = 64;
// A clock of a few thousand seconds would cost float precision on the GPU.
const CLOCK_WRAP = 1000;

// Tiles of public/assets/vfx/particles.webp, row by row.
export const TILE = Object.freeze({
  glow: 0, grit: 1, blast: 2, flame: 3,
  flare: 4, disc: 5, ring: 6, rune: 7,
  burst: 8, crescent: 9, smoke: 10, arcs: 11,
  bolt: 12, star: 13, streak: 14, swirl: 15,
});

// How a sprite faces: the camera, the floor, its own direction of travel, or
// upright like a pillar.
export const FACING = Object.freeze({ camera: 0, floor: 1, travel: 2, upright: 3 });

const SPRITE_VERT = /* glsl */ `
  attribute vec4 aOrigin;   // xyz, birth
  attribute vec4 aVelocity; // xyz, life
  attribute vec4 aSize;     // start, end, turn, spin
  attribute vec4 aMotion;   // gravity, drag, tile * 4 + facing, height / width
  attribute vec4 aColor;    // rgb, alpha
  attribute vec4 aFade;     // rgb at the end, additive
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vColor;
  varying vec2 vLook; // additive, age

  void main() {
    float age = uTime - aOrigin.w;
    float t = age / aVelocity.w;
    if (age < 0.0 || t >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float drag = aMotion.y;
    float reach = drag > 0.001 ? (1.0 - exp(-drag * age)) / drag : age;
    vec3 center = aOrigin.xyz + aVelocity.xyz * reach;
    center.y -= 0.5 * aMotion.x * age * age;
    if (aMotion.x > 0.0) center.y = max(center.y, 0.2);

    float facing = mod(aMotion.z, 4.0);
    float tile = floor(aMotion.z / 4.0 + 0.01);
    float grow = 1.0 - (1.0 - t) * (1.0 - t);
    float size = mix(aSize.x, aSize.y, grow);
    float turn = aSize.z + aSize.w * age;
    vec2 corner = position.xy * vec2(size, size * aMotion.w);
    float c = cos(turn);
    float s = sin(turn);

    vec4 view;
    if (facing < 0.5) {
      view = viewMatrix * vec4(center, 1.0);
      view.xy += mat2(c, s, -s, c) * corner;
      // Lean towards the camera so floors and bodies do not slice the sprite.
      view.z += min(size * 0.35, 0.6);
    } else if (facing < 1.5) {
      corner = mat2(c, s, -s, c) * corner;
      view = viewMatrix * vec4(center + vec3(corner.x, 0.0, -corner.y), 1.0);
    } else if (facing < 2.5) {
      vec3 heading = aVelocity.xyz * exp(-drag * age) - vec3(0.0, aMotion.x * age, 0.0);
      view = viewMatrix * vec4(center, 1.0);
      vec2 along = (viewMatrix * vec4(heading, 0.0)).xy;
      along = length(along) > 0.001 ? normalize(along) : vec2(0.0, 1.0);
      view.xy += vec2(along.y, -along.x) * corner.x + along * corner.y;
    } else {
      vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
      view = viewMatrix * vec4(center + right * corner.x + vec3(0.0, corner.y + size * abs(aMotion.w) * 0.5, 0.0), 1.0);
    }
    gl_Position = projectionMatrix * view;

    vec2 cell = vec2(mod(tile, 4.0), 3.0 - floor(tile / 4.0));
    vUv = (cell + position.xy + 0.5) / 4.0;
    float envelope = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.45, 1.0, t));
    vColor = vec4(mix(aColor.rgb, aFade.rgb, t), aColor.a * envelope);
    vLook = vec2(aFade.w, t);
  }
`;

// Light and smoke blend in the same draw: the output is premultiplied, and
// "additive" only decides how much of the background it hides.
const SPRITE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uAtlas;
  varying vec2 vUv;
  varying vec4 vColor;
  varying vec2 vLook;

  void main() {
    float shape = texture2D(uAtlas, vUv).r;
    // Thin parts burn away first, so flames and smoke break up as they die.
    float body = shape * smoothstep(vLook.y * 0.35 - 0.12, vLook.y * 0.35 + 0.16, shape);
    float alpha = body * vColor.a;
    if (alpha < 0.004) discard;
    vec3 color = mix(vColor.rgb, vec3(1.0, 0.98, 0.94), pow(shape, 5.0) * 0.38 * vLook.x);
    gl_FragColor = vec4(color * alpha * (1.0 + vLook.x * 0.08), alpha * (1.0 - vLook.x));
  }
`;

const CHUNK_VERT = /* glsl */ `
  attribute vec4 aOrigin;   // xyz, birth
  attribute vec4 aVelocity; // xyz, life
  attribute vec4 aShape;    // width, height, gravity, spin (0 = rooted in the floor)
  attribute vec4 aLean;     // axis x, axis z, angle, glow
  attribute vec3 aColor;
  uniform float uTime;
  varying vec3 vColor;

  vec3 rotate(vec3 v, vec3 axis, float angle) {
    return v * cos(angle) + cross(axis, v) * sin(angle) + axis * dot(axis, v) * (1.0 - cos(angle));
  }

  void main() {
    float age = uTime - aOrigin.w;
    float t = age / aVelocity.w;
    if (age < 0.0 || t >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    bool rooted = aShape.w == 0.0;
    float rise = min(age / 0.16, 1.0);
    // Spikes shoot up, overshoot a little, and sink back at the end.
    float grown = rooted
      ? (1.0 - pow(1.0 - rise, 3.0)) * (1.0 + 0.22 * sin(rise * 3.14159)) * (1.0 - smoothstep(0.78, 1.0, t))
      : 1.0 - smoothstep(0.7, 1.0, t);
    vec3 axis = normalize(vec3(aLean.x, 0.001, aLean.y));
    vec3 local = position * vec3(aShape.x, aShape.y, aShape.x) * (rooted ? vec3(1.0, grown, 1.0) : vec3(grown));
    if (!rooted) local.y -= aShape.y * grown * 0.5;
    float angle = aLean.z + aShape.w * age;
    vec3 world = rotate(local, axis, angle) + aOrigin.xyz + aVelocity.xyz * age;
    world.y -= 0.5 * aShape.z * age * age;
    if (!rooted) world.y = max(world.y, 0.22);
    vec3 facet = rotate(normalize(normal / vec3(aShape.x, aShape.y, aShape.x)), axis, angle);
    float light = 0.42 + 0.58 * max(dot(facet, normalize(vec3(-0.35, 0.8, 0.45))), 0.0);
    // Glowing crystals are deep at the root and pale at the tip.
    vec3 deep = aColor * aColor * 0.62;
    vec3 lit = mix(deep, aColor, smoothstep(0.0, 0.7, position.y)) * (0.55 + light * 0.62) + vec3(0.22) * smoothstep(0.6, 1.0, position.y);
    vColor = mix(aColor * light, lit, aLean.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const CHUNK_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  void main() {
    gl_FragColor = vec4(vColor, 1.0);
  }
`;

// A five-sided crystal: a stout root and a long sharp tip. Height 1.
function buildCrystalGeometry() {
  const rings = [[0, 0.42], [0.24, 0.5], [1, 0]];
  const positions = [];
  const point = ([y, radius], side) => {
    const angle = (side / 5) * Math.PI * 2;
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  };
  for (let side = 0; side < 5; side += 1) {
    const [low, high, tip] = rings;
    positions.push(...point(low, side), ...point(high, side), ...point(high, side + 1));
    positions.push(...point(low, side), ...point(high, side + 1), ...point(low, side + 1));
    positions.push(...point(high, side), ...point(tip, side), ...point(high, side + 1));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function instanced(base, names, capacity) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', base.getAttribute('position'));
  if (base.getAttribute('normal')) geometry.setAttribute('normal', base.getAttribute('normal'));
  if (base.index) geometry.setIndex(base.index);
  const attributes = names.map(([name, size]) => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  });
  geometry.instanceCount = 0;
  return { geometry, attributes };
}

// Hands out instances, uploads only the ones written since the last frame, and
// draws no further than the last one still alive. It starts over from the front
// as soon as the front is free, and replaces the oldest when the buffer is full.
function createRing({ geometry, attributes }, capacity) {
  const deaths = new Float64Array(capacity);
  let next = 0;
  let written = [];

  function claim(now, death) {
    if (next >= capacity || (next >= geometry.instanceCount && deaths[0] <= now)) next = 0;
    const index = next;
    next += 1;
    deaths[index] = death;
    geometry.instanceCount = Math.max(geometry.instanceCount, next);
    const last = written.at(-1);
    if (last && last.end === index) last.end = next;
    else written.push({ start: index, end: next });
    return index;
  }

  function flush(now) {
    while (geometry.instanceCount > 0 && deaths[geometry.instanceCount - 1] <= now) geometry.instanceCount -= 1;
    if (written.length === 0) return;
    for (const attribute of attributes) {
      attribute.clearUpdateRanges();
      for (const { start, end } of written) attribute.addUpdateRange(start * attribute.itemSize, (end - start) * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    written = [];
  }

  function clear() {
    deaths.fill(0);
    next = 0;
    written = [];
    geometry.instanceCount = 0;
  }

  return { claim, clear, flush };
}

export function createSpellFx(atlas) {
  atlas.colorSpace = THREE.NoColorSpace;
  const time = { value: 0 };
  const group = new THREE.Group();
  group.name = 'spell-fx';

  const plane = new THREE.PlaneGeometry(1, 1);
  const spriteData = instanced(plane, [
    ['aOrigin', 4], ['aVelocity', 4], ['aSize', 4], ['aMotion', 4], ['aColor', 4], ['aFade', 4],
  ], SPRITE_CAPACITY);
  const sprites = new THREE.Mesh(spriteData.geometry, new THREE.ShaderMaterial({
    name: 'spell-sprites',
    uniforms: { uTime: time, uAtlas: { value: atlas } },
    vertexShader: SPRITE_VERT,
    fragmentShader: SPRITE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  }));
  sprites.frustumCulled = false;
  sprites.renderOrder = 5;

  const chunkData = instanced(buildCrystalGeometry(), [
    ['aOrigin', 4], ['aVelocity', 4], ['aShape', 4], ['aLean', 4], ['aColor', 3],
  ], CHUNK_CAPACITY);
  const chunks = new THREE.Mesh(chunkData.geometry, new THREE.ShaderMaterial({
    name: 'spell-chunks',
    uniforms: { uTime: time },
    vertexShader: CHUNK_VERT,
    fragmentShader: CHUNK_FRAG,
  }));
  chunks.frustumCulled = false;
  group.add(chunks, sprites);

  const spriteRing = createRing(spriteData, SPRITE_CAPACITY);
  const chunkRing = createRing(chunkData, CHUNK_CAPACITY);
  const from = new THREE.Color();
  const to = new THREE.Color();
  // Colors go to the screen as written, because these shaders skip tone mapping.
  const read = (target, color) => target.set(color).convertLinearToSRGB();

  function sprite({
    tile = TILE.glow, facing = FACING.camera, x, y, z, vx = 0, vy = 0, vz = 0, delay = 0, life = 0.6,
    size = 0.4, end = size, turn = 0, spin = 0, gravity = 0, drag = 0, stretch = 1,
    color = 0xffffff, fade = color, alpha = 1, additive = 1,
  }) {
    const index = spriteRing.claim(time.value, time.value + delay + life);
    const [origin, velocity, sizes, motion, colors, fades] = spriteData.attributes;
    read(from, color);
    read(to, fade);
    origin.setXYZW(index, x, y, z, time.value + delay);
    velocity.setXYZW(index, vx, vy, vz, life);
    sizes.setXYZW(index, size, end, turn, spin);
    motion.setXYZW(index, gravity, drag, tile * 4 + facing, stretch);
    colors.setXYZW(index, from.r, from.g, from.b, alpha);
    fades.setXYZW(index, to.r, to.g, to.b, additive);
  }

  // A crystal rooted in the floor, or with `spin`, a chunk flying through the air.
  function chunk({
    x, y, z, vx = 0, vy = 0, vz = 0, delay = 0, life = 1, width = 0.3, height = 1,
    gravity = 0, spin = 0, leanX = 0, leanZ = 1, lean = 0, glow = 1, color = 0xbfeeff,
  }) {
    const index = chunkRing.claim(time.value, time.value + delay + life);
    const [origin, velocity, shape, leaning, colors] = chunkData.attributes;
    read(from, color);
    origin.setXYZW(index, x, y, z, time.value + delay);
    velocity.setXYZW(index, vx, vy, vz, life);
    shape.setXYZW(index, width, height, gravity, spin);
    leaning.setXYZW(index, leanX, leanZ, lean, glow);
    colors.setXYZ(index, from.r, from.g, from.b);
  }

  function clear() {
    spriteRing.clear();
    chunkRing.clear();
  }

  return {
    group,
    sprite,
    chunk,
    clear,
    update(delta) {
      time.value += delta;
      if (time.value > CLOCK_WRAP) {
        time.value = 0;
        clear();
      }
      spriteRing.flush(time.value);
      chunkRing.flush(time.value);
    },
  };
}

const WARD_VERT = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vToCamera;
  varying vec3 vLocal;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vToCamera = normalize(-view.xyz);
    vLocal = position;
    gl_Position = projectionMatrix * view;
  }
`;

// A glassy dome of hexagon plates. It snaps together from the feet up, flares
// where it is hit, and flickers when it is about to end.
const WARD_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uBuild;
  uniform float uHit;
  uniform float uEnding;
  uniform vec3 uColor;
  varying vec3 vNormalView;
  varying vec3 vToCamera;
  varying vec3 vLocal;

  float hexEdge(vec2 p) {
    const vec2 s = vec2(1.0, 1.7320508);
    vec4 cell = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
    vec4 h = vec4(p - cell.xy * s, p - (cell.zw + 0.5) * s);
    vec2 q = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw);
    return 0.5 - max(dot(q, s * 0.5), q.x);
  }

  void main() {
    float height = vLocal.y * 0.5 + 0.5;
    if (height > uBuild) discard;
    float rim = pow(1.0 - abs(dot(vNormalView, vToCamera)), 2.4);
    vec2 sheet = vec2(atan(vLocal.x, vLocal.z) * 2.2282, vLocal.y * 3.1);
    float lines = 1.0 - smoothstep(0.015, 0.075, hexEdge(sheet));
    float sweep = smoothstep(0.16, 0.0, abs(fract(height - uTime * 0.42) - 0.5));
    float seam = smoothstep(0.12, 0.0, uBuild - height) * step(uBuild, 1.02);
    float flicker = mix(1.0, 0.45 + 0.55 * step(0.5, fract(uTime * 7.0)), uEnding);
    float alpha = (rim * 0.75 + lines * (0.16 + sweep * 0.5 + uHit * 0.7) + seam + uHit * 0.16 + 0.025) * flicker;
    vec3 color = mix(uColor, vec3(1.0), clamp(rim * 0.35 + seam * 0.7 + uHit * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92));
  }
`;

export function createWardDome(color = 0xb58cff) {
  const uniforms = {
    uTime: { value: 0 },
    uBuild: { value: 1.1 },
    uHit: { value: 0 },
    uEnding: { value: 0 },
    uColor: { value: new THREE.Color(color).convertLinearToSRGB() },
  };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
    name: 'ward-dome',
    uniforms,
    vertexShader: WARD_VERT,
    fragmentShader: WARD_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  mesh.name = 'ward-dome';
  mesh.visible = false;
  mesh.renderOrder = 6;
  mesh.scale.set(1.12, 1.32, 1.12);

  return {
    mesh,
    activate() {
      uniforms.uBuild.value = 0;
      uniforms.uHit.value = 0;
    },
    hit() {
      uniforms.uHit.value = 1;
    },
    update(delta, secondsLeft, position) {
      mesh.visible = secondsLeft > 0;
      if (!mesh.visible) return;
      mesh.position.set(position.x, position.y + 1.02, position.z);
      uniforms.uTime.value += delta;
      uniforms.uBuild.value = Math.min(1.2, uniforms.uBuild.value + delta * 4.2);
      uniforms.uHit.value = Math.max(0, uniforms.uHit.value - delta * 3.2);
      uniforms.uEnding.value = secondsLeft < 1.2 ? 1 : 0;
    },
  };
}
