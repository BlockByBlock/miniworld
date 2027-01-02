// Hero definitions turned into a ready-to-use kit. No THREE, no DOM.
//
// A kit is the chosen hero with everything they have learned merged in, and grown
// to their level, so combat code reads one flat set of abilities and never asks
// which skills are active, or how strong the hero has become.

import {
  effectsOf, eggOf, findSkill, findUltimate, isAsleep, isAtHome, normalizeLearned, skillAs, skillLevel, styleBranch, textOf, versionOf,
} from './skill-tree.js';

// In the order of the action bar: what every hero starts with, the one thing more that
// some do, and what a run gives them. What is learned is empty until then, and only a
// Mage and a Rogue have more than three of those.
export const ABILITY_SLOTS = Object.freeze([
  'attack', 'interrupt', 'signature', 'extra', 'skill1', 'skill2', 'skill3', 'skill4', 'ultimate',
]);
// What a hero learns for a key of its own. These have no key until then, see keysOf().
export const LEARNED_SLOTS = Object.freeze(['skill1', 'skill2', 'skill3', 'skill4']);
// The keys that are the same for every hero.
export const SLOT_KEYS = Object.freeze({ attack: '1', interrupt: '2', signature: '3', ultimate: 'R' });
const FIRST_FREE_KEY = 4;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// A level that sets something to null takes it away.
function merge(base, overlay) {
  if (!isRecord(overlay)) return overlay;
  const merged = isRecord(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(overlay)) {
    if (value === null) delete merged[key];
    else merged[key] = merge(merged[key], value);
  }
  return merged;
}

export function heroById(heroes, heroId) {
  return typeof heroId === 'string' && Object.hasOwn(heroes.roster, heroId) ? heroes.roster[heroId] : null;
}

// Fills in anything missing or unknown, so an old or edited save always yields
// a playable choice.
export function normalizeHeroChoice(heroes, { heroId, learned, ultimateId } = {}) {
  const id = heroById(heroes, heroId) ? heroId : heroes.default;
  const hero = heroes.roster[id];
  return { heroId: id, learned: normalizeLearned(hero, learned), ultimateId: findUltimate(hero, ultimateId)?.id ?? null };
}

// The key a skill puts a new ability on, or null for one that changes others.
export const newSlotOf = ({ levels }) => ABILITY_SLOTS.find((slot) => levels[0].abilities?.[slot]?.kind) ?? null;

// The key of every slot. The one thing more that some heroes start with comes right after
// what everybody has. Whatever was learned first is on the first key after that, and what
// nobody has learned yet follows.
export function keysOf(hero, learned) {
  const taught = learned.map((entry) => findSkill(hero, entry)).map((skill) => skill && !isAsleep(hero, learned, skill) && newSlotOf(skill));
  const inTurn = [...new Set([...taught.filter((slot) => LEARNED_SLOTS.includes(slot)), ...LEARNED_SLOTS])];
  const free = [...hero.abilities.extra ? ['extra'] : [], ...inTurn];
  return { ...SLOT_KEYS, ...Object.fromEntries(free.map((slot, index) => [slot, String(FIRST_FREE_KEY + index)])) };
}

// Whether this hero can ever learn something for it.
export const canFill = (hero, slot) => hero.tree.some(({ skills }) => skills.some((skill) => newSlotOf(skill) === slot));

// The learned slots from the first free key to the last.
export const learnedInTurn = (keys) => [...LEARNED_SLOTS].sort((first, second) => keys[first] - keys[second]);

// How much stronger a hero of this level is than one who has just set out.
export function growthAt({ growth }, level) {
  return { vitality: 1 + growth.vitality * (level - 1), damage: 1 + growth.damage * (level - 1) };
}

// Everything that deals damage grows alike, however deep it is buried.
function grow(value, factor) {
  if (Array.isArray(value) || !isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
    key, typeof entry === 'number' && (key === 'damage' || key === 'wardenDamage') ? entry * factor : grow(entry, factor),
  ]));
}

