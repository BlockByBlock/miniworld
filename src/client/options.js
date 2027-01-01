// The pause screen: settings, sound, the difficulty, and what the graphics card is told.
import { initAudio, isMuted, setMuted } from '../audio.js';
import { foeStrength, setStrength } from '../game/crypt-plan.js';
import { isRunUnderWay } from '../game/world-rules.js';
import { showDeeds, showJournal } from '../ui/run-panels.js';
import { readDeeds } from '../run-tracker.js';
import { browserStorage } from '../save-game.js';
import { fpsCapLabel, nextFpsCap, writeSettings } from '../settings.js';
import { WORLD_DATA } from '../world-data.js';
import {
  app, autoLootButton, castBar, difficultyButton, E2E_ENABLED, fpsCapButton, gpuNotice, gpuNoticeCap, gpuNoticeDismiss,
  pauseButton, pausePanels, pauseScreen, pauseTabs, reducedMotionButton, resumeButton, soundButton,
} from './page.js';
import {
  changeSettings, enemies, frameCadence, frameSampler, rememberDeeds, saveStorage, sessionDeedRecord, settings, state,
} from './session.js';
import { controls, dungeonLights, softwareRenderer } from './stage.js';
import { updateGpuStatusLine } from './sharpness.js';
import { isRunActive, renderingPaused, runInProgress } from './playing.js';
import { sayBreaker } from './hud.js';
import { setToast } from './messages.js';
import { heroProgress, heroScreen, player, setHeroScreenOpen } from './hero.js';
import { cryptParticles, ghostPack, spellShow } from './building.js';
import { enterDungeon, isAwaitingJourney, trailTimeout } from './journeys.js';
import { setGearScreenOpen } from './gear.js';
import { stopWhirl } from './ability-visuals.js';
import { clearInputState } from './input.js';
import { diagnostics } from './test-hooks.js';

const MUTED_KEY = 'forgotten-crypt:muted';
let gpuNoticeDismissed = false;

function syncGpuNotice() {
  if (!gpuNotice) return;
  const show = state.loaded && softwareRenderer && !E2E_ENABLED && !gpuNoticeDismissed && settings.fpsCap !== '30';
  gpuNotice.classList.toggle('is-hidden', !show);
}

export function syncDifficultyUi() {
  if (!difficultyButton) return;
  const heroic = state.difficulty === 'heroic';
  const locked = isRunUnderWay(state);
  difficultyButton.textContent = heroic
    ? (locked ? 'Heroic (Locked)' : 'Heroic Crypt')
    : (locked ? 'Standard (Locked)' : 'Standard');
  difficultyButton.setAttribute('aria-pressed', String(heroic));
  difficultyButton.classList.toggle('is-heroic', heroic);
  difficultyButton.disabled = locked;
}

// Enemies grow with the hero, but only when the hero comes into a room, and never in
// the middle of a fight.
export function growFoes() {
  const choice = { difficulty: state.difficulty, foeLevel: heroProgress().level };
  // The dead as well, because some of them can be called again.
  for (const enemy of enemies) setStrength(enemy, enemy, foeStrength(WORLD_DATA, enemy, choice));
}

export function setDifficulty(difficultyId) {
  if (state.finished || state.failed) return { ok: false, reason: 'Run already ended.' };
  if (isRunUnderWay(state)) {
    setToast('Difficulty can only be changed before you enter the crypt.', 1800);
    return { ok: false, reason: 'Difficulty is locked inside the crypt.' };
  }
  if (!Object.hasOwn(WORLD_DATA.difficulties ?? {}, difficultyId)) {
    return { ok: false, reason: `Unknown difficulty "${difficultyId}".` };
  }
  state.difficulty = difficultyId;
  growFoes();
  syncDifficultyUi();
  heroScreen?.refresh();
  const def = WORLD_DATA.difficulties[difficultyId];
  setToast(difficultyId === 'heroic'
    ? `Heroic Crypt enabled (${def.description})`
    : 'Standard difficulty restored.', 2200);
  diagnostics?.publish(true);
  return { ok: true, difficulty: difficultyId };
}

export function toggleDifficulty() {
  return setDifficulty(state.difficulty === 'heroic' ? 'standard' : 'heroic');
}

