import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { INTERACT_RADII, isTaleOpen } from './game/world-rules.js';

// What the hero can read and hear on the way: Wren's notes, Wren, whoever is saved
// from the dead, and what the dead keep saying. `tales` in world.json holds the words. None
// of it is needed to finish, and world-rules.js says when it is there.

const PAPER = 0xe9dcb2;
const INK = 0x4a3a2a;
const GLINT_EVERY = 1.3;
// Long enough for a boss to finish falling before anybody comes out.
const COMES_OUT_AFTER = 1.8;
const WALKING_PACE = 1.7;

// A sheet on the floor, torn along one side, with a few lines of writing.
function createNote(finish) {
  const [halfWidth, depth] = [0.3, 0.74];
  const sheet = new THREE.Shape([[-1, 0], [1, 0], [1, 0.86], [0.55, 1], [0.2, 0.84], [-0.25, 0.97], [-0.6, 0.8], [-1, 0.94]]
    .map(([x, y]) => new THREE.Vector2(x * halfWidth, y * depth)));
  const writing = mergeGeometries([0.13, 0.27, 0.41, 0.55].map((y, line) => {
    const width = line === 0 ? 0.24 : 0.42;
    return new THREE.PlaneGeometry(width, 0.035).translate((width - 0.42) / 2, y, 0.006);
  }));
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.ShapeGeometry(sheet), finish.plain(PAPER)), new THREE.Mesh(writing, finish.plain(INK)));
  for (const { geometry } of root.children) geometry.translate(0, -depth / 2, 0).rotateX(-Math.PI / 2);
  root.position.y = 0.05;
  root.rotation.y = 0.5;
  return root;
}

// `spawnPerson(tale)` returns an actor, and `say(tale, line)` shows what is written
// or said. `livingIn(roomId)` counts the guardians still standing in a room.
export function createTales({ spawnPerson, groupOf, finishFor, livingIn, currentRoomId, hero, glint, say }) {
  const here = [];
  const people = [];
  let glintIn = 0;

  const isOpen = (tale) => tale.roomId === currentRoomId()
    && isTaleOpen(tale, { currentRoomId: tale.roomId, living: livingIn(tale.roomId) });

  function tell(tale) {
    say(tale, tale.lines[tale.told % tale.lines.length]);
    tale.told += 1;
  }

  function buildPerson(tale) {
    const actor = spawnPerson(tale);
    const [x, z] = tale.from ?? tale.position;
    actor.root.position.set(x, 0, z);
    actor.root.visible = false;
    return actor;
  }

  // Whoever hid from the fight comes out and tells their story without being asked.
  function meet(tale, delta) {
    const { actor } = tale;
    tale.calmFor += delta;
    if (tale.calmFor < COMES_OUT_AFTER) return;
    actor.root.visible = true;
    const [x, z] = tale.position;
    tale.way.set(x - actor.root.position.x, 0, z - actor.root.position.z);
    const distance = tale.way.length();
    if (distance > 0.05) {
      actor.faceDirection(tale.way);
      actor.root.position.addScaledVector(tale.way, Math.min(1, (WALKING_PACE * delta) / distance));
      actor.play(['walking', 'running']);
    } else {
      actor.face(hero().root.position);
      actor.play(['idle', 'idle_combat']);
    }
    actor.update(delta);
    if (tale.told === 0) tell(tale);
  }

  return {
    build(tales) {
      for (const tale of tales) {
        const [x, z] = tale.position;
        const told = { ...tale, x, z, told: 0, calmFor: 0, way: new THREE.Vector3(), actor: null };
        if (tale.kind === 'person') {
          told.actor = buildPerson(tale);
          people.push(told.actor);
        } else {
          const note = createNote(finishFor(tale.roomId));
          note.position.setX(x).setZ(z);
          groupOf(tale.roomId).add(note);
        }
        here.push(told);
      }
    },
    tell,
    people,
    clear() {
      here.length = 0;
      people.length = 0;
    },
    // The nearest one in reach that the hero can read or talk to right now.
    nearest({ x, z }) {
      let nearest = null;
      let reach = INTERACT_RADII.tale;
      for (const tale of here) {
        const distance = Math.hypot(x - (tale.actor?.root.position.x ?? tale.x), z - (tale.actor?.root.position.z ?? tale.z));
        if (distance > reach || !isOpen(tale) || tale.actor?.root.visible === false) continue;
        nearest = tale;
        reach = distance;
      }
      return nearest;
    },
    update(delta) {
      glintIn -= delta;
      const shines = glintIn <= 0;
      if (shines) glintIn = GLINT_EVERY;
      for (const tale of here) {
        if (tale.actor) {
          if (isOpen(tale)) meet(tale, delta);
          else tale.actor.root.visible = false;
        // A note shines until it has been read to the end.
        } else if (shines && tale.told < tale.lines.length && isOpen(tale)) glint(tale);
      }
    },
  };
}

const FIRST_WORDS_AFTER = 1.4;
const WORDS_EVERY = 9;

// The dead have one thing to say, now and then, and louder once the hero has taken
// the crown. `speak(foe, words, isLoud)` shows it above one of them.
export function createMutters({ foes, canSpeak, isCrownTaken, speak }) {
  let quietFor = FIRST_WORDS_AFTER;
  return {
    enterRoom() {
      quietFor = FIRST_WORDS_AFTER;
    },
    update(delta) {
      quietFor -= delta;
      if (quietFor > 0) return;
      let speaker = null;
      let seen = 0;
      for (const foe of foes) {
        if (!canSpeak(foe)) continue;
        seen += 1;
        if (Math.random() * seen < 1) speaker = foe;
      }
      // Nobody is awake yet, so listen again soon.
      quietFor = speaker ? WORDS_EVERY : 0.5;
      if (!speaker) return;
      const isLoud = isCrownTaken();
      speak(speaker, isLoud ? 'PUT IT BACK' : 'Put it back.', isLoud);
    },
  };
}
