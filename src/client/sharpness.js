// Draws fewer pixels on a slow computer, and all of them again once it can.
import * as THREE from 'three';
import { computeAdaptiveResolution } from '../optimization-contracts.js';
import { gpuStatusLine } from './page.js';
import { MIN_RESOLUTION_SCALE, regionOf, RESOLUTION_CHANGE_COOLDOWN } from './world.js';
import { frameSampler, sceneryWatches, settings, state } from './session.js';
import { applySharpness, gpuRendererName, softwareRenderer } from './stage.js';
import { isRunActive } from './playing.js';
import { building, sceneries, townScenery } from './building.js';

export function updateGpuStatusLine() {
  if (!gpuStatusLine) return;
  const gpuLabel = gpuRendererName
    ? `${softwareRenderer ? 'Software WebGL' : 'GPU'}: ${gpuRendererName}`
    : 'WebGL 2 active';
  gpuStatusLine.textContent = `${gpuLabel} · Scale ${Math.round(state.resolutionScale * 100)}%`;
}

function applyAdaptiveResolutionScale(nextScale) {
  const clamped = THREE.MathUtils.clamp(nextScale, MIN_RESOLUTION_SCALE, 1);
  if (Math.abs(clamped - state.resolutionScale) < 0.001) return;
  state.resolutionScale = clamped;
  applySharpness();
  state.resolutionCooldown = RESOLUTION_CHANGE_COOLDOWN;
  updateGpuStatusLine();
}

export function updateAdaptiveQuality(frameDelta) {
  // Frames that also build the next journey say little about this computer.
  if (!isRunActive() || document.hidden || frameDelta <= 0 || (building && !building.isReady)) {
    frameSampler.reset();
    return;
  }
  state.resolutionCooldown = Math.max(0, state.resolutionCooldown - frameDelta);
  const averageFrameMs = frameSampler.add(frameDelta);
  if (averageFrameMs === null) return;

  // Each place is judged on its own, because the village draws much more.
  const place = state.mode === 'town' ? 'town' : regionOf(state.currentRoomId);
  if (sceneryWatches[place].sample({ averageFrameMs, currentScale: state.resolutionScale, fpsCap: settings.fpsCap })) {
    (place === 'town' ? townScenery : sceneries[place]).lighten();
  }
  const decision = computeAdaptiveResolution({
    averageFrameMs,
    currentScale: state.resolutionScale,
    fastSamples: state.fastFrameSamples,
    cooldown: state.resolutionCooldown,
    fpsCap: settings.fpsCap,
  });
  state.fastFrameSamples = decision.fastSamples;
  if (decision.changed) applyAdaptiveResolutionScale(decision.nextScale);
}
