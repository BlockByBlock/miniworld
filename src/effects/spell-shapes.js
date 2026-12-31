import * as THREE from 'three';
import { createRing, instanced } from './instance-ring.js';

// The large shapes behind the abilities: sigils drawn on the ground, and
// volumes of fire, ice, and wind. Each kind is a single draw call.

const DECAL_CAPACITY = 96;
const VOLUME_CAPACITY = 44;

// Designs of public/assets/vfx/sigils.webp, row by row (tools/paint-magic.py).
export const SIGIL = Object.freeze({
  fire: 0, frost: 1, ward: 2, life: 3,
  blood: 4, pack: 5, glory: 6, cracks: 7,
  rime: 8, void: 9, hush: 10, scorch: 11,
  shield: 12, thorns: 13, arrows: 14, mirror: 15,
});

// Where a design sits in the sheet, as a GLSL vector for other shaders.
export const sheetCell = (design) => `vec2(${(design % 4).toFixed(1)}, ${(3 - Math.floor(design / 4)).toFixed(1)})`;

// How a decal appears: drawn around like a clock hand, spreading from the
// middle, or all at once.
export const REVEAL = Object.freeze({ sweep: 0, spread: 1, whole: 2 });

export const FORM = Object.freeze({ tube: 0, sphere: 1, dome: 2 });

const DECAL_VERT = /* glsl */ `
  attribute vec4 aOrigin; // xyz, birth
  attribute vec4 aSize;   // start, end, turn, spin
  attribute vec4 aLook;   // design, life, reveal, additive
  attribute vec4 aColor;  // rgb, alpha
  attribute vec4 aCore;   // rgb where the ink is thickest, seconds to appear
  attribute vec2 aStand;  // upright, follows the hero (1) or the eye of a storm (2)
  uniform float uTime;
  uniform vec3 uHero;
  uniform vec3 uEye;
  varying vec2 vUv;
  varying vec2 vAt;
  varying vec4 vColor;
  varying vec3 vCore;
  varying vec4 vLook; // shown so far, burnt away, reveal, additive
  varying float vHeat;

  void main() {
    float age = uTime - aOrigin.w;
    float t = age / aLook.y;
    if (age < 0.0 || t >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float shown = clamp(age / aCore.w, 0.0, 1.0);
    float size = mix(aSize.x, aSize.y, 1.0 - (1.0 - t) * (1.0 - t));
    vAt = position.xy * 2.0;
    vec3 world = aOrigin.xyz + (aStand.y > 1.5 ? uEye : uHero * aStand.y);
    float turn = aSize.z + (aStand.x > 0.5 ? 0.0 : aSize.w * age);
    float c = cos(turn);
    float s = sin(turn);
    if (aStand.x > 0.5) {
      // Upright, facing along the turn, and spinning like a wheel.
      float roll = aSize.w * age;
      vec2 wheel = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * position.xy * size;
      world += vec3(c * wheel.x, wheel.y, -s * wheel.x);
    } else {
      vec2 lying = mat2(c, s, -s, c) * position.xy * size;
      world += vec3(lying.x, 0.0, -lying.y);
    }
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
    vUv = (vec2(mod(aLook.x, 4.0), 3.0 - floor(aLook.x / 4.0)) + position.xy + 0.5) / 4.0;
    vColor = vec4(aColor.rgb, aColor.a * smoothstep(0.0, 0.05, t));
    vCore = aCore.rgb;
    // Holds its shape, then burns away at the very end.
    vLook = vec4(shown, clamp(1.0 - (aLook.y - age) / min(aLook.y * 0.7, 1.1), 0.0, 1.0), aLook.z, aLook.w);
    vHeat = exp(-max(age - aCore.w, 0.0) * 2.2);
  }
`;

