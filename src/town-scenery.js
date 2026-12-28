import * as THREE from 'three';
import { assets, fitStaticVisual } from './models.js';
import { FACING, TILE } from './spell-fx.js';

// Everything around Ravenrest that is only for looking at: the painted ground,
// the forest past the fences, lantern light, smoke, and falling leaves. Props a
// player can walk into are placements in world.json.

export const DUSK = 0xd9a585;
const GROUND_SPAN = 76;
const GROUND_PIXELS = 1536;

function createRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// Paints grass, worn paths, fallen leaves, and the soft shade under each prop.
function paintGround(shades) {
  const canvas = document.createElement('canvas');
  canvas.width = GROUND_PIXELS;
  canvas.height = GROUND_PIXELS;
  const ctx = canvas.getContext('2d');
  const random = createRandom(7);
  const scale = GROUND_PIXELS / GROUND_SPAN;
  const at = (value) => (value + GROUND_SPAN / 2) * scale;
  const blot = (x, z, radius, color, alpha) => {
    const gradient = ctx.createRadialGradient(at(x), at(z), 0, at(x), at(z), radius * scale);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.5, color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(at(x), at(z), radius * scale, 0, Math.PI * 2);
    ctx.fill();
  };
  const anywhere = () => (random() - 0.5) * GROUND_SPAN;

  ctx.fillStyle = '#7d8448';
  ctx.fillRect(0, 0, GROUND_PIXELS, GROUND_PIXELS);
  for (let index = 0; index < 700; index += 1) {
    blot(anywhere(), anywhere(), 1 + random() * 3.4, ['#8f8a45', '#6b7a44', '#a18a47', '#5d6f45'][index % 4], 0.22);
  }

  // Paths are many overlapping blots, so their edges wander like worn earth.
  const path = (points, width) => {
    for (const [color, spread, alpha] of [['#6d5a3c', 1.25, 0.3], ['#b08d5f', 1, 0.5], ['#c7a574', 0.62, 0.4]]) {
      for (let leg = 1; leg < points.length; leg += 1) {
        const [fromX, fromZ] = points[leg - 1];
        const [toX, toZ] = points[leg];
        const steps = Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / 0.45);
        for (let step = 0; step <= steps; step += 1) {
          const along = step / steps;
          blot(
            fromX + (toX - fromX) * along + (random() - 0.5) * 0.7,
            fromZ + (toZ - fromZ) * along + (random() - 0.5) * 0.7,
            (width / 2) * spread * (0.85 + random() * 0.35), color, alpha,
          );
        }
      }
    }
  };
  path([[0, -7], [0, 3.4], [0, 14], [0, 24]], 4.4);
  path([[-19, 3.8], [0, 3.8], [16, 3.8]], 3.6);
  path([[-9.5, -4.4], [-6, 0], [-2, 3]], 2);
  path([[9.5, -4.4], [6, 0], [2, 3]], 2);
  path([[2, 9.6], [6.5, 10.4]], 2.2);
  path([[-16, 3.8], [-30, 0], [-42, 4]], 2.6);

  // Flat stones around the well and down the main path.
  for (let index = 0; index < 420; index += 1) {
    const plaza = index < 230;
    const angle = random() * Math.PI * 2;
    const reach = 1.4 + Math.sqrt(random()) * 3.4;
    const x = plaza ? Math.sin(angle) * reach : (random() - 0.5) * 3.2;
    const z = plaza ? 3.6 + Math.cos(angle) * reach : -6 + random() * 22;
    ctx.save();
    ctx.translate(at(x), at(z));
    ctx.rotate(random() * Math.PI);
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#5b4d3b';
    ctx.fillRect(-0.23 * scale, -0.17 * scale, 0.5 * scale, 0.38 * scale);
    ctx.fillStyle = ['#a59a8b', '#8e8579', '#b8ab97'][index % 3];
    ctx.fillRect(-0.2 * scale, -0.15 * scale, 0.42 * scale, 0.3 * scale);
    ctx.restore();
  }

  for (const { x, z, radius } of shades) blot(x, z, radius * 1.25, '#2b2130', 0.42);

  for (let index = 0; index < 5200; index += 1) {
    // Leaves gather under the trees and thin out towards the square.
    const x = anywhere();
    const z = anywhere();
    if (Math.hypot(x, z - 2) < 9 && random() < 0.72) continue;
    ctx.globalAlpha = 0.5 + random() * 0.4;
    ctx.fillStyle = ['#c8622a', '#d98e35', '#a8432a', '#e0b04a', '#8c5a2e'][index % 5];
    ctx.fillRect(at(x), at(z), 2 + random() * 2, 1.7 + random() * 1.6);
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Trees and rooftops beyond the fences. The camera looks from the south-east,
// so nothing tall stands on those two sides.
function plantForest(group, bounds) {
  const random = createRandom(41);
  const spots = [];
  for (let tries = 0; spots.length < 44 && tries < 4000; tries += 1) {
    const x = -40 + random() * 72;
    const z = -40 + random() * 66;
    const west = bounds.minX - x;
    const north = bounds.minZ - z;
    const outside = Math.max(west, north);
    if (outside < 1.4 || x > bounds.maxX + 14 || z > bounds.maxZ + 8) continue;
    // Dense by the fence, thinner in the mist.
    if (random() < outside / 26) continue;
    if (Math.abs(z - 2) < 3.4 && x < bounds.minX) continue;
    if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 2.5)) continue;
    spots.push({ x, z, height: 5 + random() * 3.6, turn: random() * Math.PI * 2, kind: random() });
  }
  const kinds = [['pineOrange', 0.46], ['pineYellow', 0.86], ['deadTree', 1.01]];
  let floor = 0;
  for (const [assetKey, ceiling] of kinds) {
    const planted = spots.filter(({ kind }) => kind >= floor && kind < ceiling);
    floor = ceiling;
    // West and north apart, because the camera rarely sees both.
    for (const north of [true, false]) {
      const chosen = planted.filter(({ x, z }) => (bounds.minZ - z > bounds.minX - x) === north);
      plant(assetKey, chosen);
    }
  }

  function plant(assetKey, chosen) {
    if (chosen.length === 0) return;
    const template = assets.get(assetKey).scene.clone(true);
    fitStaticVisual(template, { height: 1 });
    template.traverse((child) => {
      if (!child.isMesh) return;
      const trees = new THREE.InstancedMesh(child.geometry, child.material, chosen.length);
      const placement = new THREE.Matrix4();
      const turn = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      chosen.forEach(({ x, z, height, turn: angle }, index) => {
        placement.compose(new THREE.Vector3(x, 0, z), turn.setFromAxisAngle(up, angle), new THREE.Vector3(height, height, height));
        trees.setMatrixAt(index, placement.multiply(child.matrixWorld));
      });
      trees.name = `forest-${assetKey}`;
      trees.computeBoundingSphere();
      group.add(trees);
    });
  }
  return spots.map(({ x, z, height }) => ({ x, z, radius: height * 0.3 }));
}

