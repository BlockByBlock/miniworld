// The keyboard and the mouse.
import * as THREE from 'three';
import { initAudio } from '../audio.js';
import { createDropLabel } from '../ui/drop-label.js';
import { INTERACT_RADII } from '../game/world-rules.js';
import { ABILITY_SLOTS } from '../game/heroes.js';
import { DUNGEON_ACTOR_PADDING } from '../movement-contracts.js';
import { canvas } from './page.js';
import { ACTION_BY_KEY, ITEM_DEFS, MOVE_KEYS } from './world.js';
import { enemies, keys, kit, lootDrops, navigation, state, visibleZoneIds } from './session.js';
import { camera, clickMarkers } from './stage.js';
import { canPlay } from './playing.js';
import { setPaused, toggleMuted } from './options.js';
import { player, setHeroScreenOpen } from './hero.js';
import { guide, tales, townDummy, townNpcs } from './building.js';
import {
  actorFromObject, aimRay, clearSelectedTarget, isTargetableEnemy, isWalkable, pickActor, pickChest, raycaster,
  selectedTarget, selectTarget,
} from './targeting.js';
import { drinkDraft, setGearScreenOpen } from './gear.js';
import { chestBlockReason } from './places.js';
import { interact, openChest } from './interactions.js';
import { bossCard } from './overhead.js';
import { combat } from './combat-effects.js';
import { pickUse } from './parry-picks.js';
import { hasBombs, setOffBombs } from './counters.js';
import { cancelApproach, practiceTarget, useAction, useForm } from './actions.js';

const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const groundClickHit = new THREE.Vector3();
export const clickMoveTarget = new THREE.Vector3();
const hoverRootsScratch = [];
export const dropLabel = createDropLabel({
  drops: lootDrops,
  items: ITEM_DEFS,
  camera,
  canSee: (drop) => !drop.collected && visibleZoneIds.has(drop.zoneId),
});

let pointerPress = null;
// The key that keeps attacking while it is held.
export let heldAttackKey = null;
export let clickMoveActive = false;
// The chest that was clicked, while the hero walks up to it.
export let chestAhead = null;
let lastHoverCheckMs = 0;

export function clearClickMove() {
  clickMoveActive = false;
  chestAhead = null;
  clickMarkers.hide();
}

// Clicking a chest is the same as pressing E beside it. From farther away, the hero
// walks up to it first.
export function clickChest(chest) {
  state.started = true;
  const isClose = player.root.position.distanceTo(chest.position) <= INTERACT_RADII.chest;
  if (!isClose && !chestBlockReason(chest)) {
    startWalk(chest.position.x, chest.position.z);
    chestAhead = chest;
    return;
  }
  openChest(chest);
  if (!chest.opened) return;
  state.interactionCount += 1;
  state.lastInteraction = { kind: 'chest', id: chest.id };
}

// What this key does now, or null. What was learned moves up to the first free one.
function slotOn(code) {
  const slot = ACTION_BY_KEY.get(code);
  if (!slot || slot === 'ultimate') return slot;
  const key = String(ABILITY_SLOTS.indexOf(slot) + 1);
  return ABILITY_SLOTS.find((name) => kit.keys[name] === key) ?? null;
}

