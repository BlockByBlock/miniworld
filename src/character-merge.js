import * as THREE from 'three';

// Character models arrive as nine or more parts, each drawn on its own with its
// own copy of the skeleton. Joining the parts that share a look turns a
// character into one or two draw calls and a single skeleton to update.

const MAX_DRIFT = 1e-3;

const lookOf = (material) => (material.map
  ? `map:${material.map.uuid}|${material.side}`
  : material.emissive.getHex() !== 0 ? `glow:${material.uuid}` : `paint:${material.side}`);

// Parts differ only by how their coordinates were compressed, which shows up as
// a constant offset between their bind matrices. Returns that offset, or null
// when the part is really bound differently and has to stay separate.
function offsetToReference(skeleton, reference) {
  if (skeleton.bones.length !== reference.bones.length) return null;
  const offset = new THREE.Matrix4().copy(reference.boneInverses[0]).invert().multiply(skeleton.boneInverses[0]);
  const expected = new THREE.Matrix4();
  for (let index = 0; index < reference.bones.length; index += 1) {
    if (skeleton.bones[index] !== reference.bones[index]) return null;
    expected.multiplyMatrices(reference.boneInverses[index], offset);
    const drift = expected.elements.some((value, slot) => (
      Math.abs(value - skeleton.boneInverses[index].elements[slot]) > MAX_DRIFT));
    if (drift) return null;
  }
  return offset;
}

// A helmet or blade hangs from one bone, so it can follow that bone as skin.
function rigidPlacement(mesh, reference) {
  const placement = new THREE.Matrix4();
  for (let node = mesh; node; node = node.parent) {
    const bone = reference.bones.indexOf(node);
    if (bone >= 0) {
      return { bone, offset: new THREE.Matrix4().copy(reference.boneInverses[bone]).invert().multiply(placement) };
    }
    node.updateMatrix();
    placement.premultiply(node.matrix);
  }
  return null;
}

function joinParts(parts, material) {
  const textured = Boolean(material.map);
  const vertexCount = parts.reduce((sum, { mesh }) => sum + mesh.geometry.getAttribute('position').count, 0);
  const indices = [];
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const look = new Float32Array(vertexCount * (textured ? 2 : 3));
  const skinIndex = new Uint16Array(vertexCount * 4);
  const skinWeight = new Float32Array(vertexCount * 4);
  const point = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let base = 0;
  for (const { mesh, offset, bone } of parts) {
    const { geometry } = mesh;
    const { position, normal, uv, skinIndex: joints, skinWeight: weights } = geometry.attributes;
    normalMatrix.getNormalMatrix(offset);
    for (let index = 0; index < position.count; index += 1) {
      const at = base + index;
      point.fromBufferAttribute(position, index).applyMatrix4(offset).toArray(positions, at * 3);
      point.fromBufferAttribute(normal, index).applyMatrix3(normalMatrix).normalize().toArray(normals, at * 3);
      if (textured) look.set([uv.getX(index), uv.getY(index)], at * 2);
      else mesh.material.color.toArray(look, at * 3);
      if (bone === undefined) {
        for (let slot = 0; slot < 4; slot += 1) {
          skinIndex[at * 4 + slot] = joints.getComponent(index, slot);
          skinWeight[at * 4 + slot] = weights.getComponent(index, slot);
        }
      } else {
        skinIndex[at * 4] = bone;
        skinWeight[at * 4] = 1;
      }
    }
    const count = geometry.index?.count ?? position.count;
    for (let index = 0; index < count; index += 1) indices.push(base + (geometry.index ? geometry.index.getX(index) : index));
    base += position.count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute(textured ? 'uv' : 'color', new THREE.BufferAttribute(look, textured ? 2 : 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geometry.setIndex(indices);
  return geometry;
}

// Joins the parts of a loaded character in place. Safe to call on anything:
// a scene without skinned meshes is left alone.
export function mergeCharacter(scene) {
  const meshes = [];
  scene.traverse((child) => { if (child.isMesh) meshes.push(child); });
  const first = meshes.find((mesh) => mesh.isSkinnedMesh);
  if (!first) return;
  const reference = first.skeleton;
  const groups = new Map();
  for (const mesh of meshes) {
    const { material, geometry } = mesh;
    if (Array.isArray(material) || !material.isMeshStandardMaterial || !geometry.getAttribute('normal')) continue;
    if (material.map && !geometry.getAttribute('uv')) continue;
    const offset = mesh.isSkinnedMesh ? offsetToReference(mesh.skeleton, reference) : null;
    const placed = mesh.isSkinnedMesh ? offset && { offset } : rigidPlacement(mesh, reference);
    if (!placed) continue;
    const key = lookOf(material);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ mesh, ...placed });
  }
  for (const parts of groups.values()) {
    const [{ mesh: lead }] = parts;
    let { material } = lead;
    if (!material.map && material.emissive.getHex() === 0) {
      material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, side: material.side });
    }
    const joined = new THREE.SkinnedMesh(joinParts(parts, material), material);
    joined.name = `${lead.name}-joined`;
    first.parent.add(joined);
    joined.bind(reference, new THREE.Matrix4());
    for (const { mesh } of parts) mesh.userData.joined = true;
  }
  for (const mesh of meshes) if (mesh.userData.joined) mesh.removeFromParent();
}