const DECAL_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uSheet;
  uniform sampler2D uNoise;
  varying vec2 vUv;
  varying vec2 vAt;
  varying vec4 vColor;
  varying vec3 vCore;
  varying vec4 vLook;
  varying float vHeat;

  void main() {
    float ink = texture2D(uSheet, vUv).r;
    float reach = length(vAt);
    float front = 1.0;
    float edge = 0.0;
    if (vLook.z < 0.5) {
      float hand = atan(vAt.x, vAt.y) / 6.2831853 + 0.5;
      front = smoothstep(vLook.x * 1.12, vLook.x * 1.12 - 0.12, hand);
      edge = front * smoothstep(vLook.x * 1.12 - 0.2, vLook.x * 1.12, hand) * step(vLook.x, 0.99);
    } else if (vLook.z < 1.5) {
      front = smoothstep(vLook.x * 1.2, vLook.x * 1.2 - 0.2, reach);
      edge = front * smoothstep(vLook.x * 1.2 - 0.3, vLook.x * 1.2, reach) * step(vLook.x, 0.99);
    }
    // Lines burn away in patches instead of fading evenly.
    float grain = texture2D(uNoise, vAt * 0.21 + 0.5).r;
    float left = smoothstep(vLook.y * 1.3 - 0.34, vLook.y * 1.3 - 0.08, grain) * (1.0 - smoothstep(0.75, 1.0, vLook.y));
    float alpha = ink * front * left * vColor.a;
    if (alpha < 0.004) discard;
    float heat = clamp(pow(ink, 2.5) * vHeat + edge * 1.4, 0.0, 1.0);
    vec3 color = mix(vColor.rgb, vCore, heat);
    gl_FragColor = vec4(color * alpha * (1.0 + edge), alpha * (1.0 - vLook.w));
  }
