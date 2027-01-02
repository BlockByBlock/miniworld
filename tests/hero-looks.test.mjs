// What a hero wears once the ultimate of a branch is theirs, and how an actor changes into it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { cryptAssets, ravenrestAssets, shoreAssets, villageAssets } from '../src/asset-order.js';
import { Actor } from '../src/bodies/actor.js';
import { dressedFor } from '../src/game/heroes.js';
import { assets } from '../src/models.js';
import { PERFORMANCE_BUDGET } from '../src/optimization-contracts.js';
import { validateWorldData, WORLD_DATA } from '../src/world-data.js';

const { knight, mage } = WORLD_DATA.heroes.roster;
const looks = knight.tree.map(({ look }) => look);
const worn = looks.flatMap(({ assetKey, weapons }) => [assetKey, weapons.main.assetKey, weapons.off.assetKey]);

test('the ultimate decides what the Knight wears', () => {
  assert.equal(dressedFor(knight, null), null);
  for (const branch of knight.tree) assert.equal(dressedFor(knight, branch.ultimate.id), branch);
  // Nobody has drawn the others yet.
  assert.equal(dressedFor(mage, mage.tree[0].ultimate.id), null);
});

test('the looks fit the bones of the heroes, stay light, and share the one color chart', () => {
  const headerOf = (key) => {
    const file = readFileSync(new URL(`../public${WORLD_DATA.assets[key]}`, import.meta.url));
    return JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
  };
  const bonesOf = ({ nodes, skins }) => skins[0].joints.map((joint) => nodes[joint].name).sort();
  const bones = bonesOf(headerOf('vale'));
  for (const key of worn) {
    const header = headerOf(key);
    assert.deepEqual(header.images ?? [], [], `${key} carries a picture of its own`);
    assert.deepEqual(header.materials.map(({ extras }) => extras?.mapFrom).filter(Boolean), [WORLD_DATA.assets.vale], key);
    const triangles = header.meshes.flatMap(({ primitives }) => primitives).reduce((sum, { indices }) => sum + header.accessors[indices].count / 3, 0);
    assert.ok(triangles < PERFORMANCE_BUDGET.maxSingleModelTriangles, `${key} has ${triangles} triangles`);
  }
  for (const { assetKey } of looks) assert.deepEqual(bonesOf(headerOf(assetKey)), bones, assetKey);
});

test('the looks are there wherever a run goes on, and the village does not wait for them', () => {
  const village = villageAssets(WORLD_DATA);
  for (const key of worn) {
    assert.ok(!village.has(key), `${key} makes the village wait`);
    for (const assetsOf of [cryptAssets, shoreAssets, ravenrestAssets]) assert.ok(assetsOf(WORLD_DATA).has(key), `${key} is missing`);
  }
});

test('rejects a look without a body, a size, or weapons that exist', () => {
  const mistakes = [
    [(look) => { delete look.assetKey; }, /tree\.Duelist\.look\.assetKey/],
    [(look) => { look.height = 0; }, /tree\.Duelist\.look\.height/],
    [(look) => { look.weapons.off.assetKey = 'nothing'; }, /tree\.Duelist\.look\.weapons\.off\.assetKey/],
    [(look) => { look.weapons.off.upright = 'yes'; }, /tree\.Duelist\.look\.weapons\.off/],
    [(look) => { look.cape = true; }, /tree\.Duelist\.look\.cape/],
  ];
  for (const [change, message] of mistakes) {
    const copy = structuredClone(WORLD_DATA.raw);
    change(copy.heroes.roster.knight.tree.find(({ name }) => name === 'Duelist').look);
    assert.throws(() => validateWorldData(copy), message);
  }
});

// A box with the three places that hold something, and a light where there is one.
function standIn({ hasHalo = false } = {}) {
  const scene = new THREE.Group();
  const [chest, right, left] = ['chest', 'handslotr', 'handslotl'].map((name) => Object.assign(new THREE.Bone(), { name }));
  scene.add(chest, right, left);
  const skin = (material) => {
    const geometry = new THREE.BoxGeometry(1, 2, 1);
    const count = geometry.attributes.position.count;
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(count * 4), 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(count * 4).map((_, index) => (index % 4 === 0 ? 1 : 0)), 4));
    const mesh = new THREE.SkinnedMesh(geometry, material);
    scene.add(mesh);
    scene.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([chest, right, left]));
  };
  skin(new THREE.MeshStandardMaterial({ map: new THREE.Texture() }));
  if (hasHalo) skin(new THREE.MeshStandardMaterial({ emissive: 0xffe27a }));
  return { scene, animations: [] };
}

function dressedKnight() {
  assets.set('heroClips', { animations: [new THREE.AnimationClip('Idle', 1, [])] });
  const held = Object.values(knight.weapons).map(({ assetKey }) => assetKey);
  for (const key of ['knight', ...held, ...worn]) assets.set(key, standIn({ hasHalo: key === 'knightPaladin' }));
  const actor = new Actor({ ...knight, type: 'player', position: new THREE.Vector3(), sceneRoot: new THREE.Group() });
  for (const { name, look } of knight.tree) actor.addLook(name, look);
  return actor;
}

test('the Knight changes clothes and weapons, and back again', () => {
  const actor = dressedKnight();
  const plain = { visual: actor.visual, handWeapon: actor.handWeapon };
  assert.equal(actor.wearLook('Nobody'), false);
  assert.equal(actor.wearLook('Paladin'), true);
  assert.equal(actor.wearLook('Paladin'), false);
  assert.notEqual(actor.visual, plain.visual);
  assert.equal(actor.height, looks[2].height);
  assert.equal(actor.halo.length, 1);
  assert.equal(actor.currentClipName, 'Idle');
  assert.deepEqual([...actor.looks.values()].filter(({ holder }) => holder.visible).length, 1);
  // These carry their sword in the hand, whether there is a fight or not.
  assert.ok(actor.handWeapon.visible);
  actor.setWeaponSheathed(true);
  assert.ok(actor.handWeapon.visible);
  assert.equal(actor.wearLook('Bastion'), true);
  assert.equal(actor.halo.length, 0);
  assert.equal(actor.wearLook(null), true);
  assert.equal(actor.visual, plain.visual);
  assert.equal(actor.handWeapon, plain.handWeapon);
  assert.equal(actor.height, knight.height);
});

test('a tower shield stays on its feet, however the arm turns', () => {
  const actor = dressedKnight();
  actor.wearLook('Bastion');
  const hand = actor.offHand.parent;
  for (let turn = -3; turn <= 3; turn += 0.5) {
    hand.rotation.set(0, 0, turn);
    actor.update(0.016);
    actor.root.updateMatrixWorld(true);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(actor.offHand.getWorldQuaternion(new THREE.Quaternion()));
    assert.ok(up.y > 0.99, `${turn}: ${up.y}`);
  }
});
