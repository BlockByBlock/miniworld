import * as THREE from 'three';
import { runAll } from './in-steps.js';

// Soft shadows that cost one picture lookup. At startup, every wall and prop is
// projected onto the ground from many directions and the results are added up in
// one picture seen from above:
//   red    how much of the sun or moon is blocked
//   green  how much of the sky is blocked, which darkens corners and undersides
//   blue   pools of light: lamps in the village, moonlight through the vault
//   alpha  how strongly the crypt's cracks glow, or how worn a village path is
// Black means open ground, so a floor still looks right if the picture is lost.

const SUN_PASSES = 11;
const SKY_PASSES = 21;
const SUN_SPREAD = 0.075;
// How much is done before the game gets a turn.
const VERTICES_PER_PIECE = 24_000;
const PASSES_PER_STEP = 3;

const projectionMaterial = () => new THREE.ShaderMaterial({
  name: 'shade-projection',
  side: THREE.DoubleSide,
  // Every direction sits at its own depth, nearer than the last, and only a nearer
  // fragment is kept. That counts each spot once per direction.
  depthFunc: THREE.LessDepth,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneFactor,
  toneMapped: false,
  uniforms: {
    uShadeArea: { value: new THREE.Vector4() },
    uGround: { value: 0 },
    uSlope: { value: new THREE.Vector3() },
    uAmount: { value: new THREE.Vector2() },
  },
  vertexShader: /* glsl */ `
    // One direction: its slope, its depth, and what it adds.
    uniform vec3 uSlope;
    uniform vec2 uAmount;
    uniform float uGround;
    uniform vec4 uShadeArea;
    varying float vRise;
    varying vec2 vAmount;
    void main() {
      vRise = position.y - uGround;
      vAmount = uAmount;
      vec2 ground = position.xz - uSlope.xy * vRise;
      gl_Position = vec4((ground - uShadeArea.xy) * uShadeArea.zw * 2.0 - 1.0, uSlope.z, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying float vRise;
    varying vec2 vAmount;
    void main() {
      // Rugs and floor slabs lie flat, so they shade nothing.
      if (vRise < 0.05) discard;
      gl_FragColor = vec4(vAmount, 0.0, 0.0);
    }
  `,
});

export const STAMP = Object.freeze({ glow: 0, window: 1, patch: 2 });

const stampMaterial = () => new THREE.ShaderMaterial({
  name: 'shade-stamp',
  depthTest: false,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneFactor,
  // Overlapping stamps keep the stronger one, so a path has no seams.
  blendEquation: THREE.MaxEquation,
  toneMapped: false,
  uniforms: {
    uShape: { value: 0 },
    uAmount: { value: new THREE.Vector4() },
    uShadeArea: { value: new THREE.Vector4() },
  },
  vertexShader: /* glsl */ `
    uniform vec4 uShadeArea;
    varying vec2 vAt;
    void main() {
      vAt = uv * 2.0 - 1.0;
      vec4 point = modelMatrix * vec4(position, 1.0);
      gl_Position = vec4((point.xz - uShadeArea.xy) * uShadeArea.zw * 2.0 - 1.0, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uShape;
    uniform vec4 uAmount;
    varying vec2 vAt;

    // A pointed window with stone bars and a round light at the top.
    float gothicWindow(vec2 at) {
      float soft = 0.05;
      vec2 p = at * vec2(1.0, 1.15);
      float arch = p.y < 0.25
        ? abs(p.x) - 0.74
        : max(length(p - vec2(-0.5, 0.25)), length(p - vec2(0.5, 0.25))) - 1.24;
      float inside = (1.0 - smoothstep(-soft, soft, arch)) * smoothstep(-1.08, -1.0, p.y);
      float bars = smoothstep(0.035, 0.085, abs(p.x)) + smoothstep(0.62, 0.68, p.y);
      bars = min(bars, 1.0) * smoothstep(0.03, 0.075, abs(p.y + 0.48)) * smoothstep(0.03, 0.075, abs(p.y - 0.06));
      float rose = abs(length(p - vec2(0.0, 0.62)) - 0.24);
      return inside * max(bars, 0.12) * smoothstep(0.02, 0.07, rose);
    }

    void main() {
      float shape;
      if (uShape < 0.5) {
        shape = pow(max(0.0, 1.0 - length(vAt)), 1.6);
      } else if (uShape < 1.5) {
        shape = gothicWindow(vAt);
      } else {
        shape = 1.0 - smoothstep(0.25, 1.0, length(vAt));
      }
      gl_FragColor = uAmount * shape;
    }
  `,
});

