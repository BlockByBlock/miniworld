// Whom an ability is meant for, by mouse or on its own, and who can be reached at all.
import * as THREE from 'three';
import { isGuardian } from '../game/foes.js';
import { SLOT_KEYS } from '../game/heroes.js';
import { findRoomAt, journeyComplete, zoneContains } from '../game/world-rules.js';
import { isWalkablePoint, stepActorWithinMap } from '../movement-contracts.js';
import { abilityStrip, castBar } from './page.js';
import { MAP, ROOM_BRANCH, ZONE_BY_ID } from './world.js';
import { enemies, navigation, state, visibleZoneIds } from './session.js';
import { camera, viewport } from './stage.js';
import { canPlay } from './playing.js';
import { setToast } from './messages.js';
import { player } from './hero.js';
import { hostileReticle, townDummy } from './building.js';
import { isOpened } from './zones.js';
import { updateActionUi, updateTargetUi } from './hud.js';
import { cancelApproach } from './actions.js';

export const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
export let selectedTarget = null;
// Whether the player clicked the target. Otherwise each ability may pick another.
export let targetClicked = false;

// How many guardians still stand on the way to a seal. Champions guard nothing.
export function guardiansInBranch(branch) {
  return enemies.filter((enemy) => isGuardian(enemy) && !enemy.champion && ROOM_BRANCH[enemy.roomId] === branch).length;
}

export function livingEnemiesInRoom(roomId) {
  return enemies.filter((enemy) => isGuardian(enemy) && enemy.roomId === roomId);
}

// A fight begins once the gate has closed behind the hero.
export function isEnemyAccessible(enemy) {
  return enemy.roomId === state.currentRoomId && !enemy.dormant;
}

export function isTargetableEnemy(enemy) {
  return enemy && enemy !== player && !enemy.dead && enemy.root.visible && isEnemyAccessible(enemy);
}

export function runObjectivesComplete() {
  return state.chapter === 'home' || journeyComplete(state.chapter, {
    seals: state.seals, archiveKey: state.archiveKey, isOpened, enemies, roomBranch: ROOM_BRANCH,
  });
}

export function isWalkable(x, z, padding = 0.55) {
  if (!isWalkablePoint({ x, z, padding, navigation })) return false;
  if (state.mode !== 'dungeon' || findRoomAt(MAP.rooms, x, z, padding)) return true;
  return state.gates.some((gate) => gate.open && zoneContains(ZONE_BY_ID.get(gate.corridorId), x, z, -padding));
}

export function moveActorWithinMap(actor, offsetX, offsetZ, padding = 0.55) {
  stepActorWithinMap(
    actor.root.position,
    offsetX,
    offsetZ,
    navigation.modeBounds(),
    isWalkable,
    padding,
  );
}

export function actorFromObject(object) {
  let current = object;
  while (current) {
    if (current.userData?.actor) return current.userData.actor;
    current = current.parent;
  }
  return null;
}

export function isTargetableDummy(target) {
  return Boolean(target && target === townDummy && state.mode === 'town' && target.root.visible);
}

// From the camera through a spot in the window.
export function aimRay(clientX, clientY) {
  pointerNdc.set((clientX / viewport.width) * 2 - 1, -(clientY / viewport.height) * 2 + 1);
  raycaster.setFromCamera(pointerNdc, camera);
}

export function pickActor(clientX, clientY) {
  if (!player) return null;
  aimRay(clientX, clientY);
  const actorRoots = state.mode === 'town'
    ? (townDummy?.root.visible ? [townDummy.root] : [])
    : [player.root, ...enemies.filter(isTargetableEnemy).map((enemy) => enemy.root)];
  const hits = raycaster.intersectObjects(actorRoots, true);
  for (const hit of hits) {
    const actor = actorFromObject(hit.object);
    if (actor) return actor;
  }
  return null;
}

// The closed chest under the mouse, along the ray pickActor() has just cast.
export function pickChest() {
  if (state.mode !== 'dungeon') return null;
  const closed = state.chests.filter((chest) => !chest.opened && visibleZoneIds.has(chest.roomId));
  return closed.find(({ root }) => raycaster.intersectObject(root, true).length > 0) ?? null;
}

export function clearSelectedTarget({ silent = false } = {}) {
  const hadTarget = selectedTarget !== null;
  selectedTarget = null;
  targetClicked = false;
  cancelApproach();
  hostileReticle?.hide();
  if (state.mode === 'town') {
    abilityStrip.classList.add('is-hidden');
    castBar.classList.add('is-hidden');
  }
  if (!silent && (state.mode === 'dungeon' ? state.started : hadTarget)) setToast('Target cleared.', 900);
  updateTargetUi();
  updateActionUi();
}

export function selectTarget(target, { clicked = true } = {}) {
  if (!canPlay()) return;
  if (state.mode === 'town') {
    if (state.teleporting || !isTargetableDummy(target)) {
      clearSelectedTarget({ silent: true });
      return;
    }
    const newlySelected = selectedTarget !== target;
    selectedTarget = target;
    targetClicked = clicked;
    abilityStrip.classList.remove('is-hidden');
    if (newlySelected && clicked) setToast(`Archery Target selected. Press 1, 2, or ${SLOT_KEYS.signature} to practice.`, 1800);
    updateTargetUi();
    updateActionUi();
    return;
  }
  if (target !== player && !isTargetableEnemy(target)) {
    clearSelectedTarget({ silent: true });
    return;
  }
  state.started = true;
  selectedTarget = target;
  targetClicked = clicked && target !== player;
  if (target === player) hostileReticle?.hide();
  else hostileReticle?.update(target, 0, state.elapsed);
  updateTargetUi();
  updateActionUi();
}

export function updateTargetMarker(delta = 0) {
  if (state.mode === 'town') {
    hostileReticle?.hide();
    if (selectedTarget && !isTargetableDummy(selectedTarget)) {
      clearSelectedTarget({ silent: true });
    }
    return;
  }
  if (!hostileReticle || !isTargetableEnemy(selectedTarget)) {
    hostileReticle?.hide();
    if (selectedTarget && selectedTarget !== player) {
      clearSelectedTarget({ silent: true });
    }
    return;
  }
  hostileReticle.update(selectedTarget, delta, state.elapsed);
}
