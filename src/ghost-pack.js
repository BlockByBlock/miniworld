import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { alignVisualToGround, assets } from './models.js';

// Three wolves made of light. They leap out from behind the hero when the pack
// is called, race ahead, and come apart. Only for show: the beasts that fight
// are in src/game/companions.js.

const RUN_SECONDS = 1.05;
const RUN_METERS = 9.5;
const TRAIL_SECONDS = 0.03;
// Beside the hero, behind the hero, and when each sets off.
const PLACES = [[-1.5, -1.6, 0], [1.6, -2, 0.09], [0.1, -3, 0.2]];

const createMaterial = (noise) => new THREE.ShaderMaterial({
  name: 'ghost-pack',
  uniforms: { uNoise: { value: noise }, uGone: { value: 0 }, uPower: { value: 1 } },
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
    varying vec3 vNormalView;
    varying vec3 vToCamera;
    varying vec3 vAt;
    void main() {
      float grain = texture2D(uNoise, vAt.xz * 0.35 + vAt.y * 0.2).r;
      if (grain < uGone) discard;
      float rim = pow(max(1.0 - abs(dot(normalize(vNormalView), normalize(vToCamera))), 0.0), 1.6);
      float burning = smoothstep(uGone + 0.12, uGone, grain) * step(0.01, uGone);
      vec3 color = mix(vec3(0.05, 0.42, 0.26), vec3(0.62, 1.0, 0.82), rim) + burning * vec3(0.5, 0.9, 0.7);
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
  const wolves = PLACES.map(([side, behind, delay]) => {
    const root = new THREE.Group();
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
    return { root, mixer, uniforms: material.uniforms, side, behind, delay };
  });
  const start = new THREE.Vector3();
  let running = 0;
  let trailTimer = 0;
  let [forwardX, forwardZ] = [0, 1];

  return {
    group,
    run({ x, z }, yaw) {
      start.set(x, 0, z);
      [forwardX, forwardZ] = [Math.sin(yaw), Math.cos(yaw)];
      running = RUN_SECONDS + 0.2;
      for (const { root } of wolves) root.rotation.y = yaw;
    },
    clear() {
      running = 0;
      for (const { root } of wolves) root.visible = false;
    },
    // `trail(position)` leaves something in the air behind each wolf.
    update(delta, trail) {
      if (running <= 0) return;
      running = Math.max(0, running - delta);
      trailTimer -= delta;
      const leavesTrail = trailTimer <= 0;
      if (leavesTrail) trailTimer = TRAIL_SECONDS;
      for (const { root, mixer, uniforms, side, behind, delay } of wolves) {
        const along = (RUN_SECONDS + 0.2 - running - delay) / RUN_SECONDS;
        root.visible = along > 0 && along < 1;
        if (!root.visible) continue;
        const forward = behind + (along * 0.35 + along * along * 0.65) * RUN_METERS;
        root.position.set(
          start.x + forwardX * forward + forwardZ * side, 0.16 + Math.sin(along * Math.PI) * 0.35, start.z + forwardZ * forward - forwardX * side,
        );
        uniforms.uPower.value = Math.min(1, along * 7);
        uniforms.uGone.value = THREE.MathUtils.smoothstep(along, 0.55, 1) * 0.9;
        mixer.update(delta);
        if (leavesTrail) trail(root.position);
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
