import * as THREE from 'three';
import {
  box, createLightMesh, hammerShape, join, paintLight, swordShape,
} from './ultimate-props.js';

// What a Knight carries that is not in their hands: the plates around a Bastion, one for
// each quarter of what is in the shield, the blades of light behind a Paladin, and the
// hammer on its way. Each kind is one instanced mesh that is built once. Nothing here
// affects a fight: style-bastion.js and style-paladin.js say how many there are.

const PLATES = 4;
// All of the light, and what some have on top of it.
const BLADES = 5;
const MOST_BLADES = 9;
const MOST_HAMMERS = 2;
const GROW_PACE = 7;
// A little below the shoulder, and never in front of the face.
const PLATE_HEIGHT = 0.95;
// The blades stand open like a fan, the first one in the middle.
const FAN_HEIGHT = 1.25;
const FAN_REACH = 0.62;
const FAN_STEP = 0.36;
const BLADE_SIZE = 0.3;
const HAMMER_HEIGHT = 1.15;
const HAMMER_SPIN = 17;
// The hammer of the ultimates is this wide.
const HAMMER_WIDTH = 3.1;

const LOOKS = {
  plate: { color: 0xc8d2e4, deep: 0x3a4458, vein: 0xff9a3c, veins: 0.2, solid: 0.9 },
  blade: { color: 0xfff2c4, deep: 0xd08a20, vein: 0xffffff, veins: 0.4, solid: 0.72 },
  hammer: { color: 0xffd878, deep: 0xa05a10, vein: 0xfff4cc, veins: 0.9, solid: 0.95 },
};

// A small shield that bends around whoever is behind it. Half a meter high.
function shieldShape() {
  const outline = new THREE.Shape();
  outline.moveTo(0, 0.3);
  outline.lineTo(0.21, 0.23);
  outline.lineTo(0.21, 0);
  outline.quadraticCurveTo(0.18, -0.2, 0, -0.32);
  outline.quadraticCurveTo(-0.18, -0.2, -0.21, 0);
  outline.lineTo(-0.21, 0.23);
  outline.closePath();
  const plate = new THREE.ExtrudeGeometry(outline, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.03, bevelSegments: 1, curveSegments: 3 });
  return join([
    plate,
    box(0.05, 0.42, 0.03, 0, 0, 0.07),
    box(0.3, 0.05, 0.03, 0, 0.08, 0.07),
  ]);
}

