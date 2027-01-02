// Starts the game, and says what happens in each frame. Everything else is in client/.
import { initAudio } from './audio.js';
import { runAll } from './in-steps.js';
import { loadItemPictures } from './ui/item-pictures.js';
import { clearCheckpoint, hasOutdatedCheckpoint, storyFromCheckpoint } from './save-game.js';
import {
  abilitySlots, canvas, counterButtons, draftSlot, endNewGameButton, formSlots, gearSlots, heroButton, loadingFill, loadingLabel,
  parryPicks, pauseNewGameButton, restartButton,
} from './client/page.js';
import { ITEM_DEFS, regionOf } from './client/world.js';
import {
  CALM_PACE, companionActors, enemies, frameCadence, savedRun, saveStorage, settings, state, visibleZoneIds,
} from './client/session.js';
import {
  applySharpness, camera, clock, drawGame, dungeonLights, frameWatchers, initializeRenderer, renderer,
  rendererPixelRatio, viewport,
} from './client/stage.js';
import { updateAdaptiveQuality } from './client/sharpness.js';
import { isCovered, isRunActive, pauseRendering, renderingPaused, resumeRendering } from './client/playing.js';
import { setToast } from './client/messages.js';
import { applySettingsEffects } from './client/options.js';
import { celebrate, player, setHeroScreenOpen } from './client/hero.js';
import {
  blobShadows, building, buildVillage, causticWater, cryptParticles, finishes, floorSigils, foeShow, gateFx, guide, hitFlash,
  hurryJourney, isBuildingHurried, isWardenPhaseTwo, landmarks, moodLighting, sceneries, spellFx, startBuilding, tales,
  torchFx, townDummy, townScenery, townShade, townWorldGroup, ultimateShow, updateMinimap, villageFolk,
} from './client/building.js';
import {
  arriveInDungeon, DEPARTURES, resumeInVillage, seePicture, setLoading, showDeparture, showLoadingFailure, uncoverGame,
  updateHomecoming, updateModeUi,
} from './client/journeys.js';
import { rememberJourneys, saveCheckpoint } from './client/checkpoint.js';
import { updateTargetMarker } from './client/targeting.js';
import { updateProgression } from './client/progression.js';
import { updateActionUi, updateCastBar, updateHealthUi, updateTargetUi } from './client/hud.js';
import { drinkDraft, refreshGear, setGearScreenOpen, updateLesson } from './client/gear.js';
import { updateAutoLoot, updateLootDrops } from './client/loot.js';
import { gateLockKind } from './client/places.js';
import { updateQuestUi } from './client/goals.js';
import { updateInteractionUi } from './client/interactions.js';
import { updateAbilityVisuals, updateMist, updateSlowEffects } from './client/ability-visuals.js';
import { bossCard, updateBossBar, updateCombatTexts, updateGateSign, updateNameplates } from './client/overhead.js';
import { combat, foes } from './client/combat-effects.js';
import { updateCompanions } from './client/companions.js';
import { useAction, useForm } from './client/actions.js';
import { pickUse } from './client/parry-picks.js';
import { useCounter } from './client/counters.js';
import { updatePlayer, updateWeaponState } from './client/motion.js';
import { updateFoeBody } from './client/foes.js';
import { updateCamera } from './client/camera.js';
import { resetRun, startNewGame } from './client/endings.js';
import { loadVillageModels } from './client/models.js';
import { clearInputState, dropLabel } from './client/input.js';
import { prepareVillageGraphics } from './client/warmup.js';
import { diagnostics } from './client/test-hooks.js';
import './style.css';

function updateInterface(delta, force = false) {
  state.uiTimer -= delta;
  if (!force && state.uiTimer > 0) return;
  state.uiTimer = 0.1;
  updateHealthUi();
  updateActionUi();
  updateTargetUi();
  updateLesson();
  updateQuestUi();
  updateInteractionUi();
  diagnostics?.publish();
}

