import * as THREE from 'three';
import {
  box, createLightMesh, join, paintLight, rod,
} from './ultimate-props.js';

// The things a Mage's magic is made of: the flames that wait on every enemy, one for
// each, the spirits of fire beside the hero, and the clock on the floor. Each kind is one
// instanced mesh that is built once. Nothing here affects a fight: style-mage.js says how
// many there are.

const MOST_FLAMES = 110;
const MOST_SPIRITS = 2;
const FLAME_HEIGHT = 0.5;
const FLAMES_TURN = 1.5;
const GROW_PACE = 6;
const STRIKE_SECONDS = 0.26;
// Where a spirit floats, seen from the hero: to the side, up, and back.
const POSTS = [[0.95, 1.55, -0.25], [-0.95, 1.75, -0.35]];
const CLOCK_SECONDS = 0.75;
const HOURS = 12;
// Turns of the long hand: backward in one sweep, or forward as long as a jump ahead lasts.
const REWIND_TURNS = 2.5;
const FORWARD_PACE = 34;
// How far the clock reaches meanwhile, and how fast it grows and shrinks next to the rest.
const AHEAD_SIZE = 3.4;
const AHEAD_PACE = 2.5;

const LOOKS = {
  flame: { color: 0xffd070, deep: 0xff5a14, vein: 0xfff0c0, veins: 0.7, solid: 0.9 },
  spirit: { color: 0xffc050, deep: 0xf0480c, vein: 0xfff4c8, veins: 0.9, solid: 0.9, grain: 0.6 },
  eyes: { color: 0x2a0c04, deep: 0x180502, vein: 0x3a1204, veins: 0, solid: 1 },
  clock: { color: 0xf0e6ff, deep: 0x8a5cf0, vein: 0xffffff, veins: 0.3, solid: 0.7 },
  hand: { color: 0xffffff, deep: 0xa07aff, vein: 0xf0e6ff, veins: 0.3, solid: 0.95 },
};

// A drop of fire, one meter high, with its tip blown to one side.
function dropShape(sides) {
  const outline = [[0, 0], [0.2, 0.08], [0.29, 0.28], [0.24, 0.5], [0.12, 0.74], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y));
  const drop = new THREE.LatheGeometry(outline, sides);
  const { position } = drop.attributes;
  for (let index = 0; index < position.count; index += 1) position.setX(index, position.getX(index) + Math.max(0, position.getY(index) - 0.45) ** 2 * 0.5);
  drop.computeVertexNormals();
  return join([drop]);
}

const spiritShape = () => join([
  dropShape(8),
  // Horns and hands.
  dropShape(5).scale(0.34, 0.5, 0.34).rotateZ(-0.5).translate(0.14, 0.58, 0.02),
  dropShape(5).scale(0.34, 0.42, 0.34).rotateZ(0.6).translate(-0.13, 0.56, 0.02),
  dropShape(5).scale(0.36, 0.36, 0.36).rotateZ(-1.9).translate(0.24, 0.36, 0.08),
  dropShape(5).scale(0.36, 0.36, 0.36).rotateZ(1.9).translate(-0.24, 0.36, 0.08),
]);

const eyesShape = () => join([-1, 1].map((side) => new THREE.OctahedronGeometry(0.055).scale(0.8, 1.35, 0.6).translate(side * 0.095, 0.36, 0.255)));

// A ring with a stroke for every hour, one meter from the middle to the edge.
function clockShape() {
  const hours = Array.from({ length: HOURS }, (_, hour) => {
    const isBig = hour % 3 === 0;
    return box(isBig ? 0.07 : 0.035, 0.04, isBig ? 0.2 : 0.11, 0, 0, 0.8).rotateY((hour / HOURS) * Math.PI * 2);
  });
  return join([new THREE.TorusGeometry(0.96, 0.03, 4, 40).rotateX(Math.PI / 2), new THREE.TorusGeometry(0.64, 0.014, 3, 32).rotateX(Math.PI / 2), ...hours]);
}

// One meter long along z.
function handShape() {
  const outline = new THREE.Shape([[0.03, 0], [0.045, 0.62], [0.12, 0.67], [0, 0.92], [-0.12, 0.67], [-0.045, 0.62], [-0.03, 0], [-0.07, -0.18], [0.07, -0.18]].map(([x, y]) => new THREE.Vector2(x, y)));
  return join([new THREE.ExtrudeGeometry(outline, { depth: 0.05, bevelEnabled: false }).rotateX(Math.PI / 2), rod(0.09, 0.1, 0.1, 8)]);
}

const easeOut = (share) => 1 - (1 - share) ** 3;

