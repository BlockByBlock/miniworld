import { Vector3 } from 'three';
import {
  gateOpeningWidth, gateTravelsAlongZ, gateWallPosition,
} from '../game/world-rules.js';

// What stands between two rooms: a gate, the wall around it, and the walls of the
// passage behind it. The gate hangs in the wall of the room the hero is in, so the
// frame in the other room stays hidden until the hero goes through.

const WALL_THICKNESS = 0.5;
const GATE_HEIGHT = 3.2;

export function createGates({
  roomsOf, zoneRenderGroups, shiftStaticObject, addBrickWall, createGateStatic, sceneryOf, attachBarrier,
}) {
  // The wall on both sides of an opening around `middle`, at `position` along the way
  // and `depth` thick. A turned wall shows its face to whoever walks through.
  function buildWalls({ corridor, travelsAlongZ, openingWidth }, { middle, position, depth, isTurned = false }) {
    const addWall = sceneryOf(corridor.id)?.addHedge ?? addBrickWall;
    const [min, max] = travelsAlongZ ? [corridor.minX, corridor.maxX] : [corridor.minZ, corridor.maxZ];
    return [[min, middle - openingWidth / 2], [middle + openingWidth / 2, max]].map(([start, end]) => {
      const across = (start + end) / 2;
      const [width, length] = travelsAlongZ || isTurned ? [end - start, depth] : [depth, end - start];
      return addWall({
        x: travelsAlongZ ? across : position,
        z: travelsAlongZ ? position : across,
        width,
        depth: length,
        rotationY: isTurned && !travelsAlongZ ? Math.PI / 2 : 0,
        colliderWidth: width,
        colliderDepth: length,
        parent: zoneRenderGroups.get(corridor.id),
      });
    });
  }

  function moveTo(gate, roomId) {
    gate.wallRoomId = roomId;
    const { x, z } = gate.wallPositions.get(roomId);
    const [offsetX, offsetZ] = [x - gate.position.x, z - gate.position.z];
    if (Math.abs(offsetX) + Math.abs(offsetZ) < 0.001) return;
    shiftStaticObject(gate.root, offsetX, offsetZ);
    gate.position.set(x, 0, z);
  }

  function showFrame(gate, roomId, isShown) {
    for (const root of gate.wallFrames.get(roomId) ?? []) root.visible = isShown;
  }

  function mountOn(gate, roomId, hiddenRoomId) {
    moveTo(gate, roomId);
    showFrame(gate, roomId, true);
    showFrame(gate, hiddenRoomId, false);
  }

  function build(corridor) {
    const rooms = roomsOf(corridor);
    if (rooms.length !== 2) throw new Error(`Corridor ${corridor.id} must connect exactly two rooms.`);
    const [firstRoom, secondRoom] = rooms;
    const travelsAlongZ = gateTravelsAlongZ(firstRoom, secondRoom);
    const openingWidth = gateOpeningWidth(corridor, travelsAlongZ);
    const passage = { corridor, travelsAlongZ, openingWidth };
    const wallPositions = new Map([
      [firstRoom.id, gateWallPosition(corridor, firstRoom, secondRoom, travelsAlongZ)],
      [secondRoom.id, gateWallPosition(corridor, secondRoom, firstRoom, travelsAlongZ)],
    ]);
    // Bridge the two room wall planes along the corridor so the side walls do
    // not leave a visible strip of corridor tiles between the sections.
    const [near, far] = [...wallPositions.values()].map((spot) => (travelsAlongZ ? spot.z : spot.x));
    buildWalls(passage, {
      middle: travelsAlongZ ? (corridor.minX + corridor.maxX) / 2 : (corridor.minZ + corridor.maxZ) / 2,
      position: (Math.min(near, far) + Math.max(near, far)) / 2,
      depth: Math.max(near, far) - Math.min(near, far) + WALL_THICKNESS,
    });
    const wallFrames = new Map([...wallPositions].map(([roomId, { x, z }]) => [roomId, buildWalls(passage, {
      middle: travelsAlongZ ? x : z, position: travelsAlongZ ? z : x, depth: WALL_THICKNESS, isTurned: true,
    })]));

    // MAP room order follows progression, so mount the gate on the wall of the
    // first connected room until the player opens it.
    const { x, z } = wallPositions.get(firstRoom.id);
    const root = (sceneryOf(corridor.id)?.createBrambleGate ?? createGateStatic)({
      x, z, travelsAlongZ, span: openingWidth, height: GATE_HEIGHT, parent: zoneRenderGroups.get(corridor.id),
    });
    const gate = {
      id: `${corridor.id}-gate`,
      corridorId: corridor.id,
      corridor,
      roomIds: [firstRoom.id, secondRoom.id],
      travelsAlongZ,
      position: new Vector3(x, 0, z),
      wallRoomId: firstRoom.id,
      wallPositions,
      root,
      blocker: root.userData.gateBlocker ?? null,
      doors: root.userData.gateDoors ?? null,
      brambles: root.userData.gateBrambles ?? null,
      barrier: attachBarrier(root, { span: openingWidth, height: GATE_HEIGHT }),
      wallFrames,
      open: false,
      openProgress: 0,
      swingSign: 1,
      fromRoomId: null,
      toRoomId: null,
    };
    showFrame(gate, secondRoom.id, false);
    return gate;
  }

  return {
    build,
    moveTo,
    showFrame,
    mountOn,
    // Every closed gate of a room hangs in the wall of that room.
    mountAll(gates, roomId) {
      for (const gate of gates) {
        if (gate.open || !gate.roomIds.includes(roomId) || gate.wallRoomId === roomId) continue;
        mountOn(gate, roomId, gate.roomIds.find((id) => id !== roomId));
      }
    },
  };
}
