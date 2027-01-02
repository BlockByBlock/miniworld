// Follows the hero, steps back for an ultimate, and shakes.
import * as THREE from 'three';
import { settings, state } from './session.js';
import { camera, controls } from './stage.js';
import { player } from './hero.js';
import { ultimateShow } from './building.js';

export function addCameraFeedback(shake = 0.08, fovKick = 0.8) {
  if (settings.reducedMotion) return;
  state.cameraShake = Math.max(state.cameraShake, shake);
  state.cameraFovKick = Math.max(state.cameraFovKick, fovKick);
}

// Straight there, without the glide that follows someone who walks.
export function aimCameraAtHero() {
  const { x, z } = player.root.position;
  camera.position.set(x + 10.6, 11.5, z + 12.2);
  controls.target.set(x, 0.8, z);
  controls.update();
}

const CAMERA_FOV = 43;
const ULTIMATE_FOV = 13;

export function updateCamera(delta) {
  camera.position.sub(state.cameraOffset);
  state.cameraOffset.set(0, 0, 0);
  const followFactor = 1 - Math.pow(0.0005, delta);
  const { x, z } = ultimateShow?.focus ?? player.root.position;
  const shiftX = (x - controls.target.x) * followFactor;
  const shiftZ = (z - controls.target.z) * followFactor;
  controls.target.x += shiftX;
  controls.target.z += shiftZ;
  camera.position.x += shiftX;
  camera.position.z += shiftZ;
  controls.update();
  state.cameraShake = THREE.MathUtils.damp(state.cameraShake, 0, 9, delta);
  state.cameraFovKick = THREE.MathUtils.damp(state.cameraFovKick, 0, 7, delta);
  if (state.cameraShake > 0.001) {
    state.cameraOffset.set(
      (Math.random() - 0.5) * state.cameraShake,
      (Math.random() - 0.5) * state.cameraShake * 0.6,
      (Math.random() - 0.5) * state.cameraShake,
    );
    camera.position.add(state.cameraOffset);
  }
  // It steps back for an ultimate, slowly enough to notice.
  state.cameraDistance = THREE.MathUtils.damp(state.cameraDistance, ultimateShow?.distance ?? 0, 3.2, delta);
  const nextFov = THREE.MathUtils.damp(camera.fov, CAMERA_FOV + state.cameraDistance * ULTIMATE_FOV - state.cameraFovKick, 10, delta);
  if (Math.abs(nextFov - camera.fov) > 0.001) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }
}
