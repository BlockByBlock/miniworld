import * as THREE from 'three';
import { freezePose } from './frozen-pose.js';
import {
  createLightMesh, join, paintLight, rod,
} from './ultimate-props.js';

// The electric animals of an Aqua Master: a manta ray, a shark, and a dolphin, and the
// trident that falls out of the sky. Each animal is one shape that swims, and everyone of
// its kind swims in time, so all of them are two draw calls: their backs and their bellies.
// Nothing here affects a fight: style-aqua.js says who gets hit.

// The swimming clip is kept as this many still poses, and what is drawn is between two.
const POSES = 8;
// Which model each of them is. They come in two parts, and are never joined into one like
// other characters, or nothing would tell their bellies from their backs.
export const SEA_MODELS = { ray: 'mantaRay', shark: 'shark', dolphin: 'dolphin' };
const TAU = Math.PI * 2;
// A shark at the side of a hero is this long, swims this high, and lunges this far.
const FRIEND_METERS = 2.3;
const FRIEND_HEIGHT = 0.75;
const LUNGE_METERS = 0.7;
// Several of them may go for the same enemy from the same spot, so each swims this far to
// one side of it and turns in this much.
const FRIEND_ASIDE = [0, 0.85, -0.85];
const TURNED_IN = 0.4;
// How far a dolphin leaps.
export const DIVE_METERS = 4.5;

const LOOKS = {
  ray: { color: 0x5fa8ff, deep: 0x123a94, vein: 0xaef2ff, veins: 0.4, solid: 1, grain: 1.6 },
  rayBelly: { color: 0xf2fbff, deep: 0x7fa8d0, vein: 0xaef2ff, veins: 0.2, solid: 1, grain: 1.6 },
  shark: { color: 0x9adcff, deep: 0x2a6aa8, vein: 0xdcfbff, veins: 0.34, solid: 1, grain: 1.8 },
  sharkBelly: { color: 0xffffff, deep: 0x9cc0d8, vein: 0xdcfbff, veins: 0.12, solid: 1, grain: 1.8 },
  // Bright enough for the crypt, and nothing on a beach has its color.
  dolphin: { color: 0x2fc0f4, deep: 0x07407e, vein: 0xe0fcff, veins: 0.55, solid: 1, grain: 1.8 },
  dolphinBelly: { color: 0xffffff, deep: 0x9cc8dc, vein: 0xb4f4ff, veins: 0.1, solid: 1, grain: 1.8 },
  // So big that the fight has to show through it.
  storm: { color: 0x9fd8ff, deep: 0x1c58c8, vein: 0xe8fdff, veins: 0.7, solid: 0.3, grain: 0.9 },
  trident: { color: 0xeafcff, deep: 0x2f8ab8, vein: 0xffffff, veins: 0.6, solid: 0.96, grain: 0.4 },
};

// What each animal is measured by, how many there can be, and how fast it swims, in
// strokes a second.
const KINDS = {
  ray: { across: 'x', most: 8, pace: 0.7 },
  shark: { across: 'z', most: 8, pace: 1.9 },
  dolphin: { across: 'z', most: 4, pace: 1.7 },
};

// A small ray is this wide to either side, flies this many meters a second at most and
// turns this fast, and rises over the hero when it is nearer than that.
const GUARD_HALF = 0.9;
const GUARD_SPEED = 14;
const GUARD_TURN = 9;
const GUARD_CLEAR = 1.3;

// Three points down, as tall as two men, with its points on y = 0.
function tridentShape() {
  const prong = (x, length) => [
    rod(0.06, 0.05, length, 5).translate(x, 0.45 + length / 2, 0),
    new THREE.ConeGeometry(0.15, 0.5, 4).rotateX(Math.PI).translate(x, 0.25, 0),
  ];
  return join([
    ...prong(0, 1.05), ...prong(0.52, 0.8), ...prong(-0.52, 0.8),
    rod(0.08, 0.08, 1.2, 5).rotateZ(Math.PI / 2).translate(0, 1.28, 0),
    new THREE.OctahedronGeometry(0.2).translate(0, 1.4, 0),
    rod(0.075, 0.09, 2.6, 6).translate(0, 2.7, 0),
    new THREE.OctahedronGeometry(0.14).translate(0, 4.05, 0),
  ]);
}

