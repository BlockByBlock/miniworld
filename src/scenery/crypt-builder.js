// Builds the rooms of the crypt out of the level data: floors, walls, and everything that
// stands in them, with what nobody can walk through.
import * as THREE from 'three';
import { withoutUndersides } from './static-merge.js';
import { VisibilityGroup } from './visibility-group.js';
import { brickWallCornerRotation, brickWallDimensions } from './crypt-wall-geometry.js';
import { ROOM_DECORATIONS } from '../game/room-decorations.js';
import { footprint } from '../movement-contracts.js';
import { assets, fitStaticVisual } from '../models.js';

// Props with a flame of their own.
const GLOWING_PROPS = new Set(['candleTriple', 'skullCandle', 'postLantern', 'campfire']);

// Hide over the tent's poles: two slopes that hang down to the ground, and a back.
function createTentCloth() {
  const [half, ridge, foot, sag] = [1.62, 2.72, 1.5, 0.14];
  const corners = [];
  const slope = (side) => {
    const rows = [[0, ridge], [side * foot * 0.5 - side * sag, ridge * 0.5], [side * foot, 0.06]];
    for (let row = 1; row < rows.length; row += 1) {
      const [[x0, y0], [x1, y1]] = [rows[row - 1], rows[row]];
      corners.push(x0, y0, -half, x1, y1, -half, x0, y0, half, x0, y0, half, x1, y1, -half, x1, y1, half);
    }
  };
  slope(-1);
  slope(1);
  corners.push(-foot, 0.06, -half, foot, 0.06, -half, 0, ridge, -half);
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
  cloth.computeVertexNormals();
  return cloth;
}

