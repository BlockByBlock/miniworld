// Where a body may stand, and the way around the furniture for whoever walks on their own.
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

// Standing right at the edge is fine, or rounding could trap someone there.
const EDGE = 1e-6;

function pointHitsCollider(x, z, colliders, padding) {
  const reach = padding - EDGE;
  return colliders.some((collider) => {
    return collider.root.visible
      && x > collider.minX - reach
      && x < collider.maxX + reach
      && z > collider.minZ - reach
      && z < collider.maxZ + reach;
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

// Next to a target that cannot be stood on, how many more cells to look at
// before settling for the closest one.
const FRUITLESS_CELLS = 1200;
const NEXT_TO_TARGET = 3;
// Behind a closed gate there is nothing to find, however long someone looks. A
// walk of 45 meters around everything in the way takes fewer cells than this.
const WALKER_CELLS = 7000;

// The shortest walk over a grid. Returns the path to the target, or to the
// closest point on foot when the target sits inside furniture such as a chest.
// Cells that lead straight on are looked at first, so open floor costs little.
export function findWalkPath(walkable, from, to, { cellSize = 0.25, mostCells = Infinity } = {}) {
  const cellAt = (column, row) => ({ column, row, x: column * cellSize, z: row * cellSize });
  const key = ({ column, row }) => (column + 0x8000) * 0x10000 + row + 0x8000;
  const distance = ({ x, z }) => Math.hypot(x - to.x, z - to.z);
  const [goalColumn, goalRow] = [Math.round(to.x / cellSize), Math.round(to.z / cellSize)];
  const stepsLeft = ({ column, row }) => Math.abs(column - goalColumn) + Math.abs(row - goalRow);
  // Of the cells around the hero, the closest one that is free.
  const start = [Math.floor, Math.ceil].flatMap((roundX) => [Math.floor, Math.ceil]
    .map((roundZ) => cellAt(roundX(from.x / cellSize), roundZ(from.z / cellSize))))
    .filter(({ x, z }) => walkable(x, z))
    .sort((first, second) => Math.hypot(first.x - from.x, first.z - from.z) - Math.hypot(second.x - from.x, second.z - from.z))[0]
    ?? cellAt(Math.round(from.x / cellSize), Math.round(from.z / cellSize));
  // Someone close to furniture can stand in a cell that counts as blocked, and
  // so can the cells around it. They may still step out from there.
  const isWayOut = (point, next) => !walkable(point.x, point.z)
    && Math.hypot(next.x - from.x, next.z - from.z) <= cellSize * 2.5;
  const canArrive = walkable(to.x, to.z);
  const found = new Map([[key(start), { point: start, from: null, steps: 0, done: false }]]);
  // A step toward the target keeps the length of the way as short as it was
  // hoped to be, and any other adds two. So there are only ever two lists.
  let straight = [found.get(key(start))];
  let around = [];
  let closest = found.get(key(start));
  let fruitless = 0;
  while (straight.length > 0 || around.length > 0) {
    if (straight.length === 0) [straight, around] = [around.reverse(), straight];
    const here = straight.pop();
    if (here.done) continue;
    here.done = true;
    fruitless += 1;
    if (distance(here.point) < distance(closest.point)) {
      closest = here;
      fruitless = 0;
    }
    if (distance(here.point) <= cellSize || found.size > mostCells || (!canArrive && fruitless > FRUITLESS_CELLS && distance(closest.point) < NEXT_TO_TARGET)) break;
    const { column, row } = here.point;
    for (const next of [cellAt(column + 1, row), cellAt(column - 1, row), cellAt(column, row + 1), cellAt(column, row - 1)]) {
      const known = found.get(key(next));
      const steps = here.steps + 1;
      if (known ? known.steps <= steps : !walkable(next.x, next.z) && !isWayOut(here.point, next)) continue;
      const cell = { point: next, from: here, steps, done: false };
      found.set(key(next), cell);
      (stepsLeft(next) < stepsLeft(here.point) ? straight : around).push(cell);
    }
  }
  const path = [];
  for (let cell = closest; cell; cell = cell.from) path.unshift({ x: cell.point.x, z: cell.point.z });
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
        path = findWalkPath(walkable, from, to, { mostCells: WALKER_CELLS });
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

// The ground something takes up. A quarter turn swaps its width and depth.
export function footprint({ x, z, rotationY = 0, colliderWidth, colliderDepth }) {
  const isTurned = Math.abs(Math.sin(rotationY)) > 0.5;
  const [width, depth] = isTurned ? [colliderDepth, colliderWidth] : [colliderWidth, colliderDepth];
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
}
