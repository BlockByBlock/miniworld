// Setting out, arriving, and coming home, and the cards that cover the game meanwhile.
import { playSfx } from '../audio.js';
import { setShare, setText } from '../ui/dom.js';
import { clearStatuses } from '../game/statuses.js';
import { HOMECOMING, isInVillage, isJourneyOver, JOURNEYS, storyRole, whoAnswers } from '../game/world-rules.js';
import { hasLostSkills } from '../save-game.js';
import { createStoryPicture } from '../ui/story-picture.js';
import { EFFECT_DROP } from '../scenery/town-scenery.js';
import { WORLD_DATA } from '../world-data.js';
import {
  abilityStrip, app, areaName, bossBar, canvas, castBar, gateSign, gearCardRoot, loadingArt, loadingFill, loadingLabel,
  loadingScreen, minimap, minimapLabel, pageParams, targetCard, toast,
} from './page.js';
import { regionOf, ZONE_BY_ID } from './world.js';
import {
  combatTextPool, companionActors, enemies, frameSampler, kit, practiceMeter, runTracker, state, visibleZoneIds,
} from './session.js';
import {
  combatFxRoot, controls, dungeonLights, dungeonScene, frameWatchers, nameplates, scene, townScene,
} from './stage.js';
import { canPlay, isRunActive, renderingPaused } from './playing.js';
import { hideDialogue, setToast, showDialogue } from './messages.js';
import { growFoes, syncDifficultyUi } from './options.js';
import { growToLevel, player, syncBody, syncHeroPresentation } from './hero.js';
import {
  foeShow, frostCages, gateFrames, hitFlash, hurryJourney, isJourneyReady, leaveJourney, moodLighting, sceneries,
  spellFx, startBuilding, syncRimMood, tales, townDummy, townNpcs, ultimateShow, updateMinimap, villageFolk, wardDome,
} from './building.js';
import { isOpened, updateZoneVisibility } from './zones.js';
import { applyJourneyProgress, applyRunProgress, rememberPlace, saveCheckpoint } from './checkpoint.js';
import { clearSelectedTarget, isTargetableDummy, runObjectivesComplete, selectedTarget } from './targeting.js';
import { updateActionUi, updateCastBar, updateHealthUi, updateProgressUi, updateTargetUi } from './hud.js';
import { updateQuestUi } from './goals.js';
import { stopHeroAction } from './ability-visuals.js';
import { bossCard, forgetBoss } from './overhead.js';
import { combat, foes } from './combat-effects.js';
import { aimCameraAtHero } from './camera.js';
import { clearClickMove, clearInputState, stopHovering } from './input.js';
import { diagnostics } from './test-hooks.js';

export let isAwaitingJourney = false;
export let trailTimeout = null;

const storyPicture = createStoryPicture({ image: loadingArt, input: window });

export function setLoading(progress, label) {
  setShare(loadingFill, progress);
  setText(loadingLabel, label);
}

export function updateModeUi() {
  const inTown = state.mode === 'town';
  const practicing = inTown && isTargetableDummy(selectedTarget);
  areaName.textContent = inTown ? 'Ravenrest Village' : ZONE_BY_ID.get(state.currentRoomId)?.label ?? 'Entrance Vault';
  minimapLabel.textContent = inTown ? 'VILLAGE MAP' : `${regionOf(state.currentRoomId).toUpperCase()} MAP`;
  minimap.closest('.minimap-card')?.classList.remove('is-hidden');
  targetCard.classList.toggle('is-hidden', inTown && !practicing);
  abilityStrip.classList.toggle('is-hidden', inTown && !practicing);
  gearCardRoot.classList.toggle('is-hidden', inTown);
  syncDifficultyUi();
  if (inTown && !practicing) {
    castBar.classList.add('is-hidden');
    clearSelectedTarget({ silent: true });
  } else {
    updateTargetUi();
    updateActionUi();
  }
}

export const npcInReach = () => whoAnswers(townNpcs.filter((npc) => isInVillage(npc, state)), (npc) => player.root.position.distanceTo(npc.root.position), storyRole(state));

