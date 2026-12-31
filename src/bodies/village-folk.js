import * as THREE from 'three';
import { createTownNameplate } from './actor.js';
import { installCharacterRimGlow } from './character-fx.js';
import { clearStatuses, tickStatuses } from '../game/statuses.js';
import { INTERACT_RADII, isInVillage, staysAtPost } from '../game/world-rules.js';

// Who lives in Ravenrest: the villagers and their rounds, the animals, and the
// target to practise on.

// The farm animals borrow the Beastmaster's models in other colors.
const ANIMALS = [
  { assetKey: 'wolf', x: -6.6, z: 5.2, height: 1, rotationY: 0.7, clip: 'Idle_2', color: [2.6, 1.7, 1] },
  { assetKey: 'bull', x: 12.4, z: -1.2, height: 1.7, rotationY: 1.9, clip: 'Idle', color: [2.6, 2.2, 1.8] },
];
// Well within reach, or they would stop just too far away to talk.
const POLITE_DISTANCE = INTERACT_RADII.npc - 0.3;
const ARRIVED = 0.14;

const way = new THREE.Vector3();

// Other colors than the model came with, for this one alone.
export function dye(actor, color) {
  actor.visual.traverse((part) => {
    if (!part.isMesh) return;
    part.material = part.material.clone();
    part.material.color.copy(color);
  });
  installCharacterRimGlow(actor.visual);
}

// `spawnPerson` and `spawnActor` put somebody in the village, and `move` walks them
// around whatever is in the way.
export function createVillageFolk({ colliders, state, hero, spawnPerson, spawnActor, move }) {
  const people = [];
  const animals = [];

  function addPerson({ patrol, chapter, ...person }) {
    const npc = spawnPerson(person);
    const [x, z] = person.position;
    npc.post = { x, z };
    npc.chapter = chapter;
    npc.awake = true;
    if (patrol) {
      const { waypoints, speed = 1.1, pause = 0.6 } = patrol;
      npc.townPatrol = {
        waypoints: waypoints.map(([wayX, wayZ]) => new THREE.Vector3(wayX, 0, wayZ)), targetIndex: 0, speed, pause, pauseTimer: 0,
      };
    }
    npc.play(['idle', 'idle_combat'], { force: true });
    people.push(npc);
  }

  function addAnimal({ assetKey, x, z, height, rotationY, clip, color }) {
    const animal = spawnActor({ assetKey, type: 'animal', name: '', x, z, height });
    animal.root.rotation.y = rotationY;
    dye(animal, new THREE.Color(...color));
    animal.play([clip], { force: true });
    animals.push(animal);
    const reach = height * 0.42;
    colliders.push({ root: animal.root, minX: x - reach, maxX: x + reach, minZ: z - reach, maxZ: z + reach });
  }

  // One step of a round, from one spot to the next, with a rest at each.
  function walkRound(npc, delta) {
    const { root, townPatrol: patrol } = npc;
    const wayToNext = () => way.subVectors(patrol.waypoints[patrol.targetIndex], root.position).setY(0);
    if (patrol.pauseTimer > 0) patrol.pauseTimer = Math.max(0, patrol.pauseTimer - delta);
    else {
      const distance = wayToNext().length();
      if (distance <= ARRIVED) root.position.add(way);
      else {
        const { x, z } = root.position;
        way.divideScalar(distance);
        const step = Math.min(distance, patrol.speed * delta);
        move(npc, way.x * step, way.z * step);
        if (Math.abs(root.position.x - x) + Math.abs(root.position.z - z) >= 0.0001) {
          npc.faceDirection(way);
          npc.play(['running', 'walking', 'idle_combat']);
          return;
        }
      }
      // There, or stuck behind something.
      patrol.targetIndex = (patrol.targetIndex + 1) % patrol.waypoints.length;
      patrol.pauseTimer = patrol.pause;
    }
    npc.faceDirection(wayToNext());
    npc.play(['idle_combat', 'idle']);
  }

  // Some of them come and go with the story.
  function showPresent() {
    for (const npc of people) npc.root.visible = isInVillage(npc, state);
  }

  return {
    people,
    animals,
    showPresent,
    settle(npcs) {
      npcs.forEach(addPerson);
      ANIMALS.forEach(addAnimal);
      showPresent();
    },
    // Everybody back to where they belong, for a hero who comes home.
    gather() {
      for (const { root, post, townPatrol } of people) {
        root.position.set(post.x, 0, post.z);
        if (townPatrol) townPatrol.targetIndex = 0;
      }
      showPresent();
    },
    update(delta) {
      for (const animal of animals) animal.update(delta);
      const { position } = hero().root;
      for (const npc of people) {
        npc.update(delta);
        // Whoever the hero walks up to stops and turns to them.
        const met = position.distanceTo(npc.root.position) < POLITE_DISTANCE;
        if (npc.townPatrol && !met && !staysAtPost(npc.role, state)) walkRound(npc, delta);
        else {
          npc.face(position);
          npc.play(['idle', 'idle_combat']);
        }
      }
    },
  };
}

// The target takes hits like an enemy, but only ever wobbles.
export function createPracticeTarget(root) {
  // Drawn like the heroes' weapons, which need both sides.
  root.traverse(({ material }) => {
    if (material) material.side = THREE.DoubleSide;
  });
  const upright = root.rotation.z;
  const target = {
    type: 'dummy',
    isPracticeDummy: true,
    name: 'Archery Target',
    role: 'Practice',
    profileKey: 'guard',
    dead: false,
    hp: 1000,
    maxHp: 1000,
    height: 1.7,
    root,
    recoil: 0,
    awake: true,
    pendingEnemyAttack: null,
    ...clearStatuses({}),
    nameplate: createTownNameplate({ name: 'Archery Target', role: 'Practice · Click' }),
    update(delta) {
      if (target.recoil > 0) {
        target.recoil = Math.max(0, target.recoil - delta * 1.45);
        root.rotation.z = upright + Math.sin(target.recoil * 38) * target.recoil * 0.24;
      }
      tickStatuses(target, delta);
    },
  };
  root.userData.actor = target;
  return target;
}
