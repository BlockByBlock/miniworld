import * as THREE from 'three';

// The things in the crypt that do something: the bell in the hub, and the stairs
// between the Warden's Keep and the forest. src/client decides when they are used.

const BRONZE = 0xd29a4a;
const RISE_SECONDS = 1.6;
const SWING_SECONDS = 7;

// Half the outline of a bell, from the rim to the crown.
const BELL_OUTLINE = [
  [0.92, 0], [0.98, 0.05], [0.9, 0.16], [0.76, 0.3], [0.64, 0.56], [0.58, 0.86], [0.5, 1.06], [0.32, 1.2], [0.1, 1.26], [0, 1.27],
];

// A bell that swings from where it stands, about 1.5 m below.
export function createBell(finish, { bronze = BRONZE } = {}) {
  const root = new THREE.Group();
  root.name = 'bell';
  const shell = new THREE.Mesh(
    new THREE.LatheGeometry(BELL_OUTLINE.map(([radius, height]) => new THREE.Vector2(radius * 0.86, height * 1.05)), 18),
    finish.plain(bronze),
  );
  shell.position.y = -1.5;
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 7), finish.plain(0x4a3a30));
  clapper.position.y = -1.56;
  root.add(shell, clapper);
  let swinging = 0;
  return {
    root,
    ring() {
      swinging = SWING_SECONDS;
    },
    update(delta) {
      if (swinging === 0) return;
      swinging = Math.max(0, swinging - delta);
      const left = swinging / SWING_SECONDS;
      root.rotation.x = Math.sin((SWING_SECONDS - swinging) * 4.4) * 0.62 * left * left;
      clapper.position.z = Math.sin((SWING_SECONDS - swinging) * 4.4 - 0.9) * 0.42 * left * left;
    },
  };
}

export function createLandmarks({ world, createStatic, applyFinish, zoneRenderGroups, colliders, finishFor }) {
  const { roomId: bellRoom, position: [bellX, bellZ] } = world.bell;
  const hub = zoneRenderGroups.get(bellRoom);
  const hubFinish = finishFor(bellRoom);
  for (const side of [-1, 1]) {
    applyFinish(createStatic('pillar', {
      x: bellX + side * 1.75, z: bellZ, height: 3.1, parent: hub, colliderWidth: 1, colliderDepth: 1,
    }), hubFinish);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.28, 0.42), hubFinish.plain(0x6a4a30));
  beam.position.set(bellX, 3.16, bellZ);
  const bell = createBell(hubFinish);
  bell.root.position.set(bellX, 3.05, bellZ);
  hub.add(beam, bell.root);
  colliders.push({ root: beam, minX: bellX - 0.7, maxX: bellX + 0.7, minZ: bellZ - 0.5, maxZ: bellZ + 0.5 });

  const up = world.passages.find(({ needs }) => needs === 'warden-spoils');
  const [stairsX, stairsZ] = up.position;
  // The stairs lie under the floor until the Warden's spoils are taken.
  const stairs = applyFinish(createStatic('stairs', {
    x: stairsX, z: stairsZ - 2.75, width: 4.4, parent: zoneRenderGroups.get(up.roomId),
  }), finishFor(up.roomId));
  colliders.push({ root: stairs, minX: stairsX - 2.2, maxX: stairsX + 2.2, minZ: stairsZ - 2.8, maxZ: stairsZ - 0.6 });
  const depth = new THREE.Box3().setFromObject(stairs).getSize(new THREE.Vector3()).y + 0.1;
  stairs.position.y = -depth;
  // Nor does anyone walk into them before that.
  stairs.visible = false;
  let risen = 0;
  let rising = false;

  return {
    ringBell: bell.ring,
    openStairs({ atOnce = false } = {}) {
      rising = true;
      stairs.visible = true;
      if (!atOnce) return;
      risen = 1;
      stairs.position.y = 0;
    },
    update(delta) {
      bell.update(delta);
      if (rising && stairs.position.y < 0) {
        risen = Math.min(1, risen + delta / RISE_SECONDS);
        stairs.position.y = -depth * (1 - risen) ** 2;
      }
    },
  };
}
