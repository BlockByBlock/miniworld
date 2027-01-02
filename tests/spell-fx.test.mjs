import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';

import { bodiesOf } from '../src/game/heroes.js';
import { SFX_RECIPES } from '../src/audio.js';
import { createCombatShow } from '../src/effects/combat-show.js';
import { createSpellFx } from '../src/effects/spell-fx.js';
import { FORM, SIGIL } from '../src/effects/spell-shapes.js';
import { createSpellShow } from '../src/effects/spell-show.js';
import { createStrokes } from '../src/effects/spell-strokes.js';
import { createBerserkerShow } from '../src/effects/berserker-show.js';
import { createDruidShow } from '../src/effects/druid-show.js';
import { createFoeEffects } from '../src/effects/foe-effects.js';
import { createHuntShow } from '../src/effects/hunt-show.js';
import { createKnightShow } from '../src/effects/knight-show.js';
import { createMageShow } from '../src/effects/mage-show.js';
import { createRogueShow } from '../src/effects/rogue-show.js';
import { createSeaShow } from '../src/effects/sea-show.js';
import { createSkillShow } from '../src/effects/skill-show.js';
import { mergeCharacter } from '../src/bodies/character-merge.js';
import { mergeStatics } from '../src/scenery/static-merge.js';
import { createUltimateShow } from '../src/effects/ultimate-show.js';
import {
  arena, foe, heroes, upTo,
} from './support/arena.mjs';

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
  const fx = {
    sprite: count('sprites'), chunk: count('chunks'), decal: count('shapes'), volume: count('shapes'), moveEye({ x, z }) { assert.ok(Number.isFinite(x + z)); },
  };
  return { drawn, fx, show: createSpellShow(fx, { flash() {} }) };
}

test('no two effects share a name, or one of them would never be seen', () => {
  const { fx } = stage();
  const strokes = createStrokes(fx);
  const light = { flash() {} };
  const { CHARGES, ...skills } = createSkillShow(fx, strokes, { ...light, zones: {} });
  const parts = [
    ...[createKnightShow, createBerserkerShow, createMageShow, createHuntShow, createSeaShow, createDruidShow, createRogueShow].map((create) => create(fx, strokes, light).effects),
    createFoeEffects(fx, strokes, light), skills,
  ];
  const names = parts.flatMap(Object.keys);
  assert.deepEqual(names.filter((name, index) => names.indexOf(name) !== index), []);
});

// Every way to learn every skill, and nothing at all.
const WAYS = Object.entries(heroes.roster).flatMap(([heroId, { tree }]) => [
  { name: heroId, choice: { heroId, learned: [] } },
  ...tree.flatMap(bodiesOf).map(({ body }) => ({ name: body, choice: { heroId, learned: [], animal: body } })),
  ...tree.flatMap(({ skills }) => skills).flatMap(({ id, versions }) => [
    { name: id, choice: upTo(heroId, id, 2) },
    ...versions.map((version) => ({ name: `${id}.${version.id}`, choice: upTo(heroId, `${id}.${version.id}`, 2 + version.levels.length) })),
  ]),
]);

test('every ability has an effect of its own when it goes off, whatever version it is', () => {
  for (const { name, choice } of WAYS) {
    for (const slot of ['attack', 'interrupt', 'signature', 'extra', 'skill1', 'skill2', 'skill3', 'skill4']) {
      const enemies = [foe(0, 3, { hp: 9e4, maxHp: 9e4 }), foe(1.5, 4, { hp: 9e4, maxHp: 9e4 })];
      const fight = arena(choice, enemies);
      const ability = fight.kit.abilities[slot];
      if (!ability) continue;
      const label = `${ability.name} of ${name}`;
      const { drawn, show } = stage();
      show.charge(ability.icon, origin, 0, ability.windup, { x: 3, y: 0, z: 0 });
      fight.state.playerHp = 1;
      assert.equal(fight.use(slot, enemies[0]), 'used', label);
      const zones = [];
      for (const { type, ...details } of fight.events) {
        if (type === 'released') show.release(ability.icon, { hero: origin, yaw: 0, target: { x: 0, y: 0, z: 3 }, ability, color: 0xffffff });
        if (type === 'lines') show.lines(ability.icon, details);
        if (type === 'zone') {
          show.zone(details.zone.part ?? ability.icon, details.zone, details.rules);
          zones.push(details);
        }
      }
      for (const { zone, rules } of zones) show.linger(zone.part ?? ability.icon, zone, rules);
      assert.ok(drawn.sprites > 0, `${label} shows nothing`);
      // Quick basic attacks stay light; everything else draws on the ground or in the air.
      if (ability.cooldown > 2) assert.ok(drawn.shapes > 0, `${label} is only sparks`);
      if (!ability.projectile) continue;
      const flying = drawn.sprites;
      show.impact(ability.projectile, origin);
      assert.ok(drawn.sprites > flying, `${label} lands without a mark`);
    }
  }
});

