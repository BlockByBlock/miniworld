// The flames of torches, candles, and lamps.
import * as THREE from 'three';

const MAX_FLAME_INSTANCES = 64;
const MAX_GLOW_INSTANCES = 48;

const FLAME_PROFILE = [
  [0, 0],
  [0.18, 0.1],
  [0.3, 0.28],
  [0.31, 0.48],
  [0.22, 0.7],
  [0.1, 0.88],
  [0.001, 1],
];

// Deterministic phase seed per placement so flames never flicker in lockstep.
function flamePhase(x, z, index) {
  const raw = Math.sin(x * 12.9898 + z * 78.233 + index * 37.719) * 43758.5453;
  return (raw - Math.floor(raw)) * Math.PI * 2;
}

function createRadialGlowTexture(stops, size = 64) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function buildFlameGeometry() {
  const points = FLAME_PROFILE.map(([radius, height]) => new THREE.Vector2(radius, height));
  return new THREE.LatheGeometry(points, 7);
}

// Instanced animated flames, soft additive flame halos, and warm floor light
// pools for all crypt torches and candles. Keeps the entire dungeon flame pass
// to 4 fixed instanced draw calls and zero runtime shader recompilations.
export function createTorchFx(scene) {
  let sites = [];
  const flameGeometry = buildFlameGeometry();
  const haloTexture = createRadialGlowTexture([
    [0, 'rgba(255, 255, 255, 0.96)'],
    [0.24, 'rgba(255, 255, 255, 0.64)'],
    [0.58, 'rgba(255, 255, 255, 0.22)'],
    [1, 'rgba(255, 255, 255, 0)'],
  ]);
  const floorTexture = createRadialGlowTexture([
    [0, 'rgba(255, 255, 255, 0.92)'],
    [0.34, 'rgba(255, 255, 255, 0.56)'],
    [0.7, 'rgba(255, 255, 255, 0.16)'],
    [1, 'rgba(255, 255, 255, 0)'],
  ]);

  const outerMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const innerMaterial = new THREE.MeshBasicMaterial({
    color: 0xfff5c8,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloMaterial = new THREE.MeshBasicMaterial({
    map: haloTexture,
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const floorMaterial = new THREE.MeshBasicMaterial({
    map: floorTexture,
    color: 0xffffff,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const haloGeometry = new THREE.PlaneGeometry(1, 1);
  const floorGeometry = new THREE.PlaneGeometry(1, 1);
  floorGeometry.rotateX(-Math.PI / 2);

  const outerFlames = new THREE.InstancedMesh(flameGeometry, outerMaterial, MAX_FLAME_INSTANCES);
  const innerFlames = new THREE.InstancedMesh(flameGeometry, innerMaterial, MAX_FLAME_INSTANCES);
  const flameHalos = new THREE.InstancedMesh(haloGeometry, haloMaterial, MAX_GLOW_INSTANCES);
  const floorGlows = new THREE.InstancedMesh(floorGeometry, floorMaterial, MAX_GLOW_INSTANCES);

  outerFlames.name = 'torch-flames-outer';
  innerFlames.name = 'torch-flames-inner';
  flameHalos.name = 'torch-flame-halos';
  floorGlows.name = 'torch-floor-glows';

  outerFlames.renderOrder = 3;
  innerFlames.renderOrder = 4;
  flameHalos.renderOrder = 4;
  floorGlows.renderOrder = 1;

  const initColor = new THREE.Color(0xff9230);
  const white = new THREE.Color(0xffffff);
  const initMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const mesh of [outerFlames, innerFlames, flameHalos, floorGlows]) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.setMatrixAt(i, initMatrix);
      // The inner flames stay as they are, but with a color they share a shader.
      mesh.setColorAt(i, mesh === innerFlames ? white : initColor);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.count = 0;
    scene.add(mesh);
  }

  const tempPos = new THREE.Vector3();
  const tempScale = new THREE.Vector3();
  const tempQuat = new THREE.Quaternion();
  const tempEuler = new THREE.Euler();
  const identityQuat = new THREE.Quaternion();
  const tempMatrix = new THREE.Matrix4();
  const tempColor = new THREE.Color();

  function addSite({
    zoneId,
    kind,
    x,
    y,
    z,
    sizeY,
    sizeX = 0.35,
    sizeZ = 0.35,
    rotationY = 0,
    inwardX = 0,
    inwardZ = 0,
    color = 0xff7f1d,
  }) {
    if (!zoneId) return;
    const baseIndex = sites.length;
    if (kind === 'torch') {
      const flameY = y + sizeY * 0.74;
      sites.push({
        zoneId,
        kind,
        flames: [{
          x,
          y: flameY,
          z,
          radius: 0.64,
          height: 0.76,
          phase: flamePhase(x, z, baseIndex),
          color: new THREE.Color(color),
        }],
        halo: {
          x,
          y: flameY + 0.34,
          z,
          size: 1.9,
          phase: flamePhase(x, z, baseIndex + 7),
          color: new THREE.Color(color),
        },
        floor: {
          x: x + inwardX * 1.65,
          z: z + inwardZ * 1.65,
          diameter: 5.4,
          phase: flamePhase(x, z, baseIndex + 13),
          color: new THREE.Color(color),
        },
      });
      return;
    }

    if (kind === 'campfire') {
      sites.push({
        zoneId,
        kind,
        flames: [[0, 0, 1], [0.34, 0.1, 0.7], [-0.3, 0.22, 0.62], [0.02, -0.34, 0.56]].map(([dx, dz, share], index) => ({
          x: x + dx, y, z: z + dz, radius: 1.5 * share, height: sizeY * share, phase: flamePhase(x + dx, z + dz, baseIndex + index), color: new THREE.Color(color),
        })),
        halo: { x, y: y + 0.7, z, size: 5.2, phase: flamePhase(x, z, baseIndex + 7), color: new THREE.Color(color) },
        floor: { x, z, diameter: 13, phase: flamePhase(x, z, baseIndex + 13), color: new THREE.Color(color) },
      });
      return;
    }

    // A glow without a flame to see.
    if (kind === 'postLantern') {
      // The lantern hangs from an arm in front of the post.
      const lampY = y + sizeY * 0.64;
      const [lampX, lampZ] = [x + Math.sin(rotationY) * sizeY * 0.14, z + Math.cos(rotationY) * sizeY * 0.14];
      sites.push({
        zoneId,
        kind,
        flames: [],
        halo: { x: lampX, y: lampY, z: lampZ, size: 2.1, phase: flamePhase(x, z, baseIndex + 7), color: new THREE.Color(color) },
        floor: { x: lampX, z: lampZ, diameter: 7, phase: flamePhase(x, z, baseIndex + 13), color: new THREE.Color(color) },
      });
      return;
    }

    if (kind === 'candleTriple') {
      const cos = Math.cos(rotationY);
      const sin = Math.sin(rotationY);
      const localWicks = [
        { dx: -0.02 * sizeX, dy: 0.94 * sizeY, dz: 0, radius: 0.16, height: 0.22 },
        { dx: -0.25 * sizeX, dy: 0.78 * sizeY, dz: 0.14 * sizeZ, radius: 0.13, height: 0.18 },
        { dx: 0.24 * sizeX, dy: 0.64 * sizeY, dz: -0.12 * sizeZ, radius: 0.12, height: 0.16 },
      ];
      sites.push({
        zoneId,
        kind,
        flames: localWicks.map((wick, index) => {
          const wx = x + wick.dx * cos + wick.dz * sin;
          const wz = z - wick.dx * sin + wick.dz * cos;
          return {
            x: wx,
            y: y + wick.dy,
            z: wz,
            radius: wick.radius,
            height: wick.height,
            phase: flamePhase(wx, wz, baseIndex + index * 3),
            color: new THREE.Color(0xffa73b),
          };
        }),
        halo: {
          x,
          y: y + sizeY * 0.92,
          z,
          size: 1.05,
          phase: flamePhase(x, z, baseIndex + 11),
          color: new THREE.Color(0xffbe5c),
        },
        floor: {
          x,
          z,
          diameter: 3.4,
          phase: flamePhase(x, z, baseIndex + 19),
          color: new THREE.Color(0xffb44d),
        },
      });
      return;
    }

    if (kind === 'skullCandle') {
      const flameY = y + sizeY * 0.92;
      sites.push({
        zoneId,
        kind,
        flames: [{
          x,
          y: flameY,
          z,
          radius: 0.18,
          height: 0.24,
          phase: flamePhase(x, z, baseIndex),
          color: new THREE.Color(0xff9f34),
        }],
        halo: {
          x,
          y: flameY + 0.12,
          z,
          size: 1.0,
          phase: flamePhase(x, z, baseIndex + 5),
          color: new THREE.Color(0xffba56),
        },
        floor: {
          x,
          z,
          diameter: 3.5,
          phase: flamePhase(x, z, baseIndex + 9),
          color: new THREE.Color(0xffa842),
        },
      });
    }
  }

  function update(elapsed, visibleZoneIds, cameraQuaternion) {
    let flameCount = 0;
    let glowCount = 0;

    for (const site of sites) {
      if (!visibleZoneIds.has(site.zoneId)) continue;

      for (const flame of site.flames) {
        if (flameCount >= MAX_FLAME_INSTANCES) break;
        const p = flame.phase;
        const waveA = Math.sin(elapsed * 7.8 + p);
        const waveB = Math.sin(elapsed * 13.4 + p * 1.9);
        const stretchY = 0.88 + waveA * 0.11 + waveB * 0.06;
        const stretchXZ = 0.94 - waveA * 0.05 + waveB * 0.04;
        const swayX = Math.sin(elapsed * 5.2 + p * 1.3) * 0.11;
        const swayZ = Math.cos(elapsed * 4.6 + p * 0.7) * 0.11;

        tempEuler.set(swayX, elapsed * 0.9 + p, swayZ);
        tempQuat.setFromEuler(tempEuler);

        // Outer amber-orange flame mantle.
        tempPos.set(flame.x, flame.y, flame.z);
        tempScale.set(flame.radius * stretchXZ, flame.height * stretchY, flame.radius * stretchXZ);
        tempMatrix.compose(tempPos, tempQuat, tempScale);
        outerFlames.setMatrixAt(flameCount, tempMatrix);
        tempColor.copy(flame.color).multiplyScalar(0.92 + waveA * 0.08);
        outerFlames.setColorAt(flameCount, tempColor);

        // Bright white-gold core nestled inside the outer flame.
        tempPos.set(flame.x, flame.y + flame.height * 0.06, flame.z);
        tempScale.set(
          flame.radius * stretchXZ * 0.56,
          flame.height * stretchY * 0.64,
          flame.radius * stretchXZ * 0.56,
        );
        tempMatrix.compose(tempPos, tempQuat, tempScale);
        innerFlames.setMatrixAt(flameCount, tempMatrix);

        flameCount += 1;
      }

      if (glowCount < MAX_GLOW_INSTANCES) {
        const hp = site.halo.phase;
        const pulse = 0.91 + Math.sin(elapsed * 6.9 + hp) * 0.065 + Math.sin(elapsed * 12.1 + hp * 1.7) * 0.035;

        tempPos.set(site.halo.x, site.halo.y, site.halo.z);
        tempScale.setScalar(site.halo.size * pulse);
        tempMatrix.compose(tempPos, cameraQuaternion, tempScale);
        flameHalos.setMatrixAt(glowCount, tempMatrix);
        tempColor.copy(site.halo.color).multiplyScalar(0.88 + pulse * 0.14);
        flameHalos.setColorAt(glowCount, tempColor);

        const fp = site.floor.phase;
        const floorPulse = 0.94 + Math.sin(elapsed * 5.8 + fp) * 0.045 + Math.sin(elapsed * 10.6 + fp) * 0.025;
        tempPos.set(site.floor.x, 0.172, site.floor.z);
        tempScale.set(site.floor.diameter * floorPulse, 1, site.floor.diameter * floorPulse);
        tempMatrix.compose(tempPos, identityQuat, tempScale);
        floorGlows.setMatrixAt(glowCount, tempMatrix);
        tempColor.copy(site.floor.color).multiplyScalar(0.84 + floorPulse * 0.18);
        floorGlows.setColorAt(glowCount, tempColor);

        glowCount += 1;
      }
    }

    outerFlames.count = flameCount;
    innerFlames.count = flameCount;
    flameHalos.count = glowCount;
    floorGlows.count = glowCount;

    outerFlames.instanceMatrix.needsUpdate = true;
    innerFlames.instanceMatrix.needsUpdate = true;
    flameHalos.instanceMatrix.needsUpdate = true;
    floorGlows.instanceMatrix.needsUpdate = true;
    if (outerFlames.instanceColor) outerFlames.instanceColor.needsUpdate = true;
    if (flameHalos.instanceColor) flameHalos.instanceColor.needsUpdate = true;
    if (floorGlows.instanceColor) floorGlows.instanceColor.needsUpdate = true;
  }

  return {
    addSite,
    // The flames of places where nobody goes any more.
    forget(zoneIds) {
      sites = sites.filter(({ zoneId }) => !zoneIds.has(zoneId));
    },
    update,
  };
}
