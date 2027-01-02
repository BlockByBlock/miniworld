// The end of a run, and starting a new one.
import { difficultyMultipliers } from '../game/world-rules.js';
import { showDeeds, showEarnedDeeds, showRecap, showSummary } from '../ui/run-panels.js';
import { formatDuration, recordDeedProgress } from '../run-tracker.js';
import { clearCheckpoint, readCheckpoint, writeCheckpoint } from '../save-game.js';
import { WORLD_DATA } from '../world-data.js';
import {
  endArt, endCopy, endEyebrow, endNewGameButton, endScreen, endTitle, interaction, restartButton, targetCard,
} from './page.js';
import {
  kit, rememberDeeds, runTracker, saveStorage, sessionDeedRecord, state, stopSaving,
} from './session.js';
import { controls } from './stage.js';
import { heroProgress, rememberHero, setHeroScreenOpen, skillsLearned } from './hero.js';
import { clearCombatView, showPicture } from './journeys.js';
import { hideDialogue } from './messages.js';
import { clearSelectedTarget } from './targeting.js';
import { updateHealthUi } from './hud.js';
import { setGearScreenOpen } from './gear.js';
import { DEFEAT_ART, DEFEATS, updateQuestUi } from './goals.js';
import { clearInputState } from './input.js';
import { diagnostics } from './test-hooks.js';

export function finishRun(success) {
  if (state.finished || state.failed) return;
  setHeroScreenOpen(false);
  setGearScreenOpen(false);
  state.finished = success;
  state.failed = !success;
  rememberHero();
  // Victory ends the delve; defeat keeps the last checkpoint and retries it
  // with full vitality so a low-health save cannot trap the player. The failed
  // attempt still counts toward the delve's time and deeds.
  const checkpoint = readCheckpoint(saveStorage, WORLD_DATA);
  if (success) clearCheckpoint(saveStorage);
  else if (checkpoint) {
    writeCheckpoint(saveStorage, {
      ...checkpoint,
      playerHp: state.playerMaxHp,
      difficulty: state.difficulty,
      heroId: state.heroId,
      learned: [...state.learned],
      ultimateId: state.ultimateId,
      hatchedAt: state.hatchedAt,
      runStats: runTracker.snapshot(state.elapsed),
    });
  }
  clearInputState();
  controls.enabled = false;
  clearCombatView();
  const stats = runTracker.getStats(state.elapsed);
  showSummary([
    ['Hero', kit.hero.name],
    ['Level', heroProgress().level],
    ['Skills learned', `${skillsLearned()} (${state.learned.length} levels)`],
    ['Difficulty', difficultyMultipliers(state.difficulty, WORLD_DATA.difficulties).name],
    ['Delve Time', stats.complete ? formatDuration(stats.durationSeconds) : 'Unknown'],
    ['Damage Dealt', stats.damageDealt],
    ['Interrupts', stats.castsInterrupted],
    ['Attacks Dodged', stats.attacksDodged],
  ]);
  if (success) {
    showPicture(endArt, '/assets/images/scenes/dawn.webp');
    endArt.alt = 'Morning dawn over Ravenrest with the rejoined crown resting on a mossy stone monument';
    endArt.classList.remove('is-hidden');
    endEyebrow.textContent = state.difficulty === 'heroic' ? 'HEROIC DELVE COMPLETE' : 'DELVE COMPLETE';
    endTitle.textContent = 'The crown is back.';
    endCopy.textContent = `You gave back what was taken, and every one of the dead lay down. Crypt, forest, shore, and Ravenrest itself, crossed as the ${kit.hero.name} on ${difficultyMultipliers(state.difficulty, WORLD_DATA.difficulties).name}.`;
    restartButton.textContent = 'Run it again';
    const earnedIds = runTracker.evaluateVictoryDeeds(state.elapsed, { difficulty: state.difficulty, champions: heroProgress().champions });
    const { record, newlyUnlocked } = recordDeedProgress(saveStorage, {
      earnedIds,
      cleared: true,
      clearSeconds: stats.complete ? stats.durationSeconds : null,
      heroId: state.heroId,
    });
    rememberDeeds(record);
    const displayEarned = [...new Set([...earnedIds, ...newlyUnlocked])];
    showEarnedDeeds(displayEarned, newlyUnlocked);
    showRecap([]);
    showDeeds(sessionDeedRecord);
  } else {
    hideDialogue();
    showPicture(endArt, DEFEAT_ART[state.chapter]);
    endArt.alt = `${DEFEATS[state.chapter].title}: ${DEFEATS[state.chapter].last}`;
    endArt.classList.remove('is-hidden');
    endEyebrow.textContent = DEFEATS[state.chapter].title.toUpperCase();
    endTitle.textContent = DEFEATS[state.chapter].last;
    endCopy.textContent = checkpoint
      ? 'Retry from the last chamber you entered with full vitality, or start a new delve.'
      : 'Try again and keep the dead at sword’s reach.';
    restartButton.textContent = checkpoint ? 'Retry from checkpoint' : 'Try again';
    showEarnedDeeds([], []);
    showRecap(runTracker.getDeathRecap());
  }
  endNewGameButton.classList.toggle('is-hidden', success || !checkpoint);
  endScreen.classList.remove('is-hidden');
  targetCard.classList.add('is-hidden');
  interaction.classList.add('is-hidden');
  clearSelectedTarget({ silent: true });
  updateHealthUi();
  updateQuestUi();
  restartButton.focus({ preventScroll: true });
  diagnostics?.publish(true);
}

export function resetRun() {
  window.location.reload();
}

export function startNewGame() {
  // The next run marks what was learned in this one.
  rememberHero();
  clearCheckpoint(saveStorage);
  stopSaving();
  window.location.reload();
}
