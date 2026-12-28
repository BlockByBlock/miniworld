// Remembers the last hero, plus each hero's last key 6 ability and talent, so
// the next run starts from the player's own choices.

import { heroById } from './game/heroes.js';

export const HERO_PREFS_KEY = 'forgotten-crypt:hero';
// Left behind by the skill tree that heroes replaced.
const RETIRED_KEYS = ['forgotten-crypt:builds', 'forgotten-crypt:last-build'];

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function knownChoices(heroes, raw, list) {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(Object.entries(raw)
    .filter(([heroId, id]) => heroById(heroes, heroId)?.[list].some((entry) => entry.id === id)));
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
    signatures: knownChoices(heroes, source.signatures, 'signatures'),
    talents: knownChoices(heroes, source.talents, 'talents'),
  };
}

export function writeHeroPrefs(storage, prefs) {
  try {
    storage?.setItem(HERO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage may be unavailable or full; the choice still applies to this run.
  }
}
