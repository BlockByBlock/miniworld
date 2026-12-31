// Straight lines on the floor. Directions are turns around the y axis, where 0
// points along +z, the way every actor's rotation works.

// A line or a shape on the floor catches whoever stands on its edge.
export const BODY_RADIUS = 0.45;

export const distanceBetween = (first, second) => Math.hypot(first.x - second.x, first.z - second.z);
export const turnToward = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

// Whether somebody who looks this way has a point ahead of them, in an arc so many degrees wide.
export function isAhead(from, point, turn, degrees) {
  const off = turnToward(from, point) - turn;
  return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= (degrees / 2) * (Math.PI / 180);
}

export function pointAlong({ x, z }, turn, distance) {
  return { x: x + Math.sin(turn) * distance, z: z + Math.cos(turn) * distance };
}

export function lineToward({ x, z }, turn, length) {
  const end = pointAlong({ x, z }, turn, length);
  return { x0: x, z0: z, x1: end.x, z1: end.z };
}

// The part of a line that starts inside a room, up to the wall it runs into.
export function lineWithin({ x0, z0, x1, z1 }, { minX, maxX, minZ, maxZ }) {
  const share = (from, to, min, max) => {
    if (to > max) return (max - from) / (to - from);
    return to < min ? (min - from) / (to - from) : 1;
  };
  const kept = Math.max(0, Math.min(share(x0, x1, minX, maxX), share(z0, z1, minZ, maxZ)));
  return { x0, z0, x1: x0 + (x1 - x0) * kept, z1: z0 + (z1 - z0) * kept };
}

export function distanceToLine({ x, z }, { x0, z0, x1, z1 }) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const length = dx * dx + dz * dz;
  const along = length > 0 ? Math.min(1, Math.max(0, ((x - x0) * dx + (z - z0) * dz) / length)) : 0;
  return Math.hypot(x - x0 - dx * along, z - z0 - dz * along);
}
