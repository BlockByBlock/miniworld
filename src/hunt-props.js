import * as THREE from 'three';
import { freezePose } from './frozen-pose.js';
import {
  box, createLightMesh, join, paintLight, rod,
} from './ultimate-props.js';

// What a Beastmaster hunts with: the hawk above the hero, the great crossbow and its
// bolts, and a herd of ghosts. Each kind is one instanced mesh that is built once.
// Nothing here affects a fight: style-beastmaster.js says who gets hit.

const MOST_BOLTS = 9;
const MOST_HERDS = 2;
const HERD = 9;
// The hawk circles this high above the hero, and this far from the middle.
const CIRCLE_HEIGHT = 3.1;
const CIRCLE_RADIUS = 1.9;
const CIRCLE_TURN = 1.25;
const CLIMB_SECONDS = 0.55;
// How high above the floor it strikes.
const STRIKE_HEIGHT = 0.9;
const HAWK_SIZE = 1.15;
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
  hawk: { color: 0x8a5524, deep: 0x2c1508, vein: 0xffd890, veins: 0.18, solid: 1, grain: 1.4 },
  wing: { color: 0xa87038, deep: 0x3a1c0a, vein: 0xfff0c8, veins: 0.3, solid: 1, grain: 1.1 },
  crest: { color: 0xfff6e0, deep: 0xc09a68, vein: 0xffffff, veins: 0.1, solid: 1, grain: 0.8 },
  bow: { color: 0xffd890, deep: 0x6a3c10, vein: 0xfff4cc, veins: 0.45, solid: 0.96, grain: 0.5 },
  bolt: { color: 0xfff2cc, deep: 0xb87a24, vein: 0xffffff, veins: 0.4, solid: 0.96 },
  herd: { color: 0xc4ffe4, deep: 0x178a5c, vein: 0xf0fff8, veins: 0.5, solid: 0.45, grain: 0.35 },
};

// --- shapes ----------------------------------------------------------------------

// A feather or a whole wing, cut out of a thin sheet and lying on the floor. The points
// are [out to the side, forward].
const sheet = (points, thickness) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: thickness, bevelEnabled: false })
  .translate(0, 0, -thickness / 2).rotateX(Math.PI / 2);

// The hawk looks along z. Its body and its tail, and what is light on it: head, breast,
// the band across the tail, and the talons.
const hawkShape = () => join([
  new THREE.IcosahedronGeometry(1, 1).scale(0.13, 0.12, 0.34),
  ...[-0.36, -0.12, 0.12, 0.36].map((side) => sheet([[-0.035, 0], [-0.06, -0.42], [0, -0.48], [0.06, -0.42], [0.035, 0]], 0.02).rotateY(-side).translate(side * 0.12, 0.02, -0.26)),
]);
const crestShape = () => join([
  new THREE.IcosahedronGeometry(0.105, 1).translate(0, 0.07, 0.36),
  new THREE.ConeGeometry(0.045, 0.16, 5).rotateX(Math.PI / 2 + 0.5).translate(0, 0.045, 0.49),
  new THREE.IcosahedronGeometry(1, 1).scale(0.105, 0.08, 0.22).translate(0, -0.06, 0.1),
  ...[-1, 1].map((side) => new THREE.ConeGeometry(0.035, 0.17, 4).rotateX(Math.PI - 0.5).translate(side * 0.07, -0.17, -0.04)),
]);
// One wing in two parts, so that it folds. Both sides are the same, so the other wing is
// this one turned over.
const innerWingShape = () => sheet([[0, 0.13], [0.42, 0.2], [0.44, -0.2], [0.2, -0.26], [0, -0.2]], 0.035);
const outerWingShape = () => join([
  sheet([[0, 0.2], [0.3, 0.12], [0.42, -0.02], [0.3, -0.12], [0, -0.2]], 0.028),
  // Its tip is spread like fingers.
  ...[0, 1, 2, 3, 4].map((finger) => sheet([[0, 0.035], [0.34 - finger * 0.035, 0.012], [0.38 - finger * 0.035, -0.02], [0, -0.04]], 0.018)
    .rotateY(-0.16 + finger * 0.3).translate(0.29 - finger * 0.035, 0, 0.08 - finger * 0.055)),
]);

