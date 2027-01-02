// The hero: who they are, what they have learned, how they look, and the hero screen.
import { playSfx } from '../audio.js';
import { wearIron } from '../bodies/character-fx.js';
import { setLabel } from '../ui/dom.js';
import { canFill, dressedFor, learnedInTurn, newSlotOf, normalizeHeroChoice, SLOT_KEYS } from '../game/heroes.js';
import {
  canLearnMore, couldOpenAnother, findSkill, formOf, giantAhead, hasForm, hatchLevel, learnBlock, leastForUltimate,
  openUltimates, pointsLeft as pointsLeftFor, progressFrom, progressOf, skillLevel, ULTIMATE_LEVEL, ultimateBlock,
  withoutSkill,
} from '../game/skill-tree.js';
import { clearStatuses } from '../game/statuses.js';
import { canThinkAgain, isRunUnderWay } from '../game/world-rules.js';
import { writeHeroPrefs } from '../hero-prefs.js';
import { createHeroScreen } from '../ui/hero-screen.js';
import { ABILITY_ICONS } from '../ui/hud-fx.js';
import { WORLD_DATA } from '../world-data.js';
import {
  abilitySlots, castKeys, formSlots, heroBadge, heroButton, heroButtonLabel, heroScreenRoot, slotParts, toast,
} from './page.js';
import { HEROES, ZONE_BY_ID } from './world.js';
import {
  behind, enemies, heroActors, heroPrefs, kit, practiceMeter, renewKit, saveStorage, state,
} from './session.js';
import { scene, townScene } from './stage.js';
import { runInProgress } from './playing.js';
import { queueToast, setToast, waitingToasts } from './messages.js';
import { setPaused, syncDifficultyUi, toggleDifficulty } from './options.js';
import { hitFlash, spawnActor, spellFx, spellShow, townDummy } from './building.js';
import { coverGame, isAwaitingJourney } from './journeys.js';
import { saveCheckpoint } from './checkpoint.js';
import { livingEnemiesInRoom } from './targeting.js';
import { syncParryPicks } from './parry-picks.js';
import { buildChain, updateActionUi, updateHealthUi, updateProgressUi } from './hud.js';
import { setGearScreenOpen, updateLesson } from './gear.js';
import { endHop, stopHeroAction, stopWhirl } from './ability-visuals.js';
import { combat } from './combat-effects.js';
import { diagnostics } from './test-hooks.js';

export let heroScreen = null;

export let player;

// How far the hero has come in this run. Before the crypt it has not started yet.
export function heroProgress() {
  return isRunUnderWay(state)
    ? progressOf(behind.foes.length > 0 ? [...behind.foes, ...enemies] : enemies, WORLD_DATA, state.difficulty)
    : progressFrom(HEROES, 0);
}

export const pointsLeft = () => pointsLeftFor(kit.hero, state.learned, heroProgress().points);
// Which of the three ultimates could be unlocked right now.
// The giant that a growing egg leads to, or null.
export const giantToCome = () => (isRunUnderWay(state) ? giantAhead(kit.hero, { ...state, level: heroProgress().level }) : null);
const ultimatesOpen = () => (isRunUnderWay(state) ? openUltimates(kit.hero, { ...state, level: heroProgress().level }) : []);
export const skillsLearned = () => new Set(state.learned.map((entry) => findSkill(kit.hero, entry)?.id ?? entry)).size;

// What key R shows when it is time for an ultimate, and there is none yet.
const NO_ULTIMATE_YET = Object.freeze({
  name: 'Your ultimate', short: 'Ultimate', icon: 'chooseOne', color: '#ffe08a', description: 'A branch with enough points in it unlocks its ultimate.',
});
// What there is to unlock, and whether it may happen by itself: not while a few
// points that nobody has spent yet could still open another one.
export let openNow = [];
let unlocksItself = false;
// How long the room has been quiet since then.
let quietSeconds = 0;
let rehearsalWaits = false;
// Whoever has used it for real has seen it.
export function skipRehearsal() {
  rehearsalWaits = false;
}