function animate() {
  requestAnimationFrame(animate);
  const rawDelta = clock.getDelta();
  if (renderingPaused || isBuildingHurried) return;
  const frameMs = frameCadence.advance(rawDelta * 1000, settings.fpsCap);
  if (frameMs === null) return;
  const frameDelta = frameMs / 1000;
  updateAdaptiveQuality(frameDelta);
  const delta = Math.min(frameDelta, 0.05);
  if (isCovered()) bossCard.close();
  bossCard.update(delta);
  if (isRunActive()) {
    state.elapsed += delta;
    state.ambientTime += delta * (settings.reducedMotion ? CALM_PACE : 1);
    combat.tick(delta);
    player.update(delta);
    updatePlayer(delta);
    updateWeaponState(delta);
    if (state.mode === 'dungeon') {
      updateProgression();
      updateHomecoming(delta);
      // While an ultimate gathers strength, the world all but stands still.
      const foeDelta = delta * combat.foePace();
      if (state.mode === 'dungeon' && state.started && state.combatStarted) foes.step(foeDelta);
      for (const enemy of enemies) updateFoeBody(enemy, foeDelta);
      if (isRunActive()) {
        updateCompanions(delta);
        combat.tickWounds(delta);
        updateAbilityVisuals(delta);
        hitFlash?.update(delta);
        updateLootDrops(delta);
        updateAutoLoot();
        foeShow.update(delta, state.ambientTime);
        tales.update(delta);
        guide.update(delta);
        updateCombatTexts(delta);
      }
    } else {
      villageFolk.update(delta);
      townDummy.update(delta);
      updateCompanions(delta);
      combat.tickWounds(delta);
      updateAbilityVisuals(delta);
      if (!settings.reducedMotion) {
        townScenery.sway(state.elapsed, camera.position);
        townScenery.update(delta, spellFx, player.root.position);
      }
      updateCombatTexts(delta);
    }
  }
  if (isRunActive()) celebrate(delta);
  if (isRunActive()) {
    blobShadows[state.mode].update(player, companionActors);
    updateCamera(delta);
    if (state.mode === 'dungeon') {
      const wardenPhaseTwo = isWardenPhaseTwo();
      dungeonLights.flicker(state.elapsed, ultimateShow.light, player.root.position);
      moodLighting.update(delta);
      const region = regionOf(state.currentRoomId);
      if (region === 'crypt') {
        finishes.crypt.update(state.ambientTime);
        sceneries.crypt.update(state.ambientTime, moodLighting.beam, moodLighting.around);
      } else sceneries[region].update(delta, state.ambientTime, moodLighting, spellFx, player.root.position, settings.reducedMotion);
      landmarks?.update(delta);
      for (const { lid } of state.chests) lid?.update(delta);
      updateMist(delta);
      updateSlowEffects(delta);
      torchFx?.update(state.ambientTime, visibleZoneIds, camera.quaternion);
      gateFx?.update(delta, state.ambientTime, state.gates, gateLockKind);
      causticWater?.update(state.ambientTime);
      cryptParticles?.update(state.ambientTime, visibleZoneIds, wardenPhaseTwo, delta);
      floorSigils?.update(state.ambientTime, {
        westSeal: state.seals.west,
        eastSeal: state.seals.east,
        archiveKey: state.archiveKey,
        wardenPhaseTwo,
        delta,
      });
    }
    updateCastBar();
    state.overlayTimer -= delta;
    if (state.overlayTimer <= 0) {
      state.overlayTimer = 1 / 30;
      updateNameplates();
      if (state.mode === 'dungeon') dropLabel.update();
      updateGateSign();
      updateBossBar();
    }
    updateMinimap(delta);
    updateInterface(delta);
    updateTargetMarker(delta);
  }
  // Outside the run check, so the last blow finishes its effect behind the end screen.
  if (state.loaded && !isCovered() && !bossCard.isOpen()) {
    dungeonLights.updateFlash(delta);
    spellFx.update(delta, player.root.position);
  }
  const profile = window.__cryptProfile;
  if (profile?.active) {
    const info = renderer.info;
    profile.frames.push({
      t: performance.now(),
      calls: info.render.calls,
      tris: info.render.triangles,
      programs: info.programs?.length ?? 0,
      lights: dungeonLights.countLit(),
    });
  }
  drawGame();
  for (const seen of frameWatchers.splice(0)) seen();
}

