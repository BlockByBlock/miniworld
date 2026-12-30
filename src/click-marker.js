import * as THREE from 'three';

// The ring where a click sends the hero, one in each scene.
export function createClickMarkers(scenes) {
  const ring = new THREE.TorusGeometry(1, 0.04, 8, 28);
  ring.rotateX(Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ color: 0xe8cc8e, transparent: true, opacity: 0.78, depthWrite: false });
  const meshes = Object.fromEntries(Object.entries(scenes).map(([mode, scene]) => {
    const mesh = new THREE.Mesh(ring, material);
    mesh.name = `click-move-marker-${mode}`;
    mesh.visible = false;
    mesh.renderOrder = 2;
    scene.add(mesh);
    return [mode, mesh];
  }));
  let age = 0;

  return {
    meshes,
    show(mode, { x, z }) {
      age = 0;
      meshes[mode].position.set(x, 0.06, z);
      meshes[mode].scale.setScalar(0.38);
      meshes[mode].visible = true;
    },
    pulse(mode, delta) {
      age += delta;
      meshes[mode].scale.setScalar(0.36 + Math.sin(age * 7) * 0.05);
    },
    hide() {
      for (const mode of Object.keys(meshes)) meshes[mode].visible = false;
    },
  };
}