// `lamps` are world positions of lantern flames.
export function createTownScenery({ group, bounds, shades, lamps, smokes }) {
  const forest = plantForest(group, bounds);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_SPAN, GROUND_SPAN),
    new THREE.MeshStandardMaterial({ map: paintGround([...shades, ...forest]), roughness: 1 }),
  );
  ground.name = 'town-ground';
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);

  let leafTimer = 0;
  let glowTimer = 0;
  let smokeTimer = 0;

  return {
    // Emits a few sprites at a time around the hero.
    update(delta, { sprite }, hero) {
      leafTimer -= delta;
      if (leafTimer <= 0) {
        leafTimer = 0.11;
        sprite({
          tile: TILE.flame, x: hero.x - 6 + (Math.random() - 0.5) * 30, y: 5 + Math.random() * 4, z: hero.z - 5 + (Math.random() - 0.5) * 26,
          vx: 1 + Math.random() * 0.9, vy: -0.85 - Math.random() * 0.4, vz: 0.3 + Math.random() * 0.6,
          life: 6, size: 0.24, end: 0.2, turn: Math.random() * 6, spin: 1.5 + Math.random() * 3, additive: 0, alpha: 2.4,
          color: [0xd9682a, 0xe8a53a, 0xb8442a, 0xf0c04e][Math.floor(Math.random() * 4)],
        });
      }
      glowTimer -= delta;
      if (glowTimer <= 0) {
        glowTimer = 0.4;
        for (const { x, y, z } of lamps) {
          sprite({ tile: TILE.glow, x, y, z, life: 1.3, size: 1.5, end: 1.7, color: 0xffb04a, alpha: 0.34 + Math.random() * 0.1 });
          sprite({ tile: TILE.glow, facing: FACING.floor, x, y: 0.2, z, life: 1.3, size: 5, end: 5.4, color: 0xff9a3c, alpha: 0.13 });
          if (Math.random() < 0.5) {
            sprite({
              tile: TILE.glow, x: x + (Math.random() - 0.5) * 3, y: 0.7 + Math.random() * 1.6, z: z + (Math.random() - 0.5) * 3,
              vx: (Math.random() - 0.5) * 0.5, vy: 0.14, vz: (Math.random() - 0.5) * 0.5, life: 2.6, size: 0.12, end: 0.09, color: 0xffe08a,
            });
          }
        }
      }
      smokeTimer -= delta;
      if (smokeTimer > 0) return;
      smokeTimer = 0.34;
      for (const { x, y, z } of smokes) {
        sprite({
          tile: TILE.smoke, x, y, z, vx: 0.4 + Math.random() * 0.2, vy: 0.85, vz: 0.15, life: 4.4, size: 0.5, end: 2.3,
          turn: Math.random() * 6, spin: 0.25, color: 0xe6d2c6, fade: 0xc9a898, alpha: 0.3, additive: 0,
        });
      }
    },
  };
}
