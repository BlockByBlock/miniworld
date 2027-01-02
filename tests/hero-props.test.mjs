// What a hero wears and throws, and what is left of a place that is behind them.
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { createBerserkerProps } from '../src/effects/berserker-props.js';
import {
  createHitFlashController, installCharacterRimGlow, prepareIron, wearIron, wearOwnCoat,
} from '../src/bodies/character-fx.js';
import { createDungeonLights } from '../src/scenery/dungeon-lights.js';
import { createSeaProps } from '../src/effects/sea-props.js';
import { createTorchFx } from '../src/effects/torch-fx.js';
import { MOST_STONES } from '../src/game/style-berserker.js';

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
  const props = createBerserkerProps({ parent, modelOf: () => actorIn(clothes()).visual, finish: (material) => material });
  const hero = new THREE.Vector3();
  const target = { root: new THREE.Group(), dead: false };
  target.root.position.set(0, 0, 6);
  props.axeThrown({ id: 1, target, delay: 0, seconds: 1, isLucky: false }, hero);
  props.boulder({ line: { x0: 0, z0: 0, x1: 0, z1: 9 }, seconds: 1, width: 2 });
  props.update(0.1, hero);
  assert.deepEqual(props.count(), { axes: 1, rocks: 1 });
  props.clear();
  assert.deepEqual(props.count(), { axes: 0, rocks: 0 });
  assert.ok(parent.children.every(({ visible }) => !visible));
  props.update(0.1, hero);
  assert.deepEqual(props.count(), { axes: 0, rocks: 0 });
});

test('the axes that fly are those that the hero holds', () => {
  const parent = new THREE.Group();
  const made = [];
  const modelOf = (name) => {
    made.push(name);
    const { visual, part } = actorIn(clothes());
    part.material.name = name;
    return visual;
  };
  const props = createBerserkerProps({ parent, modelOf, finish: (material) => material });
  const axes = parent.getObjectByName('style-axes');
  const rocks = parent.getObjectByName('style-rocks');
  for (const [name, wanted] of [[null, 'axe'], ['throwerAxe', 'throwerAxe'], ['throwerAxe', 'throwerAxe'], [null, 'axe']]) {
    props.throwing(name);
    assert.equal(axes.material.name, wanted);
    assert.equal(rocks.material.name, 'axe');
  }
  assert.deepEqual(made, ['axe', 'throwerAxe'], 'each is built once');
});

test('a boulder is gone where it shatters, and the stones of a jump stand as long as the fight says', () => {
  const props = createBerserkerProps({ parent: new THREE.Group(), modelOf: () => actorIn(clothes()).visual, finish: (material) => material });
  const hero = new THREE.Vector3();
  const rocksWith = (stones, delta = 0.1) => {
    props.update(delta, hero, stones);
    return props.count().rocks;
  };
  props.boulder({ line: { x0: 0, z0: 0, x1: 0, z1: 9 }, seconds: 1, width: 2 });
  const stones = Array.from({ length: MOST_STONES }, (_, id) => ({ id, x: id, z: 0, age: 0.5, left: 5 }));
  assert.equal(rocksWith(stones), 1 + MOST_STONES, 'room for all of them at once');
  assert.equal(rocksWith(stones.slice(1), 1), MOST_STONES - 1);
  assert.equal(rocksWith([]), 0);
});