// How the hero sets out on each journey: what the screen says meanwhile, and which
// way they look when they arrive.
export const DEPARTURES = {
  crypt: { eyebrow: 'LEAVING RAVENREST', title: 'Below the hill…', label: 'Opening the crypt', back: 'Finding the way back down', facing: 0, art: '/assets/scenes/crypt.webp' },
  shore: { eyebrow: 'LEAVING RAVENREST', title: 'Down to the shore…', label: 'Clearing the coast road', back: 'Finding the way back to the shore', facing: -Math.PI / 2, art: '/assets/scenes/shore.webp' },
  ravenrest: { eyebrow: 'THE ROAD HOME', title: 'Smoke over Ravenrest…', label: 'Running the last mile', back: 'Finding the way back to Ravenrest', facing: Math.PI, art: '/assets/scenes/overrun.webp' },
};

// Until a new picture is there, nothing shows, rather than the one before it.
export function showPicture(image, src) {
  if (image.getAttribute('src') === src) return;
  image.style.visibility = 'hidden';
  image.onload = () => { image.style.visibility = ''; };
  image.src = src;
}

// Back in the village, while the coast road is being built.
const HOME_AGAIN = { eyebrow: 'THE ROAD HOME', title: 'Back to Ravenrest…', label: 'Walking up the hill', art: '/assets/scenes/ravenrest.webp' };

export function showDeparture(progress, { eyebrow, title, art }, label) {
  storyPicture.show(art);
  loadingScreen.querySelector('.eyebrow').textContent = eyebrow;
  loadingScreen.querySelector('h2').textContent = title;
  setLoading(progress, label);
}

// Tests look at pictures only if they ask for it, see tests/browser/village.test.mjs.
export const showsPictures = () => !diagnostics || pageParams.has('pictures');

// In the village the picture of the next journey is already on its way, so that it is there
// as soon as the hero sets out.
let nextPicture = null;
function expectDeparture() {
  const departure = DEPARTURES[state.chapter];
  if (state.mode !== 'town' || !departure || !showsPictures()) return;
  nextPicture ??= new Image();
  nextPicture.src = departure.art;
}

// The game is back once there is something to see, or it would come back black.
export function uncoverGame() {
  frameWatchers.push(() => {
    if (isAwaitingJourney) return;
    loadingScreen.classList.add('is-hidden');
    canvas.style.visibility = '';
    expectDeparture();
  });
}

// Builds the next journey behind a picture, stays there until that has been seen, and
// then goes on with `then`.
async function waitForJourney(departure, then) {
  if (isAwaitingJourney) return;
  isAwaitingJourney = true;
  hideDialogue();
  clearInputState();
  showDeparture(0.05, departure, departure.label);
  loadingScreen.classList.remove('is-hidden');
  canvas.style.visibility = 'hidden';
  try {
    if (!isJourneyReady()) await hurryJourney(0.05, departure.label);
  } catch (error) {
    console.error(error);
    showLoadingFailure();
    return;
  }
  await seePicture();
  isAwaitingJourney = false;
  then();
  uncoverGame();
}

export async function seePicture() {
  if (!showsPictures()) return;
  setLoading(1, 'Ready. Press any key or tap to go on.');
  loadingScreen.classList.add('is-ready');
  await storyPicture.stay();
  loadingScreen.classList.remove('is-ready');
}

// Everyone gets to see where they are going, and by then the way is built.
export function enterDungeon() {
  if (!canPlay() || state.mode === 'dungeon' || state.chapter === 'home') return;
  if (isJourneyReady() && !showsPictures()) arriveInDungeon();
  else waitForJourney(DEPARTURES[state.chapter], arriveInDungeon);
}