function showAbility(slot, { name, short, icon, color, description }) {
  slot.style.setProperty('--ability-color', color);
  slot.querySelector('.ability-icon').innerHTML = ABILITY_ICONS[icon];
  slot.querySelector('small').textContent = short ?? name;
  slot.title = `${name}: ${description}`;
}

export function syncHeroPresentation() {
  const progress = heroProgress();
  const open = ultimatesOpen();
  if (open.length !== openNow.length) quietSeconds = 0;
  openNow = open;
  unlocksItself = open.length > 0 && !couldOpenAnother(kit.hero, { learned: state.learned, points: progress.points });
  const isDue = isRunUnderWay(state) && progress.level >= ULTIMATE_LEVEL;
  const giant = giantToCome();
  const hasHatched = state.hatchedAt !== null;
  for (const slot of abilitySlots) {
    const ability = kit.abilities[slot.dataset.ability] ?? (isDue && slot.dataset.ability === 'ultimate' ? NO_ULTIMATE_YET : null);
    // The bar grows as the hero learns new skills.
    slot.classList.toggle('is-hidden', !ability);
    if (!ability) continue;
    showAbility(slot, ability);
    if (slot.dataset.ability === 'attack') buildChain(slot);
    if (ability === NO_ULTIMATE_YET) {
      slotParts.get(slot).state.textContent = open.length > 0 ? 'UNLOCK' : giant ? hasHatched ? 'NEXT LEVEL' : 'EGG FIRST' : `${leastForUltimate(kit.hero)} POINTS`;
      slot.classList.toggle('is-charged', open.length > 0);
    }
    const skill = kit.hero.tree.flatMap(({ skills }) => skills).find((entry) => newSlotOf(entry) === slot.dataset.ability);
    if (skill) slot.dataset.level = skillLevel(state.learned, skill.id);
    else delete slot.dataset.level;
  }
  syncParryPicks();
  syncLearnedKeys();
  syncFormSlots();
  // One point may be left over that is not enough for anything.
  const left = canLearnMore(kit.hero, { learned: state.learned, points: progress.points }) ? pointsLeft() : 0;
  heroButtonLabel.textContent = kit.hero.name;
  heroBadge.classList.toggle('is-hidden', left === 0);
  heroBadge.textContent = left;
  canLearnNow = left > 0;
  updateLesson();
  heroButton.setAttribute('aria-label', left > 0
    ? `Spend ${left} skill ${left === 1 ? 'point' : 'points'}. Press K.`
    : `${isRunUnderWay(state) ? 'Hero details' : 'Choose a hero'} (${kit.hero.name}). Press K.`);
  syncDifficultyUi();
}

// Whatever was learned first stands first, on the first free key.
function syncLearnedKeys() {
  let before = abilitySlots.find(({ dataset }) => dataset.ability === 'extra');
  for (const name of learnedInTurn(kit.keys)) {
    const slot = abilitySlots.find(({ dataset }) => dataset.ability === name);
    const key = kit.keys[name];
    if (before.nextElementSibling !== slot) before.after(slot);
    before = slot;
    if (slot.dataset.key === key) continue;
    slot.dataset.key = key;
    slot.querySelector('kbd').textContent = key;
  }
  // The animals of a Druid are on the keys up to 7. Only a Mage with key skills from all three
  // branches ever has an eighth one.
  const last = kit.hero.forms ? 7 : Math.max(...learnedInTurn(kit.keys)
    .filter((name) => canFill(kit.hero, name) && (kit.keys[name] !== '8' || kit.abilities[name])).map((name) => Number(kit.keys[name])));
  castKeys.textContent = `1–${last}, R`;
}

// The keys for the animals a hero can turn into. The one they are now leads back to two feet.
function syncFormSlots() {
  const forms = combat.formsNow();
  formSlots.forEach((slot, index) => {
    const form = forms[index];
    slot.classList.toggle('is-hidden', !form);
    if (!form) return;
    const isNow = kit.form?.body === form.body;
    const { name } = kit.hero.forms[form.body];
    slot.dataset.form = form.body;
    const { key } = form;
    slot.dataset.key = key;
    slot.querySelector('kbd').textContent = key;
    showAbility(slot, {
      name: isNow ? kit.hero.name : name, icon: isNow ? 'human' : form.body, color: kit.hero.color, description: isNow ? 'Back to two feet.' : `Turn into the ${name.toLowerCase()}.`,
    });
    setLabel(slot, `${isNow ? 'Back to two feet' : `Turn into the ${name.toLowerCase()}`}. Press ${key}.`);
  });
}

