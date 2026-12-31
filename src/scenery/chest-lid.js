import * as THREE from 'three';

// The lid of an opened chest. The model comes shut, with the gold already inside.

const OPEN_ANGLE = 1.85;
const SECONDS = 0.45;

export function createChestLid(root) {
  const lid = root.getObjectByName('chest_gold_lid');
  lid.geometry.computeBoundingBox();
  const { min } = lid.geometry.boundingBox;
  // The hinge runs along the back, where the lid meets the chest.
  const hinge = new THREE.Group();
  hinge.position.set(0, lid.position.y + min.y * lid.scale.y, lid.position.z + min.z * lid.scale.z);
  lid.parent.add(hinge);
  lid.position.sub(hinge.position);
  hinge.add(lid);
  let openness = 0;
  const turn = () => { hinge.rotation.x = -OPEN_ANGLE * openness * (2 - openness); };
  return {
    openAtOnce() {
      openness = 1;
      turn();
    },
    update(delta) {
      if (openness >= 1) return;
      openness = Math.min(1, openness + delta / SECONDS);
      turn();
    },
  };
}
