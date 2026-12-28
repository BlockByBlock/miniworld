// Hero definitions turned into a ready-to-use kit. No THREE, no DOM.
//
// A kit is the chosen hero with their chosen key 6 ability and talent merged
// in, so combat code reads one flat set of abilities and never asks which
// talent is active.

export const ABILITY_SLOTS = Object.freeze(['attack', 'interrupt', 'heal', 'guard', 'signature']);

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
export function normalizeHeroChoice(heroes, { heroId, signatureId, talentId } = {}) {
  const id = heroById(heroes, heroId) ? heroId : heroes.default;
  const hero = heroes.roster[id];
  return {
    heroId: id,
    signatureId: hero.signatures.some((signature) => signature.id === signatureId)
      ? signatureId
      : hero.signatures[0].id,
    talentId: hero.talents.some((talent) => talent.id === talentId) ? talentId : null,
  };
}

export function resolveKit(heroes, choice) {
  const { heroId, signatureId, talentId } = normalizeHeroChoice(heroes, choice);
  const hero = heroes.roster[heroId];
  const signature = hero.signatures.find(({ id }) => id === signatureId);
  const talent = hero.talents.find(({ id }) => id === talentId) ?? null;
  const base = {
    abilities: { ...hero.abilities, heal: heroes.heal, signature },
    passives: hero.passives ?? {},
  };
  const { abilities, passives } = merge(base, talent?.effect ?? {});
  return {
    heroId,
    hero,
    talent,
    abilities,
    passives,
    companions: Object.fromEntries((hero.companions ?? []).map((kind) => [kind, heroes.companions[kind]])),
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

// A talent is offered at the first seal and kept for the rest of the run.
export function isTalentOffered({ seals, talentId }) {
  return !talentId && (seals.west || seals.east);
}

export function needsTarget(ability) {
  return ability.kind === 'melee' || ability.kind === 'bolt' || ability.kind === 'blast';
}
