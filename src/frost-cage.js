import * as THREE from 'three';

const MAX_FROST_CAGES = 4;
const REVEAL_SECONDS = 0.15;
const THAW_WARNING_SECONDS = 0.65;
const REFERENCE_ACTOR_HEIGHT = 1.8;

function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

function createFrostGlowTexture(size = 64) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  gradient.addColorStop(0.38, 'rgba(255, 255, 255, 0.56)');
  gradient.addColorStop(0.72, 'rgba(255, 255, 255, 0.18)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// Merge multiple faceted crystal cones into one static BufferGeometry so each
// frost cage renders all 12 shards in a single draw call.
function buildMergedShardGeometry() {
  const specs = [
    // 8 lower outer crystal spikes erupting around the ice base.
    ...Array.from({ length: 8 }, (_, index) => {
      const angle = (index / 8) * Math.PI * 2 + 0.18;
      const tall = index % 2 === 0;
      return {
        radius: tall ? 0.17 : 0.14,
        height: tall ? 0.96 : 0.72,
        ringRadius: tall ? 0.6 : 0.66,
        angle,
        tilt: tall ? 0.34 : 0.48,
        yOffset: 0.06,
      };
    }),
    // 4 taller framing ice spires encasing the frozen actor's torso.
    ...Array.from({ length: 4 }, (_, index) => {
      const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
      return {
        radius: 0.19,
        height: 1.48,
        ringRadius: 0.54,
        angle,
        tilt: 0.14,
        yOffset: 0.08,
      };
    }),
  ];

  const positions = [];
  const normals = [];
  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3(1, 1, 1);

  for (const spec of specs) {
    const cone = new THREE.ConeGeometry(spec.radius, spec.height, 5);
    // Seat cone base at y = 0 before tilting outward from its root.
    cone.translate(0, spec.height / 2, 0);
    const nonIndexed = cone.toNonIndexed();
    nonIndexed.computeVertexNormals();
    cone.dispose();

    // Rotate radially around Y, then tilt outward away from center (+X radial).
    euler.set(0, -spec.angle, -spec.tilt, 'YXZ');
    quat.setFromEuler(euler);
    pos.set(
      Math.cos(spec.angle) * spec.ringRadius,
      spec.yOffset,
      Math.sin(spec.angle) * spec.ringRadius,
    );
    matrix.compose(pos, quat, scale);
    nonIndexed.applyMatrix4(matrix);

    const posAttr = nonIndexed.getAttribute('position');
    const normAttr = nonIndexed.getAttribute('normal');
    for (let i = 0; i < posAttr.count; i += 1) {
      positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
    }
    nonIndexed.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.computeBoundingSphere();
  return merged;
}

// Pooled 3D frost-crystal cages encasing frozen enemies while frozenTimer > 0.
// Built once before compileAsync so casting Frostbolt causes zero allocations
// and zero runtime shader compilations.
export function createFrostCagePool(scene) {
  const baseGeometry = new THREE.CylinderGeometry(0.76, 0.92, 0.22, 8);
  const shardGeometry = buildMergedShardGeometry();
  const rimGeometry = new THREE.TorusGeometry(0.84, 0.038, 6, 24);
  rimGeometry.rotateX(Math.PI / 2);
  const haloGeometry = new THREE.PlaneGeometry(2.75, 2.75);
  haloGeometry.rotateX(-Math.PI / 2);
  const haloTexture = createFrostGlowTexture();

  const baseMaterial = new THREE.MeshStandardMaterial({
    color: 0x67ccff,
    emissive: 0x1b71b8,
    emissiveIntensity: 0.72,
    roughness: 0.16,
    metalness: 0.08,
    flatShading: true,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  const shardMaterial = new THREE.MeshStandardMaterial({
    color: 0xcbf2ff,
    emissive: 0x4db5f0,
    emissiveIntensity: 0.68,
    roughness: 0.1,
    metalness: 0.06,
    flatShading: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const rimMaterial = new THREE.MeshBasicMaterial({
    color: 0xdaf6ff,
    transparent: true,
    opacity: 0.64,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloMaterial = new THREE.MeshBasicMaterial({
    map: haloTexture,
    color: 0x76dcff,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const pool = [];
  const activeByActor = new Map();

  for (let index = 0; index < MAX_FROST_CAGES; index += 1) {
    const root = new THREE.Group();
    root.name = `frost-cage-${index}`;
    root.visible = false;

    const halo = new THREE.Mesh(haloGeometry, haloMaterial);
    halo.position.y = 0.172;
    halo.renderOrder = 1;
    root.add(halo);

    const crystalGroup = new THREE.Group();
    const base = new THREE.Mesh(baseGeometry, baseMaterial);
    base.position.y = 0.15;
    base.renderOrder = 2;
    crystalGroup.add(base);

    const shards = new THREE.Mesh(shardGeometry, shardMaterial);
    shards.renderOrder = 3;
    crystalGroup.add(shards);

    const rim = new THREE.Mesh(rimGeometry, rimMaterial);
    rim.position.y = 0.18;
    rim.renderOrder = 3;
    crystalGroup.add(rim);

    root.add(crystalGroup);
    scene.add(root);

    pool.push({
      root,
      crystalGroup,
      halo,
      actor: null,
      reveal: 0,
      baseScale: 1,
      rotationY: index * 0.75,
    });
  }

  function acquire(actor) {
    const slot = pool.find((candidate) => candidate.actor === null);
    if (!slot) return null;
    slot.actor = actor;
    slot.reveal = 0;
    slot.baseScale = THREE.MathUtils.clamp((actor.height || REFERENCE_ACTOR_HEIGHT) / REFERENCE_ACTOR_HEIGHT, 0.85, 1.4);
    slot.root.visible = true;
    slot.crystalGroup.rotation.y = slot.rotationY;
    activeByActor.set(actor, slot);
    return slot;
  }

  function release(actor, { shatter = false, onShatter = null } = {}) {
    const slot = activeByActor.get(actor);
    if (!slot) return;
    const position = slot.root.position.clone();
    slot.actor = null;
    slot.root.visible = false;
    activeByActor.delete(actor);
    if (shatter && onShatter) onShatter(position);
  }

  function update(delta, elapsed, enemies, onShatter = null) {
    for (const enemy of enemies) {
      const frozen = !enemy.dead && enemy.frozenTimer > 0;
      const existing = activeByActor.get(enemy);

      if (!frozen) {
        if (existing) release(enemy, { shatter: true, onShatter });
        continue;
      }

      if (!enemy.root.visible) {
        if (existing) existing.root.visible = false;
        continue;
      }

      const slot = existing ?? acquire(enemy);
      if (!slot) continue;
      slot.root.visible = true;
      slot.reveal = Math.min(1, slot.reveal + delta / REVEAL_SECONDS);
      const pop = easeOutCubic(slot.reveal);
      const shimmer = 1 + Math.sin(elapsed * 4.2 + slot.rotationY) * 0.02;

      let jitterX = 0;
      let jitterZ = 0;
      if (enemy.frozenTimer < THAW_WARNING_SECONDS) {
        const urgency = 1 - enemy.frozenTimer / THAW_WARNING_SECONDS;
        const amp = 0.028 * urgency;
        jitterX = Math.sin(elapsed * 52 + slot.rotationY) * amp;
        jitterZ = Math.cos(elapsed * 47 + slot.rotationY) * amp;
      }

      slot.root.position.set(
        enemy.root.position.x + jitterX,
        enemy.root.position.y,
        enemy.root.position.z + jitterZ,
      );
      slot.crystalGroup.scale.set(
        slot.baseScale * (0.72 + 0.28 * pop) * shimmer,
        slot.baseScale * (0.08 + 0.92 * pop),
        slot.baseScale * (0.72 + 0.28 * pop) * shimmer,
      );
      const haloScale = slot.baseScale * (0.65 + 0.35 * pop) * (0.96 + Math.sin(elapsed * 3.5 + slot.rotationY) * 0.04);
      slot.halo.scale.set(haloScale, 1, haloScale);
    }
  }

  function clear() {
    for (const actor of [...activeByActor.keys()]) release(actor);
  }

  function setPrewarmVisible(visible) {
    const first = pool[0];
    if (!first || first.actor !== null) return;
    first.root.position.set(0, visible ? -100 : 0, 0);
    first.root.visible = visible;
  }

  return {
    update,
    clear,
    setPrewarmVisible,
  };
}