export function arriveInDungeon(checkpoint = null) {
  if (!canPlay() || state.mode === 'dungeon') return;
  window.clearTimeout(trailTimeout);
  trailTimeout = null;
  clearClickMove();
  practiceMeter.reset();
  frameSampler.reset();
  stopHeroAction();
  clearStatuses(townDummy);
  const isNewRun = !checkpoint && state.chapter === 'crypt';
  if (checkpoint) runTracker.resume(checkpoint.runStats, state.elapsed);
  else if (isNewRun) runTracker.reset(state.elapsed);
  combat.clearEffects();
  combatTextPool.clear();
  state.mode = 'dungeon';
  spellFx.clear();
  dungeonScene.add(combatFxRoot);
  combatFxRoot.position.y = 0;
  state.teleporting = false;
  for (const actor of [...townNpcs, townDummy]) nameplates.hide(actor);
  hideDialogue();
  // A resumed run is already underway, so the HUD shows its real objective;
  // enemies still wait for movement through combatStarted.
  state.started = Boolean(checkpoint);
  state.combatStarted = false;
  player.root.removeFromParent();
  scene.add(player.root);
  const { entrance } = JOURNEYS[state.chapter];
  const entry = checkpoint?.position ?? entrance;
  player.root.position.set(entry.x, 0, entry.z);
  player.root.rotation.y = DEPARTURES[state.chapter].facing;
  player.setWeaponSheathed(true);
  state.currentRoomId = checkpoint?.roomId ?? entrance.roomId;
  state.currentZoneId = state.currentRoomId;
  state.discoveredRooms = new Set([...(checkpoint?.discoveredRooms ?? (isNewRun ? [] : state.discoveredRooms)), state.currentRoomId]);
  if (checkpoint) {
    applyRunProgress(checkpoint);
    applyJourneyProgress(checkpoint);
  } else if (isNewRun) {
    state.signatureUnlocked = false;
  }
  // Once it is known who has fallen, and so what level the hero is.
  growFoes();
  growToLevel(checkpoint?.playerHp);
  combat.resetCompanions();
  syncHeroPresentation();
  updateProgressUi();
  gateFrames.mountAll(state.gates, state.currentRoomId);
  foes.enterRoom();
  foeShow.clear();
  if (showsPictures()) bossCard.prepare(enemies.filter(({ boss, champion, dead }) => (boss || champion) && !dead));
  rememberPlace(entry.x, entry.z);
  visibleZoneIds.clear();
  updateZoneVisibility(state.currentRoomId, true);
  syncRimMood();
  aimCameraAtHero();
  clearSelectedTarget({ silent: true });
  updateModeUi();
  updateCastBar();
  updateMinimap(0, true);
  if (checkpoint) {
    sayResumed(checkpoint, ZONE_BY_ID.get(state.currentRoomId)?.label ?? 'the crypt');
  } else if (state.chapter === 'shore') {
    showDialogue('Guard Elin', `Wren swore they would come back, ${kit.hero.name}. Find out why they never did.`, 5000);
    setToast('The coast road leads down to Saltgrave Shore.', 2600);
    tollShoreBell();
  } else if (state.chapter === 'ravenrest') {
    setToast('Ravenrest is burning, and the dead are in its streets. Wren is on the road ahead.', 4200);
  } else {
    showDialogue('Ranger Rowan', `Wren went down there and never came back, ${kit.hero.name}, and the dead have walked ever since. End the Warden, and it stops.`, 7000);
    setToast(state.difficulty === 'heroic'
      ? 'Entered the Heroic Crypt (+15% foe HP, +15% damage).'
      : 'Ranger Rowan sent you into the Forgotten Crypt.', 2600);
  }
  saveCheckpoint();
}

// The captain rings for the crew whenever the hero comes to where they wait.
export function tollShoreBell() {
  if (regionOf(state.currentRoomId) !== 'shore' || isOpened('captain-chest')) return;
  sceneries.shore.toll();
  playSfx('ships-bell');
}

// Everything a fight leaves behind on the screen.
export function clearCombatView() {
  combat.clearEffects();
  stopHeroAction();
  syncBody({ atOnce: true });
  for (const enemy of enemies) {
    enemy.pendingEnemyAttack = null;
    nameplates.hide(enemy);
  }
  for (const actor of [...companionActors, ...tales.people]) nameplates.hide(actor);
  for (const label of [bossBar, gateSign]) label.classList.add('is-hidden');
  stopHovering();
  forgetBoss();
  ultimateShow.clear();
  moodLighting?.cast(null);
  // An ultimate hangs one of the lamps over the hero.
  dungeonLights.apply();
  player.root.scale.setScalar(1);
  wardDome.mesh.visible = false;
  frostCages?.clear();
  foeShow.clear();
  hitFlash?.clear();
  combatTextPool.clear();
  castBar.classList.add('is-hidden');
}