window.addEventListener('resize', () => {
  viewport.width = window.innerWidth;
  viewport.height = window.innerHeight;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer?.setSize(window.innerWidth, window.innerHeight);
  renderer?.setPixelRatio(rendererPixelRatio());
  if (renderer) applySharpness();
  // It is empty now, and with a frame cap the next picture may take a moment.
  if (state.loaded && !renderingPaused) drawGame();
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  clearInputState();
  saveCheckpoint();
});
window.addEventListener('pagehide', saveCheckpoint);

abilitySlots.forEach((button) => {
  button.addEventListener('click', () => useAction(button.dataset.ability));
});
parryPicks.forEach((button) => {
  button.addEventListener('click', () => {
    pickUse(button.dataset.pick);
    // Or the space bar would pick it again.
    button.blur();
  });
});
counterButtons.forEach((button) => {
  button.addEventListener('click', () => {
    useCounter(button.dataset.counter);
    button.blur();
  });
});
formSlots.forEach((button) => {
  button.addEventListener('click', () => useForm(button.dataset.form));
});
gearSlots.forEach((button) => {
  button.addEventListener('click', () => {
    initAudio();
    setGearScreenOpen(true);
  });
});
draftSlot.addEventListener('click', () => {
  initAudio();
  drinkDraft();
  // Or the space bar would drink the next one.
  draftSlot.blur();
});
restartButton.addEventListener('click', resetRun);
endNewGameButton.addEventListener('click', startNewGame);
pauseNewGameButton.addEventListener('click', startNewGame);
heroButton.addEventListener('click', () => {
  initAudio();
  setHeroScreenOpen(!state.heroScreenOpen);
});

// How far the card is when the village stands, and the first journey is still to be built.
const BUILD_FROM = 0.45;

async function start() {
  // Nothing is worth seeing before the village stands.
  canvas.style.visibility = 'hidden';
  try {
    initializeRenderer();
  } catch (error) {
    console.error(error);
    loadingLabel.textContent = 'WebGL 2 could not start. Check your browser’s graphics settings and reload.';
    loadingFill.style.background = '#b5656b';
    return;
  }
  canvas.addEventListener('webglcontextlost', pauseRendering);
  canvas.addEventListener('webglcontextrestored', resumeRendering);
  try {
    animate();
    await loadVillageModels();
    setLoading(0.42, 'Lighting the lanterns');
    buildVillage();
    runAll(townShade.bake(renderer, [townWorldGroup]));
    await prepareVillageGraphics();
    const story = savedRun && storyFromCheckpoint(savedRun);
    if (story) {
      state.chapter = story.chapter;
      state.chartRead = story.chartRead;
      rememberJourneys(savedRun);
    }
    if (state.chapter !== 'home') startBuilding(state.chapter);
    // Someone in the middle of a journey goes on there. For everybody else the way is ready
    // before they take their first step, so nothing is left to do in the village.
    const isOnTheWay = story && !story.inTown;
    if (isOnTheWay) showDeparture(BUILD_FROM, DEPARTURES[state.chapter], DEPARTURES[state.chapter].back);
    if (building) await hurryJourney(BUILD_FROM, isOnTheWay ? DEPARTURES[state.chapter].back : 'Finding the way below');
    await seePicture();
    state.loaded = true;
    loadItemPictures(Object.keys(ITEM_DEFS));
    applySettingsEffects();
    updateModeUi();
    updateInterface(0, true);
    refreshGear();
    updateMinimap(0, true);
    if (story?.inTown) resumeInVillage(savedRun);
    else if (savedRun) arriveInDungeon(savedRun);
    else if (hasOutdatedCheckpoint(saveStorage)) {
      clearCheckpoint(saveStorage);
      setToast('Gear works in a new way, so your last run cannot go on. Your records and your hero are safe.', 6000);
    } else setToast('Find Ranger Rowan by the archery yard, or press K to choose your hero.');
    uncoverGame();
    await new Promise((resolve) => { frameWatchers.push(resolve); });
    window.__gameReady = true;
    diagnostics?.publish(true);
  } catch (error) {
    console.error(error);
    showLoadingFailure();
  }
}

start();
