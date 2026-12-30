import * as THREE from 'three';

// Loaded glTF assets keyed by the world registry's asset ids, plus the helpers
// that fit a cloned model to its intended footprint.
export const assets = new Map();

const tempBox = new THREE.Box3();
const tempSize = new THREE.Vector3();

export function alignVisualToGround(visual, desiredHeight) {
  visual.updateMatrixWorld(true);
  tempBox.setFromObject(visual);
  tempBox.getSize(tempSize);
  if (desiredHeight && tempSize.y > 0.001) {
    visual.scale.multiplyScalar(desiredHeight / tempSize.y);
    visual.updateMatrixWorld(true);
    tempBox.setFromObject(visual);
  }
  visual.position.y -= tempBox.min.y;
  visual.updateMatrixWorld(true);
}

export function fitStaticVisual(visual, { width, depth, height, stretch = false } = {}) {
  visual.updateMatrixWorld(true);
  tempBox.setFromObject(visual);
  tempBox.getSize(tempSize);
  const factors = [];
  if (width && tempSize.x > 0.001) factors.push(width / tempSize.x);
  if (depth && tempSize.z > 0.001) factors.push(depth / tempSize.z);
  if (height && tempSize.y > 0.001) factors.push(height / tempSize.y);
  if (factors.length) {
    if (stretch) {
      if (width && tempSize.x > 0.001) visual.scale.x *= width / tempSize.x;
      if (depth && tempSize.z > 0.001) visual.scale.z *= depth / tempSize.z;
      if (height && tempSize.y > 0.001) visual.scale.y *= height / tempSize.y;
    } else {
      visual.scale.multiplyScalar(Math.min(...factors));
    }
    visual.updateMatrixWorld(true);
    tempBox.setFromObject(visual);
  }
  visual.position.y -= tempBox.min.y;
  visual.updateMatrixWorld(true);
}

// Models packed by tools/pack-models.mjs name the model that holds their picture
// or their clips instead of carrying another copy. Whoever lends has to be loaded
// by then, but not everything in `urls` has to be.
export function linkSharedParts(urls) {
  // Two keys may stand for the same file, and each has its own copy of the model.
  const loaded = Object.entries(urls).filter(([key]) => assets.has(key)).map(([key, url]) => [url, assets.get(key)]);
  const modelByUrl = new Map(loaded);
  const mapByUrl = new Map();
  const borrowers = [];
  for (const [url, model] of loaded) {
    const { clipsFrom } = model.asset?.extras ?? {};
    if (clipsFrom) {
      model.animations = modelByUrl.get(clipsFrom)?.animations;
      if (!model.animations?.length) throw new Error(`No clips found in ${clipsFrom}.`);
    }
    model.scene.traverse(({ material }) => {
      if (!material) return;
      if (material.map) mapByUrl.set(url, material.map);
      else if (material.userData.mapFrom) borrowers.push(material);
    });
  }
  for (const material of borrowers) {
    material.map = mapByUrl.get(material.userData.mapFrom);
    if (!material.map) throw new Error(`No picture found in ${material.userData.mapFrom}.`);
    material.needsUpdate = true;
  }
}
