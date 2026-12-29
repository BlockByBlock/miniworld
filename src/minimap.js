// Canvas minimap for the village, the crypt, the forest, the shore, and the overrun
// village; returns the per-frame updater.

import { isInVillage, storyRole } from './game/world-rules.js';

const ROOM_FILLS = {
  hub: 'rgba(62, 61, 81, 0.92)',
  west: 'rgba(110, 62, 46, 0.92)',
  east: 'rgba(40, 80, 98, 0.92)',
  north: 'rgba(72, 54, 100, 0.92)',
  forest: 'rgba(44, 84, 66, 0.92)',
  shore: 'rgba(126, 108, 76, 0.92)',
  ravenrest: 'rgba(112, 72, 58, 0.92)',
};

export function createMinimap({
  canvas,
  regionOf,
  townWorld,
  map,
  roomBranch,
  state,
  townNpcs,
  enemies = [],
  companions = [],
  lootDrops = [],
  visibleZoneIds = null,
  isDisguised = () => false,
  getTownDummy = () => null,
  getPlayer,
}) {
  const context = canvas.getContext('2d');

  // The regions are drawn one at a time, each as large as it fits.
  const spanOf = (zones) => ({
    minX: Math.min(...zones.map(({ minX }) => minX)), maxX: Math.max(...zones.map(({ maxX }) => maxX)),
    minZ: Math.min(...zones.map(({ minZ }) => minZ)), maxZ: Math.max(...zones.map(({ maxZ }) => maxZ)),
  });
  const partOf = (region) => {
    const pick = (zones) => zones.filter(({ id }) => regionOf(id) === region);
    const zones = { rooms: pick(map.rooms), corridors: pick(map.corridors) };
    const span = spanOf(zones.rooms);
    const pad = 10;
    const scale = Math.min((canvas.width - pad * 2) / (span.maxX - span.minX), (canvas.height - pad * 2) / (span.maxZ - span.minZ));
    return {
      ...zones,
      scale,
      left: canvas.width / 2 - ((span.minX + span.maxX) / 2) * scale,
      top: canvas.height / 2 - ((span.minZ + span.maxZ) / 2) * scale,
    };
  };
  const parts = Object.fromEntries(['crypt', 'forest', 'shore', 'ravenrest'].map((region) => [region, partOf(region)]));
  let shown = parts.crypt;

  const minimapPoint = (x, z) => ({ x: shown.left + x * shown.scale, y: shown.top + z * shown.scale });

  // Rooms where a champion waits. Their gates are marked, so the map may tell too.
  const championRooms = new Set(map.corridors.filter(({ sign }) => sign).map(({ connects }) => connects[1]));

  function townMinimapPoint(x, z) {
    const pad = 10;
    return {
      x: pad + ((x - townWorld.minX) / (townWorld.maxX - townWorld.minX)) * (canvas.width - pad * 2),
      y: pad + ((z - townWorld.minZ) / (townWorld.maxZ - townWorld.minZ)) * (canvas.height - pad * 2),
    };
  }

  function drawMinimapZone(zone, fill, stroke, lineWidth = 1) {
    const first = minimapPoint(zone.minX, zone.minZ);
    const second = minimapPoint(zone.maxX, zone.maxZ);
    context.fillStyle = fill;
    context.strokeStyle = stroke;
    context.lineWidth = lineWidth;
    context.fillRect(first.x, first.y, second.x - first.x, second.y - first.y);
    context.strokeRect(first.x, first.y, second.x - first.x, second.y - first.y);
  }

  function drawDiamond(x, y, radius, fill, stroke = null) {
    context.beginPath();
    context.moveTo(x, y - radius);
    context.lineTo(x + radius, y);
    context.lineTo(x, y + radius);
    context.lineTo(x - radius, y);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = 1;
      context.stroke();
    }
  }

  return function updateMinimap(delta, force = false) {
    const player = getPlayer();
    state.minimapTimer -= delta;
    if (!force && state.minimapTimer > 0) return;
    state.minimapTimer = 0.1;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#070912';
    context.fillRect(0, 0, canvas.width, canvas.height);

    if (state.mode === 'town') {
      const first = townMinimapPoint(townWorld.minX, townWorld.minZ);
      const second = townMinimapPoint(townWorld.maxX, townWorld.maxZ);
      context.fillStyle = 'rgba(122, 118, 62, 0.95)';
      context.fillRect(first.x, first.y, second.x - first.x, second.y - first.y);
      context.fillStyle = 'rgba(196, 160, 112, 0.9)';
      const roadStart = townMinimapPoint(-2.1, townWorld.minZ);
      const roadEnd = townMinimapPoint(2.1, townWorld.maxZ);
      context.fillRect(roadStart.x, roadStart.y, roadEnd.x - roadStart.x, roadEnd.y - roadStart.y);
      const crossStart = townMinimapPoint(townWorld.minX, 2.25);
      const crossEnd = townMinimapPoint(townWorld.maxX, 5.35);
      context.fillRect(crossStart.x, crossStart.y, crossEnd.x - crossStart.x, crossEnd.y - crossStart.y);
      const dummy = getTownDummy();
      if (dummy) {
        const targetPt = townMinimapPoint(dummy.root.position.x, dummy.root.position.z);
        context.strokeStyle = '#f28b79';
        context.lineWidth = 1.4;
        context.beginPath();
        context.arc(targetPt.x, targetPt.y, 4, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = '#fff3d6';
        context.beginPath();
        context.arc(targetPt.x, targetPt.y, 1.5, 0, Math.PI * 2);
        context.fill();
      }
      const wanted = storyRole(state);
      for (const npc of townNpcs) {
        if (!isInVillage(npc, state)) continue;
        const point = townMinimapPoint(npc.root.position.x, npc.root.position.z);
        context.fillStyle = npc.role === wanted ? '#e7c16f' : '#b8a0e8';
        context.beginPath();
        context.arc(point.x, point.y, npc.role === wanted ? 3.4 : 2.6, 0, Math.PI * 2);
        context.fill();
      }
      const playerPoint = townMinimapPoint(player.root.position.x, player.root.position.z);
      context.fillStyle = '#fff5df';
      context.beginPath();
      context.arc(playerPoint.x, playerPoint.y, 3.6, 0, Math.PI * 2);
      context.fill();
      return;
    }

    const here = regionOf(state.currentRoomId);
    shown = parts[here];
    for (const corridor of shown.corridors) {
      const isOpen = state.gates.some((gate) => gate.open && gate.corridorId === corridor.id);
      drawMinimapZone(
        corridor,
        isOpen ? 'rgba(218, 178, 108, 0.52)' : 'rgba(48, 47, 65, 0.8)',
        isOpen ? 'rgba(246, 217, 148, 0.95)' : 'rgba(111, 103, 132, 0.36)',
        isOpen ? 1.5 : 1,
      );
    }
    for (const room of shown.rooms) {
      const discovered = state.discoveredRooms.has(room.id);
      const branch = roomBranch[room.id];
      const fill = discovered ? ROOM_FILLS[branch] ?? ROOM_FILLS.hub : 'rgba(20, 22, 33, 0.9)';
      const current = room.id === state.currentRoomId;
      drawMinimapZone(
        room,
        fill,
        current ? 'rgba(242, 218, 169, 0.95)' : discovered ? 'rgba(164, 150, 179, 0.65)' : 'rgba(71, 72, 87, 0.5)',
        current ? 2 : 1,
      );
    }

    for (const room of shown.rooms) {
      if (!championRooms.has(room.id) || !enemies.some((enemy) => enemy.champion && !enemy.dead && enemy.roomId === room.id)) continue;
      const point = minimapPoint((room.minX + room.maxX) / 2, (room.minZ + room.maxZ) / 2);
      drawDiamond(point.x, point.y, 4.4, 'rgba(226, 170, 62, 0.35)', '#e2aa3e');
    }

    const inView = (zoneId) => regionOf(zoneId) === here;
    for (const chest of state.chests) {
      if (chest.opened || !inView(chest.roomId) || !state.discoveredRooms.has(chest.roomId)) continue;
      const point = minimapPoint(chest.position.x, chest.position.z);
      context.fillStyle = chest.kind === 'seal' || chest.kind === 'archive' ? '#e7c16f' : '#9b8766';
      context.fillRect(point.x - 2.5, point.y - 2.5, 5, 5);
    }

    for (const drop of lootDrops) {
      if (drop.collected || !inView(drop.zoneId) || !state.discoveredRooms.has(drop.zoneId)) continue;
      const point = minimapPoint(drop.position.x, drop.position.z);
      drawDiamond(point.x, point.y, 2.8, '#7ad8c9', '#d8fff8');
    }

    for (const enemy of enemies) {
      if (enemy.dead || enemy.dormant || !inView(enemy.roomId)) continue;
      if (visibleZoneIds && !visibleZoneIds.has(enemy.roomId)) continue;
      // It would be a poor disguise.
      if (isDisguised(enemy)) continue;
      const point = minimapPoint(enemy.root.position.x, enemy.root.position.z);
      if (enemy.boss || enemy.champion) {
        drawDiamond(point.x, point.y, 4.2, '#e35c7c', '#ffd7e2');
      } else {
        context.fillStyle = '#e5665c';
        context.beginPath();
        context.arc(point.x, point.y, 2.3, 0, Math.PI * 2);
        context.fill();
      }
    }

    for (const companion of companions) {
      if (companion.down) continue;
      const { x, z } = companion.actor.root.position;
      const point = minimapPoint(x, z);
      context.fillStyle = '#8ed9a8';
      context.beginPath();
      context.arc(point.x, point.y, 2.3, 0, Math.PI * 2);
      context.fill();
    }

    const playerPoint = minimapPoint(player.root.position.x, player.root.position.z);
    context.fillStyle = '#c9b2f0';
    context.strokeStyle = '#fff5df';
    context.lineWidth = 1.4;
    context.beginPath();
    context.arc(playerPoint.x, playerPoint.y, 4, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.beginPath();
    context.moveTo(playerPoint.x, playerPoint.y);
    context.lineTo(
      playerPoint.x + Math.sin(player.root.rotation.y) * 8,
      playerPoint.y + Math.cos(player.root.rotation.y) * 8,
    );
    context.stroke();
  };
}
