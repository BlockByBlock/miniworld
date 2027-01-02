import * as THREE from 'three';

// The bombs of a Master Assassin on the floor: one instanced mesh that is built once. The
// rules go on counting when there are more than it shows. Nothing here affects a fight.

const MOST_BOMBS = 200;
const BOMB_HEIGHT = 0.1;
const BOMB_SIZE = 2.3;
// A new one rolls out from under whoever was hit.
const ROLL_SECONDS = 0.3;
const HOP = 0.7;

// `shape` and `material` are those of the model, and `parent` what everything else of a
// fight hangs in.
export function createRogueProps({ parent, shape, material }) {
  const mesh = new THREE.InstancedMesh(shape, material, MOST_BOMBS);
  mesh.name = 'rogue-bombs';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  parent.add(mesh);
  const place = new THREE.Object3D();
  // Those still on their way, as { index, age, from, to }.
  const rolling = Array.from({ length: MOST_BOMBS }, () => ({ age: ROLL_SECONDS, x0: 0, z0: 0, x1: 0, z1: 0 }));
  let count = 0;

  function put(index) {
    const bomb = rolling[index];
    const share = Math.min(1, bomb.age / ROLL_SECONDS);
    place.position.set(bomb.x0 + (bomb.x1 - bomb.x0) * share, BOMB_HEIGHT + HOP * 4 * share * (1 - share), bomb.z0 + (bomb.z1 - bomb.z0) * share);
    place.rotation.set((1 - share) * 5, index * 2.4, 0);
    place.scale.setScalar(BOMB_SIZE);
    place.updateMatrix();
    mesh.setMatrixAt(index, place.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  return {
    drop({ x, z }, from) {
      if (count === MOST_BOMBS) return;
      Object.assign(rolling[count], { age: 0, x0: from.x, z0: from.z, x1: x, z1: z });
      count += 1;
      mesh.count = count;
      mesh.visible = true;
      put(count - 1);
    },
    clear() {
      count = 0;
      mesh.count = 0;
      mesh.visible = false;
    },
    // `left` is how many the rules still count. Those of another fight are gone.
    update(delta, left) {
      if (left === 0 && count > 0) this.clear();
      for (let index = 0; index < count; index += 1) {
        if (rolling[index].age >= ROLL_SECONDS) continue;
        rolling[index].age += delta;
        put(index);
      }
    },
    setPrewarmVisible(visible) {
      mesh.setMatrixAt(0, place.matrix.makeTranslation(0, visible ? -100 : 0, 0));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.count = visible ? 1 : count;
      mesh.visible = visible || count > 0;
    },
  };
}