// Puts the numbers into a sentence, so it can never say anything else than what
// the ability does. `{skill1.damage}` is a number, `{x%}` a share as a percentage,
// `{x-%}` what is missing from all of it, `{x/s}` how much each second, and
// `{x|once|twice}` a word for each number.
const BLANK = /\{([\w.]+)(\/s)?(-?%)?((?:\|[^|}]+)*)\}/g;
export function fillText(text, source) {
  return text.replace(BLANK, (blank, path, perSecond, percent, words) => {
    const keys = path.split('.');
    const holder = keys.slice(0, -1).reduce((part, key) => part?.[key], source);
    let value = holder?.[keys.at(-1)];
    if (typeof value !== 'number') return blank;
    if (perSecond) value /= holder.every;
    if (words) return words.slice(1).split('|')[value - 1] ?? blank;
    if (percent) value = (percent === '-%' ? 1 - value : value) * 100;
    else if (['damage', 'wardenDamage'].includes(keys.at(-1))) return String(Math.round(value));
    const places = value < 1 ? 100 : 10;
    return `${Math.round(value * places) / places}${percent ? '%' : ''}`;
  });
}

const flatten = ({
  abilities = {}, passives = {}, companionStats = {}, style = {},
}) => ({ ...abilities, ...passives, ...companionStats, ...style });

// What a skill does at one of its levels, for a hero of this strength, on top of
// what every hero of this kind starts with.
const sheetOf = (heroes, hero, skill, { level, version = null, heroLevel = 1 }) => grow(
  effectsOf(skill, level, version).reduce(merge, {
    abilities: hero.abilities, style: (skill.leads ?? hero.tree.find(({ skills }) => skills.some(({ id }) => id === skill.id))).style,
  }), growthAt(heroes, heroLevel).damage,
);

// The same in words.
export const skillText = (heroes, hero, skill, at) => (
  fillText(textOf(skill, at.level, at.version), flatten(sheetOf(heroes, hero, skill, at))));

// A picture of an ultimate, taken in the game itself.
export const ultimatePicture = ({ id }) => `/assets/images/ultimates/${id}.webp`;

// What an ultimate does, in words.
export const ultimateText = (heroes, ultimate, heroLevel) => (
  fillText(ultimate.description, grow(ultimate, growthAt(heroes, heroLevel).damage)));

// How a style is fought, in words.
export const styleText = (heroes, { style }, heroLevel) => fillText(style.text, grow(style, growthAt(heroes, heroLevel).damage));

// What an animal can do without a key, in words.
export const traitText = ({ text, passives }) => fillText(text, passives);

// The perfect blow and the big bolt.
const LOANED = ['perfect', 'pierce'];

// Key 1 as a chain of different moves, each a whole ability of its own. They come in
// the order of `at`, so a skill can put a new one between two others.
function chainOf(attack, moves) {
  return Object.entries(moves).sort(([, first], [, second]) => first.at - second.at)
    .map(([id, { at, ...move }]) => ({ ...attack, ...move, id }));
}

// Every body a side has: the animals on their keys, and the great one of its ultimate.
export const bodiesOf = ({ forms = [], great }) => (great ? [...forms, great] : forms);
// The branch a hero is dressed for, because its ultimate is theirs, or null.
export const dressedFor = ({ tree }, ultimateId) => tree.find(({ look, ultimate }) => look && ultimate.id === ultimateId) ?? null;

// What key 1 of an animal starts from, because nothing of the hero's own is in its blow.
const barePaws = ({ name, text }) => ({ name, description: text });

