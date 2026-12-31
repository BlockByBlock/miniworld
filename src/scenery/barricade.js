import * as THREE from 'three';
import { createRandom } from './meadow.js';
import { mergeInSteps } from './static-merge.js';

// The gates of open ground: branches and broken planks thrown over each other.
// All of one place are the same heap, stretched a little to fit.

const WIDTH = 4;
// Bleached by the sea.
const DRIFTWOOD = [0xb8a488, 0x9a8468, 0x857058, 0xc8b898, 0x6c5a48];

function* heapWood(height, tones) {
  const random = createRandom(41);
  const spread = (reach) => (random() - 0.5) * 2 * reach;
  const heap = new THREE.Group();
  const wood = tones.map((color) => new THREE.MeshStandardMaterial({ color }));
  for (let piece = 0; piece < 34; piece += 1) {
    if (piece % 8 === 0) yield;
    const isPlank = piece % 3 === 0;
    const length = 1.5 + random() * 1.7;
    const thick = 0.07 + random() * 0.08;
    const geometry = isPlank
      ? new THREE.BoxGeometry(0.24 + random() * 0.12, length, 0.06)
      : new THREE.CylinderGeometry(thick * 0.45, thick, length, 6, 3);
    if (!isPlank) {
      // Nothing that has lain about for years is straight.
      const { position } = geometry.attributes;
      const bend = spread(0.22);
      for (let index = 0; index < position.count; index += 1) {
        const along = position.getY(index) / length;
        position.setX(index, position.getX(index) + bend * (1 - along * along * 4));
      }
      geometry.computeVertexNormals();
    }
    const stick = new THREE.Mesh(geometry, wood[piece % wood.length]);
    const lean = spread(1.15);
    const reach = Math.abs(Math.sin(lean)) * length * 0.5;
    const across = (-0.5 + (piece + random()) / 34) * WIDTH;
    stick.position.set(
      THREE.MathUtils.clamp(across, -WIDTH / 2 + reach, WIDTH / 2 - reach),
      0.1 + Math.cos(lean) * length * 0.45 + random() * Math.max(0, height - length * 1.05),
      spread(0.42),
    );
    stick.rotation.set(spread(0.35), random() * 3, lean, 'ZXY');
    heap.add(stick);
  }
  yield* mergeInSteps(heap, () => wood[0]);
  return heap.children[0].geometry;
}

// Returns what builds one gate. `colliders` gets its collider.
export function* createBarricade({ height, tones = DRIFTWOOD, colliders, finish }) {
  const wood = yield* heapWood(height, tones);
  return ({ x, z, travelsAlongZ, span, parent }) => {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = travelsAlongZ ? 0 : Math.PI / 2;
    const heap = new THREE.Mesh(wood, finish.like({}));
    heap.name = 'barricade';
    heap.scale.x = (span * 0.96) / WIDTH;
    heap.userData.height = height + 0.5;
    heap.userData.castsNoShade = true;
    const blocker = new THREE.Object3D();
    root.add(heap, blocker);
    parent.add(root);
    const [width, depth] = travelsAlongZ ? [span, 0.65] : [0.65, span];
    const collider = { root: blocker, minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
    // It sinks into the ground the way brambles draw back into it.
    Object.assign(root.userData, { staticCollider: collider, gateBlocker: blocker, gateBrambles: heap });
    colliders.push(collider);
    return root;
  };
}
