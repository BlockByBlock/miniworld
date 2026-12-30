import * as THREE from 'three';
import { freezePose } from './frozen-pose.js';
import {
  box, createLightMesh, join, paintLight, rod,
} from './ultimate-props.js';

// What a Beastmaster hunts with: iron jaws around whoever is held, the net over them,
// the log on its ropes, the great crossbow and its bolts, and a herd of ghosts. Each
// kind is one instanced mesh that is built once. Nothing here affects a fight:
// style-beastmaster.js says who is held, and who gets hit.

const MOST_TRAPS = 20;
const MOST_LOGS = 3;
const MOST_BOLTS = 9;
const MOST_HERDS = 2;
const HERD = 9;
const SNAP_SECONDS = 0.09;
const SHUT = 1.25;
const OPEN_SECONDS = 0.25;
// How long an open trap waits for somebody before it is gone.
const UNSPRUNG_SECONDS = 0.6;
const NET_SECONDS = 0.24;
const NET_HEIGHT = 3.6;
const ROPE = 5.6;
const LOG_HEIGHT = 1.05;
const LOG_FROM = -1.2;
const LOG_BEYOND_SECONDS = 0.45;
const BOLT_HEIGHT = 1.15;
// The big bolt of a plain shot is this wide.
const BOLT_WIDTH = 1.4;
const BOW_FALL_SECONDS = 0.2;
const BOW_AHEAD = 0.95;
const KICK_SECONDS = 0.22;
const HERD_METERS = 25;
const HERD_WIDTH = 9.5;
const BULL_HEIGHT = 1.75;

const LOOKS = {
  jaw: { color: 0xe6e9f2, deep: 0x353a48, vein: 0xffb070, veins: 0.12, solid: 1, grain: 0.5 },
  plate: { color: 0xb8bccb, deep: 0x282c38, vein: 0xffa050, veins: 0.4, solid: 1, grain: 0.5 },
  net: { color: 0xf4e4bc, deep: 0x7a5c34, vein: 0xffffff, veins: 0.1, solid: 1 },
  log: { color: 0xd09a5c, deep: 0x3e220e, vein: 0xf0c080, veins: 0.35, solid: 1, grain: 0.9 },
  bow: { color: 0xffd890, deep: 0x6a3c10, vein: 0xfff4cc, veins: 0.45, solid: 0.96, grain: 0.5 },
  bolt: { color: 0xfff2cc, deep: 0xb87a24, vein: 0xffffff, veins: 0.4, solid: 0.96 },
  herd: { color: 0xc4ffe4, deep: 0x178a5c, vein: 0xf0fff8, veins: 0.5, solid: 0.45, grain: 0.35 },
};

// --- shapes ----------------------------------------------------------------------

// Half of a trap lying open along +z, hinged on the x axis, with its teeth up.
function jawShape() {
  const teeth = Array.from({ length: 7 }, (_, index) => {
    const turn = ((index + 0.5) / 7 - 0.5) * Math.PI * 0.94;
    return new THREE.ConeGeometry(0.055, 0.2, 4).translate(Math.sin(turn) * 0.52, 0.13, Math.cos(turn) * 0.52);
  });
  return join([new THREE.TorusGeometry(0.52, 0.05, 4, 12, Math.PI).rotateX(Math.PI / 2), ...teeth]);
}

const plateShape = () => join([
  rod(0.2, 0.24, 0.07, 8),
  box(1.3, 0.06, 0.1),
  rod(0.09, 0.09, 0.14, 5).translate(0.6, 0.03, 0),
  rod(0.09, 0.09, 0.14, 5).translate(-0.6, 0.03, 0),
]);

// A rope from one point to another, without ends.
function rope(from, to, thickness, sides = 3) {
  const [start, end] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const way = end.clone().sub(start);
  return new THREE.CylinderGeometry(thickness, thickness, way.length(), sides, 1, true)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()))
    .translate(...start.add(end).multiplyScalar(0.5).toArray());
}

// Thrown over somebody, one meter high and one meter from the middle to the edge.
function netShape() {
  const [AROUND, UP] = [10, 5];
  const knot = (step, level) => {
    const turn = ((step + (level % 2) * 0.5) / AROUND) * Math.PI * 2;
    const share = level / UP;
    const reach = Math.cos(share * Math.PI * 0.5) ** 0.7 * (level === 0 ? 1.12 : 1);
    return [Math.sin(turn) * reach, Math.sin(share * Math.PI * 0.5), Math.cos(turn) * reach];
  };
  const ropes = [];
  for (let level = 0; level < UP; level += 1) {
    for (let step = 0; step < AROUND; step += 1) {
      // Slanted both ways, so that the holes are diamonds.
      const other = level % 2 === 0 ? step - 1 : step + 1;
      ropes.push(rope(knot(step, level), knot(step, level + 1), 0.022), rope(knot(step, level), knot(other, level + 1), 0.022));
    }
  }
  const weights = Array.from({ length: AROUND }, (_, step) => new THREE.OctahedronGeometry(0.06).translate(...knot(step, 0)));
  return join([...ropes, ...weights]);
}