test('the animals of an Aqua Master swim where the fight says, and are gone when it is over', async () => {
  globalThis.self ??= globalThis;
  const load = async (name) => {
    const { buffer, byteOffset, byteLength } = await readFile(new URL(`../public/assets/models/shared/beasts/sea_${name}.glb`, import.meta.url));
    return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer.slice(byteOffset, byteOffset + byteLength), '');
  };
  const [ray, shark, dolphin] = await Promise.all(['manta_ray', 'shark', 'dolphin'].map(load));
  const parent = new THREE.Group();
  const props = createSeaProps({ parent, noise: new THREE.Texture() });
  const hero = new THREE.Group();
  const swim = (seconds, crew = {}) => {
    for (let time = 0; time < seconds - 1e-9; time += 0.02) props.update(0.02, hero, { guards: 0, ...crew });
  };
  // In the village the models are still on their way.
  swim(0.1, { guards: 1, guardRadius: 3.5 });
  props.setPrewarmVisible(true);
  props.setPrewarmVisible(false);
  props.clear();
  props.buildAnimals({ ray, shark, dolphin });
  const mesh = (name) => parent.getObjectByName(`sea-${name}`);
  // Now all of them can go to the graphics card, before the first fight.
  props.setPrewarmVisible(true);
  assert.ok(parent.children.every(({ count, geometry, visible }) => visible && count === 1 && geometry.attributes.position));
  props.setPrewarmVisible(false);
  assert.ok(parent.children.every(({ count, visible }) => !visible && count === 0));
  for (const name of ['ray', 'shark', 'dolphin']) assert.ok(mesh(name).geometry.index.count > mesh(`${name}Belly`).geometry.index.count, `${name} has a back and a belly`);
  // The tail of a shark is its narrow end, and it swims the other way.
  const { array, count } = mesh('shark').geometry.attributes.position;
  const widest = (isAhead) => Math.max(...Array.from({ length: count }, (_, at) => (Math.abs(array[at * 3 + 2] - (isAhead ? 0.25 : -0.25)) < 0.06 ? Math.abs(array[at * 3]) : 0)));
  assert.ok(widest(true) > widest(false), 'it looks along z');

  // Those that stay with the hero are drawn wherever the rules have them, side by side.
  const friend = (x, swims = 'shark') => {
    const root = new THREE.Group();
    root.position.set(x, 0, 4);
    return { root, swims, visual: new THREE.Group(), ground: 0, deathTimer: 0, companion: { windup: 0, definition: { windup: 0.3 } } };
  };
  const friends = [friend(1), friend(1), friend(1), friend(1, null), friend(9)];
  friends[4].root.visible = false;
  swim(0.1, { friends });
  assert.equal(props.count().sharks, 3, 'neither the wolf, nor who is away');
  const spots = [0, 1, 2].map((index) => {
    const spot = new THREE.Matrix4();
    mesh('shark').getMatrixAt(index, spot);
    return new THREE.Vector3().setFromMatrixPosition(spot);
  });
  assert.ok(spots.every(({ x, z }) => Math.hypot(x - 1, z - 4) < 1), 'close to where they are');
  assert.ok(spots[0].distanceTo(spots[1]) > 0.5 && spots[1].distanceTo(spots[2]) > 0.5, 'nobody hides another');
  friends[0].companion.windup = 0.15;
  const [{ z: calm }] = spots;
  swim(0.02, { friends });
  const lunge = new THREE.Matrix4();
  mesh('shark').getMatrixAt(0, lunge);
  assert.ok(new THREE.Vector3().setFromMatrixPosition(lunge).z > calm + 0.4, 'a bite is a lunge');
  swim(0.02);
  assert.equal(props.count().sharks, 0);

  swim(1, { guards: 3, guardRadius: 6 });
  assert.deepEqual(props.count(), {
    rays: 3, sharks: 0, dolphins: 0, tridents: 0,
  });
  // Along a wall, in a corner, and in a corridor they stay inside, and never jump.
  const room = { minX: -16, maxX: 16, minZ: -70, maxZ: -50 };
  const corridor = { minX: -2, maxX: 2, minZ: -50, maxZ: -44 };
  const where = Array.from({ length: 3 }, () => new THREE.Vector3());
  const heading = Array.from({ length: 3 }, () => new THREE.Vector3());
  // Most a ray may move and turn in a frame at 30 frames a second.
  const watch = (seconds, bounds, step = [0, 0], isSettled = true) => {
    let [far, turned] = [0, 0];
    for (let time = 0; time < seconds; time += 1 / 30) {
      hero.position.x += step[0] / 30;
      hero.position.z += step[1] / 30;
      props.update(1 / 30, hero, { guards: 3, guardRadius: 6, room: bounds });
      for (let index = 0; index < 3; index += 1) {
        const spot = new THREE.Matrix4();
        parent.getObjectByName('sea-ray').getMatrixAt(index, spot);
        const now = new THREE.Vector3().setFromMatrixPosition(spot);
        const ahead = new THREE.Vector3(0, 0, 1).transformDirection(spot);
        if (time > 0) {
          far = Math.max(far, now.distanceTo(where[index]));
          turned = Math.max(turned, ahead.angleTo(heading[index]));
        }
        if (isSettled) assert.ok(now.x >= bounds.minX + 0.85 && now.x <= bounds.maxX - 0.85 && now.z >= bounds.minZ + 0.85 && now.z <= bounds.maxZ - 0.85, `a ray at ${now.x.toFixed(2)}, ${now.z.toFixed(2)}`);
        where[index].copy(now);
        heading[index].copy(ahead);
      }
    }
    return [far, turned];
  };
  for (const [name, bounds, x, z, step] of [
    ['the corner', room, 15.4, -69.4], ['the wall', room, 15.4, -60], ['along the wall', room, 15.4, -65, [0, 3]], ['a corridor', corridor, 1.4, -47],
  ]) {
    props.clear();
    hero.position.set(x, 0, z);
    const [far, turned] = watch(4, bounds, step);
    assert.ok(far < 0.35 && turned < 0.36, `${name}: ${far.toFixed(2)} m and ${turned.toFixed(2)} in a frame`);
  }
  // Through a door the walls change at once, and they still do not jump.
  props.clear();
  hero.position.set(0, 0, -53);
  watch(1, room, [0, 3]);
  assert.ok(watch(1, corridor, [0, 3], false)[0] < 0.55);
  // A hero with their back to the wall is not in the way.
  hero.position.set(0, 0, 0);
  props.clear();
  swim(1, { guards: 3, guardRadius: 6 });
  const line = {
    x0: 0, z0: 0, x1: 0, z1: 9,
  };
  const at = new THREE.Vector3();
  const place = new THREE.Matrix4();
  const whereIs = (name) => {
    mesh(name).getMatrixAt(0, place);
    return at.setFromMatrixPosition(place);
  };
  props.shoot({
    line, seconds: 0.4, width: 2, size: 1,
  });
  swim(0.1);
  const { z } = whereIs('shark');
  swim(0.1);
  assert.ok(z > 1 && whereIs('shark').z > z + 1);
  props.bite({ line, seconds: 0.24, size: 1.9 });
  props.glide({ line, seconds: 1, width: 3 });
  props.hover({ comes: 0.5, seconds: 3 });
  props.strike({
    x: 1, z: 4, seconds: 0.3, radius: 6,
  });
  swim(0.1);
  assert.deepEqual(props.count(), {
    rays: 2, sharks: 2, dolphins: 0, tridents: 1,
  });
  swim(5);
  const nobody = {
    rays: 0, sharks: 0, dolphins: 0, tridents: 0,
  };
  assert.deepEqual(props.count(), nobody);
  // A dolphin comes down on its prey, even if that has moved on, and then it is gone.
  const target = { root: new THREE.Group(), dead: false };
  target.root.position.set(0, 0, 6);
  props.dive({ target, from: { x: 0, z: 0 }, seconds: 0.6 });
  swim(0.3);
  assert.ok(whereIs('dolphin').y > 2, 'high over everyone');
  target.root.position.set(1, 0, 6);
  swim(0.28);
  assert.ok(whereIs('dolphin').distanceTo(target.root.position) < 1);
  swim(0.3);
  assert.deepEqual(props.count(), nobody);
  props.hover({ comes: 0.5, seconds: 3 });
  props.clear();
  swim(0.02);
  assert.deepEqual(props.count(), nobody, 'all at once');

  // They really swim, from one pose to the next, and the processor leaves every corner alone:
  // moving them all by hand cost it half as much again as everything else it draws.
  const { geometry, material } = mesh('ray');
  const corners = () => Object.values(geometry.attributes).map(({ version }) => version);
  const uploads = corners();
  const poses = new Set();
  const shares = new Set();
  for (let frame = 0; frame < 90; frame += 1) {
    swim(0.02, { guards: 1, guardRadius: 3.5 });
    const { position, aNextPosition } = geometry.attributes;
    assert.notEqual(position, aNextPosition);
    poses.add(position);
    shares.add(material.uniforms.uShare.value);
  }
  assert.equal(poses.size, 8);
  assert.ok(shares.size > 20 && [...shares].every((share) => share >= 0 && share < 1));
  assert.deepEqual(corners(), uploads);
  assert.equal(mesh('rayBelly').material.uniforms.uShare, material.uniforms.uShare, 'the belly bends with the back');
  assert.equal(mesh('storm').material.uniforms.uShare, material.uniforms.uShare, 'the storm ray bends with the others');

  // Fighting in the village before the models arrive can advance the stroke past pose 0.
  const lateParent = new THREE.Group();
  const late = createSeaProps({ parent: lateParent, noise: new THREE.Texture() });
  for (let frame = 0; frame < 15; frame += 1) late.update(0.02, hero, { guards: 1, guardRadius: 3.5 });
  late.buildAnimals({ ray, shark, dolphin });
  const { position: builtPosition, position0, position1 } = lateParent.getObjectByName('sea-ray').geometry.attributes;
  assert.notEqual(builtPosition, position0, 'starts on the stroke pose, not back at 0');
  assert.equal(builtPosition, position1);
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
