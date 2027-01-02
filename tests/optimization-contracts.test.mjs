import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  PERFORMANCE_BUDGET,
  collectDungeonLightRecipes,
  computeAdaptiveResolution,
  createCryptProfile,
  createFrameCadence,
  createFrameSampler,
  createSceneryWatch,
  detectSoftwareRenderer,
  drawnCorner,
  evaluateAssetBudget,
  evaluateFrameBudget,
  evaluateJourneyAssetBudget,
  frameIntervalMsForCap,
  shouldStepFrame,
  waitForProfileTarget,
} from '../src/optimization-contracts.js';
import {
  cryptAssets,
  ravenrestAssets,
  shoreAssets,
  villageAssets,
} from '../src/asset-order.js';
import {
  isInterruptibleAttack,
  projectileFlightSeconds,
} from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';

function collectFiles(directory, extension) {
  const results = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) results.push(...collectFiles(fullPath, extension));
    else if (entry.name.endsWith(extension)) results.push(fullPath);
  }
  return results;
}

function inspectGlb(filePath) {
  const buffer = readFileSync(filePath);
  const jsonLength = buffer.readUInt32LE(12);
  const gltf = JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength));
  let triangles = 0;
  for (const mesh of gltf.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      if (primitive.indices !== undefined) {
        triangles += (gltf.accessors?.[primitive.indices]?.count ?? 0) / 3;
      } else if (primitive.attributes?.POSITION !== undefined) {
        triangles += (gltf.accessors?.[primitive.attributes.POSITION]?.count ?? 0) / 3;
      }
    }
  }
  return {
    name: filePath.split('/').slice(-2).join('/'),
    bytes: statSync(filePath).size,
    triangles: Math.round(triangles),
    embeddedTextures: (gltf.images ?? []).length,
  };
}

test('creates an inactive profiling buffer', () => {
  const profile = createCryptProfile();

  assert.equal(profile.active, false);
  assert.deepEqual(profile.frames, []);
  assert.deepEqual(profile.zones, []);
  assert.deepEqual(profile.marks, []);
});

test('keeps the five visible hub and branch lights and truncates overflow', () => {
  const recipes = new Map([
    ['hub', [{ id: 'hub-1' }, { id: 'hub-2' }, { id: 'hub-3' }, { id: 'hub-4' }]],
    ['westGate', [{ id: 'west-1' }]],
  ]);

  assert.equal(collectDungeonLightRecipes(['hub', 'westGate'], recipes, 5).length, 5);
  const overflow = collectDungeonLightRecipes(['hub', 'westGate'], recipes, 3);
  assert.deepEqual(overflow.map((recipe) => recipe.id), ['hub-1', 'hub-2', 'hub-3']);
});

test('fails a profiling route step when the target is unreachable', async () => {
  let now = 0;
  let target = null;

  await assert.rejects(
    waitForProfileTarget({
      x: 1,
      z: 1,
      setTarget: (nextTarget) => { target = nextTarget; },
      getPosition: () => ({ x: 0, z: 0 }),
      wait: async () => { now += 50; },
      now: () => now,
      timeoutMs: 100,
    }),
    /Profile route could not reach \(1, 1\)/,
  );
  assert.deepEqual(target, { x: 1, z: 1 });
});

test('adaptive resolution downshifts on slow frames and requires two fast samples to recover', () => {
  const down = computeAdaptiveResolution({ averageFrameMs: 24, currentScale: 1, fastSamples: 1, cooldown: 0 });
  assert.deepEqual(down, { nextScale: 0.9, fastSamples: 0, changed: true });

  const cooled = computeAdaptiveResolution({ averageFrameMs: 28, currentScale: 0.9, fastSamples: 0, cooldown: 0.5 });
  assert.deepEqual(cooled, { nextScale: 0.9, fastSamples: 0, changed: false });

  const floored = computeAdaptiveResolution({
    averageFrameMs: 30,
    currentScale: PERFORMANCE_BUDGET.minResolutionScale,
    fastSamples: 0,
    cooldown: 0,
  });
  assert.deepEqual(floored, { nextScale: PERFORMANCE_BUDGET.minResolutionScale, fastSamples: 0, changed: false });

  const firstFast = computeAdaptiveResolution({ averageFrameMs: 14, currentScale: 0.8, fastSamples: 0, cooldown: 0 });
  assert.deepEqual(firstFast, { nextScale: 0.8, fastSamples: 1, changed: false });

  const secondFast = computeAdaptiveResolution({ averageFrameMs: 14, currentScale: 0.8, fastSamples: 1, cooldown: 0 });
  assert.deepEqual(secondFast, { nextScale: 0.85, fastSamples: 0, changed: true });
});

