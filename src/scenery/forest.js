import * as THREE from 'three';
import { STAMP } from './baked-shade.js';
import { cameraCeiling, distanceTo } from './crypt-scenery.js';
import { createMeadow, createRandom } from './meadow.js';
import { FACING, TILE } from '../effects/spell-fx.js';
import { footprint } from '../movement-contracts.js';
import { mergeInSteps } from './static-merge.js';

// The Gloamwood, between the crypt and Ravenrest. Its clearings and trails follow
// the same rules as rooms and corridors, but nobody built walls here: trees,
// rocks, and undergrowth stand where walls would, and brambles bar the trails.

const PALETTE = {
  grass: [[0.03, 0.085, 0.062], [0.085, 0.17, 0.09], [0.03, 0.16, 0.15]],
  leaves: [[0.2, 0.1, 0.04], [0.16, 0.2, 0.07]],
  earth: [[0.095, 0.072, 0.056], [0.2, 0.15, 0.105]],
  stone: [[0.14, 0.15, 0.18], [0.3, 0.32, 0.36]],
};
const BLOSSOMS = [0x8fe8ff, 0xb8a8ff, 0xe8f4ff, 0x7affd0];

// Trails people and beasts have worn between the clearings.
const TRAILS = [
  { width: 3.4, points: [[0, -103.4], [0, -112], [0, -124], [2, -131], [12, -134], [26, -134], [33, -136], [35, -146], [35, -156], [30, -164], [22, -171], [12, -172], [0, -172], [-11, -172], [-30, -170]] },
  { width: 2.2, points: [[2, -131], [-6, -136], [-12, -139]] },
  { width: 2, points: [[33, -136], [41, -131], [44, -128]] },
];

// Where the wood glows by itself: x, z, how wide.
const GLOWS = [
  [-6.6, -113.4, 5], [7.4, -111.6, 4], [-13.6, -139.6, 8], [14.4, -125.4, 5.4], [-15.2, -126, 5], [25.6, -144.4, 5],
  [22, -157, 5], [46.6, -176, 6], [47.4, -158, 5], [-9.4, -178, 4],
];
const CAMPFIRE = { x: 36, z: -134 };

// Autumn starts where the village does.
const autumnAt = (x, z) => THREE.MathUtils.smoothstep(12 - x + (z < -160 ? 6 : -30), 0, 26);

const MARGIN = 15;
// Everything is joined per square of this many meters. Trees in one square share a
// color, so each square costs three draws: trees, undergrowth, and mushrooms.
const SQUARE = 21;

// Thorns that draw back into the ground. All four gates share one shape, grown
// this wide and stretched a little to fit.
const BRAMBLE_WIDTH = 4;

