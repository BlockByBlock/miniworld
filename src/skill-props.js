import * as THREE from 'three';

// The few skills that use a real object: the Knight's banner and the Berserker's
// axe in flight. Both are built once and moved around, never made in a fight.

const PLANT_SECONDS = 0.22;
const PACK_SECONDS = 0.35;
const BANNER_HEIGHT = 2.7;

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
  const banner = { root: buildBanner(bannerModel, pole), age: 0, seconds: 0 };
  const axe = {
    root: buildAxe(axeModel), age: 0, seconds: 0, line: null, inHand: null,
  };
  // The same axe cannot be in the hand and in the air.
  const holdAxe = (held) => {
    if (axe.inHand) axe.inHand.visible = held;
  };
  const props = [banner, axe];
  for (const { root } of props) {
    root.visible = false;
    parent.add(root);
  }
  return {
    plantBanner({ x, z }, seconds) {
      Object.assign(banner, { age: 0, seconds });
      // Beside the Knight as the camera usually sees it, and facing it.
      banner.root.position.set(x + 0.55, 0, z - 1.35);
      banner.root.rotation.set(0, 0.72, 0);
      banner.root.visible = true;
    },
    throwAxe(line, seconds, inHand) {
      Object.assign(axe, { age: 0, seconds, line, inHand });
      axe.root.visible = true;
      holdAxe(false);
    },
    holdAxe,
    clear() {
      holdAxe(true);
      for (const prop of props) prop.root.visible = false;
    },
    update(delta) {
      for (const prop of props) if (prop.root.visible) prop.age += delta;
      if (banner.root.visible) {
        const { root, age, seconds } = banner;
        const planted = Math.min(1, age / PLANT_SECONDS);
        const leaving = Math.min(1, Math.max(0, (age - seconds) / PACK_SECONDS));
        root.position.y = (1 - planted * planted) * 3.4 - leaving * leaving * 3.4 + 0.1;
        // It shivers from the blow, then sways.
        root.rotation.z = Math.sin(age * 34) * 0.12 * Math.max(0, 1 - age * 1.6) + Math.sin(age * 1.7) * 0.025;
        if (leaving >= 1) root.visible = false;
      }
      if (axe.root.visible) {
        const { root, age, seconds, line } = axe;
        const share = Math.min(1, age / seconds);
        root.position.set(line.x0 + (line.x1 - line.x0) * share, 1.05, line.z0 + (line.z1 - line.z0) * share);
        root.rotation.y = -age * 26;
        if (share >= 1) {
          root.visible = false;
          holdAxe(true);
        }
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
