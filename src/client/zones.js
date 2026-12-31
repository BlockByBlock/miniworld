// Which room the hero is in, and which rooms can be seen from there.
import { isGuardian } from '../game/foes.js';
import { findZoneAt, visibleZoneIdsFor } from '../game/world-rules.js';
import { MAP, regionOf, ROOM_IDS, ZONE_NEIGHBORS } from './world.js';
import { behind, enemies, state, visibleZoneIds, zoneRenderGroups } from './session.js';
import { dungeonLights } from './stage.js';
import { sceneries } from './building.js';

export function countLivingEnemies() {
  return enemies.filter(isGuardian).length;
}

function chestById(id) {
  return state.chests.find((chest) => chest.id === id) ?? null;
}

// Also of a journey that is over.
export function isOpened(chestId) {
  return behind.openedChests.includes(chestId) || chestById(chestId)?.opened === true;
}

// Adapters from THREE positions to the shared world-rules geometry.
export const zoneAtPosition = (position) => findZoneAt(MAP.zones, position.x, position.z);

export function updateZoneVisibility(roomId, force = false) {
  if (!ROOM_IDS.has(roomId)) return;
  const nextVisible = new Set(visibleZoneIdsFor({
    currentRoomId: roomId,
    neighborIdsByZone: ZONE_NEIGHBORS,
    gates: state.gates,
    isRoom: (id) => ROOM_IDS.has(id),
  }));
  const changed = force
    || nextVisible.size !== visibleZoneIds.size
    || [...nextVisible].some((id) => !visibleZoneIds.has(id));
  if (!changed) return;
  visibleZoneIds.clear();
  nextVisible.forEach((id) => visibleZoneIds.add(id));
  zoneRenderGroups.forEach((group, id) => {
    group.visible = visibleZoneIds.has(id);
  });
  for (const [region, scenery] of Object.entries(sceneries)) scenery.setVisible(region === regionOf(roomId));
  // A room the hero left forgets what it was about to do.
  for (const enemy of enemies) {
    if (enemy.roomId !== state.currentRoomId) enemy.pendingEnemyAttack = null;
  }
  dungeonLights.apply();
  const profile = window.__cryptProfile;
  if (profile?.active) profile.zones.push({ t: performance.now(), visible: [...visibleZoneIds] });
}