test('a lower resolution fills the window from a corner of the same canvas', () => {
  for (const [width, height] of [[1920, 1080], [1366, 768], [1707, 961], [2560, 1329]]) {
    for (const pixelRatio of [0.75, 1, 1.0954, 1.25]) {
      const canvas = [width, height].map((length) => Math.floor(length * pixelRatio));
      assert.deepEqual(drawnCorner({ width, height, pixelRatio, scale: 1 }), { width, height, stretchX: 1, stretchY: 1 });
      for (let scale = PERFORMANCE_BUDGET.minResolutionScale; scale < 0.99; scale += 0.05) {
        const corner = drawnCorner({ width, height, pixelRatio, scale });
        for (const [index, [length, stretch]] of [[corner.width, corner.stretchX], [corner.height, corner.stretchY]].entries()) {
          const label = `${width}x${height} at ${pixelRatio}, scale ${scale}`;
          // Three.js rounds a viewport in one place and rounds it down in another.
          const pixels = Math.floor(length * pixelRatio);
          assert.equal(pixels, Math.round(length * pixelRatio), label);
          assert.ok(pixels < canvas[index] && Math.abs(pixels / canvas[index] - scale) < 0.002, label);
          assert.ok(Math.abs(pixels * stretch - canvas[index]) < 1e-6, `${label} leaves a gap or cuts something off`);
        }
      }
    }
  }
});

test('detects software WebGL renderers without flagging hardware integrated GPUs', () => {
  assert.equal(detectSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))'), true);
  assert.equal(detectSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)'), true);
  assert.equal(detectSoftwareRenderer('Microsoft Basic Render Driver'), true);
  assert.equal(detectSoftwareRenderer('ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11 vs_5_0 ps_5_0)'), false);
  assert.equal(detectSoftwareRenderer('Apple M2'), false);
  assert.equal(detectSoftwareRenderer(''), false);
});

test('frame and asset budget evaluators catch 10-year-old PC regressions', () => {
  const cleanFrame = evaluateFrameBudget({
    shadowMapEnabled: false,
    calls: 105,
    triangles: 60_000,
    programs: 31,
    activeLights: 4,
    programGrowth: 0,
    geometryGrowth: 0,
  });
  assert.equal(cleanFrame.ok, true);

  const badFrame = evaluateFrameBudget({
    shadowMapEnabled: true,
    calls: PERFORMANCE_BUDGET.maxDrawCallsPerFrame + 1,
    triangles: PERFORMANCE_BUDGET.maxTrianglesPerFrame + 1,
    programs: PERFORMANCE_BUDGET.maxShaderPrograms + 1,
    activeLights: PERFORMANCE_BUDGET.maxActiveDungeonLights + 1,
    programGrowth: 1,
    geometryGrowth: 2,
  });
  assert.equal(badFrame.ok, false);
  assert.equal(badFrame.violations.length, 7);

  const badAssets = evaluateAssetBudget([
    {
      name: 'huge.glb',
      bytes: PERFORMANCE_BUDGET.maxTotalAssetBytes + 1,
      triangles: PERFORMANCE_BUDGET.maxSingleModelTriangles + 1,
      embeddedTextures: PERFORMANCE_BUDGET.maxEmbeddedTextures + 1,
    },
  ]);
  assert.equal(badAssets.ok, false);
  assert.equal(badAssets.violations.length, 4);
});

test('bundled assets stay within the 10-year-old PC asset budget', () => {
  const assetsDir = fileURLToPath(new URL('../public/assets', import.meta.url));
  const glbs = collectFiles(assetsDir, '.glb').map(inspectGlb);
  assert.ok(glbs.length > 0, 'expected bundled GLB models under public/assets');

  const images = collectFiles(assetsDir, '.webp').map((path) => ({ name: path, bytes: statSync(path).size }));
  assert.ok(images.length > 0, 'expected portraits and effect sheets under public/assets');

  const report = evaluateAssetBudget([...glbs, ...images], PERFORMANCE_BUDGET);
  assert.equal(report.ok, true, `Asset budget violations:\n${report.violations.join('\n')}`);
});

test('village and per-journey model sets stay within their stage budgets', () => {
  const bytesOf = (keys) => {
    const urls = new Set([...keys].map((key) => WORLD_DATA.assets[key]));
    let total = 0;
    for (const url of urls) total += statSync(fileURLToPath(new URL(`../public${url}`, import.meta.url))).size;
    return total;
  };
  const live = evaluateJourneyAssetBudget({
    villageBytes: bytesOf(villageAssets(WORLD_DATA)),
    journeys: {
      crypt: bytesOf(cryptAssets(WORLD_DATA)),
      shore: bytesOf(shoreAssets(WORLD_DATA)),
      ravenrest: bytesOf(ravenrestAssets(WORLD_DATA)),
    },
  }, PERFORMANCE_BUDGET);
  assert.equal(live.ok, true, `Journey asset budget violations:\n${live.violations.join('\n')}`);

  const over = evaluateJourneyAssetBudget({
    villageBytes: PERFORMANCE_BUDGET.maxVillageModelBytes + 1,
    journeys: { canyon: PERFORMANCE_BUDGET.maxJourneyModelBytes + 1 },
  }, PERFORMANCE_BUDGET);
  assert.equal(over.ok, false);
  assert.equal(over.violations.length, 2);
});

