// Chests and gates: the closest one, whether it opens, and why not.
import { playSfx } from '../audio.js';
import { moodFor } from '../scenery/crypt-moods.js';
import { applyGateOpen, evaluateChestBlock, evaluateGateOpen, gateCrossing } from '../game/world-rules.js';
import { WORLD_DATA } from '../world-data.js';
import { ROOM_BRANCH, ZONE_BY_ID } from './world.js';
import { enemies, state, visibleZoneIds } from './session.js';
import { canPlay, isRunActive } from './playing.js';
import { setToast } from './messages.js';
import { player } from './hero.js';
import { gateFrames, gateFx, moodKeyFor, roomCenter, spellShow } from './building.js';
import { isOpened, updateZoneVisibility } from './zones.js';
import { livingEnemiesInRoom } from './targeting.js';
import { spawnCombatText } from './overhead.js';
import { combat } from './combat-effects.js';
import { addCameraFeedback } from './camera.js';

export function nearestClosedChest(maxDistance = Infinity) {
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const chest of state.chests) {
    if (chest.opened || !visibleZoneIds.has(chest.roomId)) continue;
    const distance = player.root.position.distanceTo(chest.position);
    if (distance < nearestDistance) {
      nearest = chest;
      nearestDistance = distance;
    }
  }
  return nearest;
}

export function nearestClosedGate(maxDistance = Infinity) {
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const gate of state.gates) {
    if (gate.open || !gate.roomIds.includes(state.currentRoomId)) continue;
    const distance = player.root.position.distanceTo(gate.position);
    if (distance < nearestDistance) {
      nearest = gate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

export function findGate(corridorId) {
  return state.gates.find((candidate) => candidate.corridorId === corridorId);
}

export function clearEnemies(filter = () => true) {
  if (!isRunActive() || state.mode !== 'dungeon') return;
  let last = null;
  for (const enemy of enemies) {
    if (enemy.dead || !filter(enemy)) continue;
    last = enemy;
    enemy.hp = 0;
    enemy.dead = true;
    enemy.pendingEnemyAttack = null;
    enemy.root.visible = false;
  }
  if (last) combat.roomCleared(last);
}

export const livingIn = (roomId) => livingEnemiesInRoom(roomId).length;

function gateVerdict(gate, crossing) {
  return evaluateGateOpen({
    gate,
    corridor: gate.corridor,
    currentRoomId: state.currentRoomId,
    livingIn,
    crossing,
    seals: state.seals,
    archiveKey: state.archiveKey,
    isOpened,
    tales: WORLD_DATA.tales,
  });
}

export function gateOpenVerdict(gate) {
  const { x, z } = player.root.position;
  return gateVerdict(gate, gateCrossing({ x, z, room: ZONE_BY_ID.get(state.currentRoomId), gates: state.gates }));
}

const GATE_LOCK_KIND_BY_CODE = {
  warded: 'enemies',
  'both-seals': 'seals',
  'west-seal': 'seals',
  'east-seal': 'seals',
  'archive-key': 'archive',
  'both-halves': 'seals',
  'everyone-safe': 'seals',
  'other-side': 'shut',
};

export const gateLockKind = (gate) => GATE_LOCK_KIND_BY_CODE[gateVerdict(gate, false).code] ?? null;

// Gates that the rules have just closed.
export function showClosed(closed) {
  for (const { gate, fromRoomId, toRoomId } of closed) {
    gateFrames.mountOn(gate, fromRoomId, toRoomId);
    gate.root.visible = true;
    if (gate.blocker) gate.blocker.visible = true;
    gateFx?.setClosedImmediate(gate);
  }
}

export function openGate(gate) {
  if (!canPlay() || state.mode !== 'dungeon') return;
  const verdict = gateOpenVerdict(gate);
  if (!verdict.ok) {
    if (verdict.message) setToast(verdict.message, 1800);
    return;
  }
  showClosed(applyGateOpen(state.gates, gate, state.currentRoomId));
  gateFrames.showFrame(gate, gate.fromRoomId, true);
  gateFrames.showFrame(gate, gate.toRoomId, true);
  // Keep archway visible at the opening side so the iron leaves swing into the corridor.
  gateFrames.moveTo(gate, gate.fromRoomId);
  gate.root.visible = true;
  if (gate.blocker) gate.blocker.visible = false;
  const swingAxis = gate.travelsAlongZ ? 'z' : 'x';
  gate.swingSign = Math.sign(
    roomCenter(ZONE_BY_ID.get(gate.toRoomId))[swingAxis]
    - roomCenter(ZONE_BY_ID.get(gate.fromRoomId))[swingAxis],
  ) || 1;
  updateZoneVisibility(state.currentRoomId, true);
  const destination = ZONE_BY_ID.get(gate.toRoomId);
  playSfx('room');
  spellShow.parted(gate.position, gate.travelsAlongZ, moodFor(moodKeyFor(gate.toRoomId)).beam);
  addCameraFeedback(0.045, 0.7);
  spawnCombatText(gate.position, 'GATE OPEN', '#c9b2f0', 2.1);
  setToast(`${destination?.label ?? 'The next chamber'} emerges from the dark.`);
}

export function chestBlockReason(chest) {
  return evaluateChestBlock({ chest, enemies, roomBranch: ROOM_BRANCH });
}
