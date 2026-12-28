// Hero definitions turned into a ready-to-use kit. No THREE, no DOM.
//
// A kit is the chosen hero with their chosen key 6 ability and everything they
// have learned merged in, so combat code reads one flat set of abilities and
// never asks which skills are active.

import { learnedFromTalent, normalizeLearned } from './skill-tree.js';

// In the order of the action bar. The numbered ones are empty until the hero
// learns the skill that goes there.
export const ABILITY_SLOTS = Object.freeze([
  'attack', 'interrupt', 'key3', 'heal', 'guard', 'signature', 'key7', 'key8',
]);
export const SLOT_KEYS = Object.freeze({
  attack: 1, interrupt: 2, key3: 3, heal: 4, guard: 5, signature: 6, key7: 7, key8: 8,
});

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
// a playable choice. `talentId` is how a run was saved before the skill trees.
export function normalizeHeroChoice(heroes, { heroId, signatureId, learned, talentId } = {}) {
  const id = heroById(heroes, heroId) ? heroId : heroes.default;
  const hero = heroes.roster[id];
  return {
    heroId: id,
    signatureId: hero.signatures.some((signature) => signature.id === signatureId)
      ? signatureId
      : hero.signatures[0].id,
    learned: normalizeLearned(hero, learned ?? learnedFromTalent(hero, talentId)),
  };
}

export function resolveKit(heroes, choice) {
  const { heroId, signatureId, learned } = normalizeHeroChoice(heroes, choice);
  const hero = heroes.roster[heroId];
  let sheet = {
    abilities: { ...hero.abilities, heal: heroes.heal, signature: hero.signatures.find(({ id }) => id === signatureId) },
    passives: hero.passives ?? {},
    companionStats: {},
  };
  const beasts = [...hero.companions ?? []];
  for (const { effect, id } of hero.tree.flatMap(({ skills }) => skills)) {
    if (!learned.includes(id)) continue;
    const { companions = [], ...changes } = effect;
    beasts.push(...companions);
    sheet = merge(sheet, changes);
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

// Saves from before heroes existed name an Oath instead.
export function heroChoiceFromOath(oath) {
  if (oath === 'pyromancy') return { heroId: 'mage', signatureId: 'pyroclasm' };
  if (oath === 'rimeguard') return { heroId: 'mage', signatureId: 'glacialNova' };
  return { heroId: 'knight' };
}

// Key 6 is earned by clearing the first guarded room.
export function hasClearedRoom(enemies) {
  return enemies.some((enemy) => enemy.dead
    && !enemies.some((other) => !other.dead && other.roomId === enemy.roomId));
}

export function needsTarget(ability) {
  return ['melee', 'bolt', 'blast', 'line', 'pounce'].includes(ability.kind)
    || (ability.kind === 'zone' && ability.at === 'target');
}
