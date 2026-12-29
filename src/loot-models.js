import * as THREE from 'three';

// What an enemy drops: a gem for something to wear, a rounder one for something to
// drink, and a ring on the floor, all in the color of the item.

export function createLootModels(items) {
  const ring = new THREE.TorusGeometry(0.34, 0.025, 8, 28);
  ring.rotateX(Math.PI / 2);
  const cores = {
    equipment: new THREE.OctahedronGeometry(0.25, 0),
    consumable: new THREE.DodecahedronGeometry(0.21, 0),
  };
  const materials = new Map(Object.entries(items).map(([itemId, item]) => {
    const color = new THREE.Color(item.color);
    return [itemId, {
      core: new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.15,
        roughness: 0.35,
        metalness: item.kind === 'equipment' ? 0.65 : 0.18,
        // These two let it share the frost cages' shader.
        flatShading: true,
        transparent: true,
      }),
      ring: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.68 }),
    }];
  }));

  return function createLootModel(itemId) {
    const { core, ring: glow } = materials.get(itemId);
    const root = new THREE.Group();
    root.add(new THREE.Mesh(cores[items[itemId].kind] ?? cores.consumable, core), new THREE.Mesh(ring, glow));
    return root;
  };
}