// Every hero's actor is built at startup and kept, so changing hero in town only
// swaps which one is in the scene.
export function buildHeroActors() {
  for (const [heroId, hero] of Object.entries(HEROES.roster)) {
    const actor = spawnActor({
      ...hero, ...WORLD_DATA.player, type: 'player', name: hero.name, sceneRoot: townScene,
    });
    actor.root.removeFromParent();
    heroActors.set(heroId, actor);
  }
}

// The animals they can turn into and the clothes of their branches, as soon as their
// models are there.
export function buildHeroShapes() {
  for (const [heroId, { forms = {}, tree }] of Object.entries(HEROES.roster)) {
    const actor = heroActors.get(heroId);
    for (const [name, body] of Object.entries(forms)) actor.addShape(name, body);
    for (const { name, look } of tree) if (look) actor.addLook(name, look);
  }
  if (player) syncLook({ atOnce: true });
}

// Whoever has the ultimate of a branch is dressed for it.
export function syncLook({ atOnce = false } = {}) {
  const wanted = dressedFor(kit.hero, state.ultimateId)?.name ?? null;
  if (player.look === wanted) return;
  endHop();
  stopWhirl();
  wearIron(player, false);
  // The flash of a hit belongs to the clothes it began on.
  hitFlash?.clear();
  if (!player.wearLook(wanted) || atOnce) return;
  spellShow.earned(player.root.position, kit.abilities.ultimate.color);
}

// The body on the screen follows the rules, whatever changed it: a key, an ultimate, or
// the end of a fight. So do the keys that go with it.
let barBody = null;
export function syncBody({ atOnce = false } = {}) {
  const own = kit.form?.body ?? null;
  if (own !== barBody) {
    barBody = own;
    syncHeroPresentation();
  }
  if ((player.shape?.name ?? null) === own) return;
  endHop();
  stopWhirl();
  // The flash of a hit belongs to the coat it began on.
  hitFlash?.clear();
  if (!player.takeShape(own)) return;
  if (atOnce) return;
  spellShow.changedShape(player.root.position, player.height * 0.7);
  playSfx('change-shape');
}

export function showHeroActor() {
  const actor = heroActors.get(kit.heroId);
  if (player && player !== actor) {
    actor.root.position.copy(player.root.position);
    actor.root.rotation.copy(player.root.rotation);
    player.root.removeFromParent();
  }
  player = actor;
  (state.mode === 'town' ? townScene : scene).add(player.root);
  syncLook({ atOnce: true });
  player.setWeaponSheathed(true);
  player.play(['idle'], { force: true });
}

// Applies a hero and their skills to the running game.
export function applyHeroChoice(choice) {
  Object.assign(state, normalizeHeroChoice(HEROES, choice), { hatchedAt: choice.hatchedAt ?? null });
  renewKit();
  state.playerMaxHp = kit.maxHp;
  state.playerHp = Math.min(state.playerHp, state.playerMaxHp);
  showHeroActor();
  syncHeroPresentation();
}

// Brings the hero to the level that their run is worth, with this much vitality.
export function growToLevel(playerHp = state.playerHp) {
  state.level = heroProgress().level;
  renewKit();
  state.playerMaxHp = kit.maxHp;
  state.playerHp = Math.min(playerHp, state.playerMaxHp);
}

export function rememberHero() {
  heroPrefs.heroId = state.heroId;
  if (state.learned.length > 0) heroPrefs.learned[state.heroId] = [...state.learned];
  writeHeroPrefs(saveStorage, heroPrefs);
}

