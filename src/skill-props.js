import * as THREE from 'three';

// The one skill that uses a real object of its own: the Knight's banner, planted or
// carried. It is built once and moved around, never made in a fight.

const PLANT_SECONDS = 0.22;
const PACK_SECONDS = 0.35;
const BANNER_HEIGHT = 2.7;
// Beside the Knight as the camera usually sees it, and on their back.
const PLANTED = { x: 0.55, z: -1.35 };
const CARRIED = { x: -0.42, z: -0.42 };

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

export function createSkillProps({ parent, bannerModel, pole }) {
  const banner = { root: buildBanner(bannerModel, pole), age: 0, seconds: 0, carrier: null };
  banner.root.visible = false;
  parent.add(banner.root);
  return {
    // `carrier` is the position of whoever takes it along.
    plantBanner({ x, z }, seconds, carrier = null) {
      Object.assign(banner, { age: 0, seconds, carrier });
      banner.root.position.set(x + PLANTED.x, 0, z + PLANTED.z);
      banner.root.rotation.set(0, 0.72, 0);
      banner.root.visible = true;
    },
    clear() {
      banner.root.visible = false;
    },
    update(delta) {
      if (!banner.root.visible) return;
      banner.age += delta;
      const { root, age, seconds, carrier } = banner;
      const planted = Math.min(1, age / PLANT_SECONDS);
      const leaving = Math.min(1, Math.max(0, (age - seconds) / PACK_SECONDS));
      root.position.y = (1 - planted * planted) * 3.4 - leaving * leaving * 3.4 + 0.1;
      if (carrier) root.position.set(carrier.x + CARRIED.x, root.position.y + 0.25, carrier.z + CARRIED.z);
      // It shivers from the blow, then sways.
      root.rotation.z = Math.sin(age * 34) * 0.12 * Math.max(0, 1 - age * 1.6) + Math.sin(age * 1.7) * 0.025;
      if (leaving >= 1) root.visible = false;
    },
    setPrewarmVisible(visible) {
      banner.root.position.set(0, visible ? -100 : 0, 0);
      banner.root.visible = visible;
    },
  };
}
