// Checks the `heroes` section of world.json. Every hero is resolved with every
// key 6 ability and talent, so a typo in a talent fails here instead of
// quietly doing nothing in a fight.

import { COMPANION_RETURNS, COMPANION_ROLES } from './game/companions.js';
import { ABILITY_SLOTS, resolveKit } from './game/heroes.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.length > 0;
const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const isPositive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isFlag = (value) => typeof value === 'boolean';
const isVector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const shape = (fields) => (value) => isRecord(value)
  && Object.keys(value).every((key) => key in fields)
  && Object.entries(fields).every(([key, check]) => check(value[key]));
const optional = (check) => (value) => value === undefined || check(value);

const EXPECTATIONS = new Map([
  [isText, 'expected a non-empty string'],
  [isColor, 'expected a #rrggbb color'],
  [isPositive, 'expected a positive number'],
  [isFlag, 'expected true or false'],
]);

const statusEffect = shape({ seconds: isPositive, warden: isPositive });
const ABILITY_FIELDS = {
  name: isText,
  short: isText,
  path: isText,
  id: isText,
  kind: isText,
  icon: isText,
  color: isColor,
  description: isText,
  cooldown: isPositive,
  range: (value) => value === 0 || isPositive(value),
  windup: isPositive,
  recovery: isPositive,
  clip: isText,
  clipSpeed: isPositive,
  sound: isText,
  damage: isPositive,
  wardenDamage: isPositive,
  damagePct: isPositive,
  radius: isPositive,
  arcDegrees: isPositive,
  rush: isFlag,
  interrupts: isFlag,
  castWhileMoving: isFlag,
  projectile: (value) => ['fire', 'frost', 'arrow', 'silence'].includes(value),
  freeze: statusEffect,
  stun: statusEffect,
  burn: shape({ damage: isPositive, seconds: isPositive }),
  cleave: shape({ count: isPositive, pct: isPositive, radius: isPositive }),
  splash: shape({ pct: isPositive, radius: isPositive }),
  execute: shape({ below: isPositive, pct: isPositive }),
  vsFrozenPct: isPositive,
  vsIsolatedPct: isPositive,
  seconds: isPositive,
  wardSeconds: isPositive,
  healPct: isPositive,
  lifestealPct: isPositive,
  attackTimeMult: isPositive,
  damageTakenMult: isPositive,
  extraBeasts: shape({ kind: isText, count: isPositive, seconds: isPositive }),
};
const ABILITY_BASICS = [
  'name', 'kind', 'icon', 'color', 'description', 'cooldown', 'range', 'windup', 'recovery', 'clip',
];
const KIND_NEEDS = {
  melee: ['damage', 'wardenDamage'],
  bolt: ['damage', 'wardenDamage', 'projectile'],
  burst: ['damage', 'wardenDamage', 'radius'],
  blast: ['damage', 'wardenDamage', 'radius'],
  heal: ['healPct'],
  ward: ['seconds'],
  lifesteal: ['seconds', 'lifestealPct'],
  frenzy: ['seconds', 'attackTimeMult'],
  pack: ['seconds'],
};
const PASSIVE_FIELDS = {
  lowHealthPowerPct: isPositive,
  packStrikeEvery: isPositive,
  killSurge: shape({ heal: isPositive, speedPct: isPositive, seconds: isPositive }),
  sharedHealing: shape({ damageTakenMult: isPositive, seconds: isPositive }),
};
const COMPANION_FIELDS = {
  name: isText,
  role: (value) => COMPANION_ROLES.includes(value),
  description: isText,
  assetKey: isText,
  height: isPositive,
  color: isColor,
  maxHp: isPositive,
  damage: isPositive,
  wardenDamage: isPositive,
  speed: isPositive,
  attackRange: isPositive,
  attackCooldown: isPositive,
  windup: isPositive,
  from: (value) => ['start', 'signature'].includes(value),
  returns: (value) => COMPANION_RETURNS.includes(value),
  clips: shape({ idle: isText, walk: isText, run: isText, attack: isText, hit: isText, death: isText }),
};
const HERO_FIELDS = {
  name: isText,
  tagline: isText,
  color: isColor,
  portrait: isText,
  assetKey: isText,
  height: isPositive,
  maxHp: isPositive,
};
const HERO_PARTS = ['weapons', 'companions', 'passives', 'abilities', 'signatures', 'talents'];
const WEAPON = shape({
  assetKey: isText,
  stow: optional(shape({ position: isVector, rotation: isVector })),
});

function checkNames(path, record, allowed, message, errors) {
  for (const key of Object.keys(record)) if (!allowed.includes(key)) errors.add(`${path}.${key}`, message);
}

function checkFields(path, record, fields, required, errors) {
  if (!isRecord(record)) {
    errors.add(path, 'expected an object');
    return;
  }
  for (const key of required) if (record[key] === undefined) errors.add(`${path}.${key}`, 'is required');
  for (const [key, value] of Object.entries(record)) {
    if (!Object.hasOwn(fields, key)) errors.add(`${path}.${key}`, 'unknown field');
    else if (value !== undefined && !fields[key](value)) {
      errors.add(`${path}.${key}`, EXPECTATIONS.get(fields[key]) ?? 'has an invalid value');
    }
  }
}