export function createMageProps({ parent, noise }) {
  const time = { value: 0 };
  const build = (name, shape, most) => {
    const { mesh, uniforms } = createLightMesh({ shape, most, noise, time });
    mesh.name = `mage-${name}`;
    mesh.count = 0;
    paintLight(uniforms, LOOKS[name]);
    parent.add(mesh);
    return mesh;
  };
  const flameMesh = build('flame', dropShape(5), MOST_FLAMES);
  const spiritMesh = build('spirit', spiritShape(), MOST_SPIRITS);
  const eyesMesh = build('eyes', eyesShape(), MOST_SPIRITS);
  const clockMesh = build('clock', clockShape(), 1);
  const handMesh = build('hand', handShape(), 2);
  const meshes = [flameMesh, spiritMesh, eyesMesh, clockMesh, handMesh];

  const spirits = POSTS.map(() => ({ size: 0, strike: Infinity, x: 0, y: 0, z: 0, target: new THREE.Vector3() }));
  const clock = { age: Infinity, size: 0, spot: new THREE.Vector3() };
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

  // They go around whoever burns, so that anybody can count them.
  function drawFlames(foes) {
    let count = 0;
    for (const { dead, flames = 0, root, height } of foes) {
      if (dead || !root.visible) continue;
      const reach = 0.42 + height * 0.14;
      for (let index = 0; index < flames && count < MOST_FLAMES; index += 1) {
        const turn = time.value * FLAMES_TURN + (index / flames) * Math.PI * 2;
        const flicker = Math.sin(time.value * 13 + index * 2.3 + root.position.x);
        place.position.set(root.position.x + Math.sin(turn) * reach, root.position.y + height * 0.42 + flicker * 0.03, root.position.z + Math.cos(turn) * reach);
        place.rotation.set(0, turn, flicker * 0.14);
        place.scale.set(FLAME_HEIGHT * 0.95, FLAME_HEIGHT * (1 + flicker * 0.16), FLAME_HEIGHT * 0.95);
        put(flameMesh, count);
        count += 1;
      }
    }
    show(flameMesh, count);
  }

  function drawSpirits(delta, hero, wanted) {
    let count = 0;
    const yaw = hero.rotation.y;
    const [aheadX, aheadZ] = [Math.sin(yaw), Math.cos(yaw)];
    for (let index = 0; index < MOST_SPIRITS; index += 1) {
      const spirit = spirits[index];
      spirit.size = toward(spirit.size, index < wanted ? 1 : 0, delta * 0.6);
      spirit.strike += delta / STRIKE_SECONDS;
      if (spirit.size <= 0) continue;
      const [side, up, back] = POSTS[index];
      place.position.set(
        hero.position.x + aheadZ * side + aheadX * back,
        hero.position.y + up + Math.sin(time.value * 2.6 + index * 2) * 0.1,
        hero.position.z - aheadX * side + aheadZ * back,
      );
      // A little toward whoever it throws at, and back.
      const strike = spirit.strike < 1 ? Math.sin(spirit.strike * Math.PI) : 0;
      place.position.lerp(spirit.target, strike * 0.16);
      Object.assign(spirit, { x: place.position.x, y: place.position.y + 0.35, z: place.position.z });
      place.rotation.set(strike * 0.5, spirit.strike < 1.6 ? Math.atan2(spirit.target.x - spirit.x, spirit.target.z - spirit.z) : yaw, Math.sin(time.value * 3 + index) * 0.08);
      place.scale.setScalar(spirit.size * (0.88 + strike * 0.2));
      put(spiritMesh, count);
      put(eyesMesh, count);
      count += 1;
    }
    show(spiritMesh, count);
    show(eyesMesh, count);
  }

  // Two hands: the long one does all the running.
  function drawClock(delta, hero, isAhead) {
    clock.age += delta;
    const isBack = clock.age < CLOCK_SECONDS;
    clock.size = isBack ? clock.size : toward(clock.size, isAhead ? AHEAD_SIZE : 0, delta * AHEAD_PACE);
    if (isAhead && !isBack) clock.spot.copy(hero.position);
    const isThere = isBack || clock.size > 0;
    if (isThere) {
      const share = Math.min(1, clock.age / CLOCK_SECONDS);
      const size = isBack ? clock.size * Math.min(1, share * 6, (1 - share) * 5) : clock.size;
      const turn = isBack ? easeOut(share) * REWIND_TURNS * Math.PI * 2 : -time.value * FORWARD_PACE;
      place.position.set(clock.spot.x, clock.spot.y + 0.26, clock.spot.z);
      place.rotation.set(0, 0, 0);
      place.scale.set(size, 1, size);
      put(clockMesh, 0);
      for (let index = 0; index < 2; index += 1) {
        const long = size * (index === 0 ? 0.98 : 0.62);
        place.position.y = clock.spot.y + 0.32 + index * 0.06;
        place.rotation.y = index === 0 ? turn : 2 + turn / 5;
        place.scale.set(size * 0.8, 1, long);
        put(handMesh, index);
      }
    }
    show(clockMesh, isThere ? 1 : 0);
    show(handMesh, isThere ? 2 : 0);
  }

  return {
    // Where a spirit throws from.
    throwAt(index, { x, z }) {
      const spirit = spirits[index % MOST_SPIRITS];
      spirit.strike = 0;
      spirit.target.set(x, 1, z);
      return spirit;
    },
    // The hands race back, on a clock this wide.
    turnBack({ x, y, z }, size) {
      Object.assign(clock, { age: 0, size });
      clock.spot.set(x, y, z);
    },
    clear() {
      for (const spirit of spirits) Object.assign(spirit, { size: 0, strike: Infinity });
      Object.assign(clock, { age: Infinity, size: 0 });
      for (const mesh of meshes) show(mesh, 0);
    },
    update(delta, hero, foes, { spirits: wanted, isAhead }) {
      time.value += delta;
      drawFlames(foes);
      drawSpirits(delta, hero, wanted);
      drawClock(delta, hero, isAhead);
    },
    // How many there are to see, for tests.
    count: () => ({ flames: flameMesh.count, spirits: spiritMesh.count, clocks: clockMesh.count }),
    setPrewarmVisible(visible) {
      place.position.set(0, visible ? -100 : 0, 0);
      for (const mesh of meshes) {
        put(mesh, 0);
        show(mesh, visible ? 1 : 0);
      }
    },
  };
}