// `animal` is the body the hero is in right now, if it is not their own. A run keeps that
// with everything else that only counts in a fight, see changeForm() in combat.js.
export function resolveKit(heroes, choice) {
  const { heroId, learned, ultimateId } = normalizeHeroChoice(heroes, choice);
  const level = choice.level ?? 1;
  const growth = growthAt(heroes, level);
  const hero = heroes.roster[heroId];
  const animal = choice.animal ?? choice.combat?.animal ?? null;
  const side = animal && hero.tree.find((entry) => bodiesOf(entry).some(({ body }) => body === animal));
  const form = side ? bodiesOf(side).find(({ body }) => body === animal) : null;
  const branch = form ? side : styleBranch(hero, learned);
  const known = hero.tree.flatMap(({ skills }) => skills)
    .filter(({ id }) => skillLevel(learned, id) > 0)
    // What it does for its own way to fight, for another that leads, or even both.
    .flatMap((skill) => [skill, skillAs(skill, form ? null : styleBranch(hero, learned))].filter((one) => one.leads || (one === skill && isAtHome(hero, learned, skill))))
    .filter((skill, index, all) => all.indexOf(skill) === index)
    .map((skill) => {
      const version = versionOf(learned, skill);
      const reached = skillLevel(learned, skill.id);
      return { skill, slot: newSlotOf(skill), effects: effectsOf(skill, reached, version), text: textOf(skill, reached, version) };
    });
  // A new ability takes the place of whatever was on its key, before any other
  // skill changes it. One that sleeps leaves the key empty.
  const abilities = form ? { attack: barePaws(branch.style), ...form.abilities } : { ...hero.abilities };
  for (const { slot, effects: [first] } of known) if (slot && !form) abilities[slot] = first.abilities[slot];
  // The same one in every body.
  const great = form && form === side.great ? side.ultimate : ultimateId && findUltimate(hero, ultimateId);
  if (great) abilities.ultimate = great;
  let sheet = {
    abilities, passives: form ? (form.traits ?? []).reduce((all, trait) => merge(all, trait.passives), {}) : hero.passives ?? {}, companionStats: {}, style: form?.style?.moves ? form.style : (branch ?? hero).style,
  };
  const beasts = [...hero.companions ?? []];
  for (const { skill, effects } of known) {
    // Each level says only what it changes about the one before.
    for (const { companions = [], style, ...changes } of effects) {
      beasts.push(...companions);
      // An animal has its own keys, and still remembers everything that needs none.
      if (form) {
        const { passives = {}, companionStats = {} } = changes;
        sheet = merge(sheet, { passives, companionStats });
        continue;
      }
      sheet = merge(sheet, style && (skill.leads || branch.skills.includes(skill)) ? { ...changes, style } : changes);
    }
  }
  sheet = grow(sheet, growth.damage);
  const { style } = sheet;
  // How cold works is the same for every Mage, whatever way they fight in.
  const coldBar = style.coldBar ?? hero.tree.find((entry) => entry.style.coldBar)?.style.coldBar ?? null;
  const words = { ...flatten(sheet), coldBar };
  // A way to fight can have something else on key 2. What was there is lent to key 1, see below.
  const { interrupt: bash } = sheet.abilities;
  const instead = form ? null : style.instead;
  if (instead) sheet.abilities = { ...sheet.abilities, ...structuredClone(instead) };
  // The same key, under a name that goes with this way to fight.
  if (!form) for (const [slot, name] of Object.entries(style.keys ?? {})) Object.assign(sheet.abilities[slot], name);
  for (const [slot, ability] of Object.entries(sheet.abilities)) {
    const taught = known.find((entry) => entry.slot === slot);
    ability.description = taught ? fillText(taught.text, words) : fillText(ability.description ?? '', ability);
  }
  const plain = sheet.abilities.attack;
  const chain = chainOf(plain, style.moves);
  sheet.abilities.attack = {
    ...chain[0], name: style.name, short: style.name, description: fillText(style.text, style),
  };
  // Some moves belong to one style, and a skill of any other can still bring them.
  // They bring nothing of the move that this style begins with.
  const loaned = {};
  for (const { style: { moves } } of hero.tree) {
    for (const id of LOANED) {
      if (moves[id]) loaned[id] = chain.find((move) => move.id === id) ?? chainOf(plain, { [id]: grow(moves[id], growth.damage) })[0];
    }
  }
  // What a good parry can be used for besides a perfect blow: what was on key 2, without what
  // it does to spells, and one that only does that. Both are as quick as any other blow of key 1.
  if (instead) {
    const { interrupts, ...slam } = bash;
    for (const [id, move] of Object.entries({ shieldSlam: { ...slam, ...style.reward.shieldSlam }, spellBreaker: style.reward.spellBreaker })) {
      loaned[id] = { ...move, description: fillText(move.description, move), cooldown: plain.cooldown, id };
    }
  }
  // On top of somebody, key 1 is another one for a while.
  const { shred } = Object.values(sheet.abilities).find((ability) => ability.shred) ?? {};
  if (shred) loaned.shred = { ...plain, ...shred, id: 'shred' };
  // A leap that opens a fight, whatever the style.
  if (sheet.passives.leap) loaned.leap = { ...plain, ...sheet.passives.leap, id: 'leap' };
  // Nobody presses a key to go mad.
  if (style.madness) loaned.madness = { ...plain, ...style.madness, id: 'madness' };
  // Nor for what comes along with the third press, see style-along.js.
  for (const [id, move] of Object.entries(style.comesAlong ?? {})) loaned[id] = { ...plain, ...move, id };
  // A giant does nothing but slam.
  const { slams } = sheet.abilities.skill2 ?? {};
  if (slams) loaned.giantSlam = { ...plain, ...slams, id: 'giantSlam' };
  // And against a boss, too.
  const { primalChallenge } = sheet.passives;
  if (primalChallenge) {
    const { times, name, icon, color, sound } = primalChallenge;
    const { arcDegrees, ...tail } = chain.find((move) => move.arcDegrees);
    loaned.challenge = {
      ...tail, name, icon, color, sound, id: 'challenge', damage: tail.damage * times, wardenDamage: tail.wardenDamage * times,
    };
  }
  // How every animal strikes, for a human who stays a little wild after being one.
  const { stillWild } = sheet.passives;
  const remains = {};
  for (const side of stillWild && !form ? hero.tree : []) {
    for (const { body, style: own } of bodiesOf(side)) [remains[body]] = chainOf(plain, (own ?? side.style).moves);
  }
  const companions = Object.fromEntries(beasts.map((kind) => {
    // A new blow of its own has grown already. What it was born with has not.
    const stats = sheet.companionStats[kind] ?? {};
    const { maxHpPct = 0, damagePct = 0, ...body } = merge(grow(heroes.companions[kind], growth.damage), stats);
    body.maxHp *= (1 + maxHpPct) * growth.vitality;
    for (const field of ['damage', 'wardenDamage']) if (body[field]) body[field] *= 1 + damagePct;
    // Some have another body for whoever fights in one way, and stay what they are.
    return [kind, Object.assign(body, style.becomes?.[kind])];
  }));
  // What grows in the egg helps in every body, a little more with each point.
  const raised = eggOf(hero, learned);
  const egg = raised && {
    body: raised.form.body,
    paid: raised.paid,
    cost: raised.form.cost,
    damagePct: (raised.form.egg.damagePct ?? 0) * raised.paid,
    armorPct: (raised.form.egg.armorPct ?? 0) * raised.paid,
  };
  const vitalityWith = (more) => Math.round(hero.maxHp * (1 + (sheet.passives.maxHpPct ?? 0) + (sheet.passives.fed?.hpPct ?? 0) + more) * growth.vitality);
  return {
    heroId,
    hero,
    learned,
    ultimateId,
    level,
    egg,
    abilities: sheet.abilities,
    keys: keysOf(hero, learned),
    // What key 1 does in turn, and what else comes with the way this hero fights.
    chain,
    style,
    coldBar,
    loaned,
    remains,
    passives: sheet.passives,
    maxHp: vitalityWith(form?.maxHpPct ?? 0),
    // What is left of the hero under an animal, which has a health of its own.
    humanMaxHp: vitalityWith(0),
    companions,
    charge: heroes.charge,
    // The animal the hero fights as, with what its body looks like, or null.
    form: form && { ...hero.forms[form.body], ...form },
  };
}

// Key 3 is earned by clearing the first guarded room after the lesson at the bell.
export function hasClearedRoom(enemies) {
  return enemies.some((enemy) => enemy.dead && !enemy.calledBy && !enemy.teaches
    && !enemies.some((other) => !other.dead && !other.calledBy && other.roomId === enemy.roomId));
}

const AIMED = new Set([
  'melee', 'bolt', 'blast', 'throw', 'recall', 'rethrow', 'jump', 'leap', 'madness', 'axeStorm', 'boulder',
  'perfect', 'slam', 'pillar', 'hammer', 'fireball', 'meteor', 'breath', 'spear', 'rewind', 'tomorrow',
  'chainFrost', 'howl', 'stampede', 'sharkBite', 'bigBolt', 'crush', 'devour', 'crack', 'ram', 'shred', 'impale',
  'cheapSteal', 'nightshade', 'risingSpin', 'backstab', 'savage', 'bladeWaltz', 'shadowRealm', 'darkEnd', 'assassinate',
]);

export function needsTarget(ability) {
  return AIMED.has(ability.kind)
    || (ability.kind === 'zone' && ability.at === 'target');
}
