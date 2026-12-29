// Hero definitions turned into a ready-to-use kit. No THREE, no DOM.
//
// A kit is the chosen hero with their chosen key 5 ability and everything they
// have learned merged in, so combat code reads one flat set of abilities and
// never asks which skills are active, or at which level.

import { normalizeLearned, skillLevel } from './skill-tree.js';

// In the order of the action bar: what every hero starts with, then what a run
// gives them. The last three are empty until the hero learns a skill for them.
export const ABILITY_SLOTS = Object.freeze([
  'attack', 'interrupt', 'heal', 'guard', 'signature', 'skill1', 'skill2', 'skill3',
]);
export const SLOT_KEYS = Object.freeze(Object.fromEntries(ABILITY_SLOTS.map((slot, index) => [slot, index + 1])));

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function merge(base, overlay) {
  if (!isRecord(overlay)) return overlay;
  const merged = isRecord(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(overlay)) merged[key] = merge(merged[key], value);
  return merged;
}

export function heroById(heroes, heroId) {
  return typeof heroId === 'string' && Object.hasOwn(heroes.roster, heroId) ? heroes.roster[heroId] : null;
}

// Fills in anything missing or unknown, so an old or edited save always yields
// a playable choice.
export function normalizeHeroChoice(heroes, { heroId, signatureId, learned } = {}) {
  const id = heroById(heroes, heroId) ? heroId : heroes.default;
  const hero = heroes.roster[id];
  return {
    heroId: id,
    signatureId: hero.signatures.some((signature) => signature.id === signatureId)
      ? signatureId
      : hero.signatures[0].id,
    learned: normalizeLearned(hero, learned),
  };
}

// The key a skill puts a new ability on, or null for one that changes others.
export const newSlotOf = ({ levels }) => ABILITY_SLOTS.find((slot) => levels[0].effect.abilities?.[slot]?.kind) ?? null;

export function resolveKit(heroes, choice) {
  const { heroId, signatureId, learned } = normalizeHeroChoice(heroes, choice);
  const hero = heroes.roster[heroId];
  let sheet = {
    abilities: { ...hero.abilities, heal: heroes.heal, signature: hero.signatures.find(({ id }) => id === signatureId) },
    passives: hero.passives ?? {},
    companionStats: {},
  };
  const beasts = [...hero.companions ?? []];
  for (const skill of hero.tree.flatMap(({ skills }) => skills)) {
    const known = skill.levels.slice(0, skillLevel(learned, skill.id));
    if (known.length === 0) continue;
    // Each level says only what it changes about the one before.
    for (const { effect: { companions = [], ...changes } } of known) {
      beasts.push(...companions);
      sheet = merge(sheet, changes);
    }
    // A new ability does what its skill says at this level.
    const slot = newSlotOf(skill);
    if (slot) sheet = merge(sheet, { abilities: { [slot]: { description: known.at(-1).description } } });
  }
  const { abilities, passives, companionStats } = sheet;
  return {
    heroId,
    hero,
    learned,
    abilities,
    passives,
    maxHp: Math.round(hero.maxHp * (1 + (passives.maxHpPct ?? 0))),
    companions: Object.fromEntries(beasts.map((kind) => [kind, merge(heroes.companions[kind], companionStats[kind] ?? {})])),
  };
}

// Key 5 is earned by clearing the first guarded room.
export function hasClearedRoom(enemies) {
  return enemies.some((enemy) => enemy.dead && !enemy.calledBy
    && !enemies.some((other) => !other.dead && !other.calledBy && other.roomId === enemy.roomId));
}

export function needsTarget(ability) {
  return ['melee', 'bolt', 'blast', 'line', 'pounce'].includes(ability.kind)
    || (ability.kind === 'zone' && ability.at === 'target');
}
