import * as THREE from 'three';

// The few skills that use a real object: the Knight's banner, planted or carried,
// and the Berserker's axe in flight, circling, or stuck in somebody. Both are built
// once and moved around, never made in a fight.

const PLANT_SECONDS = 0.22;
const PACK_SECONDS = 0.35;
const BANNER_HEIGHT = 2.7;
// Beside the Knight as the camera usually sees it, and on their back.
const PLANTED = { x: 0.55, z: -1.35 };
const CARRIED = { x: -0.42, z: -0.42 };
const ORBIT_SPIN = 7.5;

function sizeOf(object) {
  return new THREE.Box3().setFromObject(object);
}

// `banner` is a wall banner and `pole` a material that reads vertex colors.
function buildBanner(banner, pole) {
  const root = new THREE.Group();
  root.name = 'war-banner';
  const box = sizeOf(banner);
  const scale = (BANNER_HEIGHT * 0.62) / (box.max.y - box.min.y);
  banner.scale.multiplyScalar(scale);
  banner.position.set(0, BANNER_HEIGHT - box.max.y * scale, 0.09);
  const shaft = new THREE.CylinderGeometry(0.055, 0.07, BANNER_HEIGHT + 0.35, 6).translate(0, (BANNER_HEIGHT + 0.35) / 2, 0);
  const color = new THREE.Color(0x6b4a2c);
  shaft.setAttribute('color', new THREE.Float32BufferAttribute(
    Array.from({ length: shaft.attributes.position.count }, () => color.toArray()).flat(), 3,
  ));
  root.add(banner, new THREE.Mesh(shaft, pole));
  return root;
}

// The axe lies flat and spins around its middle.
function buildAxe(axe) {
  const root = new THREE.Group();
  root.name = 'thrown-axe';
  const center = sizeOf(axe).getCenter(new THREE.Vector3());
  axe.position.sub(center);
  const flat = new THREE.Group();
  flat.rotation.x = Math.PI / 2;
  flat.scale.setScalar(1.25);
  flat.add(axe);
  root.add(flat);
  return root;
}

export function createSkillProps({ parent, bannerModel, axeModel, pole }) {
  const banner = { root: buildBanner(bannerModel, pole), age: 0, seconds: 0, carrier: null };
  const axe = {
    root: buildAxe(axeModel), age: 0, seconds: 0, inHand: null,
    // Where it goes: along a line, around somebody, or wherever its victim goes.
    line: null, around: null, radius: 0, victim: null,
  };
  // The same axe cannot be in the hand and in the air.
  const holdAxe = (held) => {
    if (axe.inHand) axe.inHand.visible = held;
  };
  const letGo = (path, seconds, inHand) => {
    Object.assign(axe, { age: 0, seconds, inHand, line: null, around: null, victim: null, ...path });
    axe.root.visible = true;
    axe.root.rotation.set(0, 0, 0);
    holdAxe(false);
  };
  const catchAxe = () => {
    axe.root.visible = false;
    holdAxe(true);
  };
  const props = [banner, axe];
  for (const { root } of props) {
    root.visible = false;
    parent.add(root);
  }
  return {
    // `carrier` is the position of whoever takes it along.
    plantBanner({ x, z }, seconds, carrier = null) {
      Object.assign(banner, { age: 0, seconds, carrier });
      banner.root.position.set(x + PLANTED.x, 0, z + PLANTED.z);
      banner.root.rotation.set(0, 0.72, 0);
      banner.root.visible = true;
    },
    throwAxe: (line, seconds, inHand) => letGo({ line }, seconds, inHand),
    orbitAxe: (around, { radius, seconds }, inHand) => letGo({ around, radius: radius * 0.82 }, seconds, inHand),
    stickAxe: (victim, seconds, inHand) => letGo({ victim }, seconds, inHand),
    catchAxe,
    holdAxe,
    clear() {
      holdAxe(true);
      for (const prop of props) prop.root.visible = false;
    },
    update(delta) {
      for (const prop of props) if (prop.root.visible) prop.age += delta;
      if (banner.root.visible) {
        const { root, age, seconds, carrier } = banner;
        const planted = Math.min(1, age / PLANT_SECONDS);
        const leaving = Math.min(1, Math.max(0, (age - seconds) / PACK_SECONDS));
        root.position.y = (1 - planted * planted) * 3.4 - leaving * leaving * 3.4 + 0.1;
        if (carrier) root.position.set(carrier.x + CARRIED.x, root.position.y + 0.25, carrier.z + CARRIED.z);
        // It shivers from the blow, then sways.
        root.rotation.z = Math.sin(age * 34) * 0.12 * Math.max(0, 1 - age * 1.6) + Math.sin(age * 1.7) * 0.025;
        if (leaving >= 1) root.visible = false;
      }
      if (axe.root.visible) {
        const { root, age, seconds, line, around, radius, victim } = axe;
        const share = Math.min(1, age / seconds);
        if (line) {
          root.position.set(line.x0 + (line.x1 - line.x0) * share, 1.05, line.z0 + (line.z1 - line.z0) * share);
          root.rotation.y = -age * 26;
        } else if (around) {
          const angle = -age * ORBIT_SPIN;
          root.position.set(around.x + Math.sin(angle) * radius, 1.05, around.z + Math.cos(angle) * radius);
          root.rotation.y = -age * 26;
        } else {
          // Deep in the chest, and trembling at first.
          root.position.set(victim.position.x, 1.25, victim.position.z);
          root.rotation.set(-1.1, victim.rotation.y, Math.sin(age * 40) * 0.12 * Math.max(0, 1 - age * 3));
        }
        if (share >= 1) catchAxe();
      }
    },
    setPrewarmVisible(visible) {
      for (const { root } of props) {
        root.position.set(0, visible ? -100 : 0, 0);
        root.visible = visible;
      }
    },
  };
}