// It hangs from the point it swings around, and hits with its end, along z.
function logShape() {
  const ring = (z) => new THREE.TorusGeometry(0.45, 0.05, 4, 10).translate(0, -ROPE, z);
  return join([
    rod(0.4, 0.44, 3.4, 9).rotateX(Math.PI / 2).translate(0, -ROPE, 0),
    rod(0.13, 0.17, 0.5, 5).rotateZ(0.9).translate(0.5, -ROPE + 0.3, 0.3),
    rod(0.1, 0.14, 0.4, 5).rotateZ(-1).translate(-0.48, -ROPE + 0.26, -0.7),
    ring(1.1), ring(-1.1),
    rope([0, 0, 0], [0, -ROPE + 0.4, 1.1], 0.045, 4), rope([0, 0, 0], [0, -ROPE + 0.4, -1.1], 0.045, 4),
  ]);
}

// As long as a man is tall, flying along z.
const boltShape = () => join([
  rod(0.055, 0.055, 1.7, 6).rotateX(Math.PI / 2),
  new THREE.ConeGeometry(0.17, 0.5, 4).rotateX(Math.PI / 2).translate(0, 0, 1.05),
  ...[0, 1, 2].map((side) => box(0.02, 0.26, 0.42, 0, 0.14, -0.68).rotateZ((side / 3) * Math.PI * 2)),
]);

// Standing on three legs, with a bolt on it, and aimed along z.
function bowShape() {
  const arm = (side) => [
    rod(0.06, 0.09, 0.95, 5).rotateZ(Math.PI / 2 - side * 0.12).translate(side * 0.5, 0.06, 0.72),
    rod(0.04, 0.06, 0.8, 5).rotateZ(Math.PI / 2).rotateY(side * 0.55).translate(side * 1.26, 0.1, 0.5),
    new THREE.OctahedronGeometry(0.09).translate(side * 1.6, 0.1, 0.28),
    rope([side * 1.6, 0.1, 0.28], [0, 0.14, -0.35], 0.016, 3),
  ];
  const leg = (x, z) => rope([0, -0.1, 0.1], [x, -1.02, z], 0.06, 5);
  return join([
    box(0.2, 0.2, 2.1, 0, 0, 0),
    box(0.3, 0.3, 0.26, 0, 0, 0.7),
    box(0.26, 0.3, 0.4, 0, -0.06, -0.85),
    ...arm(1), ...arm(-1),
    leg(0.6, 0.6), leg(-0.6, 0.6), leg(0, -0.75),
    boltShape().translate(0, 0.17, 0.25),
  ]).translate(0, 1.05, 0);
}

const easeOut = (share) => 1 - (1 - share) ** 2;

