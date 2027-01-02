import * as THREE from 'three';
import { MOST_STONES } from '../game/style-berserker.js';

// The axes and rocks a Berserker fights with, wherever they are right now: in the
// air, on the floor, on the way home, rolling, or left standing by a jump. Each kind
// is one instanced mesh that is built once. Nothing here affects a fight:
// style-berserker.js says what happens, and when.

const MOST_AXES = 44;
const MOST_BOULDERS = 2;
const HAND_HEIGHT = 1.25;
const CHEST_HEIGHT = 1.1;
const SPIN = 22;
// From one end to the other. A little larger than the one in the hand, so they read.
const AXE_LENGTH = 1.25;
const RISE_SECONDS = 0.22;
const SINK_SECONDS = 0.35;
const STONE_HEIGHT = 1;

// The gray stripe in the picture that the axe wears, light at the top. A rock is
// painted with it, so both share a material and a shader.
const STONE = Object.freeze({ u: 0.55, top: 0.28, bottom: 0.48 });

// A lump with flat sides, a little different on each.
function buildRock() {
  const geometry = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
  const { position, uv } = geometry.attributes;
  const point = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index);
    // The same corner always moves the same way, so no gaps open.
    const dent = Math.sin(point.x * 7.3 + point.y * 3.1) * Math.cos(point.z * 5.7 - point.y * 2.3);
    point.multiplyScalar(1 + dent * 0.16);
    position.setXYZ(index, point.x, point.y * 0.88, point.z);
    uv.setXY(index, STONE.u, THREE.MathUtils.lerp(STONE.bottom, STONE.top, (point.y + 1) / 2));
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Centered on its middle, with the handle along y.
function buildAxe(model) {
  model.updateMatrixWorld(true);
  let source = null;
  // Without the lines that glow on some.
  model.traverse((part) => { if (part.isMesh && part.material.map) source ??= part; });
  const geometry = source.geometry.clone();
  // The model comes packed into whole numbers, which have no room for being moved.
  for (const name of ['position', 'normal']) {
    const packed = geometry.attributes[name];
    const values = Array.from({ length: packed.count }, (_, index) => [packed.getX(index), packed.getY(index), packed.getZ(index)]);
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values.flat(), 3));
  }
  geometry.applyMatrix4(source.matrixWorld);
  geometry.computeBoundingBox();
  geometry.translate(...geometry.boundingBox.getCenter(new THREE.Vector3()).negate().toArray());
  const { min, max } = geometry.boundingBox;
  geometry.scale(...Array(3).fill(AXE_LENGTH / (max.y - min.y)));
  return { geometry, material: source.material };
}

const ease = (share) => share * share;

const USUAL_AXE = 'axe';

