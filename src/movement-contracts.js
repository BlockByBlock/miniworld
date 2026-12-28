const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const DUNGEON_ACTOR_PADDING = 0.65;

export function createNavigationContext({
  getMode,
  townBounds,
  worldBounds,
  mapZones,
  corridorZoneIds,
  staticColliders,
  townStaticColliders,
}) {
  return {
    getMode,
    townBounds,
    worldBounds,
    mapZones,
    corridorZoneIds,
    staticColliders,
    townStaticColliders,
    // Maps the game mode onto walk bounds from the live mode getter, so
    // bounds can never go stale the way a copied `mode` field would.
    modeBounds() {
      return getMode() === 'town' ? townBounds : worldBounds;
    },
  };
}

export function cameraRelativeDirection(forward, right, forwardInput, strafeInput) {
  const x = forward.x * forwardInput + right.x * strafeInput;
  const z = forward.z * forwardInput + right.z * strafeInput;
  const length = Math.hypot(x, z);
  if (length < 0.001) return { x: 0, z: 0 };
  return { x: x / length, z: z / length };
}

function pointInBounds(x, z, bounds, padding) {
  return x >= bounds.minX + padding
    && x <= bounds.maxX - padding
    && z >= bounds.minZ + padding
    && z <= bounds.maxZ - padding;
}

function pointHitsCollider(x, z, colliders, padding) {
  return colliders.some((collider) => {
    return collider.root.visible
      && x >= collider.minX - padding
      && x <= collider.maxX + padding
      && z >= collider.minZ - padding
      && z <= collider.maxZ + padding;
  });
}

export function isWalkablePoint({ x, z, padding = 0.55, navigation }) {
  if (navigation.getMode() === 'town') {
    if (!pointInBounds(x, z, navigation.townBounds, padding)) return false;
    return !pointHitsCollider(x, z, navigation.townStaticColliders, padding);
  }
  const insideMap = navigation.mapZones.some((zone) => {
    // Corridors overlap the room interiors by the actor clearance so their
    // usable areas meet at each doorway instead of leaving a collision seam.
    const clearance = navigation.corridorZoneIds.has(zone) ? -padding : padding;
    return x >= zone.minX + clearance
      && x <= zone.maxX - clearance
      && z >= zone.minZ + clearance
      && z <= zone.maxZ - clearance;
  });
  if (!insideMap) return false;
  return !pointHitsCollider(x, z, navigation.staticColliders, padding);
}

// Breadth-first walk over a grid. Returns the path to the target, or to the
// closest point on foot when the target sits inside furniture such as a chest.
export function findWalkPath(walkable, from, to, cellSize = 0.25) {
  const cell = ({ x, z }) => ({ x: Math.round(x / cellSize) * cellSize, z: Math.round(z / cellSize) * cellSize });
  const key = ({ x, z }) => `${x},${z}`;
  const distance = ({ x, z }) => Math.hypot(x - to.x, z - to.z);
  const start = cell(from);
  // Someone close to furniture can stand in a cell that counts as blocked, and
  // so can the cells around it. They may still step out from there.
  const isWayOut = (point, next) => !walkable(point.x, point.z)
    && Math.hypot(next.x - from.x, next.z - from.z) <= cellSize * 2.5;
  const cameFrom = new Map([[key(start), null]]);
  const queue = [start];
  let closest = start;
  for (const point of queue) {
    if (distance(point) < distance(closest)) closest = point;
    if (distance(point) <= cellSize) break;
    for (const [dx, dz] of [[cellSize, 0], [-cellSize, 0], [0, cellSize], [0, -cellSize]]) {
      const next = { x: point.x + dx, z: point.z + dz };
      if (cameFrom.has(key(next)) || (!walkable(next.x, next.z) && !isWayOut(point, next))) continue;
      cameFrom.set(key(next), point);
      queue.push(next);
    }
  }
  const path = [];
  for (let point = closest; point; point = cameFrom.get(key(point))) path.unshift(point);
  return path;
}

function isClearWalk(walkable, from, to) {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.2);
  for (let step = 1; step <= steps; step += 1) {
    const along = step / steps;
    if (!walkable(from.x + (to.x - from.x) * along, from.z + (to.z - from.z) * along)) return false;
  }
  return true;
}

// Tells someone who walks on their own where to head next: straight on while
// nothing is in the way, and otherwise around the furniture.
export function createWalker(walkable) {
  let goal = null;
  let path = [];
  return {
    reset() {
      goal = null;
      path = [];
    },
    next(from, to) {
      if (isClearWalk(walkable, from, to)) {
        goal = null;
        return to;
      }
      // Someone who moved a little is still found by the same way.
      if (!goal || Math.hypot(goal.x - to.x, goal.z - to.z) > 0.8) {
        goal = { x: to.x, z: to.z };
        path = findWalkPath(walkable, from, to);
      }
      while (path.length > 1 && (isClearWalk(walkable, from, path[1])
        || Math.hypot(path[0].x - from.x, path[0].z - from.z) < 0.05)) path.shift();
      return path[0];
    },
  };
}

export function stepActorWithinMap(point, offsetX, offsetZ, bounds, isWalkable, padding = 0.55) {
  const nextX = clamp(point.x + offsetX, bounds.minX + padding, bounds.maxX - padding);
  const nextZ = clamp(point.z + offsetZ, bounds.minZ + padding, bounds.maxZ - padding);
  if (isWalkable(nextX, point.z, padding)) point.x = nextX;
  if (isWalkable(point.x, nextZ, padding)) point.z = nextZ;
  return point;
}