`;

const VOLUME_VERT = /* glsl */ `
  attribute vec4 aOrigin;   // xyz, birth
  attribute vec4 aVelocity; // xyz, life
  attribute vec4 aForm;     // radius at start and end, height, form
  attribute vec4 aProfile;  // top width, bulge, twist, spin
  attribute vec4 aFlow;     // rise, coarseness, thickness, rim
  attribute vec4 aColor;    // rgb, alpha
  attribute vec4 aDeep;     // rgb where it thins out, additive
  attribute float aFollow;
  uniform float uTime;
  uniform vec3 uHero;
  uniform vec3 uEye;
  uniform sampler2D uNoise;
  varying vec2 vSheet;
  varying float vHeight;
  varying vec3 vNormal;
  varying vec3 vToCamera;
  varying vec4 vColor;
  varying vec4 vDeep;
  varying vec4 vLook; // worn away, thickness, rim, soft ends

  void main() {
    float age = uTime - aOrigin.w;
    float t = age / aVelocity.w;
    if (age < 0.0 || t >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float up = position.y;
    float grow = 1.0 - pow(1.0 - t, 3.0);
    float radius = mix(aForm.x, aForm.y, grow);
    float angle = position.x * 6.2831853 + aProfile.z * up + aProfile.w * age;
    vec2 out2 = vec2(sin(angle), cos(angle));
    vec3 local;
    vec3 normal;
    if (aForm.w < 0.5) {
      float width = mix(1.0, aProfile.x, up) + aProfile.y * sin(up * 3.14159265);
      // Rises out of the floor instead of appearing at full height.
      local = vec3(out2.x * radius * width, up * aForm.z * smoothstep(0.0, 0.14, t), out2.y * radius * width);
      normal = vec3(out2.x, 0.0, out2.y);
    } else {
      float tilt = aForm.w < 1.5 ? up * 3.14159265 : up * 1.5707963;
      float level = aForm.w < 1.5 ? -cos(tilt) : sin(tilt);
      float width = aForm.w < 1.5 ? sin(tilt) : cos(tilt);
      // Fire billows; a glassy shell stays smooth.
      // The poles are single points, so they stay where they are.
      radius *= 1.0 + (texture2D(uNoise, vec2(position.x, up * 0.5 + aOrigin.w * 0.3 - age * 0.2)).r - 0.45) * 0.62 * (1.0 - aFlow.w) * smoothstep(0.0, 0.35, width);
      local = vec3(out2.x * width * radius, level * radius * aForm.z, out2.y * width * radius);
      normal = normalize(vec3(out2.x * width, level, out2.y * width));
    }
    vec4 view = modelViewMatrix * vec4(aOrigin.xyz + aVelocity.xyz * age + (aFollow > 1.5 ? uEye : uHero * aFollow) + local, 1.0);
    vNormal = normalize((viewMatrix * vec4(normal, 0.0)).xyz);
    vToCamera = normalize(-view.xyz);
    gl_Position = projectionMatrix * view;
    vSheet = vec2(position.x * aFlow.y, up * aFlow.y * 0.55 - aFlow.x * age + aOrigin.w * 0.37);
    vHeight = up;
    vColor = vec4(aColor.rgb, aColor.a * smoothstep(0.0, 0.07, t));
    vDeep = aDeep;
    vLook = vec4(clamp(1.0 - (aVelocity.w - age) / min(aVelocity.w * 0.72, 0.9), 0.0, 1.0), aFlow.z, aFlow.w, aForm.w < 0.5 ? 1.0 : 0.0);
  }
`;

// Two layers of noise flow over the surface, and only the dense parts show. A
// volume dies by thinning out, so it tears apart instead of fading.
const VOLUME_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uNoise;
  varying vec2 vSheet;
  varying float vHeight;
  varying vec3 vNormal;
  varying vec3 vToCamera;
  varying vec4 vColor;
  varying vec4 vDeep;
  varying vec4 vLook;

  void main() {
    float density = texture2D(uNoise, vSheet).r * 0.62 + texture2D(uNoise, vSheet * vec2(2.0, 1.7) + 0.31).b * 0.38;
    float facing = abs(dot(normalize(vNormal), normalize(vToCamera)));
    // rim 0: a soft body that melts at its outline. rim 1: a thin glassy shell.
    float body = mix(smoothstep(0.0, 0.65, facing), 0.12 + pow(max(1.0 - facing, 0.0), 2.2) * 1.5, vLook.z);
    float ends = mix(1.0, (1.0 - smoothstep(0.45, 1.0, vHeight)) * smoothstep(-0.02, 0.06, vHeight), vLook.w);
    float gone = mix(1.0 - vLook.y, 1.05, vLook.x) + (1.0 - ends) * 0.35;
    float shape = smoothstep(gone * 0.72, gone * 0.72 + 0.24, density) * body * ends;
    float alpha = min(shape * vColor.a, 1.0);
    if (alpha < 0.004) discard;
    float heat = smoothstep(gone * 0.72 + 0.08, gone * 0.72 + 0.42, density);
    vec3 color = mix(vDeep.rgb, vColor.rgb, heat);
    color = mix(color, vec3(1.0, 0.98, 0.93), pow(heat, 3.0) * 0.55 * (1.0 - vLook.x));
    gl_FragColor = vec4(color * alpha, alpha * (1.0 - vDeep.a));
  }
`;

// A sheet of unit squares, bent into shape by the vertex shader: x runs around,
// y runs from the bottom to the top.
function buildSheet() {
  const geometry = new THREE.PlaneGeometry(1, 1, 40, 16);
  geometry.translate(0.5, 0.5, 0);
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  return geometry;
}

const premultiplied = {
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
};

// `time` is the clock shared with the sprites.
export function createSpellShapes({ time, sigils, noise }) {
  // One channel is enough for ink, and takes a quarter of the memory.
  sigils.colorSpace = THREE.NoColorSpace;
  sigils.format = THREE.RedFormat;
  const hero = { value: new THREE.Vector3() };
  const eye = { value: new THREE.Vector3() };
  const group = new THREE.Group();
  group.name = 'spell-shapes';

  const decalData = instanced(new THREE.PlaneGeometry(1, 1), [
    ['aOrigin', 4], ['aSize', 4], ['aLook', 4], ['aColor', 4], ['aCore', 4], ['aStand', 2],
  ], DECAL_CAPACITY);
  const decals = new THREE.Mesh(decalData.geometry, new THREE.ShaderMaterial({
    name: 'spell-decals',
    uniforms: { uTime: time, uHero: hero, uEye: eye, uSheet: { value: sigils }, uNoise: { value: noise } },
    vertexShader: DECAL_VERT,
    fragmentShader: DECAL_FRAG,
    ...premultiplied,
  }));
  decals.renderOrder = 2;

  const volumeData = instanced(buildSheet(), [
    ['aOrigin', 4], ['aVelocity', 4], ['aForm', 4], ['aProfile', 4], ['aFlow', 4], ['aColor', 4], ['aDeep', 4], ['aFollow', 1],
  ], VOLUME_CAPACITY);
  const volumes = new THREE.Mesh(volumeData.geometry, new THREE.ShaderMaterial({
    name: 'spell-volumes',
    uniforms: { uTime: time, uHero: hero, uEye: eye, uNoise: { value: noise } },
    vertexShader: VOLUME_VERT,
    fragmentShader: VOLUME_FRAG,
    ...premultiplied,
  }));
  volumes.renderOrder = 4;
  for (const mesh of [decals, volumes]) {
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  const decalRing = createRing(decalData, DECAL_CAPACITY);
  const volumeRing = createRing(volumeData, VOLUME_CAPACITY);
  const from = new THREE.Color();
  const to = new THREE.Color();
  // Colors go to the screen as written, because these shaders skip tone mapping.
  const read = (target, color) => target.set(color).convertLinearToSRGB();

  // `size` is the diameter. With `follow`, x, y, and z are measured from the
  // hero, and with `followEye` from the eye of a storm, see `moveEye`.
  function decal({
    design, x = 0, y = 0.2, z = 0, delay = 0, life = 1, size = 2, end = size, turn = 0, spin = 0, reveal = REVEAL.sweep,
    appear = 0.25, color = 0xffffff, core = 0xffffff, alpha = 1, additive = 1, upright = false, follow = false, followEye = false,
  }) {
    const index = decalRing.claim(time.value, time.value + delay + life);
    const [origin, sizes, look, colors, cores, stand] = decalData.attributes;
    read(from, color);
    read(to, core);
    origin.setXYZW(index, x, y, z, time.value + delay);
    sizes.setXYZW(index, size, end, turn, spin);
    look.setXYZW(index, design, life, reveal, additive);
    colors.setXYZW(index, from.r, from.g, from.b, alpha);
    cores.setXYZW(index, to.r, to.g, to.b, Math.max(appear, 0.001));
    stand.setXY(index, upright ? 1 : 0, followEye ? 2 : follow ? 1 : 0);
  }

  // `radius` grows to `end`. A sphere is centered on its origin; tubes and domes
  // stand on it. `height` stretches spheres and domes, and is meters for tubes.
  // `coarseness` must be whole, or the noise shows a seam.
  function volume({
    form = FORM.tube, x = 0, y = 0.1, z = 0, vx = 0, vy = 0, vz = 0, delay = 0, life = 0.6, radius = 1, end = radius, height = 1,
    top = 1, bulge = 0, twist = 0, spin = 0, rise = 0.6, coarseness = 2, thickness = 0.6, rim = 0,
    color = 0xffffff, deep = color, alpha = 1, additive = 1, follow = false, followEye = false,
  }) {
    const index = volumeRing.claim(time.value, time.value + delay + life);
    const [origin, velocity, forms, profile, flow, colors, deeps, following] = volumeData.attributes;
    read(from, color);
    read(to, deep);
    origin.setXYZW(index, x, y, z, time.value + delay);
    velocity.setXYZW(index, vx, vy, vz, life);
    forms.setXYZW(index, radius, end, height, form);
    profile.setXYZW(index, top, bulge, twist, spin);
    flow.setXYZW(index, rise, coarseness, thickness, rim);
    colors.setXYZW(index, from.r, from.g, from.b, alpha);
    deeps.setXYZW(index, to.r, to.g, to.b, additive);
    following.setX(index, followEye ? 2 : follow ? 1 : 0);
  }

  return {
    group,
    decal,
    volume,
    clear() {
      decalRing.clear();
      volumeRing.clear();
    },
    rebase(seconds) {
      decalRing.rebase(seconds);
      volumeRing.rebase(seconds);
    },
    moveEye({ x, z }) {
      eye.value.set(x, 0, z);
    },
    update(position) {
      if (position) hero.value.set(position.x, 0, position.z);
      decalRing.flush(time.value);
      volumeRing.flush(time.value);
    },
  };
}