// Once the crown is back, there is time to see what that does before the story goes
// on. After a reload there is nothing left to see.
const LAST_LOOK_SECONDS = 8.5;
let lastLook = 0;
export function takeLastLook() {
  lastLook = LAST_LOOK_SECONDS;
}

// At the end of the road, with everything on this journey done.
function comeHome() {
  const over = state.chapter;
  clearClickMove();
  clearSelectedTarget({ silent: true });
  combat.leaveBehind();
  clearCombatView();
  state.chapter = JOURNEYS[over].then;
  leaveJourney(over);
  if (state.chapter !== 'home') startBuilding(state.chapter);
  standInVillage();
  // Nobody can rest in a village that burns.
  if (JOURNEYS[state.chapter]?.needsNoStop) {
    // Whatever keeps the hero from leaving right now, they are on their way.
    state.teleporting = true;
    enterDungeon();
    return;
  }
  saveCheckpoint();
  if (state.chapter === 'home') {
    playSfx('earned');
    setToast('Morning in Ravenrest. Nothing walks, and Wren is waiting by the arch gate.', 5200);
    return;
  }
  waitForJourney(HOME_AGAIN, () => {
    playSfx('earned');
    setToast('Ravenrest! The Warden is dead. So why are the dead still walking?', 5200);
  });
}

export function updateHomecoming(delta) {
  const { x, z } = player.root.position;
  if (!isJourneyOver(state.chapter, { objectivesComplete: runObjectivesComplete(), x, z })) return;
  lastLook -= delta;
  if (lastLook <= 0) comeHome();
}

// Whoever had skills that are no longer there hears why they have points again.
function sayResumed(checkpoint, place) {
  if (hasLostSkills(checkpoint, WORLD_DATA)) setToast(`Resumed in ${place}. Some of your skills are gone from the game, and you have their points back. Press K to spend them.`, 6500);
  else setToast(`Resumed in ${place}.`, 2600);
}

export function resumeInVillage(checkpoint) {
  runTracker.resume(checkpoint.runStats, state.elapsed);
  state.started = true;
  state.signatureUnlocked = true;
  state.discoveredRooms = new Set(checkpoint.discoveredRooms);
  applyRunProgress(checkpoint);
  standInVillage();
  sayResumed(checkpoint, 'Ravenrest');
}

// In the village in the middle of a run.
function standInVillage() {
  state.mode = 'town';
  state.teleporting = false;
  state.combatStarted = false;
  spellFx.clear();
  townScene.add(combatFxRoot, player.root);
  combatFxRoot.position.y = -EFFECT_DROP;
  player.root.position.set(HOMECOMING.x, 0, HOMECOMING.z);
  player.root.rotation.y = 0;
  player.setWeaponSheathed(true);
  villageFolk.gather();
  // A night's rest heals everything.
  growToLevel(Infinity);
  combat.resetCompanions();
  frameSampler.reset();
  syncHeroPresentation();
  updateProgressUi();
  updateHealthUi();
  syncRimMood();
  aimCameraAtHero();
  updateModeUi();
  updateCastBar();
  updateQuestUi();
  updateMinimap(0, true);
}

// The hero sets out as soon as whoever sees them off has spoken.
export function setOut(npc, words, note) {
  clearClickMove();
  state.teleporting = true;
  showDialogue(npc.name, words, 1500);
  setToast(note, 1500);
  trailTimeout = window.setTimeout(() => {
    trailTimeout = null;
    enterDungeon();
  }, 900);
}

// Puts a screen over the game, or takes it away again. Nothing behind it moves or
// can be clicked.
export function coverGame(root, open) {
  clearInputState();
  controls.enabled = isRunActive() && !renderingPaused;
  root.classList.toggle('is-hidden', !open);
  if (open) castBar.classList.add('is-hidden');
  for (const element of app.children) {
    // Inert text is not read out, and a hero's first words are a toast.
    if (element !== root && element !== toast) element.inert = open;
  }
  if (open) return;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (state.teleporting && trailTimeout === null && !renderingPaused) enterDungeon();
}

export function showLoadingFailure() {
  loadingLabel.textContent = 'Something could not be loaded. Check your connection and reload the page.';
  loadingFill.style.background = '#b5656b';
}