function onKeyDown(event) {
  const pressed = event.key.toLowerCase();
  const target = event.target;
  const typingInField = target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable]'));
  // Leave browser and OS shortcuts such as Cmd+P and Cmd+M alone.
  const shortcut = state.loaded && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
  if (shortcut && pressed === 'escape' && (state.heroScreenOpen || state.gearScreenOpen)) {
    setHeroScreenOpen(false);
    setGearScreenOpen(false);
    event.preventDefault();
    return;
  }
  if (shortcut && !typingInField && pressed === 'i') {
    initAudio();
    setGearScreenOpen(!state.gearScreenOpen);
    event.preventDefault();
    return;
  }
  // The gear screen has a button for it, so the key works there as well.
  if (shortcut && !typingInField && pressed === 'q') {
    initAudio();
    drinkDraft();
    return;
  }
  if (shortcut && !typingInField && pressed === 'k') {
    initAudio();
    setHeroScreenOpen(!state.heroScreenOpen);
    event.preventDefault();
    return;
  }
  if (shortcut && !typingInField && (pressed === 'p' || (pressed === 'escape' && state.paused))) {
    setPaused(!state.paused);
    event.preventDefault();
    return;
  }
  if (shortcut && !typingInField && pressed === 'm') {
    toggleMuted();
    return;
  }
  if (bossCard.isOpen()) {
    if (shortcut) bossCard.skip();
    // Whoever keeps walking still walks when it is gone.
    if (bossCard.isOpen() && MOVE_KEYS.includes(pressed)) keys.add(pressed);
  }
  if (!canPlay()) return;
  if (target instanceof Element) {
    if (typingInField) return;
    if (event.code === 'Space' && target.closest('button, a[href], [role="button"]')) return;
  }
  initAudio();
  const form = combat.formsNow().find(({ key }) => event.code === `Digit${key}` || event.code === `Numpad${key}`);
  if (form) {
    if (!event.repeat) useForm(form.body);
    event.preventDefault();
    return;
  }
  const action = slotOn(event.code);
  if (action && (state.mode === 'dungeon' || practiceTarget())) {
    if (action === 'attack') heldAttackKey = event.code;
    if (!event.repeat) useAction(action);
    event.preventDefault();
    return;
  }
  const key = event.key.toLowerCase();
  if (MOVE_KEYS.includes(key)) {
    state.started = true;
    state.combatStarted = true;
    keys.add(key);
    event.preventDefault();
  }
  if (key === 'e' && !event.repeat) interact();
  if (key === 'f' && shortcut) {
    if (hasBombs()) setOffBombs();
    else pickUse();
  }
  if (key === 'escape' && !event.repeat && (state.mode === 'dungeon' || selectedTarget)) clearSelectedTarget();
  if (event.code === 'Space' && (state.mode === 'dungeon' || practiceTarget())) {
    heldAttackKey = event.code;
    if (!event.repeat) useAction('attack');
    event.preventDefault();
  }
}

function onKeyUp(event) {
  keys.delete(event.key.toLowerCase());
  if (event.code === heldAttackKey) heldAttackKey = null;
}

export function clearInputState() {
  keys.clear();
  heldAttackKey = null;
  pointerPress = null;
  cancelApproach();
  clearClickMove();
  stopHovering();
}

export function stopHovering() {
  delete canvas.dataset.hover;
  dropLabel.stopPointing();
}

function issueClickMove(clientX, clientY) {
  if (!canPlay() || !player || player.dead || state.teleporting) return;
  aimRay(clientX, clientY);
  if (!raycaster.ray.intersectPlane(groundPlane, groundClickHit)) return;
  const bounds = navigation.modeBounds();
  const targetX = THREE.MathUtils.clamp(groundClickHit.x, bounds.minX + 0.6, bounds.maxX - 0.6);
  const targetZ = THREE.MathUtils.clamp(groundClickHit.z, bounds.minZ + 0.6, bounds.maxZ - 0.6);
  if (!isWalkable(targetX, targetZ, DUNGEON_ACTOR_PADDING)) return;
  startWalk(targetX, targetZ);
}

function startWalk(targetX, targetZ) {
  cancelApproach();
  chestAhead = null;
  clickMoveTarget.set(targetX, 0, targetZ);
  clickMoveActive = true;
  if (state.mode === 'dungeon') {
    state.started = true;
    state.combatStarted = true;
  }
  clickMarkers.show(state.mode, clickMoveTarget);
}

