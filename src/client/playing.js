// Whether the game goes on right now, or waits behind a screen, a picture, or a boss card.
import { renderStatus } from './page.js';
import { frameCadence, state } from './session.js';
import { clock, controls } from './stage.js';
import { restoreShade } from './building.js';
import { enterDungeon, isAwaitingJourney, trailTimeout } from './journeys.js';
import { bossCard } from './overhead.js';
import { clearInputState } from './input.js';

export const runInProgress = () => state.loaded && !state.finished && !state.failed;
// Whether a screen covers the game, which waits behind it.
export const isCovered = () => state.paused || state.heroScreenOpen || state.gearScreenOpen;
// Nor does anything go on behind the picture of a journey that is still being built, or
// behind the card of a boss.
export const isRunActive = () => runInProgress() && !isCovered() && !isAwaitingJourney && !bossCard.isOpen();
export const canPlay = () => isRunActive() && !renderingPaused;
export let renderingPaused = false;

export function pauseRendering() {
  renderingPaused = true;
  controls.enabled = false;
  clearInputState();
  renderStatus.classList.remove('is-hidden');
}

export function resumeRendering() {
  renderingPaused = false;
  restoreShade();
  controls.enabled = isRunActive() || !state.loaded;
  clock.getDelta();
  frameCadence.reset();
  renderStatus.classList.add('is-hidden');
  if (state.teleporting && trailTimeout === null) enterDungeon();
}