export function createKnightProps({ parent, noise }) {
  const time = { value: 0 };
  const build = (name, shape, most) => {
    const { mesh, uniforms } = createLightMesh({ shape, most, noise, time });
    mesh.name = `knight-${name}`;
    mesh.count = 0;
    paintLight(uniforms, LOOKS[name]);
    parent.add(mesh);
    return { mesh, uniforms };
  };
  const { mesh: plateMesh, uniforms: plateLight } = build('plate', shieldShape(), PLATES);
  const { mesh: bladeMesh } = build('blade', swordShape(), MOST_BLADES);
  // Around its own middle, and one meter wide.
  const { mesh: hammerMesh } = build('hammer', hammerShape().translate(0, -2.4, 0).scale(...Array(3).fill(1 / HAMMER_WIDTH)), MOST_HAMMERS);
  const meshes = [plateMesh, bladeMesh, hammerMesh];

  const plates = new Float32Array(PLATES);
  const blades = new Float32Array(MOST_BLADES);
  // Jumps to 1 with a blow that goes into the shield.
  let jolt = 0;
  const hammers = Array.from({ length: MOST_HAMMERS }, () => ({ line: null, age: 0, seconds: 0, width: 1 }));
  const place = new THREE.Object3D();
  place.rotation.order = 'YXZ';

  function put(mesh, index) {
    place.updateMatrix();
    mesh.setMatrixAt(index, place.matrix);
  }
  function show(mesh, count) {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
  }
  const toward = (now, wanted, delta) => now + Math.sign(wanted - now) * Math.min(Math.abs(wanted - now), delta * GROW_PACE);

  // They circle the hero, and glow the hotter the more is in them.
  function drawPlates(delta, hero, filled) {
    let count = 0;
    jolt = Math.max(0, jolt - delta * 4);
    plateLight.uVeins.value = LOOKS.plate.veins + filled * 1.1 + jolt * 0.5;
    for (let index = 0; index < PLATES; index += 1) {
      const share = Math.min(1, Math.max(0, filled * PLATES - index));
      plates[index] = toward(plates[index], share > 0 ? 0.6 + share * 0.4 : 0, delta);
      if (plates[index] <= 0) continue;
      const turn = time.value * 1.1 + (index / PLATES) * Math.PI * 2;
      const reach = 1.05 + jolt * 0.3;
      place.position.set(hero.position.x + Math.sin(turn) * reach, hero.position.y + PLATE_HEIGHT + Math.sin(time.value * 2 + index) * 0.05, hero.position.z + Math.cos(turn) * reach);
      place.rotation.set(-0.08, turn, 0);
      place.scale.setScalar(plates[index] * (1.25 + jolt * 0.35));
      put(plateMesh, count);
      count += 1;
    }
    show(plateMesh, count);
  }

  // One after the other to both sides, and the last of them as long as what is left of it.
  function drawBlades(delta, hero, light) {
    let count = 0;
    const yaw = hero.rotation.y;
    const [x, z] = [hero.position.x - Math.sin(yaw) * 0.42, hero.position.z - Math.cos(yaw) * 0.42];
    for (let index = 0; index < MOST_BLADES; index += 1) {
      const share = Math.min(1, Math.max(0, light * BLADES - index));
      blades[index] = toward(blades[index], share > 0 ? 0.35 + share * 0.65 : 0, delta);
      if (blades[index] <= 0) continue;
      const lean = Math.ceil(index / 2) * (index % 2 === 0 ? 1 : -1) * FAN_STEP;
      const reach = FAN_REACH + Math.sin(time.value * 2.2 + index) * 0.03;
      place.position.set(x + Math.cos(yaw) * Math.sin(lean) * reach, hero.position.y + FAN_HEIGHT + Math.cos(lean) * reach, z - Math.sin(yaw) * Math.sin(lean) * reach);
      place.rotation.set(0, yaw, -lean);
      place.scale.setScalar(blades[index] * BLADE_SIZE);
      put(bladeMesh, count);
      count += 1;
    }
    show(bladeMesh, count);
  }

  function drawHammers(delta, hero) {
    let count = 0;
    for (const hammer of hammers) {
      if (!hammer.line) continue;
      hammer.age += delta;
      const { line, age, seconds } = hammer;
      const share = age / seconds;
      if (share >= 2) {
        hammer.line = null;
        continue;
      }
      const isBack = share > 1;
      const along = isBack ? 2 - share : share;
      // It comes home to wherever the hero is by then.
      const [x0, z0] = isBack ? [hero.position.x, hero.position.z] : [line.x0, line.z0];
      place.position.set(x0 + (line.x1 - x0) * along, HAMMER_HEIGHT, z0 + (line.z1 - z0) * along);
      place.rotation.set(Math.PI / 2, age * HAMMER_SPIN, 0);
      place.scale.setScalar(hammer.width * Math.min(1, 0.4 + age * 6) * (isBack ? 0.5 + Math.min(0.5, along) : 1));
      put(hammerMesh, count);
      count += 1;
    }
    show(hammerMesh, count);
  }

  return {
    struck() {
      jolt = 1;
    },
    hammer({ line, seconds, width }) {
      const hammer = hammers.find((entry) => !entry.line) ?? hammers[0];
      Object.assign(hammer, { line, seconds, width: width * 0.62, age: 0 });
    },
    clear() {
      plates.fill(0);
      blades.fill(0);
      for (const hammer of hammers) hammer.line = null;
      for (const mesh of meshes) show(mesh, 0);
    },
    // `filled` is how full the shield of a Bastion is, and `light` how much a Paladin has.
    update(delta, hero, { filled, light }) {
      time.value += delta;
      drawPlates(delta, hero, filled);
      drawBlades(delta, hero, light);
      drawHammers(delta, hero);
    },
    // How many there are to see, for tests.
    count: () => ({ plates: plateMesh.count, blades: bladeMesh.count, hammers: hammerMesh.count }),
    setPrewarmVisible(visible) {
      place.position.set(0, visible ? -100 : 0, 0);
      for (const mesh of meshes) {
        put(mesh, 0);
        show(mesh, visible ? 1 : 0);
      }
    },
  };
}
