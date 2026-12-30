import * as THREE from 'three';
import { freezePose } from './frozen-pose.js';
import {
  createLightMesh, join, paintLight, rod,
} from './ultimate-props.js';

// The electric animals of an Aqua Master: a manta ray, a shark, and dolphins, and the
// trident that falls out of the sky. Each animal is one shape that swims, and everyone of
// its kind swims in time, so a whole pod is two draw calls: its back and its belly.
// Nothing here affects a fight: style-aqua.js says who gets hit.

// The swimming clip is kept as this many still poses, and what is drawn is between two.
const POSES = 8;
const HOVER = 1.1;
const TAU = Math.PI * 2;

const LOOKS = {
  ray: { color: 0x5fa8ff, deep: 0x123a94, vein: 0xaef2ff, veins: 0.4, solid: 1, grain: 1.6 },
  rayBelly: { color: 0xf2fbff, deep: 0x7fa8d0, vein: 0xaef2ff, veins: 0.2, solid: 1, grain: 1.6 },
  shark: { color: 0x9adcff, deep: 0x2a6aa8, vein: 0xdcfbff, veins: 0.34, solid: 1, grain: 1.8 },
  sharkBelly: { color: 0xffffff, deep: 0x9cc0d8, vein: 0xdcfbff, veins: 0.12, solid: 1, grain: 1.8 },
  dolphin: { color: 0xd4e0ec, deep: 0x5a7490, vein: 0xb4f4ff, veins: 0.3, solid: 1, grain: 1.8 },
  dolphinBelly: { color: 0xffffff, deep: 0xa8bccc, vein: 0xb4f4ff, veins: 0.1, solid: 1, grain: 1.8 },
  // So big that the fight has to show through it.
  storm: { color: 0x9fd8ff, deep: 0x1c58c8, vein: 0xe8fdff, veins: 0.7, solid: 0.3, grain: 0.9 },
  trident: { color: 0xeafcff, deep: 0x2f8ab8, vein: 0xffffff, veins: 0.6, solid: 0.96, grain: 0.4 },
};

