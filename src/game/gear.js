// What the hero wears and drinks, and what a cleared room leaves behind. Pure rules
// for the rendered game and the headless core. What gear does in a fight is in
// combat.js, which reads it through resolveGear().
//
// The hero wears one piece of each kind. A piece is { itemId, value }: which item it
// is, and how strong this one turned out. Every item has a single bonus, so for a
// weapon or armour more is always better, and only relics leave anything to decide.

import { draw } from './crypt-plan.js';
import { fillText } from './heroes.js';

export const GEAR_KINDS = Object.freeze(['weapon', 'armour', 'relic']);
// From the plainest to the best.
export const RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
export const MOST_DRAFTS = 20;
// The share of their health that a draft gives back to the hero and to every beast.
export const DRAFT_HEAL_PCT = 0.35;
// What an enemy drops lies there for a moment before the hero picks it up.
export const AUTO_LOOT_DELAY = 0.35;

// How far into a run a branch of the map is. Gear gets better from one to the next.
export const STAGES = Object.freeze(['wings', 'north', 'forest', 'shore', 'ravenrest']);
const stageOf = (branch) => Math.max(0, STAGES.indexOf(branch));

// What a bonus can be. The first three make something stronger, and the others are
// the twists that some relics give an ability. `needs` names the numbers an item has
// to bring besides its value, `sign` and `unit` are how that value reads in short.
export const GEAR_EFFECTS = Object.freeze({
  damage: { kinds: ['weapon', 'relic'], needs: [], sign: '+', unit: '%' },
  cooldown: { kinds: ['relic'], needs: [], sign: '−', unit: '%' },
  shelter: { kinds: ['armour'], needs: [], sign: '−', unit: '%' },
  // Whoever hits the hero may freeze.
  chill: { kinds: ['relic'], needs: ['seconds'], sign: '', unit: '%' },
  // Every kill heals.
  feed: { kinds: ['relic'], needs: [], sign: '+', unit: '%' },
  // The interrupt hits one more.
  fork: { kinds: ['relic'], needs: ['radius'], sign: '', unit: '%' },
  // Every so many main attacks land twice.
  knell: { kinds: ['relic'], needs: ['every'], sign: '', unit: '%' },
  // A blow that takes more than this share of the hero's health throws everyone back.
  gust: { kinds: ['relic'], needs: ['radius', 'above'], sign: '', unit: 'm' },
  // The first blow in every fight does nothing, and then so many a minute.
  shell: { kinds: ['relic'], needs: [], sign: '', unit: '/min' },
  // A draft makes the hero faster.
  swiftDraft: { kinds: ['relic'], needs: ['seconds'], sign: '+', unit: '%' },
  // Drafts heal more.
  brew: { kinds: ['relic'], needs: [], sign: '+', unit: '%' },
});
export const NAMES_SLOTS = Object.freeze(['damage', 'cooldown']);
// These take a share away, and must leave something over.
export const TAKES_AWAY = Object.freeze(['cooldown', 'shelter']);

export const emptyGear = () => ({ weapon: null, armour: null, relic: null });

// --- In words ------------------------------------------------------------------

export const pieceText = (item, value) => fillText(item.description, { ...item, value });

// One number on its own, as in "+12.4%" or "2.1s".
const inShort = (value, unit) => Math.round(value * (unit === '%' ? 1000 : 10)) / 10;
export function pieceNumber({ effect }, value) {
  const { sign, unit } = GEAR_EFFECTS[effect];
  return `${sign}${inShort(value, unit)}${unit}`;
}

// What any piece of this kind can be, from the weakest to the strongest.
export function itemText(item) {
  if (!item.effect) return item.description;
  const { unit } = GEAR_EFFECTS[item.effect];
  const range = `${inShort(item.min, unit)}–${inShort(item.max, unit)}`;
  return fillText(item.description.replace('{value%}', `${range}%`).replace('{value}', range), item);
}

// --- What it does ----------------------------------------------------------------

// Everything the hero wears, as one set of numbers. What multiplies nothing is left
// out, and `twist` is the effect of a relic that changes an ability.
export function resolveGear(gear, items) {
  const bonuses = { damage: {}, cooldown: {}, shelterPct: 0, twist: null };
  for (const kind of GEAR_KINDS) {
    const piece = gear[kind];
    if (!piece) continue;
    const { value } = piece;
    const item = items[piece.itemId];
    if (item.effect === 'damage') for (const slot of item.slots) bonuses.damage[slot] = (bonuses.damage[slot] ?? 1) * (1 + value);
    else if (item.effect === 'cooldown') for (const slot of item.slots) bonuses.cooldown[slot] = 1 - value;
    else if (item.effect === 'shelter') bonuses.shelterPct = value;
    else bonuses.twist = { ...item, value };
  }
  return bonuses;
}

const dealsDamage = (part) => Object.entries(part).some(([key, value]) => (
  value !== null && typeof value === 'object' ? dealsDamage(value) : key === 'damage' && value > 0));

