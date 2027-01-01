import * as THREE from 'three';
import { createLightMesh, join, paintLight } from './ultimate-props.js';

// A whole room can freeze at once.
const MOST_CAGES = 24;
const REVEAL_SECONDS = 0.15;
const THAW_WARNING_SECONDS = 0.65;
const REFERENCE_ACTOR_HEIGHT = 1.8;

function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

// Merge multiple faceted crystal cones into one static BufferGeometry so each
// frost cage is one instance.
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

const LOOKS = {
  clear: { color: 0xe0f7ff, deep: 0x3f9ae4, vein: 0xffffff, veins: 0.3, solid: 0.42, grain: 0.5 },
  // Every hit on whoever is inside has left its mark.
  cracked: { color: 0xc4eeff, deep: 0x1f6fc4, vein: 0xffffff, veins: 1.6, solid: 0.55, grain: 0.75 },
};

const cageShape = () => join([
  buildMergedShardGeometry(),
  new THREE.CylinderGeometry(0.76, 0.92, 0.22, 8).translate(0, 0.15, 0),
  new THREE.TorusGeometry(0.84, 0.038, 4, 24).rotateX(Math.PI / 2).translate(0, 0.18, 0),
]);

// Crystals around everyone who is frozen, in two draw calls at most: ice that is
// whole, and ice with cracks in it. Built once, so freezing somebody allocates nothing.
export function createFrostCages({ parent, noise }) {
  const time = { value: 0 };
  const shape = cageShape();
  const meshes = ['clear', 'cracked'].map((name) => {
    const { mesh, uniforms } = createLightMesh({ shape, most: MOST_CAGES, noise, time });
    mesh.name = `frost-cages-${name}`;
    mesh.count = 0;
    paintLight(uniforms, LOOKS[name]);
    parent.add(mesh);
    return mesh;
  });
  // How far the ice around each of them has grown, from 0 to 1.
  const grown = new Map();
  const counts = [0, 0];
  const place = new THREE.Object3D();

  function draw(foe, age, elapsed) {
    const kind = foe.brittle > 0 ? 1 : 0;
    if (counts[kind] >= MOST_CAGES) return;
    const { position } = foe.root;
    const size = THREE.MathUtils.clamp((foe.height || REFERENCE_ACTOR_HEIGHT) / REFERENCE_ACTOR_HEIGHT, 0.85, 1.9);
    const pop = easeOutCubic(age);
    const wide = size * (0.72 + 0.28 * pop) * (1 + Math.sin(elapsed * 4.2 + position.x) * 0.02);
    // It shakes when it is about to give way.
    const urgency = Math.max(0, 1 - foe.frozenTimer / THAW_WARNING_SECONDS) * 0.028;
    place.position.set(position.x + Math.sin(elapsed * 52) * urgency, position.y, position.z + Math.cos(elapsed * 47) * urgency);
    place.rotation.y = position.x * 3 + position.z;
    place.scale.set(wide, size * (0.08 + 0.92 * pop), wide);
    place.updateMatrix();
    meshes[kind].setMatrixAt(counts[kind], place.matrix);
    counts[kind] += 1;
  }

  function finish() {
    meshes.forEach((mesh, kind) => {
      mesh.count = counts[kind];
      mesh.visible = counts[kind] > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    });
  }

  return {
    // `onThaw` hears about everyone whose ice is gone.
    update(delta, elapsed, foes, onThaw = null) {
      time.value = elapsed;
      counts.fill(0);
      for (const foe of foes) {
        const isFrozen = !foe.dead && foe.frozenTimer > 0;
        if (!isFrozen) {
          if (grown.delete(foe)) onThaw?.(foe.root.position);
          continue;
        }
        const age = Math.min(1, (grown.get(foe) ?? 0) + delta / REVEAL_SECONDS);
        grown.set(foe, age);
        if (foe.root.visible) draw(foe, age, elapsed);
      }
      finish();
    },
    clear() {
      grown.clear();
      counts.fill(0);
      finish();
    },
    setPrewarmVisible(visible) {
      place.position.set(0, visible ? -100 : 0, 0);
      place.updateMatrix();
      for (const mesh of meshes) mesh.setMatrixAt(0, place.matrix);
      counts.fill(visible ? 1 : 0);
      finish();
    },
  };
}