export function applySettingsEffects() {
  syncDifficultyUi();
  if (fpsCapButton) fpsCapButton.textContent = fpsCapLabel(settings.fpsCap);
  if (reducedMotionButton) {
    reducedMotionButton.textContent = settings.reducedMotion ? 'On' : 'Off';
    reducedMotionButton.setAttribute('aria-pressed', String(settings.reducedMotion));
  }
  if (autoLootButton) {
    autoLootButton.textContent = settings.autoLoot ? 'On' : 'Off';
    autoLootButton.setAttribute('aria-pressed', String(settings.autoLoot));
  }
  document.body.classList.toggle('is-calm', settings.reducedMotion);
  cryptParticles?.setVisible(!settings.reducedMotion);
  spellShow?.setDensity(settings.reducedMotion ? 0.35 : 1);
  if (settings.reducedMotion) {
    state.cameraShake = 0;
    state.cameraFovKick = 0;
    dungeonLights.apply();
    ghostPack?.clear();
    if (player) stopWhirl();
  }
  updateGpuStatusLine();
  syncGpuNotice();
}

export function updateSetting(patch, toastMessage = null) {
  const prevFpsCap = settings.fpsCap;
  changeSettings(patch);
  writeSettings(saveStorage, settings);
  if (settings.fpsCap !== prevFpsCap) {
    frameCadence.reset();
    frameSampler.reset();
  }
  applySettingsEffects();
  if (toastMessage) setToast(toastMessage, 1400);
}

function setPauseTab(tabName) {
  for (const tab of pauseTabs) {
    const active = tab.dataset.pauseTab === tabName;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  for (const panel of pausePanels) {
    panel.classList.toggle('is-hidden', panel.dataset.pausePanel !== tabName);
  }
}

export function setPaused(paused) {
  if (paused === state.paused || !runInProgress()) return;
  if (paused && isAwaitingJourney) return;
  // Set before the other screen closes, or closing it would let the game run on.
  state.paused = paused;
  if (paused) {
    setHeroScreenOpen(false);
    setGearScreenOpen(false);
  }
  clearInputState();
  controls.enabled = isRunActive() && !renderingPaused;
  pauseScreen.classList.toggle('is-hidden', !paused);
  if (paused) {
    castBar.classList.add('is-hidden');
    setPauseTab('settings');
    applySettingsEffects();
    // Another tab may have earned something since.
    if (saveStorage) rememberDeeds(readDeeds(saveStorage));
    showDeeds(sessionDeedRecord);
    // Key 2 is not the same for everybody.
    showJournal(WORLD_DATA, sayBreaker);
  }
  // Keep keyboard focus and clicks inside the modal pause screen.
  for (const element of app.children) {
    if (element !== pauseScreen) element.inert = paused;
  }
  if (paused) {
    resumeButton.focus({ preventScroll: true });
    return;
  }
  // Drop focus from the pause controls so Space attacks instead of re-pausing.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (state.teleporting && trailTimeout === null && !renderingPaused) enterDungeon();
}

function applyMuted(muted) {
  setMuted(muted);
  soundButton.textContent = muted ? 'Sound off' : 'Sound on';
  soundButton.setAttribute('aria-pressed', String(!muted));
}

export function toggleMuted() {
  applyMuted(!isMuted());
  try {
    browserStorage()?.setItem(MUTED_KEY, isMuted() ? '1' : '0');
  } catch {
    // The preference lasts for this page when storage is unavailable.
  }
  setToast(isMuted() ? 'Sound muted.' : 'Sound on.', 1100);
}

difficultyButton?.addEventListener('click', () => {
  initAudio();
  toggleDifficulty();
});
pauseButton.addEventListener('click', () => setPaused(!state.paused));
resumeButton.addEventListener('click', () => setPaused(false));
soundButton.addEventListener('click', toggleMuted);
pauseTabs.forEach((tab) => {
  tab.addEventListener('click', () => setPauseTab(tab.dataset.pauseTab));
});
fpsCapButton?.addEventListener('click', () => {
  const next = nextFpsCap(settings.fpsCap);
  updateSetting({ fpsCap: next }, `Frame rate cap: ${fpsCapLabel(next)}.`);
});
reducedMotionButton?.addEventListener('click', () => {
  const next = !settings.reducedMotion;
  updateSetting({ reducedMotion: next }, next ? 'Reduced motion enabled.' : 'Reduced motion disabled.');
});
autoLootButton?.addEventListener('click', () => {
  const next = !settings.autoLoot;
  updateSetting({ autoLoot: next }, next ? 'Walk-over auto-loot enabled.' : 'Walk-over auto-loot disabled.');
});
gpuNoticeCap?.addEventListener('click', () => {
  gpuNoticeDismissed = true;
  updateSetting({ fpsCap: '30' }, 'Switched to 30 FPS (Low power).');
});
gpuNoticeDismiss?.addEventListener('click', () => {
  gpuNoticeDismissed = true;
  syncGpuNotice();
});
try {
  applyMuted(browserStorage()?.getItem(MUTED_KEY) === '1');
} catch {
  applyMuted(false);
}