// Directions spread evenly over the sky, denser overhead as daylight is.
function skySlopes(count) {
  return Array.from({ length: count }, (_, index) => {
    const rise = Math.sqrt(1 - (index + 0.5) / count);
    const angle = index * 2.399963;
    const slope = Math.sqrt(1 - rise * rise) / rise;
    return [Math.cos(angle) * slope, Math.sin(angle) * slope];
  });
}

function sunSlopes(toLight, count) {
  return Array.from({ length: count }, (_, index) => {
    const reach = Math.sqrt((index + 0.5) / count) * SUN_SPREAD;
    const angle = index * 2.399963;
    return [toLight.x / toLight.y + Math.cos(angle) * reach, toLight.z / toLight.y + Math.sin(angle) * reach];
  });
}

// Shared by every picture. Whoever draws the last one lets go of them.
let shaders = null;

export function releaseShadeShaders() {
  shaders?.projection.dispose();
  shaders?.stamping.dispose();
  shaders = null;
}

// Every solid shape under `roots`, standing where it stands, in pieces small
// enough to send to the graphics card between two frames.
function* joinCasters(roots) {
  const casters = [];
  for (const root of roots) {
    root.updateMatrixWorld(true);
    // Hidden parts, such as the wall that replaces a moved gate, shade nothing.
    root.traverseVisible((object) => {
      if (!object.isMesh || object.isSkinnedMesh || object.userData.castsNoShade || object.material.transparent) return;
      for (let copy = 0; copy < (object.isInstancedMesh ? object.count : 1); copy += 1) casters.push({ object, copy });
    });
    yield;
  }
  const pieces = [];
  const place = new THREE.Matrix4();
  const point = new THREE.Vector3();
  for (let first = 0; first < casters.length;) {
    let vertexCount = 0;
    let indexCount = 0;
    let last = first;
    while (last < casters.length && vertexCount < VERTICES_PER_PIECE) {
      const { index, attributes: { position } } = casters[last].object.geometry;
      vertexCount += position.count;
      indexCount += index?.count ?? position.count;
      last += 1;
    }
    const positions = new Float32Array(vertexCount * 3);
    const indices = new Uint32Array(indexCount);
    let vertex = 0;
    let cursor = 0;
    for (const { object, copy } of casters.slice(first, last)) {
      const { index, attributes: { position } } = object.geometry;
      if (object.isInstancedMesh) {
        object.getMatrixAt(copy, place);
        place.premultiply(object.matrixWorld);
      } else {
        place.copy(object.matrixWorld);
      }
      for (let at = 0; at < position.count; at += 1) {
        point.fromBufferAttribute(position, at).applyMatrix4(place).toArray(positions, (vertex + at) * 3);
      }
      const count = index?.count ?? position.count;
      for (let at = 0; at < count; at += 1) indices[cursor + at] = vertex + (index ? index.getX(at) : at);
      vertex += position.count;
      cursor += count;
    }
    const piece = new THREE.BufferGeometry();
    piece.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    piece.setIndex(new THREE.BufferAttribute(indices, 1));
    pieces.push(piece);
    first = last;
    yield;
  }
  return pieces;
}

