import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { alignVisualToGround } from '../models.js';

// A character as they stand at one moment of a clip, as plain corners, so that a whole
// crowd of them can be one instanced mesh.
export function freezePose({
  scene, clip, time, height, isLeftOut = () => false,
}) {
  const body = SkeletonUtils.clone(scene);
  alignVisualToGround(body, height);
  const mixer = new THREE.AnimationMixer(body);
  mixer.clipAction(clip).play();
  mixer.setTime(time);
  body.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  const parts = [];
  body.traverse((part) => {
    if (!part.isMesh || isLeftOut(part.name)) return;
    const { position } = part.geometry.attributes;
    const corners = new Float32Array(position.count * 3);
    for (let index = 0; index < position.count; index += 1) part.getVertexPosition(index, point).applyMatrix4(part.matrixWorld).toArray(corners, index * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3));
    geometry.setIndex(part.geometry.index?.clone() ?? null);
    geometry.computeVertexNormals();
    // What it is painted with tells one part from another.
    geometry.name = part.material.name;
    parts.push(geometry);
  });
  const boneAt = (name) => new THREE.Matrix4().copy(body.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)).matrixWorld);
  return { parts, boneAt };
}
