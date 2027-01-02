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
// or their clips instead of carrying another copy (by URL or logical asset key).
// Whoever lends has to be loaded by then, but not everything in `urls` has to be.
export function linkSharedParts(urls) {
  // Two keys may stand for the same file, and each has its own copy of the model.
  const loaded = Object.entries(urls).filter(([key]) => assets.has(key)).map(([key, url]) => [key, url, assets.get(key)]);
  const modelByRef = new Map();
  const mapByRef = new Map();
  for (const [key, url, model] of loaded) {
    modelByRef.set(key, model);
    modelByRef.set(url, model);
  }
  const borrowers = [];
  for (const [key, url, model] of loaded) {
    const { clipsFrom } = model.asset?.extras ?? {};
    if (clipsFrom) {
      model.animations = modelByRef.get(clipsFrom)?.animations;
      if (!model.animations?.length) throw new Error(`No clips found in ${clipsFrom}.`);
    }
    model.scene.traverse(({ material }) => {
      if (!material) return;
      if (material.userData.mapFrom) {
        // Whoever has a picture already may be on screen, and is left alone.
        if (!material.map) borrowers.push(material);
      } else if (material.map) {
        mapByRef.set(key, material.map);
        mapByRef.set(url, material.map);
      }
    });
  }
  for (const material of borrowers) {
    material.map = mapByRef.get(material.userData.mapFrom);
    if (!material.map) throw new Error(`No picture found in ${material.userData.mapFrom}.`);
    material.needsUpdate = true;
  }
}

const TEXTURE_SLOTS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'aoMap'];

function collectResources(root, geometries, textures, kept) {
  root?.traverse((node) => {
    if (node.geometry) geometries.add(node.geometry);
    const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    for (const material of materials) {
      kept.add(material);
      for (const slot of TEXTURE_SLOTS) {
        if (material[slot]) textures.add(material[slot]);
      }
    }
  });
}

// Evicts models not in `keepKeys` and disposes only geometries, textures, and
// materials not referenced by any remaining kept model.
export function disposeUnusedAssets(keepKeys, { extraKeptGeometries = [] } = {}) {
  const keep = keepKeys instanceof Set ? keepKeys : new Set(keepKeys);
  const keptGeometries = new Set(extraKeptGeometries);
  const keptTextures = new Set();
  const keptMaterials = new Set();
  for (const [key, model] of assets.entries()) {
    if (keep.has(key)) collectResources(model.scene, keptGeometries, keptTextures, keptMaterials);
  }
  const disposedGeometries = new Set();
  const disposedTextures = new Set();
  const disposedMaterials = new Set();
  const evicted = [];
  for (const [key, model] of [...assets.entries()]) {
    if (keep.has(key)) continue;
    assets.delete(key);
    evicted.push(key);
    model.scene?.traverse((node) => {
      if (node.geometry && !keptGeometries.has(node.geometry) && !disposedGeometries.has(node.geometry)) {
        disposedGeometries.add(node.geometry);
        node.geometry.dispose?.();
      }
      const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
      for (const material of materials) {
        for (const slot of TEXTURE_SLOTS) {
          const texture = material[slot];
          if (texture && !keptTextures.has(texture) && !disposedTextures.has(texture)) {
            disposedTextures.add(texture);
            texture.dispose?.();
          }
        }
        if (!keptMaterials.has(material) && !disposedMaterials.has(material)) {
          disposedMaterials.add(material);
          material.dispose?.();
        }
      }
    });
  }
  return evicted;
}