export function createHuntProps({ parent, noise }) {
  const time = { value: 0 };
  const build = (name, shape, most, look = name) => {
    const { mesh, uniforms } = createLightMesh({ shape, most, noise, time });
    mesh.name = `hunt-${name}`;
    mesh.count = 0;
    paintLight(uniforms, LOOKS[look]);
    parent.add(mesh);
    return mesh;
  };
  const jawMesh = build('jaw', jawShape(), MOST_TRAPS * 2);
  const plateMesh = build('plate', plateShape(), MOST_TRAPS);
  const netMesh = build('net', netShape(), MOST_TRAPS);
  const logMesh = build('log', logShape(), MOST_LOGS);
  const boltMesh = build('bolt', boltShape(), MOST_BOLTS);
  const bowMesh = build('bow', bowShape(), 1);
  // Come later, see `buildHerd`: one with its legs together, and one in the middle of a leap.
  const herdMeshes = [0, 1].map((pose) => build(`herd-${pose}`, new THREE.BufferGeometry(), MOST_HERDS * HERD, 'herd'));
  const meshes = [jawMesh, plateMesh, netMesh, logMesh, boltMesh, bowMesh, ...herdMeshes];

  // Everyone in a trap: how long ago it snapped, and whether it is a net.
  const held = new Map();
  const logs = Array.from({ length: MOST_LOGS }, () => ({ age: Infinity, seconds: 1, x: 0, z: 0, side: 1, size: 1 }));
  const bolts = Array.from({ length: MOST_BOLTS }, () => ({ age: Infinity, seconds: 1, line: null, size: 1, turn: 0 }));
  const herds = Array.from({ length: MOST_HERDS }, () => ({ age: Infinity, x: 0, z: 0, turn: 0, from: 0, seconds: 0, pace: 1 }));
  // Where each of a herd runs: to the side, how far behind, and how large.
  const RUNNERS = Array.from({ length: HERD }, (_, index) => ({
    side: ((index * 5) % HERD) / (HERD - 1) - 0.5, behind: (index % 3) * 1.7 + ((index * 7) % 5) * 0.22, size: 0.92 + ((index * 3) % 5) * 0.07, beat: index * 1.9,
  }));
  const bow = { size: 0, age: 0, kick: Infinity };
  const place = new THREE.Object3D();
  place.rotation.order = 'YXZ';
  let next = 0;

  function put(mesh, index) {
    place.updateMatrix();
    mesh.setMatrixAt(index, place.matrix);
  }
  function show(mesh, count) {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
  }
  const oldest = (all) => all.reduce((first, one) => (one.age > first.age ? one : first));

  function drawTraps(delta) {
    let [jaws, plates, nets] = [0, 0, 0];
    for (const [enemy, trap] of held) {
      trap.age += delta;
      const { root, height, trapTimer } = enemy;
      const isHeld = trapTimer > 0 && !enemy.dead;
      if (isHeld) trap.wasHeld = true;
      if (!root.visible || (!isHeld && (trap.wasHeld || trap.age > UNSPRUNG_SECONDS))) {
        held.delete(enemy);
        continue;
      }
      const { x, y, z } = root.position;
      // It lets go a moment before the end.
      const left = trap.wasHeld ? Math.min(1, trapTimer / OPEN_SECONDS) : 1;
      if (trap.isNet) {
        if (nets === MOST_TRAPS) continue;
        const fallen = Math.min(1, trap.age / NET_SECONDS);
        const wide = (0.62 + height * 0.2) * (1.5 - easeOut(fallen) * 0.5);
        place.position.set(x, y + (1 - fallen) * NET_HEIGHT, z);
        place.rotation.set(0, trap.turn, 0);
        place.scale.set(wide * left, Math.max(0.05, height * 1.06 * left), wide * left);
        put(netMesh, nets);
        nets += 1;
        continue;
      }
      if (plates === MOST_TRAPS) continue;
      const shut = Math.min(1, Math.max(0, trap.age / SNAP_SECONDS)) * SHUT * left;
      place.position.set(x, y + 0.12, z);
      place.scale.setScalar(1.15 + height * 0.34);
      place.rotation.set(0, trap.turn, 0);
      put(plateMesh, plates);
      plates += 1;
      for (const half of [0, Math.PI]) {
        place.rotation.set(-shut, trap.turn + half, 0);
        put(jawMesh, jaws);
        jaws += 1;
      }
    }
    show(jawMesh, jaws);
    show(plateMesh, plates);
    show(netMesh, nets);
  }

  function drawLogs(delta) {
    let count = 0;
    for (const log of logs) {
      log.age += delta;
      const share = log.age / log.seconds;
      const beyond = (log.age - log.seconds) / LOG_BEYOND_SECONDS;
      if (beyond >= 1) continue;
      const angle = share < 1 ? LOG_FROM * (1 - share * share) : -LOG_FROM * 0.85 * easeOut(beyond);
      place.position.set(log.x, (ROPE + LOG_HEIGHT) * log.size - (log.size - 1) * 0.6, log.z);
      place.rotation.set(-angle, (log.side * Math.PI) / 2, 0);
      place.scale.setScalar(log.size * Math.min(1, share * 5, beyond > 0 ? (1 - beyond) * 4 : 1));
      put(logMesh, count);
      count += 1;
    }
    show(logMesh, count);
  }

  function drawBolts(delta) {
    let count = 0;
    for (const bolt of bolts) {
      bolt.age += delta;
      const share = bolt.age / bolt.seconds;
      if (share >= 1 || !bolt.line) continue;
      const { x0, z0, x1, z1 } = bolt.line;
      place.position.set(x0 + (x1 - x0) * share, BOLT_HEIGHT + (bolt.size - 1) * 0.25, z0 + (z1 - z0) * share);
      place.rotation.set(0, bolt.turn, bolt.age * 14);
      place.scale.set(bolt.size, bolt.size, bolt.size * 1.25);
      put(boltMesh, count);
      count += 1;
    }
    show(boltMesh, count);
  }

  // It falls out of the sky, stands in front of the hero, and kicks back with every shot.
  function drawBow(delta, hero, isUp) {
    if (isUp) bow.age += delta;
    bow.size = isUp ? 1 : Math.max(0, bow.size - delta * 6);
    if (bow.size === 0) bow.age = 0;
    bow.kick += delta;
    if (bow.size > 0) {
      const kick = bow.kick < KICK_SECONDS ? Math.sin((bow.kick / KICK_SECONDS) ** 0.5 * Math.PI) : 0;
      const yaw = hero.rotation.y;
      const ahead = BOW_AHEAD - kick * 0.3;
      place.position.set(hero.position.x + Math.sin(yaw) * ahead, hero.position.y + 0.12 + Math.max(0, 1 - bow.age / BOW_FALL_SECONDS) * 7, hero.position.z + Math.cos(yaw) * ahead);
      place.rotation.set(-kick * 0.16, yaw, 0);
      place.scale.setScalar(1.18 * bow.size);
      put(bowMesh, 0);
    }
    show(bowMesh, bow.size > 0 ? 1 : 0);
  }

  function drawHerds(delta) {
    const counts = [0, 0];
    for (const herd of herds) {
      herd.age += delta;
      const last = herd.seconds + HERD_METERS / herd.pace;
      if (herd.age >= last) continue;
      for (const { side, behind, size, beat } of RUNNERS) {
        const along = herd.from + (herd.age - herd.seconds) * herd.pace - behind;
        const across = side * HERD_WIDTH;
        const step = Math.sin(herd.age * 15 + beat);
        place.position.set(
          herd.x + Math.sin(herd.turn) * along + Math.cos(herd.turn) * across, 0.1 + Math.abs(step) * 0.34, herd.z + Math.cos(herd.turn) * along - Math.sin(herd.turn) * across,
        );
        place.rotation.set(step * 0.15, herd.turn, 0);
        place.scale.setScalar(size * Math.min(1, herd.age * 6, (last - herd.age) * 5));
        const pose = step > 0 ? 1 : 0;
        put(herdMeshes[pose], counts[pose]);
        counts[pose] += 1;
      }
    }
    herdMeshes.forEach((mesh, pose) => show(mesh, counts[pose]));
  }

  function hold(enemy, { isNet = false, age = 0 } = {}) {
    next += 1;
    held.set(enemy, { age, isNet, wasHeld: false, turn: 0.35 + (next % 5) * 0.5 });
  }

  return {
    // Out of the model of a bull and one of its clips. It takes a moment, so it waits
    // until the village is open.
    buildHerd({ scene, clip }) {
      herdMeshes.forEach((mesh, pose) => {
        mesh.geometry = join(freezePose({ scene, clip, time: clip.duration * (pose === 0 ? 0.12 : 0.55), height: BULL_HEIGHT }).parts);
      });
    },
    // It lies open at somebody's feet for so many seconds, and then it snaps.
    setTrap(enemy, seconds) {
      hold(enemy, { age: -seconds });
    },
    snap(enemy) {
      const trap = held.get(enemy);
      if (!trap || trap.isNet || trap.age > 0) hold(enemy);
      else trap.age = 0;
    },
    throwNet(enemies) {
      for (const enemy of enemies) hold(enemy, { isNet: true });
    },
    // `side` is where it comes from, and it is there after `seconds`.
    swing({ x, z }, { seconds, side, size }) {
      Object.assign(oldest(logs), { age: 0, seconds, x, z, side, size });
    },
    shoot({ line, seconds, width }) {
      const { x0, z0, x1, z1 } = line;
      Object.assign(oldest(bolts), { age: 0, seconds, line, size: 1 + (width / BOLT_WIDTH - 1) * 0.8, turn: Math.atan2(x1 - x0, z1 - z0) });
      bow.kick = 0;
    },
    run({ x, z }, { turn, from, seconds, pace }) {
      Object.assign(oldest(herds), { age: 0, x, z, turn, from, seconds, pace });
    },
    clear() {
      held.clear();
      for (const one of [...logs, ...bolts, ...herds]) one.age = Infinity;
      Object.assign(bow, { size: 0, age: 0, kick: Infinity });
      for (const mesh of meshes) show(mesh, 0);
    },
    update(delta, hero, isBowUp) {
      time.value += delta;
      drawTraps(delta);
      drawLogs(delta);
      drawBolts(delta);
      drawBow(delta, hero, isBowUp);
      drawHerds(delta);
    },
    // How many there are to see, for tests.
    count: () => ({
      traps: plateMesh.count, nets: netMesh.count, logs: logMesh.count, bolts: boltMesh.count, bows: bowMesh.count, herd: herdMeshes[0].count + herdMeshes[1].count,
    }),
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