// `modelOf` gives the model of an axe by its name. `finish` turns its material into the
// one that flies. The rocks wear that of the usual axe.
export function createBerserkerProps({ parent, modelOf, finish }) {
  const kinds = new Map();
  const axeOf = (name) => {
    if (!kinds.has(name)) {
      const { geometry, material } = buildAxe(modelOf(name));
      kinds.set(name, { geometry, material: finish(material) });
    }
    return kinds.get(name);
  };
  const { geometry, material: surface } = axeOf(USUAL_AXE);
  const build = (shape, count, name) => {
    const mesh = new THREE.InstancedMesh(shape, surface, count);
    mesh.name = name;
    mesh.count = 0;
    mesh.visible = false;
    // They are all over the room, and only a few at a time.
    mesh.frustumCulled = false;
    mesh.userData.castsNoShade = true;
    parent.add(mesh);
    return mesh;
  };
  const axeMesh = build(geometry, MOST_AXES, 'style-axes');
  const rockMesh = build(buildRock(), MOST_BOULDERS + MOST_STONES, 'style-rocks');

  const axes = Array.from({ length: MOST_AXES }, () => ({
    id: 0, way: null, age: 0, delay: 0, seconds: 0, turn: 0, big: 1, victim: null, from: new THREE.Vector3(), to: new THREE.Vector3(),
  }));
  const boulders = Array.from({ length: MOST_BOULDERS }, () => ({
    line: null, age: 0, seconds: 0, size: 1,
  }));
  let isAxeDirty = false;

  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const lean = new THREE.Euler(0, 0, 0, 'YXZ');
  const turned = new THREE.Quaternion();
  const put = (mesh, index, scale, tall = 1) => mesh.setMatrixAt(index, matrix.compose(place, turned.setFromEuler(lean), size.set(scale, scale * tall, scale)));

  const find = (id) => axes.find((axe) => axe.way && axe.id === id);
  // Whichever has been out longest makes room.
  const free = () => axes.find(({ way }) => !way) ?? axes.reduce((oldest, axe) => (axe.id < oldest.id ? axe : oldest));

  function send(axe, way, from, to, seconds, { delay = 0, victim = null } = {}) {
    axe.from.copy(from);
    axe.to.copy(to);
    Object.assign(axe, { way, seconds, delay, victim, age: 0, turn: Math.atan2(to.x - from.x, to.z - from.z) });
    isAxeDirty = true;
  }

  // Lets go of whoever it was thrown at, too.
  const putAway = (axe) => Object.assign(axe, { way: null, victim: null });

  // Where this axe is now, and which way it is turned. False when it is not there.
  function poseAxe(axe, hero) {
    const { way, from, to, turn, victim } = axe;
    if (way === 'lying') {
      // The blade is in the floor, and the handle sticks out.
      const settle = Math.max(0, 1 - axe.age * 5);
      place.set(to.x, 0.4 + settle * 0.25, to.z);
      lean.set(Math.PI - 0.5 + settle * 0.6, axe.id * 2.4, 0);
      return true;
    }
    const age = axe.age - axe.delay;
    if (age < 0) return false;
    const share = Math.min(1, age / Math.max(0.01, axe.seconds - axe.delay));
    if (way === 'out' && victim && !victim.dead) to.set(victim.root.position.x, CHEST_HEIGHT, victim.root.position.z);
    if (way === 'home') to.set(hero.x, HAND_HEIGHT, hero.z);
    // Going home, they tear loose and then come faster and faster.
    const along = way === 'home' ? ease(share) : share;
    place.lerpVectors(from, to, along);
    place.y += Math.sin(along * Math.PI) * (way === 'home' ? 0.35 : 0.2);
    lean.set(age * SPIN * (way === 'home' ? -1 : 1), turn, 0);
    return true;
  }

  function drawAxes(delta, hero) {
    let count = 0;
    let isMoving = false;
    for (const axe of axes) {
      if (!axe.way) continue;
      axe.age += delta;
      if (axe.way !== 'lying' || axe.age < 0.3) isMoving = true;
      if (axe.way !== 'lying' && axe.age >= axe.seconds) {
        // The rules say where one that was thrown lands, or takes it along again.
        if (axe.way === 'home' || axe.age > axe.seconds + 0.5) putAway(axe);
      }
      if (!axe.way || !poseAxe(axe, hero)) continue;
      put(axeMesh, count, axe.big);
      count += 1;
    }
    axeMesh.count = count;
    axeMesh.visible = count > 0;
    if (isMoving || isAxeDirty) axeMesh.instanceMatrix.needsUpdate = true;
    isAxeDirty = false;
  }

  // Broken out of the floor, each a little different, and back into it when its time is up.
  function poseStone({ id, x, z, age, left }) {
    const up = Math.min(1, age / RISE_SECONDS, left / SINK_SECONDS);
    place.set(x, STONE_HEIGHT * (up - 0.5), z);
    lean.set(0.16 * Math.sin(id * 2.1), id * 1.7, 0.16 * Math.cos(id * 3.3));
  }

  function drawRocks(delta, stones) {
    let count = 0;
    for (const boulder of boulders) {
      const { line } = boulder;
      if (!line) continue;
      boulder.age += delta;
      const along = boulder.seconds > 0 ? boulder.age / boulder.seconds : 1;
      // It shatters there.
      if (along >= 1) {
        boulder.line = null;
        continue;
      }
      const grown = Math.min(1, 0.35 + boulder.age / RISE_SECONDS);
      const radius = boulder.size * grown;
      place.set(line.x0 + (line.x1 - line.x0) * along, radius * 0.86, line.z0 + (line.z1 - line.z0) * along);
      const length = Math.hypot(line.x1 - line.x0, line.z1 - line.z0);
      lean.set((along * length) / boulder.size, Math.atan2(line.x1 - line.x0, line.z1 - line.z0), 0);
      put(rockMesh, count, radius);
      count += 1;
    }
    for (const stone of stones) {
      poseStone(stone);
      put(rockMesh, count, 0.4 + (stone.id % 3) * 0.06, 1.7);
      count += 1;
    }
    rockMesh.count = count;
    rockMesh.visible = count > 0;
    if (count > 0) rockMesh.instanceMatrix.needsUpdate = true;
  }

  const spotFrom = new THREE.Vector3();
  const spotTo = new THREE.Vector3();

  return {
    // Which axe is thrown from now on: the one that the hero holds, or the usual one.
    throwing(name) { Object.assign(axeMesh, axeOf(name ?? USUAL_AXE)); },
    axeThrown({ id, target, delay, seconds, isLucky }, hero) {
      const axe = free();
      axe.id = id;
      axe.big = isLucky ? 1.5 : 1;
      send(axe, 'out', spotFrom.set(hero.x, HAND_HEIGHT, hero.z), spotTo.set(target.root.position.x, CHEST_HEIGHT, target.root.position.z), seconds, { delay, victim: target });
    },
    axeLanded({ id, x, z }) {
      const axe = find(id) ?? Object.assign(free(), { id, big: 1 });
      send(axe, 'lying', spotFrom, spotTo.set(x, 0, z), 0);
    },
    axeGone({ id }) {
      const axe = find(id);
      if (axe) putAway(axe);
      isAxeDirty = true;
    },
    axesHome({ axes: spots, seconds }) {
      for (const { id, x, z } of spots) {
        const axe = find(id) ?? Object.assign(free(), { id, big: 1 });
        send(axe, 'home', spotFrom.set(x, 0.5, z), spotTo, seconds);
      }
    },
    axesOut({ axes: spots, seconds }, hero) {
      for (const { id, x, z } of spots) {
        const axe = find(id) ?? Object.assign(free(), { id, big: 1 });
        send(axe, 'out', spotFrom.set(hero.x, HAND_HEIGHT, hero.z), spotTo.set(x, 0.7, z), seconds);
      }
    },
    boulder({ line, seconds, width }) {
      const boulder = boulders.find((entry) => !entry.line) ?? boulders[0];
      Object.assign(boulder, { line, seconds, age: 0, size: width * 0.42 });
    },
    clear() {
      axes.forEach(putAway);
      for (const boulder of boulders) boulder.line = null;
      // Nothing may draw them again, when the run is over.
      for (const mesh of [axeMesh, rockMesh]) Object.assign(mesh, { count: 0, visible: false });
      isAxeDirty = true;
    },
    // `stones` are those that the rules of a fight leave standing.
    update(delta, hero, stones = []) {
      drawAxes(delta, hero);
      drawRocks(delta, stones);
    },
    // How many there are to see, for tests.
    count: () => ({ axes: axeMesh.count, rocks: rockMesh.count }),
    setPrewarmVisible(visible) {
      for (const mesh of [axeMesh, rockMesh]) {
        place.set(0, -100, 0);
        lean.set(0, 0, 0);
        put(mesh, 0, 1);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.count = visible ? 1 : 0;
        mesh.visible = visible;
      }
    },
  };
}