// What each animal is measured by, how many there can be, and how fast it swims, in
// strokes a second.
const KINDS = {
  ray: { across: 'x', most: 8, pace: 0.7 },
  shark: { across: 'z', most: 8, pace: 1.9 },
  dolphin: { across: 'z', most: 8, pace: 1.7 },
};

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
    poses: poses.map((parts) => {
      const part = parts[number].translate(-middle.x, -middle.y, -middle.z).scale(scale, scale, scale);
      return { position: part.attributes.position.array, normal: part.attributes.normal.array };
    }),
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
  // Their shapes come later, see `buildAnimals`.
  const animals = Object.fromEntries(Object.entries(KINDS).map(([kind, { most, pace }]) => [kind, {
    back: build(kind, new THREE.BufferGeometry(), most),
    belly: build(`${kind}Belly`, new THREE.BufferGeometry(), most),
    most, pace, count: 0, stroke: 0, parts: [],
  }]));
  // The Storm Ray is the same shape as the others, and lets the light through.
  const stormMesh = build('storm', animals.ray.back.geometry, 1);
  stormMesh.material.depthWrite = false;
  const tridentMesh = build('trident', tridentShape(), 2);
  const meshes = [...Object.values(animals).flatMap(({ back, belly }) => [back, belly]), stormMesh, tridentMesh];

  // Everything that comes and goes: which animal, when, and `pose(place, age)`, which puts
  // it where it belongs. There is always room for one more, and the oldest gives way.
  const swims = Array.from({ length: 12 }, () => ({ kind: null, age: Infinity, life: 0, pose: null }));
  const storm = { age: Infinity, comes: 1, life: 0 };
  const tridents = Array.from({ length: 2 }, () => ({ age: Infinity, x: 0, z: 0, seconds: 1, size: 1 }));
  // Where each dolphin of the pod is, and what it is up to: it swims beside the hero, or it
  // leaps at `prey` and comes back.
  const pod = Array.from({ length: 4 }, () => ({
    size: 0, turn: 0, age: Infinity, seconds: 1, prey: null, spot: new THREE.Vector3(), from: new THREE.Vector3(), aim: new THREE.Vector3(),
  }));
  let guardSize = 0;
  const goal = new THREE.Vector3();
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

  // Moves every corner of an animal on along its stroke. The numbers go into the same
  // arrays every time.
  function flex({ parts, stroke }) {
    const at = (stroke % 1) * POSES;
    const [one, share] = [Math.floor(at) % POSES, at % 1];
    for (const { geometry, poses } of parts) {
      const [from, to] = [poses[one], poses[(one + 1) % POSES]];
      for (const name of ['position', 'normal']) {
        const { array } = geometry.attributes[name];
        for (let index = 0; index < array.length; index += 1) array[index] = from[name][index] + (to[name][index] - from[name][index]) * share;
        geometry.attributes[name].needsUpdate = true;
      }
    }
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

  // From where it swims in a high arc onto its prey, and back along the floor.
  function drawPod(delta, hero, count) {
    pod.forEach((dolphin, index) => {
      dolphin.size = Math.min(1, Math.max(0, dolphin.size + (index < count ? delta : -delta) * 3));
      dolphin.age += delta;
      if (dolphin.size === 0) return;
      // Two on each side, and the second pair farther back.
      const side = index % 2 === 0 ? 1 : -1;
      const back = index < 2 ? -0.35 : -1.75;
      const yaw = hero.rotation.y;
      const bob = Math.sin(time.value * 2.6 + index * 1.7);
      const out = side * (index < 2 ? 1.5 : 1.15);
      goal.set(
        hero.position.x + Math.cos(yaw) * out + Math.sin(yaw) * back, hero.position.y + HOVER + bob * 0.2, hero.position.z - Math.sin(yaw) * out + Math.cos(yaw) * back,
      );
      // The hero has gone through a gate or up the stairs.
      if (dolphin.spot.distanceToSquared(goal) > 400) dolphin.spot.copy(goal);
      const share = dolphin.age / dolphin.seconds;
      let pitch = -Math.cos(time.value * 2.6 + index * 1.7) * 0.22;
      if (share >= 0 && share < 1) {
        if (dolphin.prey && !dolphin.prey.dead) dolphin.aim.copy(dolphin.prey.root.position);
        dolphin.spot.lerpVectors(dolphin.from, dolphin.aim, share);
        dolphin.spot.y += Math.sin(share * Math.PI) * 2.3 + 0.6 * share;
        dolphin.turn = Math.atan2(dolphin.aim.x - dolphin.from.x, dolphin.aim.z - dolphin.from.z);
        pitch = -Math.cos(share * Math.PI) * 0.95;
      } else {
        if (share < 0) dolphin.from.copy(dolphin.spot);
        const [dx, dz] = [goal.x - dolphin.spot.x, goal.z - dolphin.spot.z];
        const isFar = dx * dx + dz * dz > 1.5;
        const wanted = isFar ? Math.atan2(dx, dz) : yaw;
        dolphin.turn += Math.atan2(Math.sin(wanted - dolphin.turn), Math.cos(wanted - dolphin.turn)) * Math.min(1, delta * 7);
        dolphin.spot.lerp(goal, Math.min(1, delta * 5));
      }
      place.position.copy(dolphin.spot);
      place.rotation.set(pitch, dolphin.turn, 0);
      place.scale.setScalar(1.85 * dolphin.size);
      put('dolphin');
    });
  }

  // They circle around the hero as far out as they can reach.
  function drawGuards(delta, hero, count, radius) {
    guardSize = Math.min(1, Math.max(0, guardSize + (count > 0 ? delta : -delta) * 3));
    if (count === 0) return;
    const far = Math.min(radius * 0.62, 2.9);
    for (let index = 0; index < count; index += 1) {
      const angle = time.value * 1.9 + (index / count) * TAU;
      place.position.set(hero.position.x + Math.sin(angle) * far, hero.position.y + 1.25 + Math.sin(time.value * 2 + index * 2) * 0.16, hero.position.z + Math.cos(angle) * far);
      place.rotation.set(0, angle + Math.PI / 2, 0.3);
      place.scale.setScalar(1.7 * guardSize);
      put('ray');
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
          for (const name of ['position', 'normal']) geometry.setAttribute(name, new THREE.BufferAttribute(poses[0][name].slice(), 3).setUsage(THREE.DynamicDrawUsage));
          return { geometry, poses };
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
    // `index` is which one of the pod goes, after `delay` seconds.
    leap({ target, index, delay, seconds }) {
      const dolphin = pod[index];
      dolphin.from.copy(dolphin.spot);
      dolphin.aim.copy(target.root.position);
      Object.assign(dolphin, { age: -delay, seconds, prey: target });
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
      for (const dolphin of pod) Object.assign(dolphin, { size: 0, age: Infinity, prey: null });
      guardSize = 0;
      for (const mesh of meshes) show(mesh, 0);
    },
    // `pod` and `guards` are how many dolphins and small rays are with the hero.
    update(delta, hero, { dolphins, guards, guardRadius = 0 }) {
      time.value += delta;
      for (const animal of Object.values(animals)) animal.count = 0;
      drawPod(delta, hero, dolphins);
      drawGuards(delta, hero, guards, guardRadius);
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
