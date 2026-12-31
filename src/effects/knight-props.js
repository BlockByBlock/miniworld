import * as THREE from 'three';
import {
  createLightMesh, hammerShape, paintLight,
} from './ultimate-props.js';

// What a Knight carries that is not in their hands: the hammer of a Paladin on its way. It
// is an instanced mesh that is built once. Nothing here affects a fight.

const MOST_HAMMERS = 2;
const HAMMER_HEIGHT = 1.15;
const HAMMER_SPIN = 17;
// The hammer of the ultimates is this wide.
const HAMMER_WIDTH = 3.1;

const LOOK = { color: 0xffd878, deep: 0xa05a10, vein: 0xfff4cc, veins: 0.9, solid: 0.95 };

export function createKnightProps({ parent, noise }) {
  const time = { value: 0 };
  // Around its own middle, and one meter wide.
  const shape = hammerShape().translate(0, -2.4, 0).scale(...Array(3).fill(1 / HAMMER_WIDTH));
  const { mesh, uniforms } = createLightMesh({ shape, most: MOST_HAMMERS, noise, time });
  mesh.name = 'knight-hammer';
  paintLight(uniforms, LOOK);
  parent.add(mesh);
  const hammers = Array.from({ length: MOST_HAMMERS }, () => ({ line: null, age: 0, seconds: 0, width: 1 }));
  const place = new THREE.Object3D();
  place.rotation.order = 'YXZ';

  function put(index) {
    place.updateMatrix();
    mesh.setMatrixAt(index, place.matrix);
  }
  function show(count) {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
  }
  show(0);

  function drawHammers(delta, hero) {
    let count = 0;
    for (const hammer of hammers) {
      if (!hammer.line) continue;
      hammer.age += delta;
      const { line, age, seconds } = hammer;
      const share = age / seconds;
      if (share >= 2) {
        hammer.line = null;
        continue;
      }
      const isBack = share > 1;
      const along = isBack ? 2 - share : share;
      // It comes home to wherever the hero is by then.
      const [x0, z0] = isBack ? [hero.position.x, hero.position.z] : [line.x0, line.z0];
      place.position.set(x0 + (line.x1 - x0) * along, HAMMER_HEIGHT, z0 + (line.z1 - z0) * along);
      place.rotation.set(Math.PI / 2, age * HAMMER_SPIN, 0);
      place.scale.setScalar(hammer.width * Math.min(1, 0.4 + age * 6) * (isBack ? 0.5 + Math.min(0.5, along) : 1));
      put(count);
      count += 1;
    }
    show(count);
  }

  return {
    hammer({ line, seconds, width }) {
      const hammer = hammers.find((entry) => !entry.line) ?? hammers[0];
      Object.assign(hammer, { line, seconds, width: width * 0.62, age: 0 });
    },
    clear() {
      for (const hammer of hammers) hammer.line = null;
      show(0);
    },
    update(delta, hero) {
      time.value += delta;
      drawHammers(delta, hero);
    },
    setPrewarmVisible(visible) {
      place.position.set(0, visible ? -100 : 0, 0);
      put(0);
      show(visible ? 1 : 0);
    },
  };
}
