import * as THREE from 'three';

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

const projectionMaterial = () => new THREE.ShaderMaterial({
  name: 'shade-projection',
  side: THREE.DoubleSide,
  // Every direction sits at its own depth, nearer than the last, and only a nearer
  // fragment is kept. That counts each spot once per direction, in a single draw.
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
  },
  vertexShader: /* glsl */ `
    // One instance is one direction: its slope, its depth, and what it adds.
    attribute vec3 aSlope;
    attribute vec2 aAmount;
    uniform float uGround;
    uniform vec4 uShadeArea;
    varying float vRise;
    varying vec2 vAmount;
    void main() {
      vRise = position.y - uGround;
      vAmount = aAmount;
      vec2 ground = position.xz - aSlope.xy * vRise;
      gl_Position = vec4((ground - uShadeArea.xy) * uShadeArea.zw * 2.0 - 1.0, aSlope.z, 1.0);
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
      float inside = smoothstep(soft, -soft, arch) * smoothstep(-1.08, -1.0, p.y);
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
        shape = smoothstep(1.0, 0.25, length(vAt));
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

// Every solid shape under `roots`, standing where it stands, as one geometry
// drawn once per direction.
function joinCasters(roots, passes) {
  const casters = [];
  let vertexCount = 0;
  let indexCount = 0;
  for (const root of roots) {
    root.updateMatrixWorld(true);
    // Hidden parts, such as the wall that replaces a moved gate, shade nothing.
    root.traverseVisible((object) => {
      if (!object.isMesh || object.isSkinnedMesh || object.userData.castsNoShade || object.material.transparent) return;
      const { index, attributes: { position } } = object.geometry;
      const copies = object.isInstancedMesh ? object.count : 1;
      casters.push({ object, index, position, copies });
      vertexCount += position.count * copies;
      indexCount += (index?.count ?? position.count) * copies;
    });
  }
  const positions = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(indexCount);
  const place = new THREE.Matrix4();
  const point = new THREE.Vector3();
  let vertex = 0;
  let cursor = 0;
  for (const { object, index, position, copies } of casters) {
    for (let copy = 0; copy < copies; copy += 1) {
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
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setAttribute('aSlope', new THREE.InstancedBufferAttribute(new Float32Array(
    passes.flatMap(({ slope }, at) => [...slope, 0.95 - (1.9 * at) / passes.length]),
  ), 3));
  geometry.setAttribute('aAmount', new THREE.InstancedBufferAttribute(new Float32Array(passes.flatMap(({ amount }) => amount)), 2));
  geometry.instanceCount = passes.length;
  return geometry;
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

  function render(renderer) {
    const projection = projectionMaterial();
    const stamping = stampMaterial();
    projection.uniforms.uShadeArea.value = area;
    projection.uniforms.uGround.value = ground;
    stamping.uniforms.uShadeArea.value = area;
    const stage = new THREE.Scene();
    const eye = new THREE.Camera();
    const cast = new THREE.Mesh(shadows, projection);
    cast.frustumCulled = false;
    stage.add(cast);

    const previousTarget = renderer.getRenderTarget();
    const previousClear = renderer.getClearColor(new THREE.Color());
    const previousAlpha = renderer.getClearAlpha();
    const { autoClear } = renderer;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.autoClear = false;

    renderer.render(stage, eye);
    stage.clear();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), stamping);
    quad.frustumCulled = false;
    stage.add(quad);
    for (const { x, z, width: across, depth = across, turn = 0, shape = STAMP.glow, pool = 0, vein = 0, shadow = 0 } of stamps) {
      quad.position.set(x, 0, z);
      quad.scale.set(across / 2, 1, depth / 2);
      quad.rotation.y = turn;
      stamping.uniforms.uShape.value = shape;
      stamping.uniforms.uAmount.value.set(shadow, shadow, pool, vein);
      stamping.uniformsNeedUpdate = true;
      renderer.render(stage, eye);
    }

    renderer.autoClear = autoClear;
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(previousClear, previousAlpha);
    quad.geometry.dispose();
    projection.dispose();
    stamping.dispose();
  }

  return {
    uniforms,
    texture: target.texture,
    stamp: (spec) => stamps.push(spec),
    bake(renderer, roots) {
      shadows = joinCasters(roots, [
        ...sunSlopes(toLight, sunPasses).map((slope) => ({ slope, amount: [1 / sunPasses, 0] })),
        ...skySlopes(skyPasses).map((slope) => ({ slope, amount: [0, 1 / skyPasses] })),
      ]);
      render(renderer);
      // The shapes are needed again only if the context is lost.
      shadows.dispose();
    },
    // The picture lives only on the graphics card, so draw it again after a
    // lost context.
    restore(renderer) {
      if (!shadows) return;
      render(renderer);
      shadows.dispose();
    },
  };
}