// Whether a hero with these abilities gets anything out of an item. Nobody has a use
// for a relic that sharpens a skill they never learned.
export function isOfUse({ effect, slots }, { abilities }) {
  switch (effect) {
    case 'damage': return slots.some((slot) => abilities[slot] && dealsDamage(abilities[slot]));
    // Nothing makes a parry ready sooner.
    case 'cooldown': return slots.some((slot) => abilities[slot]?.cooldown > 0 && abilities[slot].kind !== 'parry');
    // Whatever strikes a whole crowd needs no fork.
    case 'fork': return ['melee', 'bolt'].includes(abilities.interrupt?.kind);
    default: return true;
  }
}

// --- On the floor ------------------------------------------------------------------

// What falls from an enemy, or null. Small fry and whatever was called up carry nothing.
export function lootFor(enemy, profiles) {
  return enemy.calledBy ? null : profiles[enemy.profileKey].loot ?? null;
}

// What to make of something on the floor:
// 'take'   worth having, and nothing to think about
// 'ask'    another relic than the one the hero wears, or something they put down
//          themselves, so the player decides
// 'worse'  no better than what the hero wears already
// 'full'   a draft, when the hero has no hand free for it
export function verdictOn({ itemId, value, discarded = false }, { gear, drafts }, items) {
  const { kind } = items[itemId];
  if (kind === 'draft') return drafts < MOST_DRAFTS ? 'take' : 'full';
  const worn = gear[kind];
  const better = discarded ? 'ask' : 'take';
  if (!worn) return better;
  if (kind === 'relic' && worn.itemId !== itemId) return 'ask';
  return value > worn.value ? better : 'worse';
}

// How much key E wants something on the floor: 2 for right away, 1 for only when there
// is nothing else to do here, and 0 for not at all. A relic that was just put down
// must not get between the hero and a gate.
export function pullOf(drop, carrier, items) {
  const verdict = verdictOn(drop, carrier, items);
  if (verdict === 'take') return 2;
  if (verdict === 'ask') return drop.discarded ? 1 : 2;
  return 0;
}

// Packs as many drafts as still fit, and returns how many did.
export function packDrafts(carrier, count) {
  const packed = Math.min(count, MOST_DRAFTS - carrier.drafts);
  carrier.drafts += packed;
  return packed;
}

// Picks something up. Returns the relic that has to make room for it, or null. What
// is no better than the new one in any way is no use to anybody, so it is just gone.
export function takeUp(carrier, { itemId, value }, items) {
  const { kind } = items[itemId];
  if (kind === 'draft') {
    packDrafts(carrier, 1);
    return null;
  }
  const before = carrier.gear[kind];
  carrier.gear[kind] = { itemId, value };
  return kind === 'relic' && before?.itemId !== itemId ? before : null;
}

// Takes off what the hero wears of this kind, and returns it, or null if there is nothing.
export function takeOff(carrier, kind) {
  const piece = carrier.gear[kind];
  carrier.gear[kind] = null;
  return piece;
}

// --- What a cleared room holds --------------------------------------------------------

const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
// Keeps the choices about one room apart from each other, and from who waits in it.
const [ORDER, KIND, ITEM, VALUE, LUCKY] = [1000, 2000, 3000, 4000, 5000];
const FINE = 1000;
// A treasure is never the poor end of anything, whoever leaves it, and neither is what has
// to be better than something good.
const TREASURE_FLOOR = 0.7;
// By the shore most skills are learned, and gear is what is left to look forward to. There
// a room never holds anything worse than what the hero wears, and one in so many ordinary
// rooms holds a piece that only bosses carry elsewhere.
const GENEROUS = 'shore';
const LUCKY_ONE_IN = 4;
const isGrand = ({ rarity }) => RARITIES.indexOf(rarity) >= RARITIES.indexOf('epic');

export function countCleared(enemies) {
  const rooms = new Map();
  for (const { roomId, calledBy, dead } of enemies) if (!calledBy) rooms.set(roomId, (rooms.get(roomId) ?? true) && dead);
  return [...rooms.values()].filter(Boolean).length;
}

// Which items turn up in a branch of the map.
export const itemsIn = (items, branch) => Object.keys(items).filter((id) => items[id].found?.includes(STAGES[stageOf(branch)]));

// How strong a piece is, from its luck between 0 and 1. An item that turns up in several
// stages gets better from one to the next.
function valueOf(item, branch, luck) {
  const { found, min, max } = item;
  const stage = found?.indexOf(STAGES[stageOf(branch)]) ?? -1;
  const share = stage < 0 ? luck : (stage + luck) / found.length;
  return rounded(item, min + (max - min) * share);
}

// A number the way it reads.
function rounded({ effect }, value) {
  const digits = GEAR_EFFECTS[effect].unit === '%' ? 1000 : 10;
  return Math.round(value * digits) / digits;
}

