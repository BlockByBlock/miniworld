import * as THREE from 'three';
import { copyNormals, copyPairs, copyPositions } from './copy-corners.js';
import { runAll } from '../in-steps.js';

// Joins the still props of a room or village into one mesh per picture. Every
// KayKit prop uses the same few pictures, so a room with forty props costs two
// or three draw calls instead of forty.

const isPlain = ({ material, isInstancedMesh, isSkinnedMesh }) => !isInstancedMesh && !isSkinnedMesh
  && material?.isMeshStandardMaterial && !material.transparent && !material.alphaTest
  && (!material.map || isIdentity(material.map));

function isIdentity({ offset, repeat, rotation }) {
  return offset.x === 0 && offset.y === 0 && repeat.x === 1 && repeat.y === 1 && rotation === 0;
}

// The camera always looks down, so a face pointing at the floor is never seen.
const UNDERSIDE = -0.7;

function isUnderside(positions, a, b, c) {
  const ux = positions[b * 3] - positions[a * 3];
  const uy = positions[b * 3 + 1] - positions[a * 3 + 1];
  const uz = positions[b * 3 + 2] - positions[a * 3 + 2];
  const vx = positions[c * 3] - positions[a * 3];
  const vy = positions[c * 3 + 1] - positions[a * 3 + 1];
  const vz = positions[c * 3 + 2] - positions[a * 3 + 2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  return ny < UNDERSIDE * Math.hypot(nx, ny, nz);
}

// The same geometry, standing as `matrix` places it, without its undersides.
export function withoutUndersides(geometry, matrix) {
  const mesh = { geometry, material: null, matrixWorld: matrix };
  return bake([mesh], true, new THREE.Matrix4());
}

const isTwoSided = ({ material }) => material?.side === THREE.DoubleSide;

// A two-sided prop, such as a banner, gets a second skin facing the other way,
// so everything can be drawn with the same one-sided material.
function bake(meshes, textured, inverse) {
  const skins = meshes.flatMap((mesh) => (isTwoSided(mesh) ? [[mesh, 1], [mesh, -1]] : [[mesh, 1]]));
  const vertexCount = skins.reduce((sum, [{ geometry }]) => sum + geometry.getAttribute('position').count, 0);
  const indexCount = skins.reduce((sum, [{ geometry }]) => (
    sum + (geometry.index?.count ?? geometry.getAttribute('position').count)), 0);
  const positions = new Float32Array(vertexCount * 3);
  // One byte an axis is plenty for a direction, and four align better than three.
  const normals = new Int8Array(vertexCount * 4);
  const extra = new Float32Array(vertexCount * (textured ? 2 : 3));
  const indices = new (vertexCount > 0xffff ? Uint32Array : Uint16Array)(indexCount);
  const matrix = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  let vertex = 0;
  let cursor = 0;
  for (const [{ geometry, material, matrixWorld }, facing] of skins) {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    matrix.multiplyMatrices(inverse, matrixWorld);
    normalMatrix.getNormalMatrix(matrix);
    copyPositions(position, matrix, positions, vertex);
    copyNormals(normal, normalMatrix, normals, vertex, { size: 4, scale: facing * 127 });
    if (textured) copyPairs(uv, extra, vertex);
    else for (let index = 0; index < position.count; index += 1) material.color.toArray(extra, (vertex + index) * 3);
    const order = geometry.index?.array;
    const count = order?.length ?? position.count;
    // The other way around, a corner comes before the one it follows.
    const [second, third] = facing > 0 ? [1, 2] : [2, 1];
    for (let index = 0; index < count; index += 3) {
      const a = vertex + (order ? order[index] : index);
      const b = vertex + (order ? order[index + second] : index + second);
      const c = vertex + (order ? order[index + third] : index + third);
      if (isUnderside(positions, a, b, c)) continue;
      indices[cursor] = a;
      indices[cursor + 1] = b;
      indices[cursor + 2] = c;
      cursor += 3;
    }
    vertex += position.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 4, true));
  merged.setAttribute(textured ? 'uv' : 'color', new THREE.BufferAttribute(extra, textured ? 2 : 3));
  merged.setIndex(new THREE.BufferAttribute(indices.slice(0, cursor), 1));
  merged.computeBoundingSphere();
  return merged;
}

// `keep` holds roots that still move or can be clicked. Emptied roots stay in
// place, because colliders refer to them. With `cell`, props are joined per
// square of that many meters, so a large area is still only drawn where seen.
// `finish` returns the material to draw a prop's own material with. Untextured
// props all get the same one, with their colors on the vertices.
export const mergeStatics = (group, finish, options) => runAll(mergeInSteps(group, finish, options));

// The same, with a pause after every joined mesh.
export function* mergeInSteps(group, finish, { keep = new Set(), cell = 0 } = {}) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  const collect = (object) => {
    if (keep.has(object)) return;
    if (object.isMesh && isPlain(object) && object.geometry.getAttribute('normal')) {
      const { material } = object;
      const surface = finish(material);
      const { elements } = object.matrixWorld;
      const square = cell ? `${Math.floor(elements[12] / cell)},${Math.floor(elements[14] / cell)}|` : '';
      const key = `${square}${surface.uuid}`;
      if (!buckets.has(key)) buckets.set(key, { material: surface, textured: Boolean(material.map), meshes: [] });
      buckets.get(key).meshes.push(object);
    }
    object.children.forEach(collect);
  };
  collect(group);
  const inverse = group.matrixWorld.clone().invert();
  yield;
  for (const { material, textured, meshes } of buckets.values()) {
    const merged = new THREE.Mesh(bake(meshes, textured, inverse), material);
    merged.name = 'merged-statics';
    for (const mesh of meshes) mesh.removeFromParent();
    group.add(merged);
    yield;
  }
}
