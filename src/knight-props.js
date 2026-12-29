import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { alignVisualToGround } from './models.js';
import {
  box, createLightMesh, hammerShape, join, paintLight, rod, swordShape,
} from './ultimate-props.js';

// What a Paladin's light is made of: the shields that float around the hero, a row
// for every layer, the guardians behind them, and the hammer on its way. Each kind is
// one instanced mesh that is built once. Nothing here affects a fight: style-knight.js
// says how many there are, and who gets hit.

const MOST_LAYERS = 3;
const SHIELDS = 4;
const MOST_GUARDS = 3;
const MOST_HAMMERS = 2;
const GROW_PACE = 7;
// A little below the shoulder, and never in front of the face.
const SHIELD_HEIGHT = 0.95;
const STRIKE_SECONDS = 0.42;
// Where each guardian floats, seen from the hero: to the side, up, and back.
const POSTS = [[-0.95, 0.35, -0.95], [0.95, 0.35, -0.95], [0, 1.15, -1.25]];
const HAMMER_HEIGHT = 1.15;
const HAMMER_SPIN = 17;
// The hammer of the ultimates is this wide.
const HAMMER_WIDTH = 3.1;

const LOOKS = {
  shield: { color: 0xffe7a0, deep: 0xb8741c, vein: 0xfff4cc, veins: 0.5, solid: 0.62 },
  guardian: { color: 0xfff8e4, deep: 0xc99440, vein: 0xffe8a8, veins: 0.25, solid: 0.72 },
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

// One wing, spread wide, in the plane of x and y: the long feathers behind, and a
// shorter row in front of them.
function wingShape(side) {
  const row = (points, scale, depth) => {
    const outline = new THREE.Shape();
    outline.moveTo(0, 0.1);
    outline.bezierCurveTo(0.3, 0.5, 0.62, 0.92, 1.3, 1.16);
    for (const [x, y, notchX, notchY] of points) {
      outline.lineTo(x, y);
      outline.lineTo(notchX, notchY);
    }
    outline.lineTo(0, -0.24);
    outline.closePath();
    return new THREE.ExtrudeGeometry(outline, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.02, bevelSegments: 1, curveSegments: 5 })
      .scale(scale, scale, 1).translate(0, 0, depth);
  };
  const feathers = [[1.56, 0.82, 1.2, 0.72], [1.46, 0.42, 1.08, 0.42], [1.26, 0.04, 0.9, 0.16], [1, -0.26, 0.68, -0.02], [0.7, -0.48, 0.42, -0.14], [0.38, -0.56, 0.14, -0.2]];
  const wing = join([row(feathers, 1, 0), row(feathers, 0.62, 0.06)]);
  // Swept back a little, like somebody about to land.
  return wing.rotateY(0.42).scale(side, 1, 1).translate(side * 0.1, 0, 0);
}

// Everything that has been mirrored is inside out until its corners change places.
function turnOut(geometry) {
  for (const { array } of Object.values(geometry.attributes)) {
    for (let corner = 0; corner < array.length; corner += 9) {
      for (let axis = 0; axis < 3; axis += 1) [array[corner + axis], array[corner + 6 + axis]] = [array[corner + 6 + axis], array[corner + axis]];
    }
  }
  return geometry;
}

// A character as they stand at one moment of a clip, as plain corners.
function frozen({ scene, clip, time, height, isLeftOut }) {
  const body = SkeletonUtils.clone(scene);
  alignVisualToGround(body, height);
  const mixer = new THREE.AnimationMixer(body);
  mixer.clipAction(clip).play();
  mixer.setTime(time);
  body.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  const parts = [];
  body.traverse((part) => {
    if (!part.isMesh || isLeftOut(part.name)) return;
    const { position } = part.geometry.attributes;
    const corners = new Float32Array(position.count * 3);
    for (let index = 0; index < position.count; index += 1) part.getVertexPosition(index, point).applyMatrix4(part.matrixWorld).toArray(corners, index * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3));
    geometry.setIndex(part.geometry.index?.clone() ?? null);
    geometry.computeVertexNormals();
    parts.push(geometry);
  });
  const hand = new THREE.Matrix4().copy(body.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('handslot.r')).matrixWorld);
  return { parts, hand };
}

// A knight with wings, a halo, and a sword, who has no legs because they float.
function guardianShape({ scene, clip }) {
  const { parts, hand } = frozen({ scene, clip, time: 0.24, height: 1.85, isLeftOut: (name) => name.includes('Leg') });
  // As large as the sword of the hero, wherever the hand is.
  const grip = new THREE.Vector3().setFromMatrixPosition(hand);
  const turn = new THREE.Matrix4().extractRotation(hand).setPosition(grip);
  return join([
    ...parts,
    rod(0.3, 0.06, 0.75, 8).translate(0, 0.36, 0),
    new THREE.TorusGeometry(0.36, 0.03, 4, 16).rotateX(Math.PI / 2).translate(0, 2.06, 0),
    swordShape().scale(0.4, 0.4, 0.4).applyMatrix4(turn),
    wingShape(1).translate(0, 0.95, -0.3),
    turnOut(wingShape(-1)).translate(0, 0.95, -0.3),
  ]);
}

const there = (time) => Math.sin(Math.min(1, time) * Math.PI);

