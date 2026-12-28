import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';

import { createSpellFx } from '../src/spell-fx.js';
import { FORM, SIGIL } from '../src/spell-shapes.js';
import { createSpellShow } from '../src/spell-show.js';
import { mergeCharacter } from '../src/character-merge.js';
import { mergeStatics } from '../src/static-merge.js';
import { WORLD_DATA } from '../src/world-data.js';

const origin = { x: 0, y: 0, z: 0 };

function stage() {
  const drawn = { sprites: 0, chunks: 0, shapes: 0 };
  const count = (kind) => (spec) => {
    drawn[kind] += 1;
    for (const [key, value] of Object.entries(spec)) {
      if (typeof value !== 'boolean') assert.ok(Number.isFinite(value), `${kind} got ${key} = ${value}`);
    }
    assert.ok(!(spec.life <= 0), 'an effect needs time to be seen');
    if (spec.coarseness) assert.ok(Number.isInteger(spec.coarseness), 'a volume with a fraction shows a seam');
  };
  const show = createSpellShow({
    sprite: count('sprites'), chunk: count('chunks'), decal: count('shapes'), volume: count('shapes'),
  }, { flash() {} });
  return { drawn, show };
}

test('every ability of every hero has an effect of its own when it goes off', () => {
  const { heal, roster } = WORLD_DATA.heroes;
  const abilities = Object.values(roster).flatMap((hero) => [...Object.values(hero.abilities), ...hero.signatures]);
  for (const ability of [heal, ...abilities]) {
    const { drawn, show } = stage();
    show.charge(ability.icon, origin, 0, ability.windup, { x: 3, y: 0, z: 0 });
    show.release(ability.icon, { hero: origin, yaw: 0, target: { x: 3, y: 0, z: 0 }, ability, color: 0xffffff });
    assert.ok(drawn.sprites > 0, `${ability.name} shows nothing`);
    // Quick basic attacks stay light; everything else draws on the ground or in the air.
    if (ability.cooldown > 2) assert.ok(drawn.shapes > 0, `${ability.name} is only sparks`);
    if (!ability.projectile) continue;
    const before = drawn.sprites;
    show.impact(ability.projectile, origin);
    assert.ok(drawn.sprites > before, `${ability.name} lands without a mark`);
  }
});

test('reduced motion keeps effects but thins them out', () => {
  const release = (density) => {
    const { drawn, show } = stage();
    show.setDensity(density);
    show.release('pyroclasm', { hero: origin, yaw: 0, target: origin, ability: WORLD_DATA.heroes.roster.mage.signatures[0], color: 0 });
    return drawn.sprites;
  };
  assert.ok(release(0.35) > 0 && release(0.35) < release(1) * 0.6);
});

test('an idle effect buffer draws nothing, and a full one replaces its oldest sprites', () => {
  const fx = createSpellFx({ particles: new THREE.Texture(), sigils: new THREE.Texture(), noise: new THREE.Texture() });
  const [shapes, chunks, sprites] = fx.group.children;
  assert.equal(sprites.geometry.instanceCount, 0);
  fx.sprite({ ...origin, life: 0.5 });
  fx.chunk({ ...origin, life: 0.2 });
  fx.update(0.1);
  assert.deepEqual([sprites.geometry.instanceCount, chunks.geometry.instanceCount], [1, 1]);
  fx.update(0.5);
  assert.deepEqual([sprites.geometry.instanceCount, chunks.geometry.instanceCount], [0, 0]);

  const capacity = sprites.geometry.getAttribute('aOrigin').count;
  const [decals, volumes] = shapes.children;
  fx.decal({ design: SIGIL.fire, life: 0.4 });
  fx.volume({ form: FORM.sphere, life: 0.4 });
  fx.update(0.1, origin);
  assert.deepEqual([decals.geometry.instanceCount, volumes.geometry.instanceCount], [1, 1]);
  fx.update(0.4, origin);
  assert.deepEqual([decals.geometry.instanceCount, volumes.geometry.instanceCount], [0, 0]);

  for (let index = 0; index < capacity + 5; index += 1) fx.sprite({ ...origin, x: index, life: 1 });
  fx.update(0.1);
  assert.equal(sprites.geometry.instanceCount, capacity);
  assert.equal(sprites.geometry.getAttribute('aOrigin').getX(4), capacity + 4);
});