export function setHero(heroId) {
  if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
  if (isRunUnderWay(state) || state.teleporting) return { ok: false, reason: 'locked-in-dungeon' };
  if (!Object.hasOwn(HEROES.roster, heroId)) return { ok: false, reason: 'unknown-hero' };
  const changed = heroId !== state.heroId;
  // Before the heroes swap, because some of it belongs to the one leaving.
  stopHeroAction();
  spellFx.clear();
  clearStatuses(townDummy);
  applyHeroChoice({ heroId });
  state.playerHp = state.playerMaxHp;
  combat.clearEffects();
  combat.resetCompanions();
  practiceMeter.reset();
  rememberHero();
  updateHealthUi();
  updateActionUi();
  if (changed) {
    playSfx('hero-chosen');
    setToast(`${kit.hero.name} chosen. ${kit.hero.tagline}`, 2600);
  }
  diagnostics?.publish(true);
  return { ok: true, heroId };
}

// How much of state.learned was there when the hero screen opened. Whatever came
// after that can still be taken back, and in the village everything can.
let settled = 0;
export function unsettle() {
  settled = 0;
}
const undecided = () => (canThinkAgain(state) ? state.learned : state.learned.slice(settled));

export function changeSkills(learned) {
  state.learned = learned;
  state.hatchedAt = hatchLevel(kit.hero, learned, { ...heroProgress(), hatchedAt: state.hatchedAt });
  renewKit();
  // A wind-up ends with the skill it belongs to.
  if (player.pendingAction && !kit.abilities[player.pendingAction]) stopHeroAction();
  combat.kitChanged();
  syncLook();
  syncHeroPresentation();
  saveCheckpoint();
  updateHealthUi();
  updateProgressUi();
  updateActionUi();
  diagnostics?.publish(true);
}

// `entry` is a skill, or one of its versions. See skill-tree.js. An egg can take many
// points at once.
export function learnSkill(entry, count = 1) {
  if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
  const { points } = heroProgress();
  const reason = learnBlock(kit.hero, { learned: state.learned, points }, entry);
  if (reason) return { ok: false, reason };
  const form = formOf(kit.hero, entry);
  const most = form?.egg ? Math.min(pointsLeft(), form.cost - skillLevel(state.learned, entry)) : 1;
  changeSkills([...state.learned, ...Array(Math.max(1, Math.min(count, most))).fill(entry)]);
  const isMine = form && hasForm(state.learned, form);
  if (form?.egg) {
    playSfx(isMine ? 'egg-hatches' : 'egg-cracks');
    if (isMine) spellShow.hatched(player.root.position);
  } else {
    playSfx('earned');
    spellShow.earned(player.root.position, kit.hero.color);
  }
  const taught = form ? null : newSlotOf(findSkill(kit.hero, entry));
  if (kit.abilities[taught] && skillLevel(state.learned, entry) === 1) queueToast(`${kit.abilities[taught].name} is on key ${kit.keys[taught]}.`, 3200);
  if (isMine) queueToast(`${form.egg ? 'The egg hatches! ' : ''}You can become a ${kit.hero.forms[entry].name} now: press ${form.key}.`, form.egg ? 5200 : 4200);
  return { ok: true, skillId: entry, level: skillLevel(state.learned, form ? entry : findSkill(kit.hero, entry).id) };
}

// The one ultimate of this run. It is ready at once, and goes off for show as soon
// as nobody is in the way.
export function unlockUltimate(ultimateId) {
  if (state.finished || state.failed) return { ok: false, reason: 'run-over' };
  const reason = ultimateBlock(kit.hero, { ...state, level: heroProgress().level }, ultimateId);
  if (reason) return { ok: false, reason };
  state.ultimateId = ultimateId;
  combat.fillCharge();
  changeSkills(state.learned);
  playSfx('ultimate-ready');
  rehearsalWaits = true;
  return { ok: true, ultimateId };
}

// With only one to have it unlocks by itself, unless that costs the hero a giant. The
// screen says so, or asks for a click.
export function showUnlock() {
  if (openNow.length === 1 && !giantToCome()) unlockUltimate(openNow[0]);
  setHeroScreenOpen(true, { unlocks: true });
}

