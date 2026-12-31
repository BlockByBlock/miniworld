import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { alignVisualToGround, assets } from '../models.js';
import { VisibilityGroup } from '../scenery/visibility-group.js';

// Wolves made of light. Three leap out from behind the hero when the pack is
// called, race ahead, and come apart. For the Wild Hunt all of them pour through
// the room, again and again, and the last one is as big as a house. Only for show:
// the beasts that fight are in src/game/companions.js.

const RUN_SECONDS = 1.05;
const RUN_METERS = 9.5;
const TRAIL_SECONDS = 0.03;
// Beside the hero, behind the hero, and when each sets off.
const PLACES = [[-1.5, -1.6, 0], [1.6, -2, 0.09], [0.1, -3, 0.2]];
const WOLVES = 10;
const POUR_SECONDS = 0.95;
const LEADER_SIZE = 4.6;
const LEADER_SECONDS = 1.25;
const COLORS = { pack: [0x0d6b42, 0x9effd1], hunt: [0x2a6ad0, 0xe0f2ff] };

const createMaterial = (noise) => new THREE.ShaderMaterial({
  name: 'ghost-pack',
  uniforms: {
    uNoise: { value: noise }, uGone: { value: 0 }, uPower: { value: 1 }, uDeep: { value: new THREE.Color() }, uLight: { value: new THREE.Color() },
  },
  vertexShader: /* glsl */ `
    varying vec3 vNormalView;
    varying vec3 vToCamera;
    varying vec3 vAt;
    #include <common>
    #include <skinning_pars_vertex>
    void main() {
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      #include <project_vertex>
      vNormalView = normalize(transformedNormal);
      vToCamera = normalize(-mvPosition.xyz);
      vAt = position;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D uNoise;
    uniform float uGone;
    uniform float uPower;
    uniform vec3 uDeep;
    uniform vec3 uLight;
    varying vec3 vNormalView;
    varying vec3 vToCamera;
    varying vec3 vAt;
    void main() {
      float grain = texture2D(uNoise, vAt.xz * 0.35 + vAt.y * 0.2).r;
      if (grain < uGone) discard;
      float rim = pow(max(1.0 - abs(dot(normalize(vNormalView), normalize(vToCamera))), 0.0), 1.6);
      float burning = smoothstep(uGone + 0.12, uGone, grain) * step(0.01, uGone);
      vec3 color = mix(uDeep, uLight, rim) + burning * uLight * 0.85;
      gl_FragColor = vec4(color * (0.22 + rim * 1.05 + burning) * uPower, 1.0);
    }
  `,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

export function createGhostPack(noise) {
  const group = new THREE.Group();
  group.name = 'ghost-pack';
  const { scene, animations } = assets.get('wolf');
  const gallop = animations.find(({ name }) => name === 'Gallop');
  const wolves = Array.from({ length: WOLVES }, () => {
    // Ten wolves have hundreds of bones, which nobody has to place while they are away.
    const root = new VisibilityGroup();
    const visual = SkeletonUtils.clone(scene);
    alignVisualToGround(visual, 1.5);
    const material = createMaterial(noise);
    visual.traverse((part) => {
      if (!part.isMesh) return;
      part.material = material;
      part.frustumCulled = false;
    });
    root.add(visual);
    root.visible = false;
    group.add(root);
    const mixer = new THREE.AnimationMixer(visual);
    mixer.clipAction(gallop).setEffectiveTimeScale(1.5).play();
    return {
      root, mixer, uniforms: material.uniforms,
      // One run: from where, which way, how far, how long, and how long until then.
      isRunning: false, x: 0, z: 0, yaw: 0, meters: 0, seconds: 1, wait: 0, size: 1, colors: COLORS.pack,
    };
  });
  let trailTimer = 0;
  // The stream of the Wild Hunt, or null.
  let stream = null;

  function send(wolf, { x, z, yaw, meters, seconds, wait = 0, size = 1 }, colors) {
    Object.assign(wolf, { isRunning: true, x, z, yaw, meters, seconds, wait, size, colors });
    wolf.root.rotation.y = yaw;
    wolf.root.scale.setScalar(size);
    wolf.uniforms.uDeep.value.set(colors[0]).convertLinearToSRGB();
    wolf.uniforms.uLight.value.set(colors[1]).convertLinearToSRGB();
  }

  // Comes in at one end of the room, somewhere across it, and leaves at the other.
  function sendThrough(wolf, { center, yaw, reach }, wait) {
    const side = (Math.random() * 2 - 1) * reach * 0.75;
    const turn = yaw + (Math.random() - 0.5) * 0.5;
    send(wolf, {
      x: center.x - Math.sin(turn) * reach * 1.2 + Math.cos(yaw) * side, z: center.z - Math.cos(turn) * reach * 1.2 - Math.sin(yaw) * side,
      yaw: turn, meters: reach * 2.4, seconds: POUR_SECONDS * (0.85 + Math.random() * 0.3), wait, size: 1.7 + Math.random() * 0.8,
    }, COLORS.hunt);
  }

  return {
    group,
    run({ x, z }, yaw) {
      PLACES.forEach(([side, behind, wait], index) => send(wolves[index], {
        x: x + Math.sin(yaw) * behind + Math.cos(yaw) * side, z: z + Math.cos(yaw) * behind - Math.sin(yaw) * side,
        yaw, meters: RUN_METERS, seconds: RUN_SECONDS, wait,
      }, COLORS.pack));
    },
    // `reach` is half the width of the room.
    pour(center, yaw, reach, { delay, seconds }) {
      stream = { center: { ...center }, yaw, reach, left: delay + seconds };
      wolves.forEach((wolf, index) => sendThrough(wolf, stream, delay + (index / WOLVES) * POUR_SECONDS));
    },
    // One that fills the room, there after `seconds`.
    lead(center, yaw, reach, seconds) {
      stream = null;
      send(wolves[0], {
        x: center.x - Math.sin(yaw) * reach * 1.7, z: center.z - Math.cos(yaw) * reach * 1.7, yaw, meters: reach * 3.4, seconds: LEADER_SECONDS,
        wait: Math.max(0, seconds - LEADER_SECONDS * 0.5), size: LEADER_SIZE,
      }, COLORS.hunt);
    },
    clear() {
      stream = null;
      for (const wolf of wolves) {
        wolf.isRunning = false;
        wolf.root.visible = false;
      }
    },
    // `trail(position, colors)` leaves something in the air behind each wolf.
    update(delta, trail) {
      if (stream) stream.left -= delta;
      trailTimer -= delta;
      const leavesTrail = trailTimer <= 0;
      if (leavesTrail) trailTimer = TRAIL_SECONDS;
      for (const wolf of wolves) {
        if (!wolf.isRunning) continue;
        const { root, mixer, uniforms, x, z, yaw, meters, seconds, size } = wolf;
        wolf.wait -= delta;
        const along = -wolf.wait / seconds;
        root.visible = along > 0 && along < 1;
        if (along >= 1) {
          wolf.isRunning = false;
          if (stream && stream.left > POUR_SECONDS * 0.5) sendThrough(wolf, stream, 0);
        }
        if (!root.visible) continue;
        const forward = (along * 0.35 + along * along * 0.65) * meters;
        root.position.set(x + Math.sin(yaw) * forward, 0.16 + Math.sin(along * Math.PI) * 0.35 * size, z + Math.cos(yaw) * forward);
        uniforms.uPower.value = Math.min(1, along * 7);
        uniforms.uGone.value = THREE.MathUtils.smoothstep(along, 0.55, 1) * 0.9;
        mixer.update(delta / Math.sqrt(size));
        if (leavesTrail) trail(root.position, wolf.colors);
      }
    },
    setPrewarmVisible(visible) {
      for (const { root } of wolves) {
        root.position.set(0, visible ? -100 : 0, 0);
        root.visible = visible;
      }
    },
  };
}