function updateHoverCursor(clientX, clientY) {
  if (!canPlay() || !player || pointerPress) {
    stopHovering();
    return;
  }
  aimRay(clientX, clientY);
  hoverRootsScratch.length = 0;
  if (state.mode === 'town') {
    if (townDummy?.root.visible) hoverRootsScratch.push(townDummy.root);
    for (const npc of townNpcs) {
      if (npc.root.visible) hoverRootsScratch.push(npc.root);
    }
    const hits = hoverRootsScratch.length > 0 ? raycaster.intersectObjects(hoverRootsScratch, true) : [];
    const actor = hits.length > 0 ? actorFromObject(hits[0].object) : null;
    if (actor === townDummy) canvas.dataset.hover = 'enemy';
    else if (actor) canvas.dataset.hover = 'interact';
    else delete canvas.dataset.hover;
    return;
  }
  for (const enemy of enemies) {
    if (isTargetableEnemy(enemy)) hoverRootsScratch.push(enemy.root);
  }
  if (hoverRootsScratch.length > 0 && raycaster.intersectObjects(hoverRootsScratch, true).length > 0) {
    canvas.dataset.hover = 'enemy';
    return;
  }
  if (dropLabel.dropUnder(raycaster.ray)) {
    canvas.dataset.hover = 'interact';
    return;
  }
  hoverRootsScratch.length = 0;
  for (const person of tales.people) {
    if (person.root.visible && person !== guide.actor) hoverRootsScratch.push(person.root);
  }
  for (const chest of state.chests) {
    if (!chest.opened && visibleZoneIds.has(chest.roomId)) hoverRootsScratch.push(chest.root);
  }
  for (const gate of state.gates) {
    if (!gate.open && gate.roomIds.includes(state.currentRoomId)) hoverRootsScratch.push(gate.root);
  }
  if (hoverRootsScratch.length > 0 && raycaster.intersectObjects(hoverRootsScratch, true).length > 0) {
    canvas.dataset.hover = 'interact';
  } else {
    delete canvas.dataset.hover;
  }
}

window.addEventListener('keydown', onKeyDown, { passive: false });
window.addEventListener('keyup', onKeyUp);
window.addEventListener('blur', clearInputState);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('pointerdown', (event) => {
  bossCard.skip();
  if (!canPlay() || (event.button !== 0 && event.button !== 2)) return;
  initAudio();
  if (pointerPress) return;
  pointerPress = {
    id: event.pointerId,
    button: event.button,
    shiftKey: event.shiftKey,
    x: event.clientX,
    y: event.clientY,
    time: performance.now(),
  };
});
canvas.addEventListener('pointerup', (event) => {
  if (pointerPress?.id !== event.pointerId) return;
  const press = pointerPress;
  const distance = Math.hypot(event.clientX - press.x, event.clientY - press.y);
  const duration = performance.now() - press.time;
  pointerPress = null;
  if (distance >= 8 || duration >= 500) return;
  if (press.button === 2 || (press.button === 0 && (press.shiftKey || event.shiftKey))) {
    issueClickMove(event.clientX, event.clientY);
    return;
  }
  if (press.button === 0) {
    const target = pickActor(event.clientX, event.clientY);
    // Whoever stands in front of a chest is in the way.
    const chest = !target || target === player ? pickChest() : null;
    if (chest) clickChest(chest);
    else if (target) selectTarget(target);
    else clearSelectedTarget();
  }
});
canvas.addEventListener('pointermove', (event) => {
  if (canPlay() && !pointerPress) dropLabel.pointAt(event.clientX, event.clientY);
  const now = performance.now();
  if (now - lastHoverCheckMs < 75) return;
  lastHoverCheckMs = now;
  updateHoverCursor(event.clientX, event.clientY);
});
canvas.addEventListener('pointerleave', stopHovering);
function cancelPointerPress(event) {
  const press = pointerPress;
  if (press?.id !== event.pointerId) return;
  // OrbitControls releases capture in its pointerup handler.
  if (event.type === 'lostpointercapture') {
    queueMicrotask(() => { if (pointerPress === press) pointerPress = null; });
  } else pointerPress = null;
}
canvas.addEventListener('pointercancel', cancelPointerPress);
canvas.addEventListener('lostpointercapture', cancelPointerPress);
