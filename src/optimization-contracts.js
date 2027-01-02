// Single source of truth for the ~2016 integrated-GPU PC budget (e.g., Intel HD
// 520/530/620, dual-core CPU, 4-8 GB shared RAM, ANGLE/D3D11 WebGL2). Both the
// runtime renderer (src/client) and the automated unit/browser checks read
// these limits so code and tests cannot drift apart.
export const PERFORMANCE_BUDGET = Object.freeze({
  // Resolution & adaptive quality controller.
  maxPixelRatio: 1.25,
  maxRenderPixels: 1920 * 1080,
  minResolutionScale: 0.65,
  resolutionSampleSeconds: 1,
  resolutionDownshiftMs: 20,
  resolutionUpshiftMs: 17.2,
  resolutionStepDown: 0.1,
  resolutionStepUp: 0.05,
  resolutionChangeCooldown: 1.5,

  // Fixed shader pools & per-frame GPU ceilings.
  dungeonLightPoolSize: 5,
  maxBlobShadows: 64,
  // Draw calls stay low because each one costs CPU time, which a dual-core PC
  // has least of. Triangles are cheaper: Meta recommends 350,000 to 500,000 a
  // frame at 72 FPS for the Quest 1, a 2019 mobile chip in the same class as the
  // graphics targeted here. This stays under that range for our lighting.
  maxDrawCallsPerFrame: 150,
  maxTrianglesPerFrame: 285_000,
  maxShaderPrograms: 36,
  maxActiveDungeonLights: 5,
  maxRuntimeProgramGrowth: 0,
  maxCombatGeometryGrowth: 0,

  // Bundled GLB asset ceilings (disk size, per-model geometry, textures). The
  // total stays under the 20 MB that web game portals accept for mobile, while
  // per-stage ceilings keep initial load and each journey lean as areas grow.
  maxTotalAssetBytes: 16 * 1024 * 1024,
  maxVillageModelBytes: 4 * 1024 * 1024,
  maxJourneyModelBytes: 10 * 1024 * 1024,
  maxSingleAssetBytes: 1024 * 1024,
  maxSingleModelTriangles: 10_000,
  maxEmbeddedTextures: 64,
});

