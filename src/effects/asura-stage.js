import * as THREE from 'three';
import { createStageMaterial } from './dome-and-stage.js';

// The red dusk of Asura Strike: red and white stabs all over it, and brushed characters
// that light up around a ring. Everything on it is one instanced mesh that lies flat on the
// picture, in front of the room, so it is a single draw call and costs nothing otherwise.

// The cover, the ring, five characters, and as many stabs as can be seen at once.
const MOST_STABS = 44;
const MOST = MOST_STABS + 7;
const DESIGN = { cover: 0, stab: 1, sheet: 2 };
// Where each picture lies in public/assets/vfx/asura.webp: x, y from the bottom, and size.
const SIXTH = 1 / 6;
const CELLS = [[0, 0.5, SIXTH, 0.5], [SIXTH, 0.5, SIXTH, 0.5], [0, 0, SIXTH, 0.5], [SIXTH, 0, SIXTH, 0.5]];
const KILL = [2 * SIXTH, 0, 2 * SIXTH, 1];
const RING = [4 * SIXTH, 0, 2 * SIXTH, 1];
// In halves of the picture's height, around whoever is struck: above, right, below, left.
const CORNERS = [[-0.64, 0.37], [0.64, 0.37], [-0.64, -0.39], [0.64, -0.39]];
// It gets dark and light again this fast.
const DARK_SECONDS = 0.22;
const LIGHT_SECONDS = 0.45;
const RING_LIGHT = 0.55;
// Whatever happens in the room can still be seen.
const DARKNESS = 0.2;

const clamp01 = (value) => Math.min(1, Math.max(0, value));

export function createAsuraStage(sheet) {
  sheet.colorSpace = THREE.NoColorSpace;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const attribute = (name) => {
    const data = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    data.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, data);
    return data;
  };
  const [places, looks, cells] = ['aPlace', 'aLook', 'aCell'].map(attribute);
  const uFoe = { value: new THREE.Vector3() };
  const mesh = new THREE.Mesh(geometry, createStageMaterial({ uSheet: { value: sheet }, uFoe }));
  mesh.name = 'asura-stage';
  mesh.frustumCulled = false;
  // In front of everything else there is.
  mesh.renderOrder = 100;
  mesh.visible = false;

  const stabs = Array.from({ length: MOST_STABS }, () => ({ age: 1, life: 1, x: 0, y: 0, turn: 0, long: 1, wide: 0.02 }));
  let nextStab = 0;
  // Seconds since it went dark, and since it began to get light again. Null while it is not there.
  let age = null;
  let lightAge = null;
  // How long each character and the ring have been lit, or null.
  const lit = [null, null, null, null, null];
  let count = 0;

  function put([x, y, width, height], [turn, design, strength, heat], cell = CELLS[0]) {
    places.setXYZW(count, x, y, width, height);
    looks.setXYZW(count, turn, design, strength, heat);
    cells.setXYZW(count, ...cell);
    count += 1;
  }

  function draw() {
    count = 0;
    const dark = clamp01(age / DARK_SECONDS) * (lightAge === null ? 1 : 1 - clamp01(lightAge / LIGHT_SECONDS));
    put([0, 0, 1, 1], [0, DESIGN.cover, dark * DARKNESS, 0]);
    // The ring turns slowly, and lets go last.
    const fading = lightAge === null ? 1 : clamp01(1.6 - lightAge * 1.6);
    if (lit[0] !== null) put([0, 0, 0.62, 0.62], [age * -0.5, DESIGN.sheet, RING_LIGHT * fading * clamp01(lit[0] * 5), 0], RING);
    for (const stab of stabs) {
      if (stab.age >= stab.life) continue;
      const share = stab.age / stab.life;
      put([stab.x, stab.y, stab.long * (0.6 + share * 0.5), stab.wide * (1 - share * 0.7)], [stab.turn, DESIGN.stab, 1 - share * share, 0]);
    }
    for (const [index, seconds] of lit.entries()) {
      if (seconds === null) continue;
      const isLast = index === 4;
      // Each one comes at the eye, white hot, and settles red.
      const landing = 1 + (1 - clamp01(seconds * 9)) * 0.8;
      const size = (isLast ? 0.58 : 0.27) * landing;
      const [x, y] = isLast ? [0, 0] : CORNERS[index];
      put([x, y, size, size], [0, DESIGN.sheet, fading * clamp01(seconds * 12), clamp01(1 - seconds * 4) * 0.9], isLast ? KILL : CELLS[index]);
    }
    geometry.instanceCount = count;
    for (const data of [places, looks, cells]) data.needsUpdate = true;
  }

  function clear() {
    age = null;
    lightAge = null;
    lit.fill(null);
    for (const stab of stabs) stab.age = stab.life;
    mesh.visible = false;
  }

  return {
    mesh,
    clear,
    get isDark() {
      return age !== null && lightAge === null;
    },
    begin({ x, z }) {
      clear();
      age = 0;
      uFoe.value.set(x, 1.1, z);
      mesh.visible = true;
      draw();
    },
    // One line through the middle, or through somewhere close to it.
    stab({ x = 0, y = 0, turn = 0, long = 1, wide = 0.03, life = 0.18 } = {}) {
      Object.assign(stabs[nextStab], { age: 0, life, x, y, turn, long, wide });
      nextStab = (nextStab + 1) % MOST_STABS;
    },
    // 0 to 3 are the four around the ring, and 4 is the last one, in its middle.
    light(index) {
      lit[index] = 0;
    },
    // The room comes back, and what is lit goes out after it.
    lift() {
      if (age !== null && lightAge === null) lightAge = 0;
    },
    update(delta) {
      if (age === null) return;
      age += delta;
      if (lightAge !== null) lightAge += delta;
      if (lightAge > 1.1) {
        clear();
        return;
      }
      for (const stab of stabs) stab.age += delta;
      for (const [index, seconds] of lit.entries()) if (seconds !== null) lit[index] = seconds + delta;
      draw();
    },
    setPrewarmVisible(visible) {
      age = null;
      if (visible) {
        count = 0;
        put([0, 0, 1, 1], [0, DESIGN.cover, 0, 0]);
        geometry.instanceCount = 1;
      }
      mesh.visible = visible;
    },
  };
}
