import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The egg a Druid carries on their back while an ancient animal grows in it. With every
// point it glows more, and another crack opens. One mesh for the shell and one for the
// cracks, built once. Nothing here affects a fight: heroes.js says what an egg gives.

const CRACKS = 14;
const HEIGHT = 0.5;
// Behind the chest of the hero, and on top of the back of an animal.
const ON_CHEST = Object.freeze({ position: [0, 0.12, -0.42], tilt: -0.18 });
const ON_BACK = Object.freeze({ up: 0.86, behind: 0.04, size: 0.28 });

// How wide the egg is that far up, from 0 to 1.
const widthAt = (up) => Math.sin(Math.PI * Math.min(1, Math.max(0, up)) ** 0.82) * 0.37;

function buildShell() {
  const outline = Array.from({ length: 13 }, (_, index) => new THREE.Vector2(widthAt(index / 12) * HEIGHT, (index / 12 - 0.5) * HEIGHT));
  return new THREE.LatheGeometry(outline, 18);
}

// A crack runs up the shell in a zigzag, just above it.
function buildCrack(index) {
  const turn = index * 2.4;
  const from = 0.22 + ((index * 5) % 7) * 0.05;
  const points = Array.from({ length: 5 }, (_, step) => {
    const up = from + step * 0.07;
    const angle = turn + (step % 2 === 0 ? 0.16 : -0.16) + step * 0.05;
    const away = widthAt(up) * HEIGHT + 0.004;
    return new THREE.Vector3(Math.sin(angle) * away, (up - 0.5) * HEIGHT, Math.cos(angle) * away);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.05), 8, 0.007, 3, false);
}

export function createDruidEgg({ parent }) {
  const object = new THREE.Group();
  const shell = new THREE.Mesh(buildShell(), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.55, metalness: 0, emissive: 0x000000 }));
  const each = Array.from({ length: CRACKS }, (_, index) => buildCrack(index));
  const perCrack = each[0].index.count;
  const cracks = new THREE.Mesh(mergeGeometries(each), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  for (const geometry of each) geometry.dispose();
  shell.castShadow = true;
  object.name = 'druid-egg';
  object.add(shell, cracks);
  object.traverse((part) => { part.userData.skipHitFlash = true; });
  const tint = new THREE.Color();

  // On this actor, in the body it has right now, or on nobody.
  function wear(actor, { share = 0, color = '#ffffff' } = {}) {
    if (!actor) {
      object.removeFromParent();
      return;
    }
    tint.set(color);
    shell.material.emissive.copy(tint).multiplyScalar(0.06 + share * 0.75);
    cracks.material.color.copy(tint).lerp(shell.material.color, 0.35).multiplyScalar(1 + share * 1.6);
    cracks.geometry.setDrawRange(0, Math.ceil(share * CRACKS) * perCrack);
    const chest = actor.shape ? null : actor.visual.getObjectByName('chest');
    object.scale.setScalar(1);
    if (chest) {
      object.position.set(...ON_CHEST.position);
      object.rotation.set(ON_CHEST.tilt, 0, 0);
      chest.add(object);
      return;
    }
    const { up, behind, size } = ON_BACK;
    object.position.set(0, actor.height * up, -actor.height * behind);
    object.rotation.set(0, 0, 0);
    object.scale.setScalar(Math.max(1, (actor.height * size) / HEIGHT));
    actor.root.add(object);
  }

  return {
    object,
    wear,
    // Drawn once before anybody carries it. See parkHeroEffects() in main.js.
    setPrewarmVisible(visible) {
      if (object.parent && object.parent !== parent) return;
      if (visible) {
        object.position.set(0, -100, 0);
        parent.add(object);
      } else object.removeFromParent();
    },
    dispose() {
      for (const mesh of [shell, cracks]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