test('client source respects the 10-year-old PC forward-rendering and DOM guardrails', () => {
  const srcDir = fileURLToPath(new URL('../src', import.meta.url));
  const jsFiles = collectFiles(srcDir, '.js');
  const forbiddenPatterns = [
    [/\bEffectComposer\b|\bUnrealBloomPass\b|\bShaderPass\b|\bN8AO\b/, 'offscreen post-processing pass'],
    [/shadowMap\.enabled\s*=\s*true/, 'real-time shadow maps'],
    [/nameplate\.element\.style\.(left|top)\s*=/, 'layout-thrashing nameplate left/top assignment'],
  ];

  const violations = [];
  for (const file of jsFiles) {
    const source = readFileSync(file, 'utf8');
    for (const [pattern, label] of forbiddenPatterns) {
      if (pattern.test(source)) violations.push(`${file.split('/src/')[1]}: ${label}`);
    }
  }
  assert.deepEqual(violations, [], `10-year-old PC guardrail violations:\n${violations.join('\n')}`);
});

test('frame-rate cap cadence handles auto, 60 FPS, and 30 FPS with vsync jitter tolerance', () => {
  assert.equal(frameIntervalMsForCap('auto'), 0);
  assert.ok(Math.abs(frameIntervalMsForCap('60') - 1000 / 60) < 0.01);
  assert.ok(Math.abs(frameIntervalMsForCap('30') - 1000 / 30) < 0.01);

  assert.equal(shouldStepFrame(0, 'auto'), true);
  assert.equal(shouldStepFrame(16.7, '30'), false);
  assert.equal(shouldStepFrame(32.0, '30'), true);
  assert.equal(shouldStepFrame(10.0, '60'), false);
  assert.equal(shouldStepFrame(15.5, '60'), true);

  // Deliberate 30 FPS pacing (~33.3ms/frame) must not trigger resolution downshift.
  const cap30Steady = computeAdaptiveResolution({
    averageFrameMs: 34,
    currentScale: 1,
    fastSamples: 0,
    cooldown: 0,
    fpsCap: '30',
  });
  assert.deepEqual(cap30Steady, { nextScale: 1, fastSamples: 0, changed: false });

  // Truly slow frames (> 38.3ms) under 30 FPS cap still downshift.
  const cap30Slow = computeAdaptiveResolution({
    averageFrameMs: 42,
    currentScale: 1,
    fastSamples: 0,
    cooldown: 0,
    fpsCap: '30',
  });
  assert.deepEqual(cap30Slow, { nextScale: 0.9, fastSamples: 0, changed: true });
});

test('decoration goes only when a computer stays slow at the lowest resolution', () => {
  const slow = { averageFrameMs: 40, currentScale: PERFORMANCE_BUDGET.minResolutionScale };
  const watch = createSceneryWatch();
  const answers = (samples) => samples.map((sample) => watch.sample(sample));
  assert.deepEqual(answers([slow, slow, slow]), [false, false, false]);
  // One good second starts the count again.
  assert.deepEqual(answers([{ ...slow, averageFrameMs: 15 }, slow, slow, slow, slow, slow]), [false, false, false, false, true, false]);
  const steady = createSceneryWatch();
  for (const sample of [{ ...slow, currentScale: 1 }, { ...slow, averageFrameMs: 34, fpsCap: '30' }]) {
    for (let second = 0; second < 10; second += 1) assert.equal(steady.sample(sample), false);
  }
});

test('a hiccup is not a slow computer, but a very slow computer still is', () => {
  const feed = (sampler, frames) => frames.map((seconds) => sampler.add(seconds)).filter((average) => average !== null);
  const smooth = Array(70).fill(1 / 60);
  for (const hiccup of [[0.4], [0.4, 0.4], [30], [2, 0.3]]) {
    const sampler = createFrameSampler(1);
    const [average, ...more] = feed(sampler, [...smooth.slice(0, 40), ...hiccup, ...smooth]);
    assert.ok(Math.abs(average - 1000 / 60) < 1 && more.length === 0, `${hiccup} spoiled the sample: ${average}`);
  }
  const crawling = feed(createFrameSampler(1), Array(12).fill(0.4));
  assert.ok(crawling.length >= 2 && crawling.every((average) => Math.abs(average - 400) < 1), 'under three frames a second goes unnoticed');
});

