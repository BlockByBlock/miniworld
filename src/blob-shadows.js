import * as THREE from 'three';

// The dark spot under everybody's feet, all of them in one draw call. Real shadows
// would cost a second look at the whole scene.

const DISC = new THREE.CircleGeometry(1, 20);
const LIFT = 0.035;
const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const RADII = { player: 0.62, other: 0.56 };

const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();

// `crowds` are the lists of everybody who may stand in the scene.
export function createBlobShadows(scene, { name, most, crowds }) {
  const mesh = new THREE.InstancedMesh(DISC, new THREE.MeshBasicMaterial({
    color: 0x05050a,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }), most);
  mesh.name = name;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // White changes nothing, but with a color they share the shader of the torches.
  const white = new THREE.Color(0xffffff);
  for (let index = 0; index < most; index += 1) mesh.setColorAt(index, white);
  scene.add(mesh);

  function put({ root, type, height, shape, body, dead, companion }) {
    if (dead || companion?.down || !root.visible || mesh.count >= most) return;
    const radius = type === 'enemy' ? Math.max(0.5, height * 0.33) : shape ? Math.max(RADII.player, height * 0.36) : RADII[type] ?? RADII.other;
    position.set(root.position.x + (body?.shiftX ?? 0), LIFT, root.position.z + (body?.shiftZ ?? 0));
    mesh.setMatrixAt(mesh.count, matrix.compose(position, FLAT, scale.set(radius, radius, 1)));
    mesh.count += 1;
  }

  return {
    update(player, companions) {
      mesh.count = 0;
      put(player);
      for (const crowd of crowds) for (const actor of crowd) put(actor);
      for (const actor of companions) if (actor.companion) put(actor);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
