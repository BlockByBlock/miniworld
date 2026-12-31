// What the hero wears, the drafts, the gear screen, and the first lessons at the bell.
import { resolveGear } from '../game/gear.js';
import { isRunUnderWay, nextLesson } from '../game/world-rules.js';
import { createFindCard, createGearCard, createGearScreen } from '../ui/gear-panels.js';
import { showItem } from '../ui/item-pictures.js';
import { WORLD_DATA } from '../world-data.js';
import { $, draftSlot, findCardRoot, gearScreenRoot, gearSlots, heroButton, toast } from './page.js';
import { ENEMY_PROFILES, ITEM_DEFS } from './world.js';
import { kit, lootDrops, settings, state } from './session.js';
import { renderingPaused, runInProgress } from './playing.js';
import { queueToast, setToast, waitingToasts } from './messages.js';
import { setPaused } from './options.js';
import { canLearnNow, setHeroScreenOpen } from './hero.js';
import { guide } from './building.js';
import { coverGame, isAwaitingJourney } from './journeys.js';
import { pullOfDrop, putDownGear } from './loot.js';
import { combat } from './combat-effects.js';
import { diagnostics } from './test-hooks.js';

let gearScreen = null;
// What everything the hero wears adds up to.
export let gearBonuses = resolveGear(state.gear, WORLD_DATA.items);

const gearCard = createGearCard({
  slots: gearSlots, draftSlot, draftCount: $('#draft-count'), items: ITEM_DEFS, isCalm: () => settings.reducedMotion,
});
showItem($('#draft-icon'), 'healingDraft');
draftSlot.style.setProperty('--item-color', ITEM_DEFS.healingDraft.color);
export const findCard = createFindCard({ root: findCardRoot, items: ITEM_DEFS });

// The slash of a main attack has the color of the weapon they found. The hero looks the same
// in any gear.
export const weaponColor = () => (state.gear.weapon ? ITEM_DEFS[state.gear.weapon.itemId].color : null);

export function refreshGear() {
  gearBonuses = resolveGear(state.gear, ITEM_DEFS);
  showGear();
}

export function showGear() {
  gearCard.refresh(state);
  if (state.gearScreenOpen) gearScreen.refresh();
}

// What the Bell Keeper leaves behind to wear.
const FIRST_FIND = Object.values(ENEMY_PROFILES).find(({ teaches }) => teaches)?.treasure;
export let lesson = null;
// In this run, or since it was loaded.
export let hasDrunk = false;
let hasSeenGear = false;
const lessonsTold = new Set();

export const isAtBell = () => state.mode === 'dungeon' && state.currentRoomId === WORLD_DATA.bell.roomId;

// Lights up the one button that the hero has not used yet and has a reason to.
export function updateLesson() {
  // Whatever comes next waits until the screen is closed.
  if (state.heroScreenOpen || state.gearScreenOpen) return;
  const next = isRunUnderWay(state) ? nextLesson({
    vitality: state.playerHp / state.playerMaxHp,
    drafts: state.mode === 'dungeon' ? state.drafts : 0,
    hasDrunk,
    canLearn: canLearnNow,
    learned: state.learned,
    hasDrops: isAtBell() && lootDrops.some((drop) => !drop.collected && drop.zoneId === state.currentRoomId && pullOfDrop(drop) === 2),
    wearsFirstFind: state.gear.weapon?.itemId === FIRST_FIND,
    hasSeenGear,
  }) : null;
  if (next === lesson) return;
  lesson = next;
  heroButton.classList.toggle('is-calling', lesson === 'learn');
  draftSlot.classList.toggle('is-calling', lesson === 'drink');
  gearSlots.find(({ dataset }) => dataset.gear === 'weapon').classList.toggle('is-calling', lesson === 'look');
  if (lessonsTold.has(lesson)) return;
  lessonsTold.add(lesson);
  if (lesson === 'drink' && !guide.willSay('drafts')) queueToast('You are hurt. Press Q to drink a draft.', 3200, 'lesson');
  if (lesson === 'look' && !guide.willSay('gear')) queueToast(`You wear a ${ITEM_DEFS[FIRST_FIND].name} now. Press I to look at your gear.`, 4600, 'lesson');
}

// Why the hero cannot drink right now, or null.
function drinkBlock() {
  if (state.mode !== 'dungeon') return 'You are safe here.';
  if (state.drafts === 0) return 'None left. Enemies drop them.';
  return combat.isSomeoneHurt() ? null : 'Vitality is already full.';
}

export function drinkDraft() {
  if (!runInProgress() || state.paused || state.heroScreenOpen || renderingPaused) return;
  const reason = drinkBlock() ?? combat.drinkDraft(ITEM_DEFS.healingDraft.name);
  if (reason) {
    if (state.mode === 'dungeon' && !state.gearScreenOpen) setToast(reason, 1100);
    return;
  }
  hasDrunk = true;
  showGear();
}

export function setGearScreenOpen(open) {
  if (open === state.gearScreenOpen || !runInProgress()) return;
  if (open && isAwaitingJourney) return;
  // Set before the other screen closes, or closing it would let the game run on.
  state.gearScreenOpen = open;
  if (open) setHeroScreenOpen(false);
  if (open && state.paused) setPaused(false);
  if (open) {
    hasSeenGear = true;
    // What it said about gear is on this screen, and about points on the button for K.
    toast.classList.remove('is-visible');
    waitingToasts.length = 0;
    gearScreen ??= createGearScreen({
      root: gearScreenRoot,
      items: ITEM_DEFS,
      getContext: () => ({
        hero: kit.hero, gear: state.gear, drafts: state.drafts, drinkBlock: drinkBlock(), canPutDown: state.mode === 'dungeon',
      }),
      onDrink: drinkDraft,
      onPutDown: putDownGear,
      onClose: () => setGearScreenOpen(false),
    });
  }
  coverGame(gearScreenRoot, open);
  if (open) gearScreen.refresh({ focus: true });
  diagnostics?.publish(true);
}
