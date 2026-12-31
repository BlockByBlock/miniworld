import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';
import { createRavens } from '../src/scenery/town-scenery.js';

// Black wings right in front of the camera look like the picture going black.
test('no raven ever fills the view', () => {
  const ravens = createRavens();
  const { array } = ravens.mesh.geometry.attributes.position;
  const camera = new THREE.PerspectiveCamera(43, 16 / 9, 0.1, 100);
  const corner = new THREE.Vector3();
  const cornersOfOne = array.length / 9;
  let widest = 0;
  let birdsInView = 0;
  // From every side of the village, looking at a hero in the middle of it.
  for (let turn = 0; turn < 8; turn += 1) {
    const angle = (turn * Math.PI) / 4;
    for (const [x, z] of [[0, 10], [-10, 4], [0, -3], [-14, -12]]) {
      camera.position.set(x + Math.cos(angle) * 16.2, 11.5, z + Math.sin(angle) * 16.2);
      camera.lookAt(x, 0.8, z);
      camera.updateMatrixWorld();
      for (let elapsed = 0; elapsed < 60; elapsed += 0.2) {
        ravens.update(elapsed, camera.position);
        for (let first = 0; first < array.length; first += cornersOfOne) {
          let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
          for (let at = first; at < first + cornersOfOne; at += 3) {
            corner.fromArray(array, at).applyMatrix4(camera.matrixWorldInverse);
            if (corner.z > -0.1) { left = Infinity; break; }
            corner.applyMatrix4(camera.projectionMatrix);
            [left, right] = [Math.min(left, corner.x), Math.max(right, corner.x)];
            [bottom, top] = [Math.min(bottom, corner.y), Math.max(top, corner.y)];
          }
          if (left > 1 || right < -1 || bottom > 1 || top < -1) continue;
          birdsInView += 1;
          widest = Math.max(widest, (right - left) / 2, (top - bottom) / 2);
        }
      }
    }
  }
  assert.ok(birdsInView > 500, `only ${birdsInView} birds came into view`);
  assert.ok(widest < 0.2, `a raven was ${(widest * 100).toFixed(0)}% as wide or as high as the window`);
});