// What the game keeps about a body on top of what the rules know.
function embody(one, height = 1.8) {
  one.height ??= height;
  one.root ??= {
    visible: true, rotation: { y: 0 }, position: { get x() { return one.x; }, y: 0, get z() { return one.z; } },
  };
  one.actor ??= one;
}

test('whatever happens in a fight of any hero can be drawn, and has a sound', () => {
  const [played, known] = [new Set(), new Set()];
  const loud = (name) => {
    assert.ok(SFX_RECIPES[name]?.length > 0, `there is no sound called ${name}`);
  };
  // What some relics add to a fight is drawn too.
  const relics = [['fourthKnell', 1], ['twinClapper', 0.5], ['galePlume', 3], ['winterPhial', 0.3]].map(([itemId, value]) => ({ itemId, value }));
  let fights = 0;
  for (const [heroId, { tree }] of Object.entries(heroes.roster)) {
    for (const branch of tree) {
      const { skills } = branch;
      const bodies = branch.forms ? bodiesOf(branch) : [null, null];
      for (const [pick, form] of bodies.entries()) {
        const relic = relics[fights % relics.length];
        fights += 1;
        const enemies = [[0, 2], [1.5, 2.5], [-3, 5], [5, -4]].map(([x, z], index) => foe(x, z, { awake: true, hp: (branch.forms ? 900 : 300) * 10 ** index, maxHp: branch.forms ? 1e6 : 1e5 }));
        for (const enemy of enemies) embody(enemy);
        // Its own skills, and those of other branches that do something else for this one.
        const abroad = tree.flatMap((other) => other.skills).filter(({ elsewhere }) => elsewhere?.some(({ paths }) => paths.includes(branch.name)));
        const learned = [...skills, ...abroad].flatMap(({ id, versions }) => [id, id, ...versions.slice(pick, pick + 1).map((version) => `${id}.${version.id}`)]);
        // Whoever can become an animal does so in the end.
        const animal = form ? null : tree.find(({ forms }) => forms)?.forms[0].body;
        if (animal) learned.push(animal);
        const fight = arena({ heroId, learned, level: 12, animal: form?.body }, enemies, {}, { gear: { relic } });
        const { combat, events, hero, pass, state, use } = fight;
        const { drawn, show } = stage();
        const body = { height: 1.8, face() {}, play() {} };
        embody(Object.defineProperties(body, { x: { get: () => hero.x }, z: { get: () => hero.z } }));
        const spot = { x: 0, y: 1, z: 0 };
        const props = new Proxy({}, { get: (_, name) => () => (name === 'isGiant' ? state.combat.giant > 0 : spot) });
        const drawing = createCombatShow({
          show, arms: props, light: props, magic: props, dome: props, hunt: props, sea: props, bombs: props,
          text: ({ x, z }, words) => assert.ok(Number.isFinite(x + z) && !/undefined|NaN/.test(words), `${heroId} says ${words}`),
          playSfx: loud, shake: (strength) => assert.ok(Number.isFinite(strength)), spin() {}, hero: () => body,
          grown: () => state.companions.filter(combat.isAlpha),
          spotOf: (one) => (one === 'hero' ? body : one).root.position,
        });
        for (const type of Object.keys(drawing)) known.add(type);
        let read = 0;
        const draw = () => {
          // Whoever came and went since the last time was there, too.
          const called = events.slice(read).flatMap(({ companion }) => companion ?? []);
          for (const companion of new Set([...state.companions, ...called])) embody(Object.assign(companion, { definition: fight.kit.companions[companion.kind], play() {} }));
          for (; read < events.length; read += 1) {
            const { type, ...details } = events[read];
            if (!drawing[type]) continue;
            drawing[type](details);
            played.add(type);
          }
        };
        for (let step = 0; step < 90; step += 1) {
          const target = enemies.find(({ dead }) => !dead);
          if (target) for (const slot of ['skill1', 'skill2', 'skill3', 'skill4', 'signature', 'interrupt', 'attack']) use(slot, target);
          // No help later on, when somebody has to come close to dying.
          if (target && step < 30) use('extra', target);
          if (step % 9 === 4 && target) combat.hurt('hero', state.playerMaxHp * 0.6, { attacker: target, isSpell: step % 18 === 13 });
          // Something marked on the floor, and a blow for whoever stands beside the hero.
          if (step % 9 === 6 && target) combat.hurt('hero', 1, { attacker: target, isMark: true });
          if (step % 18 === 7 && target) for (const companion of state.companions) combat.hurt(companion, 1, { attacker: target });
          if (step === 50) {
            combat.setOffBombs();
          }
          // As many shadows as anybody can have, and a blow that kills. Some of them miss.
          if (step >= 52 && step < 60 && heroId === 'rogue') {
            state.combat.shadows = 10;
            combat.hurt('hero', 1e4, { attacker: target });
          }
          // Nobody dies of that for good, and nobody gets away.
          if (step % 9 === 8) {
            if (state.playerHp <= 0) state.playerHp = state.playerMaxHp;
            Object.assign(hero, { x: 0, z: 0, turn: 0 });
            enemies.forEach((enemy, index) => Object.assign(enemy, { x: index * 2 - 3, z: 2 + index }));
            for (const companion of state.companions) if (step % 27 === 26 && !companion.down) combat.hurt(companion, 1e3);
          }
          if (step === 60 && animal) assert.equal(combat.changeForm(animal), null);
          pass(0.25);
          draw();
        }
        // Last, at arm's length with key 1 alone, and now and then a parry.
        for (let step = 0; step < 24; step += 1) {
          const target = enemies.find(({ dead }) => !dead);
          state.playerHp = state.playerMaxHp;
          enemies.forEach((enemy, index) => Object.assign(enemy, { x: index * 0.6 - 0.9, z: 2 }));
          if (target && step % 8 === 4 && use('interrupt', target) === 'used') combat.hurt('hero', 1, { attacker: target });
          if (target) use('attack', target);
          pass(0.75);
          draw();
        }
        // And the room is clear.
        combat.roomCleared(enemies[0]);
        draw();
        assert.ok(drawn.sprites > 0);
      }
    }
  }
  // These take an ultimate, many kills, luck, a boss, or somebody who is hurt or in the way.
  const rare = ['awed', 'axes-out', 'blinded', 'bolt-blocked', 'circled', 'devoured', 'enemy-held', 'fed', 'flurry', 'mended', 'vanish-ready'];
  assert.deepEqual([...known].filter((type) => !played.has(type) && !rare.includes(type)), []);
});

