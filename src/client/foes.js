// How an enemy moves its body, steps, and falls. What it decides is in game/foes.js.
import * as THREE from 'three';
import { actFoe, moveFoeBody } from '../bodies/foe-bodies.js';
import { pointAlong } from '../game/lines.js';
import { zoneContains } from '../game/world-rules.js';
import { DUNGEON_ACTOR_PADDING } from '../movement-contracts.js';
import { DISTANT_ANIMATION_INTERVAL, ENEMY_RENDER_DISTANCE_SQ, FULL_ANIMATION_DISTANCE_SQ } from './world.js';
import { state, visibleZoneIds } from './session.js';
import { player } from './hero.js';
import { isEnemyAccessible, isWalkable } from './targeting.js';
import { spawnBurst } from './ability-visuals.js';
import { isDisguised } from './overhead.js';
import { combat } from './combat-effects.js';

//
// foes.js decides what they do. This moves their bodies and shows the rest.

// The free spot nearest to where someone leaps or steps out of the floor.
export function freeSpot(room, x, z) {
  const inside = {
    x: THREE.MathUtils.clamp(x, room.minX + 1, room.maxX - 1), z: THREE.MathUtils.clamp(z, room.minZ + 1, room.maxZ - 1),
  };
  for (let reach = 0; reach < 4; reach += 0.5) {
    for (let step = 0; step < (reach === 0 ? 1 : 10); step += 1) {
      const spot = pointAlong(inside, (step / 10) * Math.PI * 2, reach);
      if (zoneContains(room, spot.x, spot.z, 0.7) && isWalkable(spot.x, spot.z, DUNGEON_ACTOR_PADDING)) return spot;
    }
  }
  return inside;
}

// A fallen enemy lies for a moment, crumbles, and sinks.
function updateFall(enemy, delta) {
  enemy.deathTimer -= delta;
  if (enemy.deathTimer <= 0.4) {
    if (!enemy.deathBurstTriggered) {
      enemy.deathBurstTriggered = true;
      spawnBurst(enemy.root.position, 0x9ea3b8, 12);
    }
    const sink = THREE.MathUtils.clamp((0.4 - Math.max(0, enemy.deathTimer)) / 0.4, 0, 1);
    enemy.root.position.y = -enemy.height * 0.7 * sink * sink;
  }
  if (enemy.deathTimer <= 0) {
    enemy.root.visible = false;
    enemy.root.position.y = 0;
  }
}

export function updateFoeBody(enemy, delta) {
  if (enemy.dead && !enemy.root.visible) return;
  const distanceSq = player.root.position.distanceToSquared(enemy.root.position);
  if (enemy.dead) updateFall(enemy, delta);
  else enemy.root.visible = !enemy.dormant && visibleZoneIds.has(enemy.roomId) && distanceSq <= ENEMY_RENDER_DISTANCE_SQ;
  if (!enemy.root.visible) return;
  if (!enemy.dead && !isDisguised(enemy) && (!state.combatStarted || !isEnemyAccessible(enemy))) {
    // Seen through an open gate, or before the hero has moved.
    enemy.face(player.root.position);
    actFoe(enemy, 'idle');
  }
  // Some of them are slower than the others.
  enemy.update(enemy.dead ? delta : delta * combat.paceOf(enemy), distanceSq > FULL_ANIMATION_DISTANCE_SQ ? DISTANT_ANIMATION_INTERVAL : 0);
  moveFoeBody(enemy, delta, state.elapsed);
}