// World-building helpers for static models, walls, floors, and room dressing.
// Objects land in the zone group currently being built, so each room or
// corridor can be shown or hidden as a unit.
export function createWorldBuilder({
  scene,
  staticColliders,
  zoneRenderGroups,
  recordZoneLight,
  recordFlameSite = null,
  getWaterMaterial = null,
  finishFloor = (material) => material,
}) {
  const tempBox = new THREE.Box3();
  const tempSize = new THREE.Vector3();
  const tempCenter = new THREE.Vector3();
  let activeWorldGroup = null;
  let floorTileGeometry = null;

  function addWorldObject(object, parent = null) {
    (parent ?? activeWorldGroup ?? scene).add(object);
    return object;
  }

  function buildZoneRenderGroup(zone, build) {
    const group = new VisibilityGroup();
    group.name = `zone:${zone.id}`;
    zoneRenderGroups.set(zone.id, group);
    scene.add(group);
    const previousGroup = activeWorldGroup;
    activeWorldGroup = group;
    try {
      build();
    } finally {
      activeWorldGroup = previousGroup;
    }
  }

  function createStatic(assetKey, {
    x = 0,
    y = 0,
    z = 0,
    rotationY = 0,
    width,
    depth,
    height,
    stretch = false,
    colliderWidth = 0,
    colliderDepth = 0,
    parent = null,
    colliders = staticColliders,
  } = {}) {
    const source = assets.get(assetKey);
    const root = new THREE.Group();
    const visual = source.scene.clone(true);
    fitStaticVisual(visual, { width, depth, height, stretch });
    root.add(visual);
    root.position.set(x, y, z);
    root.rotation.y = rotationY;
    addWorldObject(root, parent);
    if (colliderWidth > 0 && colliderDepth > 0) {
      const collider = { root, ...footprint({ x, z, rotationY, colliderWidth, colliderDepth }) };
      root.userData.staticCollider = collider;
      colliders.push(collider);
    }
    return root;
  }

  function createGateStatic({ x, z, travelsAlongZ, span, height, parent }) {
    const source = assets.get('archGate');
    const root = new THREE.Group();
    const visual = source.scene.clone(true);

    visual.updateMatrixWorld(true);
    tempBox.setFromObject(visual);
    tempBox.getSize(tempSize);
    const localSpanAxis = tempSize.x >= tempSize.z ? 'x' : 'z';
    const heightScale = height / tempSize.y;
    visual.scale.setScalar(heightScale);
    visual.updateMatrixWorld(true);

    tempBox.setFromObject(visual);
    tempBox.getSize(tempSize);
    visual.scale[localSpanAxis] *= span / tempSize[localSpanAxis];
    visual.updateMatrixWorld(true);

    tempBox.setFromObject(visual);
    const center = tempBox.getCenter(new THREE.Vector3());
    visual.position.x -= center.x;
    visual.position.y -= tempBox.min.y;
    visual.position.z -= center.z;
    visual.updateMatrixWorld(true);
    root.add(visual);
    root.position.set(x, 0, z);
    const localSpanAlongX = localSpanAxis === 'x';
    root.rotation.y = localSpanAlongX === travelsAlongZ ? 0 : Math.PI / 2;
    addWorldObject(root, parent);

    // Separate blocker node owns the walkability toggle so the archway and
    // swinging door leaves can stay rendered while the gate is open.
    const blocker = new THREE.Object3D();
    blocker.name = 'gate-collider-blocker';
    root.add(blocker);

    const colliderWidth = travelsAlongZ ? span : 0.65;
    const colliderDepth = travelsAlongZ ? 0.65 : span;
    const collider = {
      root: blocker,
      minX: x - colliderWidth / 2,
      maxX: x + colliderWidth / 2,
      minZ: z - colliderDepth / 2,
      maxZ: z + colliderDepth / 2,
    };
    function repivotGateDoor(leaf, outerSign) {
      if (!leaf?.parent) return null;
      const parentNode = leaf.parent;
      let halfWidth = 0.8;
      if (leaf.isMesh && leaf.geometry) {
        if (!leaf.geometry.boundingBox) leaf.geometry.computeBoundingBox();
        const box = leaf.geometry.boundingBox;
        if (box) {
          halfWidth = Math.max(Math.abs(box.min.x), Math.abs(box.max.x)) * Math.abs(leaf.scale.x);
        }
      }
      const hingeX = leaf.position.x + outerSign * halfWidth;
      const hinge = new THREE.Group();
      hinge.name = `${leaf.name}_hinge`;
      hinge.position.set(hingeX, leaf.position.y, leaf.position.z);
      parentNode.add(hinge);
      leaf.position.set(leaf.position.x - hingeX, 0, 0);
      hinge.add(leaf);
      return hinge;
    }

    root.userData.staticCollider = collider;
    root.userData.gateBlocker = blocker;
    root.userData.gateDoors = {
      left: repivotGateDoor(visual.getObjectByName('arch_gate_left'), 1),
      right: repivotGateDoor(visual.getObjectByName('arch_gate_right'), -1),
    };
    staticColliders.push(collider);
    return root;
  }

  function shiftStaticObject(root, offsetX, offsetZ) {
    root.position.x += offsetX;
    root.position.z += offsetZ;
    const collider = root.userData.staticCollider;
    if (!collider) return;
    collider.minX += offsetX;
    collider.maxX += offsetX;
    collider.minZ += offsetZ;
    collider.maxZ += offsetZ;
  }

  function createFloorTiles(placements) {
    const source = assets.get('floorTile');
    const template = source.scene.clone(true);
    fitStaticVisual(template, { width: 1.92, depth: 1.92 });
    template.updateMatrixWorld(true);

    const placement = new THREE.Matrix4();
    template.traverse((child) => {
      if (!child.isMesh) return;
      floorTileGeometry ??= withoutUndersides(child.geometry, child.matrixWorld);
      const tiles = new THREE.InstancedMesh(floorTileGeometry, finishFloor(child.material), placements.length);
      tiles.name = 'instanced-floor-tiles';
      tiles.userData.castsNoShade = true;
      // After everything that stands on them, so nobody pays for floor that is hidden.
      tiles.renderOrder = 1;
      placements.forEach(({ x, z }, index) => {
        // Turned and settled a little differently, so the pattern does not repeat.
        const turn = Math.abs(Math.round(x * 7.3 + z * 11.9)) % 4;
        const settled = (Math.abs(Math.sin(x * 12.99 + z * 78.23)) - 0.5) * 0.03;
        placement.makeRotationY((turn * Math.PI) / 2).setPosition(x, settled, z);
        tiles.setMatrixAt(index, placement);
      });
      tiles.instanceMatrix.needsUpdate = true;
      tiles.computeBoundingSphere();
      addWorldObject(tiles);
    });
  }

  function addBox({
    x,
    y,
    z,
    width,
    height,
    depth,
    material,
    colliderWidth = 0,
    colliderDepth = 0,
    parent = null,
  }) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    addWorldObject(mesh, parent);
    if (colliderWidth > 0 && colliderDepth > 0) {
      const collider = {
        root: mesh,
        minX: x - colliderWidth / 2,
        maxX: x + colliderWidth / 2,
        minZ: z - colliderDepth / 2,
        maxZ: z + colliderDepth / 2,
      };
      mesh.userData.staticCollider = collider;
      staticColliders.push(collider);
    }
    return mesh;
  }

  function addBrickWall({
    x,
    z,
    width,
    depth,
    rotationY = 0,
    colliderWidth = 0,
    colliderDepth = 0,
    parent = null,
  }) {
    return createStatic('wall', {
      x,
      z,
      rotationY,
      width,
      depth,
      height: 2.7,
      stretch: true,
      colliderWidth,
      colliderDepth,
      parent,
    });
  }

  function addWallSpan({ fixed, start, end, openings = [], horizontal, parent = null }) {
    const clippedOpenings = openings
      .map(([openStart, openEnd]) => [Math.max(start, openStart), Math.min(end, openEnd)])
      .filter(([openStart, openEnd]) => openEnd - openStart > 0.1)
      .sort((first, second) => first[0] - second[0]);
    let cursor = start;
    for (const [openStart, openEnd] of clippedOpenings) {
      if (openStart - cursor > 0.45) {
        const length = openStart - cursor;
        const wallDimensions = brickWallDimensions({ horizontal, length, thickness: 0.5 });
        addBrickWall({
          x: horizontal ? (cursor + openStart) / 2 : fixed,
          z: horizontal ? fixed : (cursor + openStart) / 2,
          ...wallDimensions,
          parent,
        });
      }
      cursor = Math.max(cursor, openEnd);
    }
    if (end - cursor > 0.45) {
      const length = end - cursor;
      const wallDimensions = brickWallDimensions({ horizontal, length, thickness: 0.5 });
      addBrickWall({
        x: horizontal ? (cursor + end) / 2 : fixed,
        z: horizontal ? fixed : (cursor + end) / 2,
        ...wallDimensions,
        parent,
      });
    }
  }

  function buildRoomWalls(room) {
    const openings = room.openings ?? {};
    addWallSpan({
      fixed: room.minZ,
      start: room.minX,
      end: room.maxX,
      openings: openings.north,
      horizontal: true,
    });
    addWallSpan({
      fixed: room.maxZ,
      start: room.minX,
      end: room.maxX,
      openings: openings.south,
      horizontal: true,
    });
    addWallSpan({
      fixed: room.minX,
      start: room.minZ,
      end: room.maxZ,
      openings: openings.west,
      horizontal: false,
    });
    addWallSpan({
      fixed: room.maxX,
      start: room.minZ,
      end: room.maxZ,
      openings: openings.east,
      horizontal: false,
    });

    const corners = [
      [room.minX, room.minZ, true, true],
      [room.maxX, room.minZ, false, true],
      [room.maxX, room.maxZ, false, false],
      [room.minX, room.maxZ, true, false],
    ];
    corners.forEach(([x, z, west, north]) => {
      addDecoration('wallCorner', x, z, {
        height: 2.7,
        rotationY: brickWallCornerRotation({ west, north }),
      });
    });
  }

  function tileZone(zone, placements) {
    for (let x = zone.minX + 1; x < zone.maxX; x += 2) {
      for (let z = zone.minZ + 1; z < zone.maxZ; z += 2) {
        placements.push({ x, z });
      }
    }
  }

  function roomCenter(room) {
    return {
      x: (room.minX + room.maxX) / 2,
      z: (room.minZ + room.maxZ) / 2,
    };
  }

  function addColumn(x, z, height = 2.7) {
    return createStatic('column', {
      x,
      z,
      width: 1.05,
      height,
      colliderWidth: 0.9,
      colliderDepth: 0.9,
    });
  }

  function addTomb(x, z, rotationY = 0, scale = 1) {
    return createStatic('crypt', {
      x,
      z,
      rotationY,
      width: 2.5 * scale,
      height: 1.55 * scale,
      colliderWidth: 2.35 * scale,
      colliderDepth: 1.25 * scale,
    });
  }

  function addDecoration(assetKey, x, z, {
    y = 0,
    rotationY = 0,
    width,
    depth,
    height,
    colliderWidth = 0,
    colliderDepth = 0,
  } = {}) {
    return createStatic(assetKey, {
      x,
      y,
      z,
      rotationY,
      width,
      depth,
      height,
      colliderWidth,
      colliderDepth,
    });
  }

  function addBrokenFloor(assetKey, x, z, rotationY = 0) {
    return addDecoration(assetKey, x, z, {
      y: 0.025,
      rotationY,
      width: 1.82,
      depth: 1.82,
    });
  }

  function addWallTorch(room, wall, along) {
    const inset = 0.58;
    const positions = {
      west: { x: room.minX + inset, z: along, rotationY: Math.PI / 2, inwardX: 1, inwardZ: 0 },
      east: { x: room.maxX - inset, z: along, rotationY: -Math.PI / 2, inwardX: -1, inwardZ: 0 },
      north: { x: along, z: room.minZ + inset, rotationY: 0, inwardX: 0, inwardZ: 1 },
      south: { x: along, z: room.maxZ - inset, rotationY: Math.PI, inwardX: 0, inwardZ: -1 },
    };
    const { inwardX, inwardZ, ...placement } = positions[wall];
    const root = createStatic('torch', { ...placement, height: 2.2 });
    if (recordFlameSite) {
      root.updateMatrixWorld(true);
      tempBox.setFromObject(root);
      tempBox.getCenter(tempCenter);
      tempBox.getSize(tempSize);
      recordFlameSite({
        zoneId: room.id,
        kind: 'torch',
        x: tempCenter.x,
        y: tempBox.min.y,
        z: tempCenter.z,
        sizeX: tempSize.x,
        sizeY: tempSize.y,
        sizeZ: tempSize.z,
        rotationY: placement.rotationY,
        inwardX,
        inwardZ,
      });
    }
  }

  function addRoomLight(room, color, intensity = 1.35) {
    const center = roomCenter(room);
    recordZoneLight(room.id, { x: center.x, z: center.z, color, intensity });
  }

  const waterMaterial = new THREE.MeshStandardMaterial({ color: 0x244e61, roughness: 0.42, metalness: 0.14 });
  const waterGeometryCache = new Map();
  const tentCloth = createTentCloth();
  const tentMaterial = new THREE.MeshStandardMaterial({ color: 0x8a4a38, side: THREE.DoubleSide });

  // Decoration ops are data (src/game/room-decorations.js); this is the
  // interpreter that maps each op onto the world-building helpers.
  const DECOR_OPS = {
    column: (_, { x, z, height = 2.7 }) => addColumn(x, z, height),
    tomb: (_, { x, z, rotationY = 0, scale = 1 }) => addTomb(x, z, rotationY, scale),
    torch: (room, { wall, along }) => addWallTorch(room, wall, along),
    decoration: (room, { asset, x, z, lean = 0, ...options }) => {
      const root = addDecoration(asset, x, z, options);
      if (lean) {
        root.rotation.order = 'YXZ';
        root.rotation.x = lean;
        root.updateMatrixWorld(true);
        tempBox.setFromObject(root).getSize(tempSize);
        root.position.y -= tempBox.min.y + tempSize.y * 0.12;
      }
      if (recordFlameSite && GLOWING_PROPS.has(asset)) {
        root.updateMatrixWorld(true);
        tempBox.setFromObject(root);
        tempBox.getCenter(tempCenter);
        tempBox.getSize(tempSize);
        recordFlameSite({
          zoneId: room.id,
          kind: asset,
          x: tempCenter.x,
          y: tempBox.min.y,
          z: tempCenter.z,
          sizeX: tempSize.x,
          sizeY: tempSize.y,
          sizeZ: tempSize.z,
          rotationY: options.rotationY ?? 0,
        });
      }
      return root;
    },
    // Rough blocks somebody stood on end long ago.
    standingStone: (_, { x, z, rotationY = 0 }) => createStatic('rockB', {
      x, z, y: -0.2, rotationY, width: 1.7, depth: 1.15, height: 3.5, stretch: true, colliderWidth: 1.5, colliderDepth: 1.2,
    }),
    tent: (_, { x, z, rotationY = 0 }) => {
      const root = createStatic('tent', { x, z, rotationY, width: 3.2, colliderWidth: 2.8, colliderDepth: 2.8 });
      root.add(new THREE.Mesh(tentCloth, tentMaterial));
      return root;
    },
    brokenFloor: (_, { asset, x, z, rotationY }) => addBrokenFloor(asset, x, z, rotationY),
    light: (room, { color, intensity }) => addRoomLight(room, color, intensity),
    box: (_, spec) => addBox(spec),
    water: (_, { x, y = 0.165, z, width = 5.5, depth = 4.2 }) => {
      const material = getWaterMaterial?.() ?? waterMaterial;
      const key = `${width}x${depth}`;
      let geometry = waterGeometryCache.get(key);
      if (!geometry) {
        geometry = new THREE.PlaneGeometry(width, depth, 8, 8);
        geometry.rotateX(-Math.PI / 2);
        waterGeometryCache.set(key, geometry);
      }
      const sheet = new THREE.Mesh(geometry, material);
      sheet.name = 'crypt-water-pool';
      sheet.position.set(x, y, z);
      sheet.renderOrder = 1;
      addWorldObject(sheet);
    },
  };

  // ['minX'|'maxX'|'minZ'|'maxZ', offset] resolves relative to the room bounds.
  function resolveCoordinate(value, room) {
    return Array.isArray(value) ? room[value[0]] + value[1] : value;
  }

  function decorateRoom(room) {
    for (const { op: name, x, z, spots = [[x, z]], rotations, ...spec } of ROOM_DECORATIONS[room.id] ?? []) {
      const operation = DECOR_OPS[name];
      if (!operation) throw new Error(`Unknown decoration op ${name} in ${room.id}`);
      spots.forEach(([spotX, spotZ], index) => {
        const placement = { ...spec, x: resolveCoordinate(spotX, room), z: resolveCoordinate(spotZ, room) };
        if (rotations) placement.rotationY = rotations[index];
        operation(room, placement);
      });
    }
    // Every trap shows where it is, so nobody is caught by bare floor.
    for (const { kind, x, z, radius } of room.traps ?? []) {
      // Both models reach far below the floor. Only the grate, or the tips of the
      // spikes, may show.
      const width = radius * 1.5;
      // On the shore a pool does, because nobody lays iron into sand.
      if (room.region === 'shore') continue;
      if (kind === 'spikes') addDecoration('spikes', x, z, { y: 0.3 - width * 0.525, width });
      else addDecoration('grate', x, z, { y: 0.215 - width * 0.2625, width });
    }
  }

  return {
    addBox,
    addBrickWall,
    buildRoomWalls,
    buildZoneRenderGroup,
    createFloorTiles,
    createGateStatic,
    createStatic,
    decorateRoom,
    roomCenter,
    shiftStaticObject,
    tileZone,
  };
}
