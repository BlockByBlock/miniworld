import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { alignVisualToGround, assets } from '../models.js';

// The dead who only stand and look. One of them is posed once, simplified, and
// drawn many times over in a single call, because nobody fights them.

const HEIGHT = 1.8;
// Corners this close together become one. Nobody comes near enough to see it.
const GRID = 0.075;
const PICTURE_GRID = 14;
const FALL_SECONDS = 1.1;
// How fast peace spreads from the grave, in meters a second.
const SPREAD = 4.5;

function posed(assetKey, clipName) {
  const { scene, animations } = assets.get(assetKey);
  const body = SkeletonUtils.clone(scene);
  const mixer = new THREE.AnimationMixer(body);
  mixer.clipAction(animations.find(({ name }) => name === clipName)).play();
  mixer.setTime(0.3);
  alignVisualToGround(body, HEIGHT);
  return {
    body,
    // Only its shape was needed.
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(body);
      body.traverse(({ skeleton }) => skeleton?.dispose());
    },
  };
}

// Joins corners that are close together, in space and on the picture, and drops
// every triangle that loses its area by that.
function* simplify(body) {
  const corners = new Map();
  const positions = [];
  const uvs = [];
  const indices = [];
  const point = new THREE.Vector3();
  const parts = [];
  let map = null;
  body.traverse((part) => { if (part.isMesh && part.material.map) parts.push(part); });
  for (const part of parts) {
    const { geometry, material, matrixWorld } = part;
    map ??= material.map;
    const uv = geometry.getAttribute('uv');
    const joined = [];
    for (let index = 0; index < uv.count; index += 1) {
      part.getVertexPosition(index, point).applyMatrix4(matrixWorld);
      const [u, v] = [uv.getX(index), uv.getY(index)];
      const key = [point.x / GRID, point.y / GRID, point.z / GRID, u * PICTURE_GRID, v * PICTURE_GRID].map(Math.round).join();
      if (!corners.has(key)) {
        corners.set(key, positions.length / 3);
        positions.push(point.x, point.y, point.z);
        uvs.push(u, v);
      }
      joined.push(corners.get(key));
    }
    const order = geometry.index;
    for (let at = 0; at < (order ?? uv).count; at += 3) {
      const [a, b, c] = [0, 1, 2].map((corner) => joined[order ? order.getX(at + corner) : at + corner]);
      if (a !== b && b !== c && c !== a) indices.push(a, b, c);
    }
    yield;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, map };
}

// `spots` are where they stand, and all of them look at `center`.
export function* createStandingDead({ spots, center, finish }) {
  const model = posed('skeletonMinion', 'Idle');
  const { geometry, map } = yield* simplify(model.body);
  model.dispose();
  const mesh = new THREE.InstancedMesh(geometry, finish.tinted({ map }, 0x9fb0d0), spots.length);
  mesh.name = 'standing-dead';
  mesh.userData.castsNoShade = true;
  const lowest = new THREE.Matrix4();
  const dead = spots.map(([x, z], index) => ({
    x,
    z,
    turn: Math.atan2(center.x - x, center.z - z),
    size: 0.94 + ((index * 7) % 5) * 0.03,
    delay: Math.hypot(center.x - x, center.z - z) / SPREAD + ((index * 5) % 7) * 0.09,
  }));
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const lean = new THREE.Euler(0, 0, 0, 'YXZ');
  const turn = new THREE.Quaternion();
  let resting = null;

  function stand(elapsed) {
    for (let index = 0; index < dead.length; index += 1) {
      const { x, z, turn: facing, size: scale, delay } = dead[index];
      const fallen = resting === null ? 0 : THREE.MathUtils.clamp((resting - delay) / FALL_SECONDS, 0, 1);
      // Slowly at first, like anyone who lets go.
      const down = fallen * fallen * (3 - 2 * fallen);
      const awake = 1 - down;
      lean.set(-down * 1.5 + Math.sin(elapsed * 0.9 + index * 1.7) * 0.025 * awake, facing + Math.sin(elapsed * 0.5 + index) * 0.07 * awake, Math.sin(elapsed * 0.7 + index * 2.3) * 0.035 * awake);
      place.set(x, down * 0.16, z);
      mesh.setMatrixAt(index, lowest.compose(place, turn.setFromEuler(lean), size.setScalar(scale)));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  stand(0);
  mesh.computeBoundingSphere();
  // Room for them to fall over.
  mesh.boundingSphere.radius += HEIGHT;

  return {
    mesh,
    layToRest() {
      resting ??= 0;
    },
    get isResting() {
      return resting !== null;
    },
    update(delta, elapsed) {
      if (resting !== null) resting += delta;
      stand(elapsed);
    },
    // Where the eyes of one of them glow, while they are still up.
    eyesOf(index, target) {
      const { x, z, turn: facing, size: scale } = dead[index];
      return target.set(x + Math.sin(facing) * 0.5, HEIGHT * 0.8 * scale, z + Math.cos(facing) * 0.5);
    },
  };
}
