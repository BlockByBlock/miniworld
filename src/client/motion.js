// How the hero moves: by hand, by mouse, and when a skill or a blow moves them.
import { playSfx } from '../audio.js';
import { RUSH_STOP_DISTANCE } from '../game/combat.js';
import { pointAlong } from '../game/lines.js';
import { INTERACT_RADII, zoneContains } from '../game/world-rules.js';
import { cameraRelativeDirection, createWalker, DUNGEON_ACTOR_PADDING } from '../movement-contracts.js';
import { ZONE_BY_ID } from './world.js';
import { enemies, keys, state } from './session.js';
import {
  camera, cameraForward, cameraRight, clickMarkers, movementDirection, tempVector, worldUp,
} from './stage.js';
import { isRunActive } from './playing.js';
import { player } from './hero.js';
import { isEnemyAccessible, isWalkable, moveActorWithinMap } from './targeting.js';
import { combat } from './combat-effects.js';
import {
  applyPlayerAction, approach, cancelApproach, finishApproach, updateApproach, updateHeldAttack,
} from './actions.js';
import { chestAhead, clearClickMove, clickChest, clickMoveActive, clickMoveTarget } from './input.js';
import { diagnostics } from './test-hooks.js';

export const heroWalker = createWalker((x, z) => isWalkable(x, z, DUNGEON_ACTOR_PADDING));

const RUSH_STEP = 0.3;
// The second time, the floor itself throws them up.
export const JUMP_HEIGHT = 1.7;
export const BOUNCE_HEIGHT = 3;
const DASH_SECONDS = 0.18;

// Carries the hero to the target during a rush, so the blow lands on arrival.
function updateRush(delta) {
  const ability = combat.abilityUnderWay(player.pendingAction);
  const target = player.attackTarget;
  if (!ability?.rush || !target || target.dead) return;
  tempVector.subVectors(target.root.position, player.root.position).setY(0);
  const gap = tempVector.length() - RUSH_STOP_DISTANCE;
  if (gap <= 0) return;
  tempVector.normalize();
  // In short steps, because collisions only look at where a step ends.
  for (let left = gap * Math.min(1, delta / player.attackTimer); left > 1e-4; left -= RUSH_STEP) {
    const step = Math.min(left, RUSH_STEP);
    moveActorWithinMap(player, tempVector.x * step, tempVector.z * step, DUNGEON_ACTOR_PADDING);
  }
}

// For tests that need the hero hurt.
export function damagePlayer(amount, source, { attackLabel = 'Strike', isBossTelegraph = false } = {}) {
  if (state.finished || state.failed) return;
  combat.hurt('hero', amount, { source, label: attackLabel, isBossTelegraph });
}

// The run of whichever body the hero has, as fast as its feet have to go to keep up.
function runOn(pace = combat.moveSpeedMult()) {
  const { stride } = player.shape ?? {};
  player.play(['running', 'walking'], { speed: stride ? (player.speed * pace) / stride : 1 });
  if (state.footstepTimer > 0) return;
  playSfx('step');
  state.footstepTimer = 0.34 / Math.max(1, pace);
}

// One step toward a point, around whatever stands in the way. Returns false once
// the hero is close enough or cannot get any closer.
export function walkToward(goal, closeEnough, step) {
  const { position } = player.root;
  if (Math.hypot(goal.x - position.x, goal.z - position.z) <= closeEnough) return false;
  const next = heroWalker.next(position, goal);
  tempVector.set(next.x - position.x, 0, next.z - position.z);
  const left = tempVector.length();
  if (left < 1e-3) return false;
  tempVector.multiplyScalar(1 / left);
  const { x, z } = position;
  moveActorWithinMap(player, tempVector.x * Math.min(left, step), tempVector.z * Math.min(left, step), DUNGEON_ACTOR_PADDING);
  if (step > 0.005 && Math.hypot(position.x - x, position.z - z) < 0.001) return false;
  player.faceDirection(tempVector);
  runOn();
  return true;
}

// In short steps, because collisions only look at where a step ends.
export function walkInSteps(actor, dx, dz, padding = DUNGEON_ACTOR_PADDING) {
  const steps = Math.ceil(Math.hypot(dx, dz) / RUSH_STEP);
  for (let step = 0; step < steps; step += 1) moveActorWithinMap(actor, dx / steps, dz / steps, padding);
}

// The farthest spot along this direction where the hero can stand, in the same
// room, so nothing between here and there can be a wall. A corridor has nothing
// to leap over, so from there it is as far as the way is clear.
function clearSpot(from, turn, reach) {
  const room = ZONE_BY_ID.get(state.currentRoomId);
  if (!zoneContains(room, from.x, from.z)) {
    let farthest = null;
    for (let distance = 0.3; distance <= reach; distance += 0.3) {
      const spot = pointAlong(from, turn, distance);
      if (!isWalkable(spot.x, spot.z, DUNGEON_ACTOR_PADDING)) break;
      farthest = { ...spot, distance };
    }
    return farthest;
  }
  for (let distance = reach; distance > 0.5; distance -= 0.4) {
    const spot = pointAlong(from, turn, distance);
    if (isWalkable(spot.x, spot.z, DUNGEON_ACTOR_PADDING) && zoneContains(room, spot.x, spot.z)) return { ...spot, distance };
  }
  return null;
}