function* growBrambles(height) {
  const random = createRandom(77);
  const spread = (reach) => (random() - 0.5) * 2 * reach;
  const positions = [];
  const normals = [];
  const colors = [];
  const color = new THREE.Color();
  const point = (at, normal, tone) => {
    positions.push(at.x, at.y, at.z);
    normals.push(normal.x, normal.y, normal.z);
    colors.push(tone.r, tone.g, tone.b);
  };
  const flat = (a, b, c, tone) => {
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (const at of [a, b, c]) point(at, normal, tone);
  };
  const shade = (hex) => color.setHex(hex).multiplyScalar(0.8 + random() * 0.45).clone();

  for (let vine = 0; vine < 22; vine += 1) {
    if (vine % 6 === 0) yield;
    // Each climbs from the ground and bends over its neighbors.
    const start = (-0.5 + (vine + random()) / 22) * BRAMBLE_WIDTH;
    const lean = spread(1) + (start < 0 ? 0.55 : -0.55);
    const top = height * (0.55 + random() * 0.45);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(start, -0.15, spread(0.3)),
      new THREE.Vector3(start + lean * 0.15, top * 0.55, spread(0.4)),
      new THREE.Vector3(start + lean * 0.65, top, spread(0.4)),
      new THREE.Vector3(start + lean * 1.25, top * 0.72, spread(0.5)),
      new THREE.Vector3(start + lean * 1.6, top * 0.3, spread(0.5)),
    ].map((at) => at.setX(THREE.MathUtils.clamp(at.x, -BRAMBLE_WIDTH / 2, BRAMBLE_WIDTH / 2))));
    const bark = shade(vine % 3 === 0 ? 0x7c5644 : 0x5c4844);
    const thick = 0.055 + random() * 0.055;
    const tube = new THREE.TubeGeometry(curve, 16, thick, 5, false);
    const at = new THREE.Vector3();
    const normal = new THREE.Vector3();
    for (let index = 0; index < tube.index.count; index += 1) {
      const corner = tube.index.getX(index);
      point(at.fromBufferAttribute(tube.attributes.position, corner), normal.fromBufferAttribute(tube.attributes.normal, corner), bark);
    }
    tube.dispose();

    // Thorns stand out from the vine, pale at the tip.
    const thornTone = shade(0xb09a80);
    for (let thorn = 0; thorn < 11; thorn += 1) {
      const along = 0.05 + (thorn + random()) / 12;
      const foot = curve.getPoint(along);
      const forward = curve.getTangent(along);
      const out = new THREE.Vector3(spread(1), spread(1), spread(1)).cross(forward).normalize();
      const side = out.clone().cross(forward).multiplyScalar(0.035);
      const tip = foot.clone().addScaledVector(out, thick + 0.12 + random() * 0.1).addScaledVector(forward, 0.05);
      const a = foot.clone().add(side);
      const b = foot.clone().sub(side);
      const c = foot.clone().addScaledVector(forward, 0.07);
      flat(a, b, tip, thornTone);
      flat(b, c, tip, thornTone);
      flat(c, a, tip, thornTone);
    }

    // Leaves in small bunches, folded along the middle, and a few dark roses.
    for (let bunch = 0; bunch < 5; bunch += 1) {
      const center = curve.getPoint(0.12 + random() * 0.85);
      const green = shade([0x4f9a58, 0x3a8a70, 0x78a850][bunch % 3]);
      for (let leaf = 0; leaf < 5; leaf += 1) {
        const out = new THREE.Vector3(spread(1), 0.2 + spread(0.7), spread(1)).normalize();
        const side = new THREE.Vector3(-out.z, 0, out.x).normalize().multiplyScalar(0.095);
        const foot = center.clone().addScaledVector(out, thick * 0.7);
        const tip = foot.clone().addScaledVector(out, 0.24 + random() * 0.12);
        const middle = foot.clone().lerp(tip, 0.45);
        const fold = new THREE.Vector3(0, 0.05, 0);
        // Seen from both sides.
        for (const half of [side, side.clone().negate()]) {
          const edge = middle.clone().add(half).add(fold);
          flat(foot, tip, edge, green);
          flat(tip, foot, edge, green);
        }
      }
    }
    if (vine % 2 === 0) {
      const heart = curve.getPoint(0.35 + random() * 0.4);
      heart.z += (random() < 0.5 ? -1 : 1) * (thick + 0.05);
      const petals = new THREE.IcosahedronGeometry(0.1 + random() * 0.04, 0);
      const red = shade(0xb02848);
      const corner = (index) => new THREE.Vector3().fromBufferAttribute(petals.attributes.position, index).add(heart);
      for (let index = 0; index < petals.attributes.position.count; index += 3) flat(corner(index), corner(index + 1), corner(index + 2), red);
      petals.dispose();
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

// A clump of leaves: a few lumpy balls, darker underneath.
function growBush(seed) {
  const random = createRandom(seed);
  const group = new THREE.Group();
  const tones = [0x2c5a38, 0x3b6f3c, 0x24504a];
  for (let ball = 0; ball < 3; ball += 1) {
    const size = 0.4 + random() * 0.26;
    const geometry = new THREE.IcosahedronGeometry(size, 1);
    const { position } = geometry.attributes;
    for (let index = 0; index < position.count; index += 1) {
      const [x, y, z] = [position.getX(index), position.getY(index), position.getZ(index)];
      const lump = 1 + Math.sin(x * 11 + seed) * 0.12 + Math.sin(y * 13 + z * 9) * 0.12;
      position.setXYZ(index, x * lump, y * lump * 0.86, z * lump);
    }
    geometry.computeVertexNormals();
    const leaves = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: tones[ball % tones.length] }));
    const angle = ball * 2.2 + random();
    leaves.position.set(ball === 0 ? 0 : Math.cos(angle) * 0.42, size * 0.62, ball === 0 ? 0 : Math.sin(angle) * 0.42);
    group.add(leaves);
  }
  return group;
}

