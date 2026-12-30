// What a hero wears and throws, and what is left of a place that is behind them.
import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';

import { createBerserkerProps } from '../src/berserker-props.js';
import {
  createHitFlashController, installCharacterRimGlow, prepareIron, wearIron, wearOwnCoat,
} from '../src/character-fx.js';
import { createDungeonLights } from '../src/dungeon-lights.js';
import { createTorchFx } from '../src/torch-fx.js';

const clothes = () => new THREE.MeshStandardMaterial({ map: new THREE.Texture() });

function actorIn(material) {
  const visual = new THREE.Group();
  const part = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  visual.add(part);
  return { visual, part, root: visual };
}

test('only the Knight turns to iron, and is back in their own clothes afterwards', () => {
  const shared = clothes();
  const { map, roughness } = shared;
  const [knight, elin] = [actorIn(shared), actorIn(shared)];
  prepareIron(knight);
  const flash = createHitFlashController();
  flash.prepare(knight);

  wearIron(knight, true);
  const armor = knight.part.material;
  assert.notEqual(armor.map, map);
  assert.deepEqual([elin.part.material, shared.map, shared.roughness], [shared, map, roughness], 'Elin wears the same clothes as before');
  wearIron(knight, false);
  assert.equal(knight.part.material, shared);

  // A blow lands just before, and just before it is over.
  for (const [isIron, wanted] of [[true, armor], [false, shared]]) {
    flash.trigger(knight, 0.1);
    wearIron(knight, isIron);
    flash.update(0.2);
    assert.equal(knight.part.material, wanted);
    flash.trigger(knight, 0.1);
    assert.notEqual(knight.part.material, wanted, 'it still flashes');
    flash.update(0.2);
    assert.equal(knight.part.material, wanted);
  }
});

test('a companion glows in a coat of its own, and those alike share it', () => {
  const shared = clothes();
  const [village, first, second] = [actorIn(shared), actorIn(shared), actorIn(shared)];
  const coats = new Map();
  for (const actor of [first, second]) wearOwnCoat(actor, coats, { glow: '#ff0000' });
  assert.equal(first.part.material, second.part.material);
  assert.notEqual(first.part.material, village.part.material);
  assert.equal(shared.emissive.getHex(), 0);
  assert.equal(first.part.material.emissive.getHex(), 0xff0000);
});

test('iron needs no shader of its own, neither on the hero nor on their sword', () => {
  const { visual, part } = actorIn(clothes());
  installCharacterRimGlow(visual);
  // Weapons come later, and without the glow.
  const { part: sword } = actorIn(clothes());
  visual.add(sword);
  const shaders = () => [part, sword].map(({ material }) => material.customProgramCacheKey());
  const before = shaders();
  assert.notEqual(before[0], before[1]);
  wearIron({ visual }, true);
  assert.deepEqual(shaders(), before);
  wearIron({ visual }, false);
});

test('axes that were cleared away are out of sight at once, and remember nobody', () => {
  const parent = new THREE.Group();
  const props = createBerserkerProps({ parent, axeModel: actorIn(clothes()).visual, finish: (material) => material });
  const hero = new THREE.Vector3();
  const target = { root: new THREE.Group(), dead: false };
  target.root.position.set(0, 0, 6);
  props.axeThrown({ id: 1, target, delay: 0, seconds: 1, isLucky: false }, hero);
  props.setStones(3);
  props.update(0.1, hero);
  assert.deepEqual(props.count(), { axes: 1, rocks: 3 });
  props.clear();
  assert.deepEqual(props.count(), { axes: 0, rocks: 0 });
  assert.ok(parent.children.every(({ visible }) => !visible));
  props.update(0.1, hero);
  assert.deepEqual(props.count(), { axes: 0, rocks: 0 });
});

test('a place that is behind the hero keeps no flames and no lamps', () => {
  const scene = new THREE.Scene();
  const visibleZoneIds = new Set(['hub', 'pier']);
  const lights = createDungeonLights(scene, { visibleZoneIds, isCalm: () => false });
  const torches = createTorchFx(scene);
  for (const zoneId of visibleZoneIds) {
    lights.record(zoneId, { x: 0, z: 0 });
    torches.addSite({ zoneId, kind: 'torch', x: 0, y: 1, z: 0, sizeY: 1 });
  }
  const flames = () => {
    torches.update(0, visibleZoneIds, new THREE.Quaternion());
    return scene.getObjectByName('torch-flames-outer').count;
  };
  lights.apply();
  assert.deepEqual([lights.countLit(), flames()], [2, 2]);
  lights.forget(new Set(['hub']));
  torches.forget(new Set(['hub']));
  lights.apply();
  assert.deepEqual([lights.countLit(), flames()], [1, 1]);
});