test('every ultimate fills the room from its first moment to its last, and leaves with it', () => {
  for (const [heroId, { tree }] of Object.entries(heroes.roster)) {
    for (const { ultimate } of tree) {
      const { drawn, fx, show } = stage();
      const ultimateShow = createUltimateShow({
        fx, show, props: { start() {}, end() {}, update() {}, clear() {} }, wolves: { pour() {}, lead() {} }, sea: { swim() {} },
        stage: { isDark: false, begin() {}, stab() {}, light() {}, lift() {}, update() {}, clear() {} },
        flash() {}, shake() {}, playSfx() {}, isReducedMotion: () => false,
      });
      const enemies = [foe(0, 5, { hp: 9e4, maxHp: 9e4, tough: true })];
      const fight = arena({ heroId, learned: [], ultimateId: ultimate.id }, enemies);
      const body = { position: { x: 0, y: 0, z: 0 }, scale: { y: 1 } };
      fight.state.combat.charge = 1;
      assert.equal(fight.use('ultimate', enemies[0]), 'used');
      let read = 0;
      let blows = 0;
      const catchUp = () => {
        for (; read < fight.events.length; read += 1) {
          const { type, ...details } = fight.events[read];
          const hit = details.enemies?.map(({ x, z }) => ({ x, y: 0, z }));
          if (type === 'ultimate') ultimateShow.begin(details, body, { minX: -9, maxX: 9, minZ: -9, maxZ: 9 }, [{ x: 0, y: 0, z: 5 }]);
          if (type === 'ultimate-blow') {
            const before = drawn.sprites + drawn.shapes + drawn.chunks;
            ultimateShow.blow({ ...details, enemies: hit });
            blows += drawn.sprites + drawn.shapes + drawn.chunks > before ? 1 : 0;
          }
          if (type === 'ultimate-over') ultimateShow.over();
        }
      };
      catchUp();
      assert.ok(ultimateShow.light && drawn.shapes > 0, `${ultimate.id} begins with something to see`);
      for (let step = 0; step < 20 * 20 && fight.state.combat.ultimate; step += 1) {
        fight.pass(0.05);
        ultimateShow.update(0.05, fight.state.combat.ultimate?.middle);
        catchUp();
      }
      assert.ok(blows > 0, `${ultimate.id} strikes with something to see`);
      assert.deepEqual([fight.state.combat.ultimate, ultimateShow.light], [null, null], `${ultimate.id} is over`);
    }
  }
});

test('reduced motion keeps effects but thins them out', () => {
  const release = (density) => {
    const { drawn, show } = stage();
    show.setDensity(density);
    show.meteorLanded(origin, 4);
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