// A rope from one point to another, without ends.
function rope(from, to, thickness, sides = 3) {
  const [start, end] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const way = end.clone().sub(start);
  return new THREE.CylinderGeometry(thickness, thickness, way.length(), sides, 1, true)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()))
    .translate(...start.add(end).multiplyScalar(0.5).toArray());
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

// From one direction to another, the short way round, by a share of it.
const turnTo = (from, to, share) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, share);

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
  const hawkMesh = build('hawk', hawkShape(), 1);
  const crestMesh = build('crest', crestShape(), 1);
  const innerWingMesh = build('inner-wing', innerWingShape(), 2, 'wing');
  const outerWingMesh = build('outer-wing', outerWingShape(), 2, 'wing');
  const boltMesh = build('bolt', boltShape(), MOST_BOLTS);
  const bowMesh = build('bow', bowShape(), 1);
  // Come later, see `buildHerd`: one with its legs together, and one in the middle of a leap.
  const herdMeshes = [0, 1].map((pose) => build(`herd-${pose}`, new THREE.BufferGeometry(), MOST_HERDS * HERD, 'herd'));
  const meshes = [hawkMesh, crestMesh, innerWingMesh, outerWingMesh, boltMesh, bowMesh, ...herdMeshes];

  // Where the hawk is and what it is up to: it circles, or it is on its way down to `prey`
  // from where it was, or up again.
  const hawk = {
    size: 0, turn: 0, beat: 0, age: Infinity, seconds: 1, prey: null, spot: new THREE.Vector3(), from: new THREE.Vector3(), aim: new THREE.Vector3(), isDown: false,
  };
  const goal = new THREE.Vector3();
  const bolts = Array.from({ length: MOST_BOLTS }, () => ({ age: Infinity, seconds: 1, line: null, size: 1, turn: 0 }));
  const herds = Array.from({ length: MOST_HERDS }, () => ({ age: Infinity, x: 0, z: 0, turn: 0, from: 0, seconds: 0, pace: 1 }));
  // Where each of a herd runs: to the side, how far behind, and how large.
  const RUNNERS = Array.from({ length: HERD }, (_, index) => ({
    side: ((index * 5) % HERD) / (HERD - 1) - 0.5, behind: (index % 3) * 1.7 + ((index * 7) % 5) * 0.22, size: 0.92 + ((index * 3) % 5) * 0.07, beat: index * 1.9,
  }));
  const bow = { size: 0, age: 0, kick: Infinity };
  const place = new THREE.Object3D();
  place.rotation.order = 'YXZ';
  // The hawk's body, with a shoulder and an elbow on each side.
  const body = new THREE.Object3D();
  body.rotation.order = 'YXZ';
  const wings = [0, Math.PI].map((over) => {
    const [side, shoulder, elbow] = [new THREE.Object3D(), new THREE.Object3D(), new THREE.Object3D()];
    side.rotation.z = over;
    shoulder.position.x = 0.07;
    elbow.position.x = 0.42;
    body.add(side.add(shoulder.add(elbow)));
    return { shoulder, elbow, lift: over === 0 ? 1 : -1 };
  });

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

  // `flap` goes from -1 to 1, and `fold` from spread wide to pulled in for a dive.
  function drawHawk(flap, fold, pitch, roll) {
    body.position.copy(hawk.spot);
    body.rotation.set(pitch, hawk.turn, roll);
    body.scale.setScalar(HAWK_SIZE * hawk.size);
    for (const { shoulder, elbow, lift } of wings) {
      // Turned over, so up is down on the other side.
      shoulder.rotation.set(0, fold * 0.75, lift * (0.12 + flap * 0.55 + fold * 0.45));
      elbow.rotation.set(0, fold * 1.1, lift * (-0.1 + flap * 0.4));
    }
    body.updateMatrixWorld(true);
    hawkMesh.setMatrixAt(0, body.matrixWorld);
    crestMesh.setMatrixAt(0, body.matrixWorld);
    wings.forEach(({ shoulder, elbow }, index) => {
      innerWingMesh.setMatrixAt(index, shoulder.matrixWorld);
      outerWingMesh.setMatrixAt(index, elbow.matrixWorld);
    });
  }

  function flyHawk(delta, hero, isHere) {
    const wasGone = hawk.size === 0;
    hawk.size = Math.min(1, Math.max(0, hawk.size + (isHere ? delta : -delta) * 4));
    for (const mesh of [hawkMesh, crestMesh]) show(mesh, hawk.size > 0 ? 1 : 0);
    for (const mesh of [innerWingMesh, outerWingMesh]) show(mesh, hawk.size > 0 ? 2 : 0);
    if (hawk.size === 0) return;
    hawk.beat += delta;
    hawk.age += delta;
    const angle = hawk.beat * CIRCLE_TURN;
    goal.set(hero.position.x + Math.sin(angle) * CIRCLE_RADIUS, hero.position.y + CIRCLE_HEIGHT + Math.sin(hawk.beat * 1.7) * 0.18, hero.position.z + Math.cos(angle) * CIRCLE_RADIUS);
    if (wasGone) hawk.spot.copy(goal);
    const share = hawk.age / hawk.seconds;
    if (share < 1) {
      // Faster and faster, and it follows whoever it is after.
      if (hawk.prey && !hawk.prey.dead) hawk.aim.set(hawk.prey.root.position.x, hawk.prey.root.position.y + STRIKE_HEIGHT, hawk.prey.root.position.z);
      hawk.spot.lerpVectors(hawk.from, hawk.aim, share ** 1.7);
      hawk.turn = Math.atan2(hawk.aim.x - hawk.from.x, hawk.aim.z - hawk.from.z);
      hawk.isDown = true;
      drawHawk(0.5, Math.min(1, share * 4), 0.85, 0);
      return;
    }
    const climb = (hawk.age - hawk.seconds) / CLIMB_SECONDS;
    if (hawk.isDown && climb < 1) {
      // Up again with a few strong beats, on through where the enemy stood.
      const rise = climb * climb * (3 - 2 * climb);
      hawk.spot.lerpVectors(hawk.aim, goal, rise);
      hawk.turn = turnTo(hawk.turn, angle + Math.PI / 2, delta * 7);
      drawHawk(Math.sin(hawk.age * 26), 0, -0.5 * (1 - climb), 0);
      return;
    }
    hawk.isDown = false;
    // Nobody can shake it off, but it does not have to hurry either.
    hawk.spot.lerp(goal, Math.min(1, delta * 6));
    hawk.turn = turnTo(hawk.turn, angle + Math.PI / 2, delta * 7);
    // It glides for a while, and then beats its wings a few times.
    const isBeating = hawk.beat % 3.2 < 1.1;
    drawHawk(isBeating ? Math.sin(hawk.beat * 17) * 0.8 : 0.12 + Math.sin(hawk.beat * 2) * 0.08, 0, 0, 0.32);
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

  return {
    // Out of the model of a bull and one of its clips. It takes a moment, so it waits
    // until the village is open.
    buildHerd({ scene, clip }) {
      herdMeshes.forEach((mesh, pose) => {
        mesh.geometry.dispose();
        mesh.geometry = join(freezePose({ scene, clip, time: clip.duration * (pose === 0 ? 0.12 : 0.55), height: BULL_HEIGHT }).parts);
      });
    },
    // Down it goes, and it is there after `seconds`.
    dive(enemy, seconds) {
      hawk.from.copy(hawk.spot);
      Object.assign(hawk, { age: 0, seconds, prey: enemy });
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
      for (const one of [hawk, ...bolts, ...herds]) one.age = Infinity;
      Object.assign(hawk, { size: 0, prey: null, isDown: false });
      Object.assign(bow, { size: 0, age: 0, kick: Infinity });
      for (const mesh of meshes) show(mesh, 0);
    },
    update(delta, hero, { isBowUp, hasHawk }) {
      time.value += delta;
      flyHawk(delta, hero, hasHawk);
      drawBolts(delta);
      drawBow(delta, hero, isBowUp);
      drawHerds(delta);
    },
    // How many there are to see, for tests.
    count: () => ({
      hawks: hawkMesh.count, bolts: boltMesh.count, bows: bowMesh.count, herd: herdMeshes[0].count + herdMeshes[1].count,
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
