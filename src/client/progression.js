// What walking into a room sets off.
import { playSfx } from '../audio.js';
import { leftBehind } from '../game/companions.js';
import { resolveRoomEntry, ROOM_ENTRY_CLEARANCE } from '../game/world-rules.js';
import { areaName } from './page.js';
import { MAP, regionOf, ZONE_BY_ID } from './world.js';
import { state, visibleZoneIds } from './session.js';
import { setToast } from './messages.js';
import { growFoes } from './options.js';
import { player } from './hero.js';
import { foeShow, gateFrames, gateFx, syncRimMood } from './building.js';
import { updateZoneVisibility, zoneAtPosition } from './zones.js';
import { tollShoreBell } from './journeys.js';
import { rememberPlace, saveCheckpoint } from './checkpoint.js';
import { livingIn } from './places.js';
import { companionBodies, foes, positionOf } from './combat-effects.js';
import { addCameraFeedback } from './camera.js';
import { diagnostics } from './test-hooks.js';

export function updateProgression() {
  if (state.mode !== 'dungeon') return;
  const zone = zoneAtPosition(player.root.position);
  state.currentZoneId = zone?.id ?? null;
  // Keep the gate open until the entire actor has cleared its collider rather
  // than closing on the first frame their center crosses the room boundary.
  // The enter/close decision itself lives in world-rules.resolveRoomEntry so
  // the headless core follows the identical rule.
  const transition = resolveRoomEntry({
    x: player.root.position.x,
    z: player.root.position.z,
    rooms: MAP.rooms,
    currentRoomId: state.currentRoomId,
    gates: state.gates,
    clearance: ROOM_ENTRY_CLEARANCE,
  });
  if (!transition.entered) {
    if (visibleZoneIds.size === 0) updateZoneVisibility(state.currentRoomId, true);
    return;
  }
  const traversedGate = transition.traversedGate;
  if (traversedGate) {
    diagnostics?.onGateTraversal();
    gateFrames.moveTo(traversedGate, transition.roomId);
    traversedGate.open = false;
    traversedGate.root.visible = true;
    if (traversedGate.blocker) traversedGate.blocker.visible = true;
    gateFx?.setClosedImmediate(traversedGate);
    gateFrames.showFrame(traversedGate, state.currentRoomId, true);
    gateFrames.showFrame(traversedGate, transition.roomId, true);
    traversedGate.fromRoomId = null;
    traversedGate.toRoomId = null;
  }
  state.currentRoomId = transition.roomId;
  growFoes();
  gateFrames.mountAll(state.gates, transition.roomId);
  state.discoveredRooms.add(transition.roomId);
  areaName.textContent = transition.label;
  updateZoneVisibility(transition.roomId, true);
  foes.enterRoom();
  foeShow.clear();
  syncRimMood();
  if (state.started) {
    playSfx('room');
    addCameraFeedback(0.035, 1.1);
    if (traversedGate) {
      setToast({
        crypt: 'The gate closes and the previous chamber fades into the dark.',
        forest: 'The brambles close behind you.',
        shore: 'The driftwood falls shut behind you.',
        ravenrest: 'Something drags the barricade shut behind you.',
      }[regionOf(transition.roomId)]);
      if (livingIn(transition.roomId) > 0) tollShoreBell();
    }
  }
  // The gate has closed behind the hero, so bring any straggling beast through.
  leftBehind(state.companions, ZONE_BY_ID.get(transition.roomId), positionOf).forEach(companionBodies.placeBesideHero);
  rememberPlace(player.root.position.x, player.root.position.z);
  saveCheckpoint();
}