// `toLight` points from the ground to the sun or moon, and `ground` is the
// height people walk at. Less `detail` means coarser shadows, sooner.
export function createBakedShade({ minX, maxX, minZ, maxZ, width, height, toLight, ground = 0, detail = 1 }) {
  const area = new THREE.Vector4(minX, minZ, 1 / (maxX - minX), 1 / (maxZ - minZ));
  const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: true, generateMipmaps: false });
  target.texture.name = 'baked-shade';
  const uniforms = { uShade: { value: target.texture }, uShadeArea: { value: area } };
  const [sunPasses, skyPasses] = [SUN_PASSES, SKY_PASSES].map((passes) => Math.ceil(passes * detail));
  const stamps = [];
  let shadows = null;
  let passes = [];

  // Draws a few directions at a time. The picture stays as it is in between.
  function* render(renderer) {
    shaders ??= { projection: projectionMaterial(), stamping: stampMaterial() };
    const { projection, stamping } = shaders;
    projection.uniforms.uShadeArea.value = area;
    projection.uniforms.uGround.value = ground;
    stamping.uniforms.uShadeArea.value = area;
    const stage = new THREE.Scene();
    const eye = new THREE.Camera();
    for (const piece of shadows) {
      const cast = new THREE.Mesh(piece, projection);
      cast.frustumCulled = false;
      stage.add(cast);
    }

    const onTarget = (draw) => {
      const previousTarget = renderer.getRenderTarget();
      const previousClear = renderer.getClearColor(new THREE.Color());
      const previousAlpha = renderer.getClearAlpha();
      const { autoClear } = renderer;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = false;
      draw();
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(previousTarget);
      renderer.setClearColor(previousClear, previousAlpha);
    };
    onTarget(() => renderer.clear());
    // The first time a piece is drawn, it goes to the graphics card.
    const casts = [...stage.children];
    projection.uniforms.uAmount.value.set(0, 0);
    projection.uniforms.uSlope.value.set(0, 0, 0.99);
    for (const cast of casts) {
      for (const other of casts) other.visible = other === cast;
      onTarget(() => renderer.render(stage, eye));
      yield;
    }
    for (const cast of casts) cast.visible = true;
    for (const [at, { slope, amount }] of passes.entries()) {
      projection.uniforms.uSlope.value.set(...slope, 0.95 - (1.9 * at) / passes.length);
      projection.uniforms.uAmount.value.set(...amount);
      onTarget(() => renderer.render(stage, eye));
      if (at % PASSES_PER_STEP === PASSES_PER_STEP - 1) yield;
    }
    stage.clear();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), stamping);
    quad.frustumCulled = false;
    stage.add(quad);
    onTarget(() => {
      for (const { x, z, width: across, depth = across, turn = 0, shape = STAMP.glow, pool = 0, vein = 0, shadow = 0 } of stamps) {
        quad.position.set(x, 0, z);
        quad.scale.set(across / 2, 1, depth / 2);
        quad.rotation.y = turn;
        stamping.uniforms.uShape.value = shape;
        stamping.uniforms.uAmount.value.set(shadow, shadow, pool, vein);
        stamping.uniformsNeedUpdate = true;
        renderer.render(stage, eye);
      }
    });
    quad.geometry.dispose();
  }

  return {
    uniforms,
    texture: target.texture,
    stamp: (spec) => stamps.push(spec),
    * bake(renderer, roots) {
      passes = [
        ...sunSlopes(toLight, sunPasses).map((slope) => ({ slope, amount: [1 / sunPasses, 0] })),
        ...skySlopes(skyPasses).map((slope) => ({ slope, amount: [0, 1 / skyPasses] })),
      ];
      shadows = yield* joinCasters(roots);
      yield;
      yield* render(renderer);
      // The shapes are needed again only if the context is lost.
      for (const piece of shadows) piece.dispose();
    },
    // The picture lives only on the graphics card, so draw it again after a
    // lost context.
    restore(renderer) {
      if (!shadows) return;
      runAll(render(renderer));
      for (const piece of shadows) piece.dispose();
    },
    // For a place nobody comes back to. What was still lit by it stands in the open.
    release() {
      shadows = null;
      target.setSize(1, 1);
    },
  };
}
