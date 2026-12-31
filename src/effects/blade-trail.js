import * as THREE from 'three';

// The ribbon of light a weapon leaves behind. It is stretched between where the
// blade really was on each frame, so every swing draws its own shape.

const SAMPLES = 48;
const BETWEEN = 4;
const FADE_SECONDS = 0.2;
const WIDEST_TURN = Math.PI * 0.65;

const VERT = /* glsl */ `
  attribute vec2 aLook; // born, 0 at the grip and 1 at the tip
  uniform float uTime;
  varying vec2 vAt;
  void main() {
    vAt = vec2((uTime - aLook.x) / ${FADE_SECONDS.toFixed(2)}, aLook.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uPower;
  varying vec2 vAt;
  void main() {
    float left = 1.0 - clamp(vAt.x, 0.0, 1.0);
    // Bright along the cutting edge, thinning towards the grip as it ages.
    float body = smoothstep(vAt.x * 0.75, 0.55 + vAt.x * 0.45, vAt.y);
    float edge = smoothstep(0.78, 0.97, vAt.y) * (1.0 - smoothstep(0.985, 1.0, vAt.y));
    float alpha = (body * 0.62 * left + edge * left * left * 1.1) * uPower;
    vec3 color = mix(uColor, vec3(1.0, 0.97, 0.9), clamp(edge * left * 0.8 + pow(left, 4.0) * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(color * alpha, 1.0);
  }
`;

// The two ends of the blade in the weapon's own space: a little above the grip,
// and the far end of its longest side.
export function measureBlade(weapon) {
  weapon.updateWorldMatrix(true, true);
  const inverse = weapon.matrixWorld.clone().invert();
  const bounds = new THREE.Box3();
  const part = new THREE.Box3();
  weapon.traverse((child) => {
    // Sparks and other effects are not part of the blade.
    if (!child.isMesh || !child.material.isMeshStandardMaterial) return;
    child.geometry.computeBoundingBox();
    bounds.union(part.copy(child.geometry.boundingBox).applyMatrix4(child.matrixWorld).applyMatrix4(inverse));
  });
  const size = bounds.getSize(new THREE.Vector3());
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  const reach = Math.abs(bounds.max[axis]) > Math.abs(bounds.min[axis]) ? bounds.max[axis] : bounds.min[axis];
  const tip = new THREE.Vector3();
  tip[axis] = reach;
  return { grip: tip.clone().multiplyScalar(0.3), tip };
}

export function createBladeTrail() {
  const positions = new THREE.BufferAttribute(new Float32Array(SAMPLES * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const looks = new THREE.BufferAttribute(new Float32Array(SAMPLES * 4), 2).setUsage(THREE.DynamicDrawUsage);
  const indices = [];
  for (let sample = 0; sample < SAMPLES - 1; sample += 1) {
    const at = sample * 2;
    indices.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('aLook', looks);
  geometry.setIndex(indices);
  const uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color() }, uPower: { value: 1 } };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    name: 'blade-trail',
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  }));
  mesh.name = 'blade-trail';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;

  const blades = new WeakMap();
  const grip = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const last = new Float32Array(6);
  const next = new Float32Array(6);
  let swinging = 0;
  let sampled = false;

  function push(born) {
    positions.array.copyWithin(6, 0, (SAMPLES - 1) * 6);
    looks.array.copyWithin(4, 0, (SAMPLES - 1) * 4);
    positions.array.set(next);
    looks.array[0] = born;
    looks.array[1] = 0;
    looks.array[2] = born;
    looks.array[3] = 1;
  }

  // Follows an arc around the hero between two frames, not a straight line.
  function bend(at, to, along, hero) {
    const start = Math.atan2(last[at] - hero.x, last[at + 2] - hero.z);
    let sweep = Math.atan2(to.x - hero.x, to.z - hero.z) - start;
    if (sweep > Math.PI) sweep -= Math.PI * 2;
    if (sweep < -Math.PI) sweep += Math.PI * 2;
    // Passing over the hero, as an overhead chop does, is not a turn around them.
    if (Math.abs(sweep) > WIDEST_TURN) {
      next[at] = last[at] + (to.x - last[at]) * along;
      next[at + 1] = last[at + 1] + (to.y - last[at + 1]) * along;
      next[at + 2] = last[at + 2] + (to.z - last[at + 2]) * along;
      return;
    }
    const angle = start + sweep * along;
    const from = Math.hypot(last[at] - hero.x, last[at + 2] - hero.z);
    const reach = from + (Math.hypot(to.x - hero.x, to.z - hero.z) - from) * along;
    next[at] = hero.x + Math.sin(angle) * reach;
    next[at + 1] = last[at + 1] + (to.y - last[at + 1]) * along;
    next[at + 2] = hero.z + Math.cos(angle) * reach;
  }

  return {
    mesh,
    swing(seconds, color, power = 1) {
      swinging = seconds;
      sampled = false;
      uniforms.uColor.value.set(color).convertLinearToSRGB();
      uniforms.uPower.value = power;
    },
    clear() {
      swinging = 0;
      mesh.visible = false;
    },
    // Call after the hero's animation has moved for this frame.
    update(delta, weapon, hero) {
      if (swinging <= 0 && !mesh.visible) return;
      uniforms.uTime.value += delta;
      const now = uniforms.uTime.value;
      swinging -= delta;
      if (swinging > 0 && weapon?.visible) {
        if (!blades.has(weapon)) blades.set(weapon, measureBlade(weapon));
        const blade = blades.get(weapon);
        weapon.updateWorldMatrix(true, false);
        mesh.parent.worldToLocal(grip.copy(blade.grip).applyMatrix4(weapon.matrixWorld));
        mesh.parent.worldToLocal(tip.copy(blade.tip).applyMatrix4(weapon.matrixWorld));
        if (sampled) {
          for (let at = 0; at < 6; at += 1) last[at] = positions.array[at];
          for (let step = 1; step <= BETWEEN; step += 1) {
            bend(0, grip, step / BETWEEN, hero);
            bend(3, tip, step / BETWEEN, hero);
            push(now - delta * (1 - step / BETWEEN));
          }
        } else {
          grip.toArray(next, 0);
          tip.toArray(next, 3);
          for (let sample = 0; sample < SAMPLES; sample += 1) push(now);
          sampled = true;
        }
        positions.needsUpdate = true;
        looks.needsUpdate = true;
        mesh.visible = true;
      } else if (now - looks.array[0] > FADE_SECONDS) {
        mesh.visible = false;
      }
    },
    setPrewarmVisible(visible) {
      mesh.visible = visible;
    },
  };
}
