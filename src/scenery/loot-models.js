import * as THREE from 'three';

// What lies on the floor: a shard for a weapon, a plate for armour, a gem for a relic,
// a rounder one for something to drink, and a ring below it, all in the color of the
// item.

export function createLootModels(items) {
  const ring = new THREE.TorusGeometry(0.34, 0.025, 8, 28);
  ring.rotateX(Math.PI / 2);
  const cores = {
    weapon: new THREE.OctahedronGeometry(0.3, 0).scale(0.46, 1.25, 0.46).rotateZ(0.5),
    armour: new THREE.CylinderGeometry(0.25, 0.17, 0.3, 6, 1).scale(1, 1, 0.5),
    relic: new THREE.OctahedronGeometry(0.25, 0),
    draft: new THREE.DodecahedronGeometry(0.21, 0),
  };
  const materials = new Map(Object.entries(items).map(([itemId, item]) => {
    const color = new THREE.Color(item.color);
    return [itemId, {
      core: new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.15,
        roughness: 0.35,
        metalness: item.kind === 'draft' ? 0.18 : 0.65,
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
    root.add(new THREE.Mesh(cores[items[itemId].kind], core), new THREE.Mesh(ring, glow));
    return root;
  };
}