test('a long effect survives any number of short ones, and the clock starting over', () => {
  const fx = createSpellFx({ particles: new THREE.Texture(), sigils: new THREE.Texture(), noise: new THREE.Texture() });
  const [, volumes] = fx.group.children[0].children;
  const origins = volumes.geometry.getAttribute('aOrigin');
  // Marked by its position; its birth has to keep up with the clock.
  const longOne = () => {
    for (let index = 0; index < volumes.geometry.instanceCount; index += 1) if (origins.getX(index) === 77) return origins.getW(index);
    return null;
  };
  // Just before the clock starts over.
  for (let second = 0; second < 995; second += 1) fx.update(1);
  fx.volume({ x: 77, life: 20 });
  const age = () => fx.group.children[1].material.uniforms.uTime.value - longOne();
  for (let step = 1; step <= 600; step += 1) {
    fx.volume({ life: 0.1 });
    fx.update(1 / 60);
    assert.notEqual(longOne(), null, `gone after ${step} short effects`);
    assert.ok(Math.abs(age() - step / 60) < 1e-3, `it is ${age()} s old after ${step / 60} s`);
  }
});

test('merging props keeps every face the camera can see and leaves moving ones alone', () => {
  const group = new THREE.Group();
  const picture = new THREE.Texture();
  const moving = new THREE.Group();
  const add = (parent, x, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    mesh.position.x = x;
    parent.add(mesh);
  };
  add(group, 0, new THREE.MeshStandardMaterial({ map: picture }));
  add(group, 4, new THREE.MeshStandardMaterial({ map: picture }));
  add(group, 8, new THREE.MeshStandardMaterial({ color: 0xff0000 }));
  add(moving, 12, new THREE.MeshStandardMaterial({ map: picture }));
  group.add(moving);
  const surfaces = new Map();
  const finish = ({ map }) => {
    if (!surfaces.has(map)) surfaces.set(map, new THREE.MeshLambertMaterial({ map, vertexColors: !map }));
    return surfaces.get(map);
  };
  mergeStatics(group, finish, { keep: new Set([moving]) });
  const merged = group.children.filter(({ name }) => name === 'merged-statics');
  assert.equal(merged.length, 2, 'one per picture, one for painted props');
  assert.deepEqual(merged.map(({ geometry }) => geometry.index.count / 3).sort((a, b) => a - b), [10, 20], 'a box loses only its underside');
  assert.equal(moving.children.length, 1);
  const bounds = new THREE.Box3().setFromObject(merged.find(({ material }) => material.map));
  assert.deepEqual([bounds.min.x, bounds.max.x], [-0.5, 4.5]);
  assert.deepEqual(merged.find(({ material }) => material.vertexColors).geometry.getAttribute('color').array.slice(0, 3), new Float32Array([1, 0, 0]));
});

test('a two-sided prop keeps both of its sides when it is merged', () => {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x00ff00, side: THREE.DoubleSide })));
  mergeStatics(group, () => new THREE.MeshLambertMaterial({ vertexColors: true }));
  const { index, attributes: { normal } } = group.children[0].geometry;
  assert.equal(index.count / 3, 4);
  assert.deepEqual([...new Set(Array.from({ length: normal.count }, (_, at) => normal.getZ(at)))].sort(), [-1, 1]);
});

test('joining a character keeps its shape in every pose, held weapons included', () => {
  const [hip, hand] = [new THREE.Bone(), new THREE.Bone()];
  hand.position.set(0, 1, 0);
  hip.add(hand);
  const skeletonRoot = new THREE.Group();
  skeletonRoot.add(hip);
  skeletonRoot.updateMatrixWorld(true);
  const picture = new THREE.Texture();
  const limb = (bone, y) => {
    const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(0, y, 0);
    const { count } = geometry.getAttribute('position');
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: count * 4 }, (_, at) => (at % 4 ? 0 : bone)), 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: count * 4 }, (_, at) => (at % 4 ? 0 : 1)), 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ map: picture }));
    skeletonRoot.add(mesh);
    mesh.bind(new THREE.Skeleton([hip, hand]), new THREE.Matrix4());
    return mesh;
  };
  limb(0, 0);
  limb(1, 1);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1, 0.1), new THREE.MeshStandardMaterial({ map: picture }));
  blade.position.set(0.5, 0, 0);
  hand.add(blade);

  const outline = () => {
    skeletonRoot.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    const point = new THREE.Vector3();
    skeletonRoot.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.skeleton?.update();
      for (let at = 0; at < mesh.geometry.getAttribute('position').count; at += 1) {
        bounds.expandByPoint(mesh.getVertexPosition(at, point).applyMatrix4(mesh.matrixWorld));
      }
    });
    return [...bounds.min.toArray(), ...bounds.max.toArray()].map((value) => Number(value.toFixed(4)));
  };
  const poses = [[0, 0], [0.7, -1.1]];
  const pose = ([turn, reach]) => {
    hip.rotation.z = turn;
    hand.rotation.x = reach;
    return outline();
  };
  const before = poses.map(pose);
  pose(poses[0]);
  mergeCharacter(skeletonRoot);
  const drawn = [];
  skeletonRoot.traverse((mesh) => { if (mesh.isMesh) drawn.push(mesh); });
  assert.equal(drawn.length, 1, 'one look, one draw call');
  assert.deepEqual(poses.map(pose), before);
});