// Every `yield` is a place to pause, because this grows while the village is open.
export function* createForest({
  scene, rooms, corridors, region, zoneRenderGroups, colliders, createStatic, shade, finish, noise,
}) {
  const zones = [...rooms, ...corridors];
  const random = createRandom(2203);
  const group = new THREE.Group();
  group.name = 'forest';
  scene.add(group);
  const nearest = (x, z) => zones.reduce((least, zone) => Math.min(least, distanceTo(zone, x, z)), Infinity);

  // --- ground and grass
  for (const { points, width } of TRAILS) {
    for (let leg = 1; leg < points.length; leg += 1) {
      const [[fromX, fromZ], [toX, toZ]] = [points[leg - 1], points[leg]];
      const steps = Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / 0.9);
      for (let step = 0; step < steps; step += 1) {
        const at = { x: fromX + ((toX - fromX) * step) / steps, z: fromZ + ((toZ - fromZ) * step) / steps };
        const wander = Math.sin(at.x * 0.4 + at.z * 0.5) * 0.4;
        shade.stamp({ x: at.x + wander, z: at.z - wander, width: width * 1.6, shape: STAMP.patch, vein: 0.52 });
      }
    }
  }
  // Paving around the old stones, and trodden earth around the fire.
  shade.stamp({ x: 34, z: -166, width: 15, shape: STAMP.patch, vein: 1 });
  shade.stamp({ ...CAMPFIRE, width: 11, shape: STAMP.patch, vein: 0.56 });
  shade.stamp({ ...CAMPFIRE, width: 17, shape: STAMP.glow, pool: 1 });

  const light = { sky: new THREE.Color(), sun: new THREE.Color(), lamp: new THREE.Color(0xff8a34).multiplyScalar(1.3) };
  const area = { minX: region.minX - MARGIN, maxX: region.maxX + MARGIN, minZ: region.minZ - MARGIN, maxZ: region.maxZ + MARGIN };
  const meadow = yield* createMeadow({
    shade, noise, area, light, palette: PALETTE,
    field: {
      west: region.minX - 6, east: region.maxX + 4, north: region.minZ - 4, south: region.maxZ + 4, square: 20, tufts: 1150, seed: 97, blossoms: BLOSSOMS,
      grow(x, z) {
        const distance = nearest(x, z);
        if (distance > 9) return 0;
        // Knee-high where people walk, and wild everywhere else.
        return distance === 0 ? 0.8 : 1.15 + Math.min(distance, 3) * 0.22;
      },
    },
  });
  meadow.ground.position.y = -0.02;
  group.add(meadow.ground, meadow.grass);
  yield;

  // --- trees, rocks, and undergrowth
  const props = new THREE.Group();
  const stands = { green: new THREE.Group(), teal: new THREE.Group(), autumn: new THREE.Group() };
  const lit = new THREE.Group();
  group.add(props, lit, ...Object.values(stands));
  const taken = [];
  const isFree = (x, z, gap) => taken.every((spot) => Math.hypot(spot.x - x, spot.z - z) > gap + spot.gap);
  const bushes = [3, 8, 15].map(growBush);
  const addBush = (x, z, size) => {
    const bush = bushes[Math.floor(random() * bushes.length)].clone();
    bush.position.set(x, -0.05, z);
    bush.rotation.y = random() * 6;
    bush.scale.setScalar(size);
    props.add(bush);
  };
  const addTree = (x, z, height) => {
    const kind = random();
    const isDead = kind > 0.93;
    const [column, row] = [Math.floor(x / SQUARE), Math.floor(z / SQUARE)];
    const middle = autumnAt((column + 0.5) * SQUARE, (row + 0.5) * SQUARE);
    const stand = middle > 0.45 ? 'autumn' : (column + row) % 2 === 0 ? 'green' : 'teal';
    createStatic(isDead ? 'deadTree' : kind < 0.5 ? 'pineOrange' : 'pineYellow', {
      x, z, height: isDead ? height * 0.8 : height, rotationY: random() * 6, parent: stands[stand],
    });
  };

  // Every clearing and trail gets an edge: whoever cannot walk on sees why.
  const openings = (x, z) => zones.filter((zone) => distanceTo(zone, x, z) === 0).length > 0;
  for (const zone of zones) {
    const { minX, maxX, minZ, maxZ } = zone;
    const sides = [
      [minX, minZ, maxX, minZ, 0, -1], [maxX, minZ, maxX, maxZ, 1, 0], [maxX, maxZ, minX, maxZ, 0, 1], [minX, maxZ, minX, minZ, -1, 0],
    ];
    for (const [fromX, fromZ, toX, toZ, outX, outZ] of sides) {
      const length = Math.hypot(toX - fromX, toZ - fromZ);
      for (let along = 0.3; along < length; along += 1.15 + random() * 0.6) {
        const out = 0.15 + random() * 0.85;
        const x = fromX + ((toX - fromX) * along) / length + outX * out;
        const z = fromZ + ((toZ - fromZ) * along) / length + outZ * out;
        if (openings(x, z)) continue;
        // Whatever stands between the camera and a clearing has to stay low.
        const low = outX + outZ > 0;
        const kind = random();
        if (kind < 0.3) {
          createStatic('rockB', {
            x, z, y: -0.12, height: low ? 0.4 + random() * 0.3 : 0.6 + random() * 1.1, rotationY: random() * 6, parent: props,
          });
        } else if (kind < 0.93) addBush(x, z, low ? 0.85 + random() * 0.3 : 1.1 + random() * 0.8);
        else createStatic('mushroom', { x, z, height: 0.35 + random() * 0.4, rotationY: random() * 6, parent: lit });
      }
      yield;
    }
  }
  for (let tries = 0; tries < 9000; tries += 1) {
    if (tries % 250 === 0) yield;
    const x = area.minX + 2 + random() * (area.maxX - area.minX - 4);
    const z = area.minZ + 2 + random() * (area.maxZ - area.minZ - 4);
    const distance = nearest(x, z);
    // Dense at the edge of a clearing, thinner in the dark behind it.
    if (distance < 1.5 || distance > MARGIN || random() < distance / 19) continue;
    const height = 5.4 + random() * 4.2;
    if (cameraCeiling(zones, x, z) < height * 0.92 || !isFree(x, z, 1.35)) continue;
    taken.push({ x, z, gap: 1.2 });
    addTree(x, z, height);
  }

  // --- the glow of the wood
  for (const [x, z, width] of GLOWS) {
    shade.stamp({ x, z, width: width * 1.7, shape: STAMP.glow, pool: 0.4 });
    for (let index = 0; index < width * 0.8; index += 1) {
      const angle = index * 2.4;
      const reach = width * 0.09 * Math.sqrt(index);
      createStatic('mushroom', {
        x: x + Math.cos(angle) * reach, z: z + Math.sin(angle) * reach, height: 0.95 - index * 0.07, rotationY: angle, parent: lit,
      });
    }
  }

  const tints = { green: 0x3f8a5a, teal: 0x2c7f86, autumn: 0xc8a088 };
  yield* mergeInSteps(props, finish.like, { cell: SQUARE });
  for (const [name, stand] of Object.entries(stands)) yield* mergeInSteps(stand, (material) => finish.tinted(material, tints[name]), { cell: SQUARE });
  yield* mergeInSteps(lit, (material) => finish.glowing(material, 0x3a8a9a), { cell: SQUARE });

  // --- trails and their gates
  const thorns = yield* growBrambles(2.5);
  yield;

  // Stands in for the walls beside a trail. The undergrowth above is what is seen.
  function addHedge({ x, z, rotationY = 0, colliderWidth, colliderDepth, parent }) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    parent.add(root);
    const { minX, maxX, minZ, maxZ } = footprint({ x, z, rotationY, colliderWidth, colliderDepth });
    colliders.push({ root, minX, maxX, minZ, maxZ });
    // Along its longer side.
    const [width, depth] = [maxX - minX, maxZ - minZ];
    const lengthwise = width > depth;
    const [length, across] = lengthwise ? [width, depth] : [depth, width];
    if (length < 0.4) return root;
    for (let along = -length / 2 + 0.35; along <= length / 2; along += 0.9) {
      const side = (random() - 0.5) * Math.max(0, across - 0.8);
      const [offsetX, offsetZ] = lengthwise ? [along, side] : [side, along];
      if (random() < 0.45) {
        createStatic('rockB', {
          x: x + offsetX, z: z + offsetZ, y: -0.1, height: 0.5 + random() * 0.45, rotationY: random() * 6, parent,
        });
      } else {
        const bush = bushes[Math.floor(random() * bushes.length)].clone();
        bush.position.set(x + offsetX, -0.05, z + offsetZ);
        bush.rotation.y = random() * 6;
        bush.scale.setScalar(0.85 + random() * 0.4);
        parent.add(bush);
      }
    }
    return root;
  }

  function createBrambleGate({ x, z, travelsAlongZ, span, parent }) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = travelsAlongZ ? 0 : Math.PI / 2;
    const brambles = new THREE.Mesh(thorns, finish.like({}));
    brambles.name = 'brambles';
    brambles.scale.x = span * 0.94 / BRAMBLE_WIDTH;
    brambles.userData.height = 2.7;
    brambles.userData.castsNoShade = true;
    const blocker = new THREE.Object3D();
    root.add(brambles, blocker);
    parent.add(root);
    const [width, depth] = travelsAlongZ ? [span, 0.65] : [0.65, span];
    const collider = { root: blocker, minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
    Object.assign(root.userData, { staticCollider: collider, gateBlocker: blocker, gateBrambles: brambles });
    colliders.push(collider);
    return root;
  }

  let emberTimer = 0;
  let leafTimer = 0;
  let glowTimer = 0;

  return {
    group,
    addHedge,
    createBrambleGate,
    // Joins what stands beside the trails, once every gate is in place.
    * finishTrails() {
      for (const { id } of corridors) yield* mergeInSteps(zoneRenderGroups.get(id), finish.like);
    },
    lighten() {
      meadow.grass.visible = false;
    },
    setVisible(visible) {
      group.visible = visible;
    },
    // `lights` are the scene's own, so the ground turns with the hour like
    // everything else.
    update(delta, elapsed, lights, { sprite }, hero, isCalm) {
      meadow.flatten(lights.hush);
      light.sky.copy(lights.fill.color).multiplyScalar(lights.fill.intensity * 0.86);
      light.sun.copy(lights.moon.color).multiplyScalar(lights.moon.intensity * 0.42);
      if (isCalm) return;
      meadow.sway(elapsed);
      emberTimer -= delta;
      if (emberTimer <= 0) {
        emberTimer = 0.09;
        const [x, z] = [CAMPFIRE.x + (Math.random() - 0.5) * 0.8, CAMPFIRE.z + (Math.random() - 0.5) * 0.8];
        if (Math.hypot(hero.x - CAMPFIRE.x, hero.z - CAMPFIRE.z) < 24) {
          sprite({ tile: TILE.flame, x, y: 0.5, z, vy: 1.7 + Math.random(), life: 0.7, size: 0.9, end: 0.25, turn: Math.random() * 6, color: 0xffb04a, fade: 0xd83a08 });
          sprite({ tile: TILE.glow, x, y: 0.9, z, vx: (Math.random() - 0.5) * 0.8, vy: 2 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.8, life: 1.9, size: 0.12, end: 0.04, color: 0xffc060 });
          if (Math.random() < 0.3) {
            sprite({ tile: TILE.smoke, x, y: 1.6, z, vx: 0.4, vy: 1.3, vz: 0.1, life: 3, size: 0.6, end: 2.2, turn: Math.random() * 6, spin: 0.3, color: 0x6a6a7a, fade: 0x4a4a5a, alpha: 0.22, additive: 0 });
          }
        }
      }
      leafTimer -= delta;
      if (leafTimer <= 0) {
        leafTimer = 0.24;
        const x = hero.x - 5 + (Math.random() - 0.5) * 26;
        const z = hero.z - 4 + (Math.random() - 0.5) * 24;
        sprite({
          tile: TILE.flame, x, y: 4 + Math.random() * 4, z, vx: 0.7 + Math.random() * 0.6, vy: -0.7 - Math.random() * 0.4, vz: 0.2 + Math.random() * 0.5,
          life: 6, size: 0.22, end: 0.18, turn: Math.random() * 6, spin: 1.5 + Math.random() * 3, additive: 0, alpha: 2,
          color: Math.random() < autumnAt(x, z) ? 0xd9782a : 0x4a8a5c,
        });
      }
      glowTimer -= delta;
      if (glowTimer > 0) return;
      glowTimer = 0.5;
      for (const [x, z, width] of GLOWS) {
        if (Math.hypot(hero.x - x, hero.z - z) > 22) continue;
        sprite({ tile: TILE.glow, facing: FACING.floor, x, y: 0.12, z, life: 1.6, size: width, end: width * 1.06, color: 0x3ad0d8, alpha: 0.11 });
        sprite({
          tile: TILE.glow, x: x + (Math.random() - 0.5) * width * 0.7, y: 0.4 + Math.random() * 0.8, z: z + (Math.random() - 0.5) * width * 0.7,
          vy: 0.24, life: 3.2, size: 0.14, end: 0.08, color: 0x9afff0,
        });
      }
    },
  };
}