// Slides the hero there over a moment, past any furniture in the way.
export function moveHero(x, z) {
  const from = player.root.position;
  const spot = clearSpot(from, Math.atan2(x - from.x, z - from.z), Math.hypot(x - from.x, z - from.z));
  if (spot) player.glide = { dx: spot.x - from.x, dz: spot.z - from.z, left: DASH_SECONDS };
}

// There at once, whatever is in between. freeSpot() in foes.js has looked for the floor.
export function blinkHero(x, z) {
  player.glide = null;
  player.root.position.x = x;
  player.root.position.z = z;
}

// The same spot where the hero can stand there, for the village, and else where they are.
export function clearSpotNear(x, z) {
  return isWalkable(x, z, DUNGEON_ACTOR_PADDING) ? { x, z } : { x: player.root.position.x, z: player.root.position.z };
}

function updateGlide(delta) {
  const { glide } = player;
  const share = Math.min(1, delta / DASH_SECONDS);
  player.root.position.x += glide.dx * share;
  player.root.position.z += glide.dz * share;
  glide.left -= delta;
  if (glide.left <= 1e-6) player.glide = null;
}

// Stands there, or goes on breathing fire. Whoever parries keeps the sword up.
const rest = () => { if (state.combat.swordUp === 0) player.play([state.combat.breath ? 'Spellcasting' : 'idle']); };

// Puts where the keys point into `movementDirection`, as seen by the camera. Returns
// whether any is held down.
export function steerByHand() {
  const forwardInput = (keys.has('w') || keys.has('arrowup') ? 1 : 0)
    - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  const strafeInput = (keys.has('d') || keys.has('arrowright') ? 1 : 0)
    - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  movementDirection.set(0, 0, 0);
  if (forwardInput === 0 && strafeInput === 0) return false;
  camera.getWorldDirection(cameraForward);
  cameraForward.y = 0;
  if (cameraForward.lengthSq() < 0.001) cameraForward.set(0, 0, -1);
  else cameraForward.normalize();
  cameraRight.crossVectors(cameraForward, worldUp).normalize();
  const { x, z } = cameraRelativeDirection(cameraForward, cameraRight, forwardInput, strafeInput);
  movementDirection.set(x, 0, z);
  return true;
}

// Nobody can run a circle around a spot closer than this in the middle of a stampede.
const STAMPEDE_ARRIVES = 3;

export function updatePlayer(delta) {
  if (diagnostics?.autoWalk(delta)) return;
  if (player.dead) return;
  if (player.glide) {
    updateGlide(Math.min(delta, player.glide.left));
    return;
  }
  state.footstepTimer = Math.max(0, state.footstepTimer - delta);
  if (player.attackTimer > 0) {
    // First, so the last frame of a rush still covers its share of the ground.
    updateRush(Math.min(delta, player.attackTimer));
    player.attackTimer -= delta;
    if (player.attackTimer <= 0) applyPlayerAction();
    if (!isRunActive()) return;
  }
  // combat.js moves an animal that runs by itself.
  if (state.combat.rampage) {
    if (steerByHand() || player.root.position.distanceTo(clickMoveTarget) < STAMPEDE_ARRIVES) clearClickMove();
    runOn(combat.abilityFor(state.combat.rampage.slot).speed / player.speed);
    diagnostics?.sampleMovement();
    return;
  }
  updateHeldAttack();
  if (player.attackLock <= 0) {
    const speed = player.speed * combat.moveSpeedMult();
    if (steerByHand()) {
      // Steering takes over the walk, but not a blow that is about to follow.
      if (approach && !finishApproach()) cancelApproach();
      clearClickMove();
      moveActorWithinMap(player, movementDirection.x * speed * delta, movementDirection.z * speed * delta, DUNGEON_ACTOR_PADDING);
      player.faceDirection(movementDirection);
      runOn();
    } else if (approach) {
      updateApproach(speed * delta);
    } else if (clickMoveActive) {
      if (!walkToward(clickMoveTarget, chestAhead ? INTERACT_RADII.chest * 0.85 : 0.28, speed * delta)) {
        const chest = chestAhead;
        clearClickMove();
        heroWalker.reset();
        rest();
        if (chest && player.root.position.distanceTo(chest.position) <= INTERACT_RADII.chest) clickChest(chest);
      } else {
        clickMarkers.pulse(state.mode, delta);
      }
    } else {
      rest();
    }
  }
  diagnostics?.sampleMovement();
}

export function updateWeaponState(delta) {
  state.weaponReadyTimer = Math.max(0, state.weaponReadyTimer - delta);
  const nearbyThreat = enemies.some((enemy) => (
    !enemy.dead
    && enemy.awake
    && isEnemyAccessible(enemy)
    && player.root.position.distanceToSquared(enemy.root.position) < 8 ** 2
  ));
  player.setWeaponSheathed(state.weaponReadyTimer <= 0 && !nearbyThreat && player.attackLock <= 0);
}