test('a frame-rate cap holds its rate on common displays without lowering resolution', () => {
  for (const [fpsCap, refreshRates] of [['60', [60, 75, 90, 100, 120, 144, 165, 240]], ['30', [50, 60, 72, 75, 100, 144]]]) {
    for (const hz of refreshRates) {
      const label = `${fpsCap} FPS cap at ${hz} Hz`;
      const cadence = createFrameCadence();
      let frames = 0;
      let playedMs = 0;
      let sampleMs = 0;
      let sampleFrames = 0;
      for (let refresh = 0; refresh < hz * 20; refresh += 1) {
        const frameMs = cadence.advance(1000 / hz, fpsCap);
        if (frameMs === null) continue;
        frames += 1;
        playedMs += frameMs;
        sampleMs += frameMs;
        sampleFrames += 1;
        if (sampleMs < 1000) continue;
        const { nextScale } = computeAdaptiveResolution({ averageFrameMs: sampleMs / sampleFrames, currentScale: 1, fpsCap });
        assert.equal(nextScale, 1, `${label} lowered the resolution`);
        sampleMs = 0;
        sampleFrames = 0;
      }
      const fps = frames / 20;
      assert.ok(Math.abs(fps / Number(fpsCap) - 1) < 0.05, `${label} ran at ${fps}`);
      assert.ok(Math.abs(playedMs - 20_000) < 50, `${label} played ${playedMs} ms of 20 s`);
    }
  }
  assert.equal(createFrameCadence().advance(7, 'auto'), 7);
});

test('frame-rate cadence drops stall debt and ignores invalid deltas', () => {
  const cadence = createFrameCadence();
  assert.equal(cadence.advance(Number.NaN, '30'), null);
  assert.equal(cadence.advance(-5, '30'), null);
  // A 66 ms hitch under a 30 FPS cap must draw once and not fire an immediate
  // catch-up frame on the very next 144 Hz refresh.
  assert.equal(cadence.advance(66, '30'), 66);
  assert.equal(cadence.advance(1000 / 144, '30'), null);
});

test('every hero has time to react to a cast and interrupt it', () => {
  const casts = Object.entries(WORLD_DATA.enemyProfiles).flatMap(([key, { moves = [], attackRange }]) => moves
    .filter(({ type, interruptible }) => !['heal', 'shield'].includes(type) && interruptible !== false)
    // Whoever casts around themselves can be reached by anyone they can hit, and
    // whoever is farther away than 8 meters has time to step aside.
    .map(({ label, windup, range, radius, at, type }) => [`${key}: ${label}`, windup, type === 'burst' ? radius
      : at === 'self' || type === 'ring' ? attackRange : Math.min(range ?? 8, 8)]));
  assert.ok(casts.length > 15);
  for (const { name, abilities: { interrupt } } of Object.values(WORLD_DATA.heroes.roster)) {
    for (const [key, seconds, distance] of casts) {
      const flight = interrupt.projectile ? projectileFlightSeconds(interrupt.projectile, distance) : 0;
      // Some have to take a few steps before they can reach the caster.
      // And some reach everyone around them.
      const walk = Math.max(0, distance - (interrupt.range || interrupt.radius)) / WORLD_DATA.player.speed;
      const spare = seconds - interrupt.windup - flight - walk;
      assert.ok(spare >= 0.4, `${key} leaves the ${name} ${spare.toFixed(2)} s to react at its full range`);
    }
  }
});

// With the edges the wrong way round, some graphics cards answer with nothing.
test('every smoothstep in a shader has its edges in order', () => {
  const edges = collectFiles(fileURLToPath(new URL('../src', import.meta.url)), '.js').flatMap((path) => (
    [...readFileSync(path, 'utf8').matchAll(/smoothstep\((-?[\d.]+), (-?[\d.]+)/g)]
      .map(([text, low, high]) => ({ text: `${path}: ${text}`, isInOrder: Number(low) < Number(high) }))));
  assert.ok(edges.length > 50, `found only ${edges.length}`);
  assert.deepEqual(edges.filter(({ isInOrder }) => !isInOrder).map(({ text }) => text), []);
});

test('marks only announced casts as interruptible', () => {
  assert.equal(isInterruptibleAttack({ kind: 'cast', label: 'DEATH PULSE', interruptible: true }), true);
  assert.equal(isInterruptibleAttack({ kind: 'cast', label: 'POUNCE', interruptible: false }), false);
  assert.equal(isInterruptibleAttack({ kind: 'melee', label: 'STRIKE' }), false);
  assert.equal(isInterruptibleAttack(null), false);
});