const SOFTWARE_RENDERER_PATTERN = /(swiftshader|llvmpipe|softpipe|microsoft basic render|software rasterizer|mesa offscreen|angle \(google, vulkan .*swiftshader)/i;

export function detectSoftwareRenderer(rendererName) {
  return typeof rendererName === 'string' && SOFTWARE_RENDERER_PATTERN.test(rendererName);
}

export function frameIntervalMsForCap(fpsCap) {
  if (fpsCap === '30') return 1000 / 30;
  if (fpsCap === '60') return 1000 / 60;
  return 0;
}

// Allow a 1.5 ms vsync jitter tolerance so a 30 FPS cap lands cleanly on every
// second 60 Hz refresh rather than slipping a full slot to 20 FPS.
export function shouldStepFrame(elapsedSinceRenderMs, fpsCap) {
  const interval = frameIntervalMsForCap(fpsCap);
  if (interval <= 0) return true;
  return elapsedSinceRenderMs >= interval - 1.5;
}

// Paces frames to the cap on any refresh rate. Time left over after a frame
// counts toward the next one; dropping it would round every wait up to a whole
// refresh, so a 60 FPS cap would run at 48 on 144 Hz and 37.5 on 75 Hz.
export function createFrameCadence() {
  let creditMs = 0;
  let sinceFrameMs = 0;
  return {
    reset() {
      creditMs = 0;
      sinceFrameMs = 0;
    },
    // Returns the time since the last frame when one is due, otherwise null.
    advance(elapsedMs, fpsCap) {
      if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return null;
      const interval = frameIntervalMsForCap(fpsCap);
      if (interval <= 0) return elapsedMs;
      creditMs += elapsedMs;
      sinceFrameMs += elapsedMs;
      if (!shouldStepFrame(creditMs, fpsCap)) return null;
      const frameMs = sinceFrameMs;
      sinceFrameMs = 0;
      // Drop leftover debt after a stall or background-tab pause so a single
      // hitch cannot trigger an immediate back-to-back catch-up frame.
      creditMs = elapsedMs >= interval * 1.5
        ? 0
        : Math.max(0, creditMs - interval) % interval;
      return frameMs;
    },
  };
}

const HICCUP_SECONDS = 0.25;
const AWAY_SECONDS = 1.5;

// Averages the frame time over a while. One long frame is a hiccup and says
// nothing about the computer, but several in a row do. After a gap as long as
// `AWAY_SECONDS`, the page was simply not running.
export function createFrameSampler(sampleSeconds = PERFORMANCE_BUDGET.resolutionSampleSeconds) {
  let seconds = 0;
  let frames = 0;
  let longInRow = 0;
  const reset = () => {
    seconds = 0;
    frames = 0;
  };
  return {
    reset() {
      reset();
      longInRow = 0;
    },
    // Returns the average in milliseconds each time a sample is complete.
    add(frameSeconds) {
      longInRow = frameSeconds > HICCUP_SECONDS ? longInRow + 1 : 0;
      if (frameSeconds > AWAY_SECONDS || longInRow === 1 || longInRow === 2) {
        reset();
        return null;
      }
      seconds += frameSeconds;
      frames += 1;
      if (seconds < sampleSeconds) return null;
      const average = (seconds * 1000) / frames;
      reset();
      return average;
    },
  };
}

// Some computers stay slow even at the lowest resolution. After a few seconds of
// that, the scenery that is only decoration goes, and stays away for this visit.
const STRUGGLING_SAMPLES = 4;

export function createSceneryWatch(budget = PERFORMANCE_BUDGET) {
  let struggling = 0;
  return {
    // Returns true once, when it is time to drop the decoration.
    sample({ averageFrameMs, currentScale, fpsCap = 'auto' }) {
      if (struggling >= STRUGGLING_SAMPLES) return false;
      const slowMs = Math.max(budget.resolutionDownshiftMs, frameIntervalMsForCap(fpsCap) * 1.15);
      const slow = currentScale <= budget.minResolutionScale + 0.001 && averageFrameMs > slowMs;
      struggling = slow ? struggling + 1 : 0;
      return struggling >= STRUGGLING_SAMPLES;
    },
  };
}

export function computeAdaptiveResolution({
  averageFrameMs,
  currentScale,
  fastSamples = 0,
  cooldown = 0,
  fpsCap = 'auto',
  budget = PERFORMANCE_BUDGET,
}) {
  if (cooldown > 0 || !Number.isFinite(averageFrameMs) || !Number.isFinite(currentScale)) {
    return { nextScale: currentScale, fastSamples, changed: false };
  }
  const capInterval = frameIntervalMsForCap(fpsCap);
  const downshiftMs = capInterval > budget.resolutionDownshiftMs
    ? capInterval * 1.15
    : budget.resolutionDownshiftMs;
  const upshiftMs = capInterval > budget.resolutionDownshiftMs
    ? capInterval * 1.04
    : budget.resolutionUpshiftMs;
  if (averageFrameMs > downshiftMs && currentScale > budget.minResolutionScale) {
    const nextScale = Math.max(budget.minResolutionScale, Number((currentScale - budget.resolutionStepDown).toFixed(4)));
    return { nextScale, fastSamples: 0, changed: Math.abs(nextScale - currentScale) >= 0.001 };
  }
  if (averageFrameMs < upshiftMs && currentScale < 1) {
    const nextFastSamples = fastSamples + 1;
    if (nextFastSamples >= 2) {
      const nextScale = Math.min(1, Number((currentScale + budget.resolutionStepUp).toFixed(4)));
      return { nextScale, fastSamples: 0, changed: Math.abs(nextScale - currentScale) >= 0.001 };
    }
    return { nextScale: currentScale, fastSamples: nextFastSamples, changed: false };
  }
  return { nextScale: currentScale, fastSamples: 0, changed: false };
}

// The corner of the canvas that is drawn at this scale, in the units of the window, and how
// far it is stretched to fill the window. It ends on a whole pixel, or its edge would show.
export function drawnCorner({ width, height, pixelRatio, scale }) {
  if (scale >= 1) return { width, height, stretchX: 1, stretchY: 1 };
  const measure = (length) => {
    const whole = Math.floor(length * pixelRatio);
    const drawn = Math.max(1, Math.round(whole * scale));
    // A little more than a whole pixel, because Three.js rounds down in some places.
    return { length: (drawn + 0.01) / pixelRatio, stretch: whole / drawn };
  };
  const [across, down] = [measure(width), measure(height)];
  return { width: across.length, height: down.length, stretchX: across.stretch, stretchY: down.stretch };
}

export function evaluateFrameBudget(sample, budget = PERFORMANCE_BUDGET) {
  const violations = [];
  if (!sample || typeof sample !== 'object') {
    return { ok: false, violations: ['Frame sample is missing.'] };
  }
  if (sample.shadowMapEnabled === true) {
    violations.push('Real-time shadow maps must remain disabled (use instanced blob shadows).');
  }
  if (Number.isFinite(sample.calls) && sample.calls > budget.maxDrawCallsPerFrame) {
    violations.push(`Draw calls ${sample.calls} exceed budget ${budget.maxDrawCallsPerFrame}.`);
  }
  if (Number.isFinite(sample.triangles) && sample.triangles > budget.maxTrianglesPerFrame) {
    violations.push(`Frame triangles ${sample.triangles} exceed budget ${budget.maxTrianglesPerFrame}.`);
  }
  if (Number.isFinite(sample.programs) && sample.programs > budget.maxShaderPrograms) {
    violations.push(`Compiled shader programs ${sample.programs} exceed budget ${budget.maxShaderPrograms}.`);
  }
  if (Number.isFinite(sample.activeLights) && sample.activeLights > budget.maxActiveDungeonLights) {
    violations.push(`Active dungeon lights ${sample.activeLights} exceed budget ${budget.maxActiveDungeonLights}.`);
  }
  if (Number.isFinite(sample.programGrowth) && sample.programGrowth > budget.maxRuntimeProgramGrowth) {
    violations.push(`Runtime shader program growth ${sample.programGrowth} exceeds budget ${budget.maxRuntimeProgramGrowth}.`);
  }
  if (Number.isFinite(sample.geometryGrowth) && sample.geometryGrowth > budget.maxCombatGeometryGrowth) {
    violations.push(`Combat GPU geometry growth ${sample.geometryGrowth} exceeds budget ${budget.maxCombatGeometryGrowth}.`);
  }
  return { ok: violations.length === 0, violations };
}

export function evaluateAssetBudget(entries, budget = PERFORMANCE_BUDGET) {
  const violations = [];
  let totalBytes = 0;
  let totalTriangles = 0;
  let totalEmbeddedTextures = 0;
  let largestBytes = 0;
  let maxModelTriangles = 0;

  for (const entry of entries ?? []) {
    const bytes = entry.bytes ?? 0;
    const triangles = entry.triangles ?? 0;
    const embeddedTextures = entry.embeddedTextures ?? 0;
    totalBytes += bytes;
    totalTriangles += triangles;
    totalEmbeddedTextures += embeddedTextures;
    if (bytes > largestBytes) largestBytes = bytes;
    if (triangles > maxModelTriangles) maxModelTriangles = triangles;
    if (bytes > budget.maxSingleAssetBytes) {
      violations.push(`${entry.name} is ${bytes} bytes (budget ${budget.maxSingleAssetBytes}).`);
    }
    if (triangles > budget.maxSingleModelTriangles) {
      violations.push(`${entry.name} has ${triangles} triangles (budget ${budget.maxSingleModelTriangles}).`);
    }
  }
  if (totalBytes > budget.maxTotalAssetBytes) {
    violations.push(`Total bundled assets ${totalBytes} bytes exceed budget ${budget.maxTotalAssetBytes}.`);
  }
  if (totalEmbeddedTextures > budget.maxEmbeddedTextures) {
    violations.push(`Embedded textures ${totalEmbeddedTextures} exceed budget ${budget.maxEmbeddedTextures}.`);
  }
  return {
    ok: violations.length === 0,
    totals: {
      count: (entries ?? []).length,
      totalBytes,
      largestBytes,
      totalTriangles,
      maxModelTriangles,
      totalEmbeddedTextures,
    },
    violations,
  };
}

export function evaluateJourneyAssetBudget({ villageBytes, journeys }, budget = PERFORMANCE_BUDGET) {
  const violations = [];
  if (Number.isFinite(villageBytes) && villageBytes > budget.maxVillageModelBytes) {
    violations.push(`Village models ${villageBytes} bytes exceed budget ${budget.maxVillageModelBytes}.`);
  }
  for (const [name, bytes] of Object.entries(journeys ?? {})) {
    if (Number.isFinite(bytes) && bytes > budget.maxJourneyModelBytes) {
      violations.push(`Journey "${name}" models ${bytes} bytes exceed budget ${budget.maxJourneyModelBytes}.`);
    }
  }
  return { ok: violations.length === 0, violations };
}

export function createCryptProfile() {
  return {
    active: false,
    frames: [],
    zones: [],
    marks: [],
  };
}

export function collectDungeonLightRecipes(visibleZoneIds, dungeonZoneLights, capacity = Infinity) {
  const recipes = [];
  for (const zoneId of visibleZoneIds) {
    recipes.push(...(dungeonZoneLights.get(zoneId) ?? []));
  }
  // Overflowing the shader light count must degrade gracefully, not crash
  // the render loop when content grows past the pool.
  return recipes.slice(0, capacity);
}

export async function waitForProfileTarget({
  x,
  z,
  setTarget,
  getPosition,
  wait,
  now = () => performance.now(),
  threshold = 1.2,
  timeoutMs = 20000,
}) {
  setTarget({ x, z });
  const start = now();
  while (now() - start < timeoutMs) {
    const position = getPosition();
    if (Math.hypot(position.x - x, position.z - z) < threshold) return;
    await wait(50);
  }
  throw new Error(`Profile route could not reach (${x}, ${z}).`);
}