export function createKnightProps({ parent, noise }) {
  const time = { value: 0 };
  const build = (name, shape, most) => {
    const { mesh, uniforms } = createLightMesh({ shape, most, noise, time });
    mesh.name = `knight-${name}`;
    mesh.count = 0;
    paintLight(uniforms, LOOKS[name]);
    parent.add(mesh);
    return mesh;
  };
  const shieldMesh = build('shield', shieldShape(), MOST_LAYERS * SHIELDS);
  // Comes later, see `buildGuardian`.
  const guardMesh = build('guardian', new THREE.BufferGeometry(), MOST_GUARDS);
  // Around its own middle, and one meter wide.
  const hammerMesh = build('hammer', hammerShape().translate(0, -2.4, 0).scale(...Array(3).fill(1 / HAMMER_WIDTH)), MOST_HAMMERS);
  const meshes = [shieldMesh, guardMesh, hammerMesh];

  const layers = new Float32Array(MOST_LAYERS);
  // Jumps to 1 with a blow that the light takes.
  let jolt = 0;
  const guards = Array.from({ length: MOST_GUARDS }, () => ({ size: 0, strike: Infinity, target: new THREE.Vector3() }));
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

  // Every layer turns the other way, a little further out. The outermost one is as
  // big as what is left of it.
  function drawShields(delta, hero, light) {
    let count = 0;
    jolt = Math.max(0, jolt - delta * 4);
    for (let layer = 0; layer < MOST_LAYERS; layer += 1) {
      const left = Math.min(1, Math.max(0, light - layer));
      layers[layer] = toward(layers[layer], left > 0 ? 0.62 + left * 0.38 : 0, delta);
      const size = layers[layer];
      if (size <= 0) continue;
      const pace = layer % 2 === 0 ? 1.1 : -0.8;
      for (let index = 0; index < SHIELDS; index += 1) {
        const turn = time.value * pace + ((index + layer * 0.5) / SHIELDS) * Math.PI * 2;
        const reach = 1.02 + layer * 0.24 + jolt * 0.3;
        place.position.set(hero.position.x + Math.sin(turn) * reach, hero.position.y + SHIELD_HEIGHT + layer * 0.22 + Math.sin(time.value * 2 + index + layer) * 0.05, hero.position.z + Math.cos(turn) * reach);
        place.rotation.set(-0.08, turn, 0);
        place.scale.setScalar(size * (1.18 + jolt * 0.35));
        put(shieldMesh, count);
        count += 1;
      }
    }
    show(shieldMesh, count);
  }

  function drawGuards(delta, hero, wanted) {
    let count = 0;
    const yaw = hero.rotation.y;
    const [ahead, across] = [{ x: Math.sin(yaw), z: Math.cos(yaw) }, { x: Math.cos(yaw), z: -Math.sin(yaw) }];
    for (let index = 0; index < MOST_GUARDS; index += 1) {
      const guard = guards[index];
      guard.size = toward(guard.size, index < wanted ? 1 : 0, delta * 0.7);
      guard.strike += delta / STRIKE_SECONDS;
      if (guard.size <= 0) continue;
      const [side, up, back] = POSTS[wanted === 1 ? 2 : index];
      place.position.set(
        hero.position.x + across.x * side + ahead.x * back,
        hero.position.y + (wanted === 1 ? 0.5 : up) + Math.sin(time.value * 1.8 + index * 2) * 0.09,
        hero.position.z + across.z * side + ahead.z * back,
      );
      // All the way to the enemy and back, leaning into the blow.
      const strike = guard.strike < 1 ? there(guard.strike) : 0;
      place.position.lerp(guard.target, strike * 0.72);
      place.rotation.set(strike * 0.75, yaw, 0);
      place.scale.setScalar(guard.size * 0.95);
      put(guardMesh, count);
      count += 1;
    }
    show(guardMesh, count);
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
    // Out of the model of a hero and one of their clips. It takes a moment, so it waits
    // until the village is open.
    buildGuardian(source) {
      guardMesh.geometry = guardianShape(source);
    },
    struck() {
      jolt = 1;
    },
    hammer({ line, seconds, width }) {
      const hammer = hammers.find((entry) => !entry.line) ?? hammers[0];
      Object.assign(hammer, { line, seconds, width: width * 0.62, age: 0 });
    },
    guardStrikes(index, { x, z }) {
      const guard = guards[index % MOST_GUARDS];
      guard.strike = 0;
      guard.target.set(x, 0.3, z);
    },
    clear() {
      layers.fill(0);
      for (const guard of guards) Object.assign(guard, { size: 0, strike: Infinity });
      for (const hammer of hammers) hammer.line = null;
      for (const mesh of meshes) show(mesh, 0);
    },
    // `light` is how many layers of the shield are left, and how much of the last one.
    update(delta, hero, light, wanted) {
      time.value += delta;
      drawShields(delta, hero, light);
      drawGuards(delta, hero, wanted);
      drawHammers(delta, hero);
    },
    // How many there are to see, for tests.
    count: () => ({ shields: shieldMesh.count, guards: guardMesh.count, hammers: hammerMesh.count }),
    setPrewarmVisible(visible) {
      place.position.set(0, visible ? -100 : 0, 0);
      for (const mesh of meshes) {
        if (!mesh.geometry.attributes.position) continue;
        put(mesh, 0);
        show(mesh, visible ? 1 : 0);
      }
    },
  };
}