// The same, but always better than what the hero wears, or null if it cannot be. One that
// has to be stronger than usual there is only a little better. Two different relics have
// no number in common, so there the rarer one counts.
function betterValueOf(itemId, worn, items, branch, luck) {
  const item = items[itemId];
  if (!worn) return valueOf(item, branch, luck);
  if (item.kind === 'relic' && worn.itemId !== itemId) {
    return RARITIES.indexOf(item.rarity) < RARITIES.indexOf(items[worn.itemId].rarity) ? null : valueOf(item, branch, luck);
  }
  // Nobody is glad of a tenth of a percent.
  const usual = valueOf(item, branch, luck);
  if (usual >= worn.value + (item.max - item.min) / 10) return usual;
  const most = valueOf(item, branch, 1);
  const top = most > worn.value ? most : (worn.value + item.max) / 2;
  const value = rounded(item, worn.value + (top - worn.value) * Math.max(TREASURE_FLOOR, luck));
  return value > worn.value ? value : null;
}

const lastFight = ({ rooms, encounters }) => rooms.filter(({ id }) => encounters[id]).at(-1).id;

// The one piece that a room holds for whoever has just cleared it, or null after the
// last fight of a run, when nobody is left to use it on. The same hero who clears the
// same rooms always finds the same, though by the shore it also depends on the `gear` they
// wear. `enemies` is everyone in the run. The lesson at the bell holds one of its own, too
// poor to last, and leaves every other find as it is.
export function findIn(world, { seed, roomId, enemies, kit, gear = emptyGear() }) {
  const { items, enemyProfiles } = world;
  const isLesson = ({ profileKey }) => enemyProfiles[profileKey].teaches;
  const index = world.rooms.findIndex(({ id }) => id === roomId);
  if (roomId === lastFight(world)) return null;
  const branch = world.roomBranch[roomId];
  const luck = draw(seed, VALUE + index, FINE) / FINE;
  const teacher = enemies.find((enemy) => enemy.roomId === roomId && isLesson(enemy));
  if (teacher) {
    const { treasure: itemId } = enemyProfiles[teacher.profileKey];
    return itemId ? { itemId, value: valueOf(items[itemId], branch, luck) } : null;
  }
  const nth = countCleared(enemies.filter((enemy) => !isLesson(enemy)));
  // One of each comes first, so nobody goes without. After that it is luck.
  const kind = GEAR_KINDS[nth <= GEAR_KINDS.length ? ORDERS[draw(seed, ORDER, ORDERS.length)][nth - 1] : draw(seed, KIND + index, GEAR_KINDS.length)];
  const isWanted = (id) => isOfUse(items[id], kit);
  // Champions are bosses too.
  const owner = enemies.find((enemy) => enemy.roomId === roomId && enemy.boss);
  const treasure = owner && enemyProfiles[owner.profileKey].treasure;
  const isTreasure = treasure && isWanted(treasure) && (nth > GEAR_KINDS.length || items[treasure].kind === kind);
  const isLucky = branch === GENEROUS && draw(seed, LUCKY + index, LUCKY_ONE_IN) === 0;
  const share = owner || isLucky ? TREASURE_FLOOR + (1 - TREASURE_FLOOR) * luck : luck;
  if (branch !== GENEROUS) {
    const choice = itemsIn(items, branch).filter((id) => items[id].kind === kind && isWanted(id));
    const itemId = isTreasure ? treasure : choice[draw(seed, ITEM + index, choice.length)];
    return { itemId, value: valueOf(items[itemId], branch, share) };
  }

  // Of the kind that is due, or of another if the hero has the best of that already.
  const pick = (ids) => {
    const better = ids.filter(isWanted)
      .map((itemId) => ({ itemId, value: betterValueOf(itemId, gear[items[itemId].kind], items, branch, share) }))
      .filter(({ value }) => value !== null);
    const due = [kind, ...GEAR_KINDS].find((one) => better.some(({ itemId }) => items[itemId].kind === one));
    const choice = better.filter(({ itemId }) => items[itemId].kind === due);
    return choice[draw(seed, ITEM + index, Math.max(1, choice.length))] ?? null;
  };
  const grand = Object.keys(items).filter((id) => isGrand(items[id]));
  return (isTreasure ? pick([treasure]) : null) ?? (owner || isLucky ? pick(grand) : pick(itemsIn(items, branch))) ?? pick(grand);
}

// --- Saved runs ---------------------------------------------------------------------

export const isDraftCount = (count) => Number.isInteger(count) && count >= 0 && count <= MOST_DRAFTS;

// Whether this is an item of a strength that does no harm. Not held to its min and max,
// so new numbers for an item never cost a player their run.
export const isFind = (find, items) => Object.hasOwn(items, find?.itemId ?? '')
  && Number.isFinite(find.value) && find.value >= 0
  && (!TAKES_AWAY.includes(items[find.itemId].effect) || find.value < 1);

// These do something else than they once did, so a number from an older run means nothing to
// them, such as seconds where there is a chance now.
const CHANGED = ['winterPhial', 'broodFang', 'gulperGullet', 'barnacleShell'];

// A find from a saved run, as strong as its kind can be today.
export function asOfToday(find, items) {
  if (!CHANGED.includes(find?.itemId)) return find;
  const { min, max } = items[find.itemId];
  return { ...find, value: Math.min(max, Math.max(min, find.value)) };
}

// Whether this is something the hero can wear there, or nothing at all.
export const isPiece = (piece, kind, items) => piece === null || (isFind(piece, items) && items[piece.itemId].kind === kind);
