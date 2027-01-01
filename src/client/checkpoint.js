// Saves the run, and puts a saved one back.
import * as THREE from 'three';
import { GEAR_KINDS } from '../game/gear.js';
import { hasClearedRoom } from '../game/heroes.js';
import { CHAPTERS, isRunUnderWay, journeyOf, JOURNEYS } from '../game/world-rules.js';
import { heroChoiceFromCheckpoint, writeCheckpoint } from '../save-game.js';
import { WORLD_DATA } from '../world-data.js';
import { ENEMY_PROFILES, ROOM_BRANCH } from './world.js';
import { behind, enemies, lootDrops, runTracker, saveStorage, state } from './session.js';
import { runInProgress } from './playing.js';
import { applyHeroChoice } from './hero.js';
import { foesOn, gateFrames, gateFx, landmarks, sceneries } from './building.js';
import { isOpened } from './zones.js';
import { humanHp, updateHealthUi } from './hud.js';
import { refreshGear } from './gear.js';
import { createLootVisual } from './loot.js';
import { findGate } from './places.js';
import { updateQuestUi } from './goals.js';
import { showChestOpened } from './interactions.js';

let checkpointPosition = null;
export function rememberPlace(x, z) {
  checkpointPosition = { x, z };
}

// Checkpoints keep durable progress only: the room-entry position, vitality,
// gear, objectives, cleared enemies, dropped loot, hero, difficulty, and gate placement.
// Living enemies return to their spawns, so a resumed room restarts its fight.
export function saveCheckpoint() {
  if (!saveStorage || !isRunUnderWay(state) || !runInProgress()) return;
  const inTown = state.mode === 'town';
  // On the way through, with the next journey not built yet.
  if (inTown && JOURNEYS[state.chapter]?.needsNoStop) return;
  // Someone in the village is as good as on the road that led them there.
  const road = Object.values(JOURNEYS).find(({ then }) => then === state.chapter)?.exit;
  writeCheckpoint(saveStorage, {
    seed: state.seed,
    chapter: state.chapter,
    chartRead: state.chartRead,
    inTown,
    roomId: inTown ? road.roomId : state.currentRoomId,
    position: inTown ? { x: road.x, z: road.z } : checkpointPosition,
    discoveredRooms: [...state.discoveredRooms],
    playerHp: humanHp(),
    difficulty: state.difficulty,
    heroId: state.heroId,
    learned: [...state.learned],
    ultimateId: state.ultimateId,
    hatchedAt: state.hatchedAt,
    charge: state.combat.charge,
    gear: structuredClone(state.gear),
    drafts: state.drafts,
    seals: { ...state.seals },
    archiveKey: state.archiveKey,
    openedChests: WORLD_DATA.chests.map(({ id }) => id).filter(isOpened),
    deadEnemies: [...behind.foes, ...enemies].filter((enemy) => enemy.dead && !enemy.calledBy).map(({ id }) => id),
    runStats: runTracker.snapshot(state.elapsed),
    loot: lootDrops.filter((drop) => !drop.collected).map(({ itemId, value, position, discarded }) => ({
      itemId, value, x: position.x, z: position.z, discarded,
    })),
    // An open gate is saved as closed on the side it was opened from, the
    // same placement applyGateOpen gives a gate closed by opening another.
    gates: state.gates.map((gate) => ({
      corridorId: gate.corridorId,
      wallRoomId: gate.open ? gate.fromRoomId : gate.wallRoomId,
      visibleFrames: gate.open
        ? [gate.fromRoomId]
        : gate.roomIds.filter((roomId) => gate.wallFrames.get(roomId)?.[0]?.visible),
    })),
  });
}

// What the hero did on the journeys that a saved run has behind it.
export function rememberJourneys({ openedChests, deadEnemies }) {
  const dead = new Set(deadEnemies);
  for (const journey of CHAPTERS.slice(0, CHAPTERS.indexOf(state.chapter))) {
    behind.foes.push(...foesOn(journey).map(({ id, profileKey, roomId, wave, calledBy = null }) => ({
      id, profileKey, roomId, wave, calledBy, champion: ENEMY_PROFILES[profileKey].champion === true, dead: dead.has(id),
    })));
    behind.openedChests.push(...WORLD_DATA.chests.filter(({ id, roomId }) => openedChests.includes(id) && journeyOf(ROOM_BRANCH, roomId) === journey).map(({ id }) => id));
  }
}

export function applyRunProgress(checkpoint) {
  state.difficulty = checkpoint.difficulty;
  state.combat.charge = checkpoint.charge ?? 0;
  Object.assign(state.seals, checkpoint.seals);
  applyHeroChoice(heroChoiceFromCheckpoint(checkpoint, WORLD_DATA));
  for (const kind of GEAR_KINDS) state.gear[kind] = checkpoint.gear[kind];
  state.drafts = checkpoint.drafts;
  refreshGear();
  state.archiveKey = checkpoint.archiveKey;
  state.openedChests = checkpoint.openedChests.length;
}

// Only what is on the journey the hero is on. The rest is behind them.
export function applyJourneyProgress(checkpoint) {
  const openedChests = new Set(checkpoint.openedChests);
  for (const chest of state.chests) {
    if (openedChests.has(chest.id)) showChestOpened(chest, { atOnce: true });
  }
  if (isOpened('warden-spoils')) landmarks?.openStairs({ atOnce: true });
  if (isOpened('captain-chest')) sceneries.shore?.silence();
  const deadEnemies = new Set(checkpoint.deadEnemies);
  for (const enemy of enemies) {
    if (!deadEnemies.has(enemy.id)) continue;
    enemy.hp = 0;
    enemy.dead = true;
    enemy.dormant = false;
    enemy.lootDropped = true;
    enemy.root.visible = false;
  }
  state.signatureUnlocked = behind.foes.length > 0 || hasClearedRoom(enemies);
  for (const drop of checkpoint.loot) createLootVisual(drop, new THREE.Vector3(drop.x, 0, drop.z));
  for (const saved of checkpoint.gates) {
    const gate = findGate(saved.corridorId);
    if (!gate?.roomIds.includes(saved.wallRoomId)) continue;
    gateFrames.moveTo(gate, saved.wallRoomId);
    gate.open = false;
    gate.root.visible = true;
    if (gate.blocker) gate.blocker.visible = true;
    gateFx?.setClosedImmediate(gate);
    for (const roomId of gate.roomIds) gateFrames.showFrame(gate, roomId, saved.visibleFrames.includes(roomId));
  }
  updateHealthUi();
  updateQuestUi();
}