const QUIET_SECONDS = 1.4;
// What it was last shown for: a giant may come later than the others.
let unlockShown = '';
// Waits for the room to be quiet with what comes after a fight.
export function celebrate(delta) {
  if (!rehearsalWaits && (!unlocksItself || unlockShown === openNow.join())) return;
  const isQuiet = state.mode === 'dungeon' && !state.teleporting && livingEnemiesInRoom(state.currentRoomId).length === 0;
  quietSeconds = isQuiet ? quietSeconds + delta : 0;
  if (quietSeconds < (rehearsalWaits ? 0.3 : QUIET_SECONDS)) return;
  if (!rehearsalWaits) {
    unlockShown = openNow.join();
    showUnlock();
    return;
  }
  rehearsalWaits = false;
  // Toward the middle of the room, where there is most to see.
  const { minX, maxX, minZ, maxZ } = ZONE_BY_ID.get(state.currentRoomId);
  const { x, z } = player.root.position;
  const [toX, toZ] = [(minX + maxX) / 2 - x, (minZ + maxZ) / 2 - z];
  const turn = Math.hypot(toX, toZ) > 2 ? Math.atan2(toX, toZ) : player.root.rotation.y;
  const { clip, clipSpeed } = kit.abilities.ultimate;
  player.root.rotation.y = turn;
  player.play([clip], { once: true, force: true, speed: clipSpeed ?? 1 });
  combat.rehearse(turn);
  setToast(`${kit.abilities.ultimate.name} is yours, and its bar is full. Press ${SLOT_KEYS.ultimate} in a fight.`, 4600);
}

// One level at a time.
export function takeBackSkill(skillId) {
  if (skillLevel(state.learned, skillId) === 0) return { ok: false, reason: 'not-learned' };
  if (skillLevel(undecided(), skillId) === 0) return { ok: false, reason: 'settled' };
  changeSkills(withoutSkill(kit.hero, state.learned, skillId));
  playSfx('drop');
  return { ok: true, skillId };
}

export function getHeroState() {
  return {
    id: state.heroId,
    learned: [...state.learned],
    ultimateId: state.ultimateId,
    hatchedAt: state.hatchedAt,
    signatureUnlocked: state.signatureUnlocked,
    ...heroProgress(),
    pointsLeft: pointsLeft(),
    screenOpen: state.heroScreenOpen,
    effects: { ...state.combat },
  };
}

export function setHeroScreenOpen(open, { unlocks = false } = {}) {
  if (open === state.heroScreenOpen || !runInProgress()) return;
  if (open && isAwaitingJourney) return;
  // Set before the other screen closes, or closing it would let the game run on.
  state.heroScreenOpen = open;
  if (open) setGearScreenOpen(false);
  if (open && state.paused) setPaused(false);
  settled = state.learned.length;
  if (open) {
    // Whatever it said about points is on this screen as well.
    toast.classList.remove('is-visible');
    waitingToasts.length = 0;
    heroScreen ??= createHeroScreen({
      root: heroScreenRoot,
      heroes: HEROES,
      getContext: () => ({
        kit,
        choice: { heroId: state.heroId },
        canChooseHero: !isRunUnderWay(state) && !state.teleporting,
        inTown: state.mode === 'town',
        signatureUnlocked: state.signatureUnlocked,
        progress: heroProgress(),
        pointsLeft: pointsLeft(),
        undecided: undecided(),
        hatchedAt: state.hatchedAt,
        canThinkAgain: canThinkAgain(state) && state.learned.length > 0,
        // What the player learned with this hero the last time.
        lastRun: heroPrefs.learned,
        difficulty: state.difficulty,
      }),
      onChooseHero: setHero,
      onLearn: learnSkill,
      onTakeBack: takeBackSkill,
      onUnlock: unlockUltimate,
      onToggleDifficulty: toggleDifficulty,
      onClose: () => setHeroScreenOpen(false),
    });
  }
  coverGame(heroScreenRoot, open);
  // Nothing on a hidden screen can have the focus.
  if (open) heroScreen.refresh({ focus: true, unlocks });
  diagnostics?.publish(true);
}

export let canLearnNow = false;
