// Remembers the last hero, plus each hero's last key 6 ability and the skills
// they learned in their last run, so the next one starts from the player's own
// choices.

import { heroById } from './game/heroes.js';
import { normalizeLearned } from './game/skill-tree.js';

export const HERO_PREFS_KEY = 'forgotten-crypt:hero';
// Left behind by the skill tree that heroes replaced.
const RETIRED_KEYS = ['forgotten-crypt:builds', 'forgotten-crypt:last-build'];

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function knownSignatures(heroes, raw) {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(Object.entries(raw)
    .filter(([heroId, id]) => heroById(heroes, heroId)?.signatures.some((entry) => entry.id === id)));
}

function knownSkills(heroes, raw) {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(Object.entries(raw)
    .filter(([heroId]) => heroById(heroes, heroId))
    .map(([heroId, learned]) => [heroId, normalizeLearned(heroById(heroes, heroId), learned)]));
}

export function readHeroPrefs(storage, heroes) {
  let raw = null;
  try {
    raw = JSON.parse(storage?.getItem(HERO_PREFS_KEY) ?? 'null');
    for (const key of RETIRED_KEYS) storage?.removeItem(key);
  } catch {
    // Unreadable preferences fall back to the default hero.
  }
  const source = isRecord(raw) ? raw : {};
  return {
    heroId: heroById(heroes, source.heroId) ? source.heroId : heroes.default,
    signatures: knownSignatures(heroes, source.signatures),
    learned: knownSkills(heroes, source.learned),
  };
}

export function writeHeroPrefs(storage, prefs) {
  try {
    storage?.setItem(HERO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage may be unavailable or full; the choice still applies to this run.
  }
}
