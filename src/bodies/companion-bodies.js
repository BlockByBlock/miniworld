import * as THREE from 'three';
import { COMPANION_PADDING } from '../game/companions.js';

// How the hero's companions stand, grow, leap, and fall. What they decide to do is in
// game/companions.js, and the bodies themselves are built once, when the game loads.

const UP = new THREE.Vector3(0, 1, 0);
const GROW_PACE = 6;
// Whoever has fallen sinks into the floor.
const SINK_SECONDS = 0.4;
const SINK_METERS = 2.2;
// A plant is this small when it comes out of the floor.
const SEED_SIZE = 0.15;
const LEAP_SECONDS = 0.28;
const LEAP_HEIGHT = 1.3;
const CHARGE_SECONDS = 0.34;

export const growToward = (root, size, delta) => root.scale.setScalar(THREE.MathUtils.damp(root.scale.x, size, GROW_PACE, delta));

// `bodies` holds every body there is, and one without a companion is free.
// `definitionOf(kind)` is what the hero's skills have made of it, `growthOf(companion)`
// how much larger it is for now, and `moveWithinMap` stops at walls.
export function createCompanionBodies({ bodies, hero, sceneNow, moveWithinMap, definitionOf, growthOf, positionOf }) {
  const offset = new THREE.Vector3();

  const sizeOf = ({ companion, builtHeight }) => (companion.definition.height / builtHeight) * growthOf(companion);

  function placeBesideHero(companion) {
    companion.actor.root.position.copy(hero().root.position);
    // Step out from under the hero, towards whichever side has room.
    const side = companion.uid === 'bull' ? -1 : 1;
    moveWithinMap(companion.actor, side * 1.1, 0.7, COMPANION_PADDING);
  }

  // Follows what the hero has learned: a wolf may have grown.
  function fit(companion) {
    companion.definition = definitionOf(companion.kind);
    const { actor, definition } = companion;
    actor.height = definition.height;
    // A sea animal is drawn by sea-props.js, wherever this one is.
    actor.swims = definition.swims ?? null;
    actor.holder.visible = !actor.swims;
    actor.nameplate?.element.querySelector('.enemy-nameplate-name').replaceChildren(definition.name);
  }

  function place(companion) {
    companion.actor ??= bodies.find((actor) => actor.kind === companion.kind && !actor.companion);
    const { actor } = companion;
    actor.companion = companion;
    fit(companion);
    actor.root.scale.setScalar(sizeOf(actor) * (companion.definition.grows ? SEED_SIZE : 1));
    actor.attackLock = 0;
    actor.deathTimer = 0;
    actor.root.position.y = 0;
    sceneNow().add(actor.root);
    actor.root.visible = true;
    placeBesideHero(companion);
    actor.leap = null;
    if (!companion.definition.grows) actor.play([companion.definition.clips.idle], { force: true });
  }

  function release({ actor, definition }) {
    actor.companion = null;
    // A plant goes back to where it came from.
    if (definition.grows && actor.deathTimer <= 0) actor.deathTimer = SINK_SECONDS;
    // One that fell finishes its fall first.
    if (actor.deathTimer <= 0) actor.root.visible = false;
  }

  // The rules have it somewhere else at once, and the eye follows: in a leap, or running.
  function follow(actor, seconds, height) {
    const { x, z } = actor.root.position;
    actor.leap = { x, z, seconds, height, age: 0 };
    actor.attackLock = seconds;
  }

  function moveLeap(actor, delta) {
    const { leap, root: { position, rotation, scale }, visual } = actor;
    leap.age += delta;
    const share = Math.min(1, leap.age / leap.seconds);
    // Into its own directions, because it has turned to its prey.
    offset.set((leap.x - position.x) * (1 - share), 0, (leap.z - position.z) * (1 - share)).applyAxisAngle(UP, -rotation.y).divideScalar(scale.x);
    visual.position.set(offset.x, actor.ground + (Math.sin(share * Math.PI) * leap.height) / scale.x, offset.z);
    if (share >= 1) actor.leap = null;
  }

  function act({ actor, definition }, action, target) {
    if (definition.grows) return;
    if (action === 'attack') {
      actor.attackLock = definition.windup + 0.3;
      actor.play([definition.clips.attack], { once: true, force: true, speed: 1.4 });
    }
    if (target && action !== 'run') actor.face(positionOf(target));
    if (actor.attackLock <= 0 || action === 'run') actor.play([definition.clips[action]]);
  }

  function update(delta) {
    for (const actor of bodies) {
      if (!actor.root.visible) continue;
      actor.update(delta);
      if (actor.companion) growToward(actor.root, sizeOf(actor), delta);
      if (actor.leap) moveLeap(actor, delta);
      if (actor.deathTimer <= 0) continue;
      actor.deathTimer -= delta;
      if (actor.deathTimer < SINK_SECONDS) actor.root.position.y = -Math.max(SINK_METERS, actor.height) * (1 - Math.max(0, actor.deathTimer) / SINK_SECONDS);
      if (actor.deathTimer <= 0) {
        actor.root.visible = false;
        actor.root.position.y = 0;
      }
    }
  }

  return {
    placeBesideHero, fit, place, release, act, update,
    leap: (actor) => follow(actor, LEAP_SECONDS, LEAP_HEIGHT),
    charge: (actor) => follow(actor, CHARGE_SECONDS, 0),
  };
}
