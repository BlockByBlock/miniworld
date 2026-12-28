// Straight lines on the floor. Directions are turns around the y axis, where 0
// points along +z, the way every actor's rotation works.

export function pointAlong({ x, z }, turn, distance) {
  return { x: x + Math.sin(turn) * distance, z: z + Math.cos(turn) * distance };
}

export function lineToward({ x, z }, turn, length) {
  const end = pointAlong({ x, z }, turn, length);
  return { x0: x, z0: z, x1: end.x, z1: end.z };
}

export function distanceToLine({ x, z }, { x0, z0, x1, z1 }) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const length = dx * dx + dz * dz;
  const along = length > 0 ? Math.min(1, Math.max(0, ((x - x0) * dx + (z - z0) * dz) / length)) : 0;
  return Math.hypot(x - x0 - dx * along, z - z0 - dz * along);
}