function checkAbility(path, ability, errors) {
  if (!isRecord(ability) || !Object.hasOwn(KIND_NEEDS, ability.kind)) {
    errors.add(`${path}.kind`, `unknown ability kind ${ability?.kind}`);
    return;
  }
  checkFields(path, ability, ABILITY_FIELDS, [...ABILITY_BASICS, ...KIND_NEEDS[ability.kind]], errors);
  if (['melee', 'bolt', 'blast'].includes(ability.kind) && !(ability.range > 0)) {
    errors.add(`${path}.range`, 'an ability with a target needs a range');
  }
}

export function validateHeroes(heroes, assets, errors, { assetPaths } = {}) {
  if (!isRecord(heroes)) return;
  checkNames('heroes', heroes, ['default', 'heal', 'roster', 'companions'], 'unknown field', errors);
  const { roster, companions, heal } = heroes;
  if (!isRecord(roster) || Object.keys(roster).length === 0) {
    errors.add('heroes.roster', 'expected a non-empty object');
    return;
  }
  if (!Object.hasOwn(roster, heroes.default ?? '')) errors.add('heroes.default', `unknown hero ${heroes.default}`);
  const checkAsset = (path, assetKey) => {
    if (!Object.hasOwn(assets, assetKey ?? '')) errors.add(path, `unknown asset ${assetKey}`);
  };

  if (!isRecord(companions)) {
    errors.add('heroes.companions', 'expected an object');
    return;
  }
  for (const [kind, companion] of Object.entries(companions)) {
    const path = `heroes.companions.${kind}`;
    checkFields(path, companion, COMPANION_FIELDS, Object.keys(COMPANION_FIELDS), errors);
    checkAsset(`${path}.assetKey`, companion?.assetKey);
  }
  checkAbility('heroes.heal', heal, errors);

  for (const [heroId, hero] of Object.entries(roster)) {
    const path = `heroes.roster.${heroId}`;
    if (!isRecord(hero)) {
      errors.add(path, 'expected an object');
      continue;
    }
    for (const [field, check] of Object.entries(HERO_FIELDS)) {
      if (!check(hero[field])) errors.add(`${path}.${field}`, EXPECTATIONS.get(check));
    }
    checkNames(path, hero, [...Object.keys(HERO_FIELDS), ...HERO_PARTS], 'unknown field', errors);
    checkAsset(`${path}.assetKey`, hero.assetKey);
    if (assetPaths && !assetPaths.has(hero.portrait)) errors.add(`${path}.portrait`, `path does not exist: ${hero.portrait}`);
    for (const [slot, weapon] of Object.entries(hero.weapons ?? {})) {
      if (!['main', 'off'].includes(slot) || !WEAPON(weapon)) errors.add(`${path}.weapons.${slot}`, 'has an invalid value');
      else checkAsset(`${path}.weapons.${slot}.assetKey`, weapon.assetKey);
    }
    for (const kind of hero.companions ?? []) {
      if (!Object.hasOwn(companions, kind)) errors.add(`${path}.companions`, `unknown companion ${kind}`);
    }
    if (!isRecord(hero.abilities) || !Array.isArray(hero.signatures) || hero.signatures.length === 0
      || !Array.isArray(hero.talents) || hero.talents.length !== 3) {
      errors.add(path, 'needs abilities, at least one signature, and exactly three talents');
      continue;
    }
    const ids = [...hero.signatures, ...hero.talents].map((entry) => entry?.id);
    if (ids.some((id) => !isText(id)) || new Set(ids).size !== ids.length) {
      errors.add(path, 'signature and talent ids must be unique non-empty strings');
      continue;
    }
    // The heal is everyone's, and key 6 comes from the signatures.
    checkNames(`${path}.abilities`, hero.abilities, ['attack', 'interrupt', 'guard'], 'unknown ability slot', errors);
    for (const talent of hero.talents) {
      const talentPath = `${path}.talents.${talent.id}`;
      for (const field of ['name', 'icon', 'description']) {
        if (!isText(talent[field])) errors.add(`${talentPath}.${field}`, 'expected a non-empty string');
      }
      checkNames(talentPath, talent, ['id', 'name', 'icon', 'description', 'effect'], 'unknown field', errors);
      checkNames(`${talentPath}.effect`, talent.effect ?? {}, ['abilities', 'passives'], 'unknown effect', errors);
      checkNames(`${talentPath}.effect.abilities`, talent.effect?.abilities ?? {}, ABILITY_SLOTS, 'unknown ability slot', errors);
      if (Object.keys(talent.effect?.abilities ?? {}).length + Object.keys(talent.effect?.passives ?? {}).length === 0) {
        errors.add(`${talentPath}.effect`, 'does nothing');
      }
    }
    for (const signature of hero.signatures) {
      for (const talentId of [null, ...hero.talents.map(({ id }) => id)]) {
        const kit = resolveKit(heroes, { heroId, signatureId: signature.id, talentId });
        const kitPath = `${path}${talentId ? `.talents.${talentId}` : ''}`;
        for (const slot of ABILITY_SLOTS) checkAbility(`${kitPath}.${slot}`, kit.abilities[slot], errors);
        checkFields(`${kitPath}.passives`, kit.passives, PASSIVE_FIELDS, [], errors);
        if (kit.abilities.interrupt?.interrupts !== true) errors.add(`${kitPath}.interrupt.interrupts`, 'must be true');
        const beasts = kit.abilities.signature?.extraBeasts;
        if (beasts && !Object.hasOwn(kit.companions, beasts.kind)) {
          errors.add(`${kitPath}.signature.extraBeasts.kind`, `unknown companion ${beasts.kind}`);
        }
      }
    }
  }
}
