import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';
import { copyNormals, copyPairs, copyPositions } from '../src/scenery/copy-corners.js';

const CORNERS = [[-0.8, 0.25, 0.5], [0.1, -0.9, 0.3], [0.6, 0.7, -0.2], [0, 1, 0]];
const packed = (Type, range) => new THREE.BufferAttribute(new Type(CORNERS.flat().map((value) => Math.round((Type.name.startsWith('U') ? Math.abs(value) : value) * range))), 3, true);

// Every way a model file may keep its corners.
const LAYOUTS = {
  plain: new THREE.Float32BufferAttribute(CORNERS.flat(), 3),
  bytes: packed(Int8Array, 127),
  'unsigned bytes': packed(Uint8Array, 255),
  shorts: packed(Int16Array, 32767),
  'unsigned shorts': packed(Uint16Array, 65535),
  shared: new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(CORNERS.flatMap((corner) => [9, ...corner, 9])), 5), 3, 1),
};
const MATRIX = new THREE.Matrix4().compose(new THREE.Vector3(3, -2, 7), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 1.1, -0.7)), new THREE.Vector3(1.5, 0.5, -2));
const TURN = new THREE.Matrix3().getNormalMatrix(MATRIX);

test('corners end up exactly where three.js puts them, however they are packed', () => {
  const point = new THREE.Vector3();
  for (const [name, attribute] of Object.entries(LAYOUTS)) {
    const [positions, normals, pairs] = [new Float32Array(15), new Float32Array(15), new Float32Array(10)];
    const [bytes, turned] = [new Int8Array(20), new Int8Array(20)];
    // The first place belongs to somebody else.
    copyPositions(attribute, MATRIX, positions, 1);
    copyNormals(attribute, TURN, normals, 1);
    copyNormals(attribute, TURN, bytes, 1, { size: 4, scale: 127 });
    copyNormals(attribute, TURN, turned, 1, { size: 4, scale: -127 });
    copyPairs(attribute, pairs, 1);
    const wanted = { positions: new Float32Array(15), normals: new Float32Array(15), bytes: new Int8Array(20), turned: new Int8Array(20), pairs: new Float32Array(10) };
    for (let index = 0; index < CORNERS.length; index += 1) {
      point.fromBufferAttribute(attribute, index).applyMatrix4(MATRIX).toArray(wanted.positions, (index + 1) * 3);
      point.fromBufferAttribute(attribute, index).applyMatrix3(TURN).normalize().toArray(wanted.normals, (index + 1) * 3);
      point.fromBufferAttribute(attribute, index).applyMatrix3(TURN).normalize().multiplyScalar(127).round().toArray(wanted.bytes, (index + 1) * 4);
      point.fromBufferAttribute(attribute, index).applyMatrix3(TURN).normalize().multiplyScalar(-127).round().toArray(wanted.turned, (index + 1) * 4);
      wanted.pairs.set([attribute.getX(index), attribute.getY(index)], (index + 1) * 2);
    }
    assert.deepEqual({ positions, normals, bytes, turned, pairs }, wanted, name);
  }
});

test('corners packed in a way nobody knows are refused, not misread', () => {
  const attribute = new THREE.BufferAttribute(new Uint32Array(3), 3, true);
  assert.throws(() => copyPositions(attribute, MATRIX, new Float32Array(3), 0), /Uint32Array/);
});
