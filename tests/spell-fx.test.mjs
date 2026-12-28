import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';

import { createSpellFx } from '../src/spell-fx.js';
import { createSpellShow } from '../src/spell-show.js';
import { mergeStatics } from '../src/static-merge.js';
import { WORLD_DATA } from '../src/world-data.js';

const origin = { x: 0, y: 0, z: 0 };

function stage() {
  const drawn = { sprites: 0, chunks: 0 };
  const count = (kind) => (spec) => {
    drawn[kind] += 1;
    for (const [key, value] of Object.entries(spec)) assert.ok(Number.isFinite(value), `${kind} got ${key} = ${value}`);
    assert.ok(!(spec.life <= 0), 'a sprite needs time to be seen');
  };
  const show = createSpellShow({ sprite: count('sprites'), chunk: count('chunks') }, { flash() {} });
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
  const fx = createSpellFx(new THREE.Texture());
  const [chunks, sprites] = fx.group.children;
  assert.equal(sprites.geometry.instanceCount, 0);
  fx.sprite({ ...origin, life: 0.5 });
  fx.chunk({ ...origin, life: 0.2 });
  fx.update(0.1);
  assert.deepEqual([sprites.geometry.instanceCount, chunks.geometry.instanceCount], [1, 1]);
  fx.update(0.5);
  assert.deepEqual([sprites.geometry.instanceCount, chunks.geometry.instanceCount], [0, 0]);

  const capacity = sprites.geometry.getAttribute('aOrigin').count;
  for (let index = 0; index < capacity + 5; index += 1) fx.sprite({ ...origin, x: index, life: 1 });
  fx.update(0.1);
  assert.equal(sprites.geometry.instanceCount, capacity);
  assert.equal(sprites.geometry.getAttribute('aOrigin').getX(4), capacity + 4);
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
  mergeStatics(group, { keep: new Set([moving]) });
  const merged = group.children.filter(({ name }) => name === 'merged-statics');
  assert.equal(merged.length, 2, 'one per picture, one for painted props');
  assert.deepEqual(merged.map(({ geometry }) => geometry.index.count / 3).sort((a, b) => a - b), [10, 20], 'a box loses only its underside');
  assert.equal(moving.children.length, 1);
  const bounds = new THREE.Box3().setFromObject(merged.find(({ material }) => material.map));
  assert.deepEqual([bounds.min.x, bounds.max.x], [-0.5, 4.5]);
  assert.deepEqual(merged.find(({ material }) => material.vertexColors).geometry.getAttribute('color').array.slice(0, 3), new Float32Array([1, 0, 0]));
});