// Its back or its belly in every pose, one meter long (or wide, for a ray), around its
// middle, and looking along z.
function bakeSwim({ scene, animations }, across) {
  const [clip] = animations;
  const poses = Array.from({ length: POSES }, (_, index) => freezePose({ scene, clip, time: (index / POSES) * clip.duration }).parts);
  const bounds = new THREE.Box3();
  for (const part of poses[0]) bounds.union(new THREE.Box3().setFromBufferAttribute(part.attributes.position));
  const middle = bounds.getCenter(new THREE.Vector3());
  const scale = 1 / bounds.getSize(new THREE.Vector3())[across];
  return poses[0].map((first, number) => ({
    isBelly: first.name === 'Bottom',
    index: first.index,
    poses: poses.map((parts) => parts[number].translate(-middle.x, -middle.y, -middle.z).scale(scale, scale, scale).attributes),
  }));
}

export function createSeaProps({ parent, noise }) {
  const time = { value: 0 };
  const build = (name, shape, most, look = name) => {
    const { mesh, uniforms } = createLightMesh({ shape, most, noise, time });
    mesh.name = `sea-${name}`;
    mesh.count = 0;
    paintLight(uniforms, LOOKS[look]);
    parent.add(mesh);
    return mesh;
  };
  // Their shapes come later, see `buildAnimals`. `share` is how far all of a kind are from
  // one pose to the next.
  const animals = Object.fromEntries(Object.entries(KINDS).map(([kind, { most, pace }]) => {
    const share = { value: 0 };
    const [back, belly] = [kind, `${kind}Belly`].map((name) => build(name, new THREE.BufferGeometry(), most));
    for (const { material } of [back, belly]) material.uniforms.uShare = share;
    return [kind, { back, belly, most, pace, share, count: 0, stroke: 0, pose: 0, parts: [] }];
  }));
  // The Storm Ray is the same shape as the others, and lets the light through.
  const stormMesh = build('storm', animals.ray.back.geometry, 1);
  stormMesh.material.depthWrite = false;
  stormMesh.material.uniforms.uShare = animals.ray.share;
  const tridentMesh = build('trident', tridentShape(), 2);
  const meshes = [...Object.values(animals).flatMap(({ back, belly }) => [back, belly]), stormMesh, tridentMesh];

  // Everything that comes and goes: which animal, when, and `pose(place, age)`, which puts
  // it where it belongs. There is always room for one more, and the oldest gives way.
  const swims = Array.from({ length: 12 }, () => ({ kind: null, age: Infinity, life: 0, pose: null }));
  const storm = { age: Infinity, comes: 1, life: 0 };
  const tridents = Array.from({ length: 2 }, () => ({ age: Infinity, x: 0, z: 0, seconds: 1, size: 1 }));
  let guardSize = 0;
  // Where each small ray is now, and where that is from the hero.
  const guardRays = Array.from({ length: KINDS.ray.most }, () => ({ isOut: false, x: 0, z: 0, offX: 0, offZ: 0, turn: 0 }));
  const place = new THREE.Object3D();
  place.rotation.order = 'YXZ';

  function show(mesh, count) {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
  }
  // One more of a kind, wherever `place` is now.
  function put(kind) {
    const animal = animals[kind];
    if (animal.count >= animal.most) return;
    place.updateMatrix();
    animal.back.setMatrixAt(animal.count, place.matrix);
    animal.belly.setMatrixAt(animal.count, place.matrix);
    animal.count += 1;
  }

  // From this pose to the one after it. Both are on the graphics card already.
  function takePose({ geometry, poses }, pose) {
    const [now, next] = [poses[pose], poses[(pose + 1) % POSES]];
    geometry.setAttribute('position', now.position);
    geometry.setAttribute('normal', now.normal);
    geometry.setAttribute('aNextPosition', next.position);
    geometry.setAttribute('aNextNormal', next.normal);
  }

  // Moves an animal on along its stroke. The shader bends the body, so this costs the same
  // however many corners it has.
  function flex(animal) {
    const at = (animal.stroke % 1) * POSES;
    const pose = Math.floor(at) % POSES;
    animal.share.value = at % 1;
    if (pose === animal.pose) return;
    animal.pose = pose;
    for (const part of animal.parts) takePose(part, pose);
  }

  function swim(kind, life, pose) {
    const free = swims.reduce((first, one) => (one.age - one.life > first.age - first.life ? one : first));
    Object.assign(free, { kind, age: 0, life, pose });
  }

  function drawSwims(delta) {
    for (const one of swims) {
      one.age += delta;
      if (!one.kind || one.age < 0 || one.age >= one.life) continue;
      place.rotation.set(0, 0, 0);
      one.pose(place, one.age);
      put(one.kind);
    }
  }

  // They circle around the hero as far out as they can reach, and along the wall where
  // the `room` ends before that. `room` is where its walls are, or null outside.
  function drawGuards(delta, hero, count, radius, room) {
    guardSize = Math.min(1, Math.max(0, guardSize + (count > 0 ? delta : -delta) * 3));
    if (guardSize === 0) for (const ray of guardRays) ray.isOut = false;
    if (count === 0) return;
    const { x, y, z } = hero.position;
    const far = Math.min(radius * 0.62, 2.9);
    const within = (value, min, max) => (max - min < GUARD_HALF * 2 ? (min + max) / 2 : Math.min(max - GUARD_HALF, Math.max(min + GUARD_HALF, value)));
    for (let index = 0; index < count; index += 1) {
      const ray = guardRays[index];
      const angle = time.value * 1.9 + (index / count) * TAU;
      let [goalX, goalZ] = [x + Math.sin(angle) * far, z + Math.cos(angle) * far];
      if (room) [goalX, goalZ] = [within(goalX, room.minX, room.maxX), within(goalZ, room.minZ, room.maxZ)];
      // Around the hero they follow at once. Only through a door is the way too long for
      // that, and up a stair they are simply there.
      const [dx, dz] = [goalX - ray.x, goalZ - ray.z];
      const way = Math.hypot(dx, dz);
      const step = !ray.isOut || way > 8 ? 1 : Math.min(1, (GUARD_SPEED * delta) / Math.max(way, 1e-6));
      if (step === 1) [ray.x, ray.z] = [goalX, goalZ];
      else [ray.x, ray.z] = [ray.x + dx * step, ray.z + dz * step];
      // It looks where it is going as seen from the hero, and never whips around.
      const [offX, offZ] = [ray.x - x, ray.z - z];
      const [alongX, alongZ] = [offX - ray.offX, offZ - ray.offZ];
      const wanted = ray.isOut && Math.hypot(alongX, alongZ) > delta * 0.4 ? Math.atan2(alongX, alongZ) : angle + Math.PI / 2;
      const turn = Math.atan2(Math.sin(wanted - ray.turn), Math.cos(wanted - ray.turn));
      ray.turn += ray.isOut ? Math.max(-GUARD_TURN * delta, Math.min(GUARD_TURN * delta, turn)) : turn;
      Object.assign(ray, { isOut: true, offX, offZ });
      // Between the hero and a wall there may be no room, so there it goes over their head.
      const over = Math.max(0, 1 - Math.hypot(offX, offZ) / GUARD_CLEAR) * 1.5;
      place.position.set(ray.x, y + 1.25 + over + Math.sin(time.value * 2 + index * 2) * 0.16, ray.z);
      place.rotation.set(0, ray.turn, 0.3);
      place.scale.setScalar(1.7 * guardSize);
      put('ray');
    }
  }

  // Those that fight beside the hero. The rules move them like any other animal.
  function drawFriends(friends) {
    let number = -1;
    for (const actor of friends) {
      if (!actor.swims) continue;
      number += 1;
      if (!actor.root.visible) continue;
      const side = FRIEND_ASIDE[number % FRIEND_ASIDE.length];
      const { position, rotation, scale } = actor.root;
      const { companion, visual, deathTimer } = actor;
      const windup = companion?.windup > 0 ? 1 - companion.windup / companion.definition.windup : 0;
      const lunge = Math.sin(Math.min(1, windup) * Math.PI) * LUNGE_METERS;
      // A leap moves the body inside of the actor.
      const [sin, cos] = [Math.sin(rotation.y), Math.cos(rotation.y)];
      const [aside, before] = [visual.position.x * scale.x + side * scale.x, visual.position.z * scale.x + lunge];
      const bob = deathTimer > 0 ? 0 : Math.sin(time.value * 2.6 + position.x) * 0.07;
      place.position.set(
        position.x + aside * cos + before * sin,
        position.y + (FRIEND_HEIGHT + visual.position.y - actor.ground) * scale.x + bob,
        position.z - aside * sin + before * cos,
      );
      // Belly up, once it has fallen.
      place.rotation.set(-lunge * 0.35, rotation.y - side * TURNED_IN, deathTimer > 0 ? Math.PI * 0.85 : 0);
      place.scale.setScalar(FRIEND_METERS * scale.x);
      put(actor.swims);
    }
  }

  // It comes down over the room, circles there, and rises again.
  function drawStorm(delta, hero) {
    storm.age += delta;
    const { age, comes, life } = storm;
    const isHere = age < life + 0.5;
    if (isHere) {
      const down = Math.min(1, age / comes, (life + 0.5 - age) / 0.5);
      const angle = age * 0.75;
      place.position.set(hero.position.x + Math.sin(angle) * 2.6, hero.position.y + 4.3 + (1 - down) * 5, hero.position.z + Math.cos(angle) * 2.6);
      place.rotation.set(-0.06, angle + Math.PI / 2, 0.16);
      place.scale.setScalar(9.5 * (0.5 + down * 0.5));
      place.updateMatrix();
      stormMesh.setMatrixAt(0, place.matrix);
    }
    show(stormMesh, isHere ? 1 : 0);
  }

  // Points first, a moment in the floor, and gone.
  function drawTridents(delta) {
    let count = 0;
    for (const trident of tridents) {
      trident.age += delta;
      const { age, seconds, size, x, z } = trident;
      const after = age - seconds;
      if (after > 0.75) continue;
      const fall = Math.min(1, age / seconds);
      place.position.set(x, 0.02 - 0.3 * size + (1 - fall * fall) * 13, z);
      place.rotation.set(0, 0.8, after > 0 ? Math.sin(after * 46) * 0.05 * Math.max(0, 1 - after * 4) : 0);
      place.scale.setScalar(size * Math.min(1, (0.75 - after) * 6));
      place.updateMatrix();
      tridentMesh.setMatrixAt(count, place.matrix);
      count += 1;
    }
    show(tridentMesh, count);
  }

  return {
    // Out of the three models and their swimming clips. It takes a moment, so it waits until
    // the village is open.
    buildAnimals(models) {
      for (const [kind, animal] of Object.entries(animals)) {
        animal.parts = bakeSwim(models[kind], KINDS[kind].across).map(({ isBelly, index, poses }) => {
          const { geometry } = isBelly ? animal.belly : animal.back;
          geometry.setIndex(index);
          // Under names of their own, so all of them go to the graphics card with the first
          // one, and none in the middle of a fight.
          poses.forEach(({ position, normal }, pose) => {
            geometry.setAttribute(`position${pose}`, position);
            geometry.setAttribute(`normal${pose}`, normal);
          });
          const part = { geometry, poses };
          takePose(part, animal.pose);
          return part;
        });
      }
    },
    // Out of the floor in front of the hero, over it in one bound, and in again.
    bite({ line, seconds, size }) {
      const { x0, z0, x1, z1 } = line;
      const turn = Math.atan2(x1 - x0, z1 - z0);
      const life = seconds * 2.6;
      swim('shark', life, (spot, age) => {
        const share = age / life;
        const along = 0.12 + share * 0.72;
        spot.position.set(x0 + (x1 - x0) * along, Math.sin(share * Math.PI) * (1.1 + size * 0.95) - 0.9 * size, z0 + (z1 - z0) * along);
        spot.rotation.set(-Math.cos(share * Math.PI) * 0.95, turn, Math.sin(share * TAU) * 0.18);
        spot.scale.setScalar(4.3 * size);
      });
    },
    // Straight through the room at the height of a chest.
    shoot({ line, seconds, width, size }) {
      const { x0, z0, x1, z1 } = line;
      const turn = Math.atan2(x1 - x0, z1 - z0);
      const long = Math.min(5, 2.2 + width * 0.6) * size;
      swim('shark', seconds, (spot, age) => {
        const share = age / seconds;
        spot.position.set(x0 + (x1 - x0) * share, 1.05 + (long - 3.4) * 0.12, z0 + (z1 - z0) * share);
        spot.rotation.set(0, turn, Math.sin(age * 16) * 0.35);
        spot.scale.setScalar(long * Math.min(1, 0.35 + age * 7, (seconds - age) * 9));
      });
    },
    glide({ line, seconds, width }) {
      const { x0, z0, x1, z1 } = line;
      const turn = Math.atan2(x1 - x0, z1 - z0);
      swim('ray', seconds, (spot, age) => {
        const share = age / seconds;
        spot.position.set(x0 + (x1 - x0) * share, 2.5 + width * 0.08 + Math.sin(share * Math.PI) * -0.4, z0 + (z1 - z0) * share);
        spot.rotation.set(0.04, turn, Math.sin(age * 3) * 0.12);
        spot.scale.setScalar(width * Math.min(1, 0.2 + age * 4, (seconds - age) * 5));
      });
    },
    // Out of the floor on that side of its prey, high over everyone, and down on it
    // after so many seconds, wherever it is by then. The floor swallows it.
    dive({ target, from, seconds }) {
      const { x, z } = target.root.position;
      const turn = Math.atan2(x - from.x, z - from.z);
      const start = { x: x - Math.sin(turn) * DIVE_METERS, z: z - Math.cos(turn) * DIVE_METERS };
      const aim = { x, z };
      swim('dolphin', seconds * 1.25, (spot, age) => {
        const share = age / seconds;
        if (share < 1 && !target.dead) Object.assign(aim, { x: target.root.position.x, z: target.root.position.z });
        spot.position.set(start.x + (aim.x - start.x) * share, Math.sin(share * Math.PI) * 3 - 0.2, start.z + (aim.z - start.z) * share);
        spot.rotation.set(-Math.cos(Math.min(1, share) * Math.PI) * 1.15, Math.atan2(aim.x - start.x, aim.z - start.z), 0);
        spot.scale.setScalar(1.85);
      });
    },
    hover({ comes, seconds }) {
      Object.assign(storm, { age: 0, comes, life: seconds });
    },
    strike({ x, z, seconds, radius }) {
      const oldest = tridents.reduce((first, one) => (one.age > first.age ? one : first));
      Object.assign(oldest, { age: 0, x, z, seconds, size: radius > 4.5 ? 1.9 : 1 });
    },
    // The end of Jaws of the Storm belongs to the ultimate, which poses them itself.
    swim,
    clear() {
      for (const one of [...swims, storm, ...tridents]) one.age = Infinity;
      guardSize = 0;
      for (const ray of guardRays) ray.isOut = false;
      for (const mesh of meshes) show(mesh, 0);
    },
    // `guards` is how many small rays are with the hero, `room` where the walls are, and
    // `friends` the bodies of everyone who fights beside the hero.
    update(delta, hero, { guards, guardRadius = 0, room = null, friends = [] }) {
      time.value += delta;
      for (const animal of Object.values(animals)) animal.count = 0;
      drawGuards(delta, hero, guards, guardRadius, room);
      drawFriends(friends);
      drawSwims(delta);
      drawStorm(delta, hero);
      drawTridents(delta);
      for (const [kind, animal] of Object.entries(animals)) {
        const isSeen = animal.count > 0 || (kind === 'ray' && stormMesh.visible);
        show(animal.back, animal.count);
        show(animal.belly, animal.count);
        if (!isSeen) continue;
        animal.stroke += delta * animal.pace;
        flex(animal);
      }
    },
    // How many there are to see, for tests.
    count: () => ({
      rays: animals.ray.count + (stormMesh.visible ? 1 : 0), sharks: animals.shark.count, dolphins: animals.dolphin.count, tridents: tridentMesh.count,
    }),
    setPrewarmVisible(visible) {
      place.position.set(0, visible ? -100 : 0, 0);
      place.scale.setScalar(1);
      place.updateMatrix();
      for (const mesh of meshes) {
        if (!mesh.geometry.attributes.position) continue;
        mesh.setMatrixAt(0, place.matrix);
        show(mesh, visible ? 1 : 0);
      }
    },
  };
}
