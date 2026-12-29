// Checks the `heroes` section of world.json. Every hero is resolved with every
// skill of the tree, so a typo in one fails here instead of quietly doing
// nothing in a fight.

import { COMPANION_RETURNS, COMPANION_ROLES } from './game/companions.js';
import { ABILITY_SLOTS, needsTarget, newSlotOf, resolveKit } from './game/heroes.js';
import { pathTo, pointsSpent } from './game/skill-tree.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.length > 0;
const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const isPositive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isFlag = (value) => typeof value === 'boolean';
const isCount = (value) => Number.isInteger(value) && value > 0;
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
  splash: shape({ pct: isPositive, radius: isPositive, statuses: optional(isFlag) }),
  pierce: shape({ length: isPositive, width: isPositive, pct: isPositive }),
  aftershock: shape({ after: isPositive, pct: isPositive, radius: isPositive }),
  spin: shape({ seconds: isPositive, every: isPositive, pct: isPositive }),
  meteors: shape({ count: isCount, pct: isPositive, radius: isPositive, every: isPositive }),
  empower: shape({ hits: isCount, pct: isPositive }),
  impact: shape({ damage: isPositive, wardenDamage: isPositive, stun: statusEffect }),
  snare: shape({ count: isCount, seconds: isPositive, warden: isPositive }),
  fan: shape({ count: isCount, degrees: isPositive }),
  image: shape({ kind: isText, seconds: isPositive }),
  at: (value) => ['hero', 'target'].includes(value),
  every: isPositive,
  length: isPositive,
  width: isPositive,
  distance: isPositive,
  dash: isFlag,
  returnsAfter: isPositive,
  slowSeconds: isPositive,
  empowerPct: isPositive,
  beastPct: isPositive,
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
  line: ['damage', 'wardenDamage', 'length', 'width'],
  zone: ['seconds', 'every', 'radius', 'at'],
  wall: ['seconds', 'damageTakenMult', 'radius'],
  blink: ['distance', 'image'],
  pounce: ['beastPct'],
};
const PASSIVE_FIELDS = {
  maxHpPct: isPositive,
  cooldownPct: isPositive,
  riposte: isPositive,
  lastStandSeconds: isPositive,
  lastStandHpPct: isPositive,
  icyDeath: shape({ damage: isPositive, radius: isPositive }),
  wardBurst: shape({ damage: isPositive, radius: isPositive, push: isPositive }),
  echoEvery: isCount,
  frenzyPerKill: isPositive,
  undyingFrenzy: isFlag,
  readyOnKill: (value) => Array.isArray(value) && value.length > 0 && value.every((slot) => ABILITY_SLOTS.includes(slot)),
  beastHpPct: isPositive,
  markPct: isPositive,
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
  healPct: isPositive,
  from: (value) => ['start', 'signature', 'skill'].includes(value),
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
// What a companion needs beyond the common fields, by what it does.
const FIGHTER_NEEDS = ['damage', 'wardenDamage', 'attackRange'];
const ROLE_NEEDS = { striker: FIGHTER_NEEDS, protector: FIGHTER_NEEDS, healer: ['healPct'], decoy: [] };
const OWN_NEEDS = [...FIGHTER_NEEDS, 'healPct'];
const HERO_PARTS = ['weapons', 'companions', 'passives', 'abilities', 'signatures', 'tree'];
const BRANCHES = 3;
const BRANCH_SKILLS = 4;
const SKILL_LEVELS = 3;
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
  if (needsTarget(ability) && !(ability.range > 0)) {
    errors.add(`${path}.range`, 'an ability with a target needs a range');
  }
}

function checkCompanion(path, companion, errors) {
  const common = Object.keys(COMPANION_FIELDS).filter((field) => !OWN_NEEDS.includes(field));
  checkFields(path, companion, COMPANION_FIELDS, [...common, ...ROLE_NEEDS[companion?.role] ?? []], errors);
}

// One level of a skill as a checked list of names, before it is merged into a kit.
function checkSkillLevel(path, level, companions, errors) {
  checkNames(path, level, ['cost', 'description', 'effect'], 'unknown field', errors);
  if (!isText(level.description)) errors.add(`${path}.description`, 'expected a non-empty string');
  if (level.cost !== undefined && !isCount(level.cost)) errors.add(`${path}.cost`, 'expected a whole number of points');
  const { abilities = {}, passives = {}, companionStats = {}, companions: joining = [] } = level.effect ?? {};
  checkNames(`${path}.effect`, level.effect ?? {}, ['abilities', 'passives', 'companionStats', 'companions'], 'unknown effect', errors);
  checkNames(`${path}.effect.abilities`, abilities, ABILITY_SLOTS, 'unknown ability slot', errors);
  for (const kind of [...joining, ...Object.keys(companionStats)]) {
    if (!Object.hasOwn(companions, kind)) errors.add(`${path}.effect`, `unknown companion ${kind}`);
  }
  if ([abilities, passives, companionStats, joining].every((part) => Object.keys(part).length === 0)) {
    errors.add(`${path}.effect`, 'does nothing');
  }
}

function checkSkill(path, skill, companions, errors) {
  checkNames(path, skill, ['id', 'name', 'icon', 'levels'], 'unknown field', errors);
  for (const field of ['name', 'icon']) if (!isText(skill[field])) errors.add(`${path}.${field}`, 'expected a non-empty string');
  skill.levels.forEach((level, index) => {
    checkSkillLevel(`${path}.levels[${index}]`, level, companions, errors);
    // Whoever pays for a level wants to read what it brings.
    if (level.description === skill.levels[index - 1]?.description) errors.add(`${path}.levels[${index}].description`, 'says the same as the level before');
  });
}

// `champions` is how many of them a run has, each worth a point.
export function validateHeroes(heroes, assets, errors, { assetPaths, champions = 0 } = {}) {
  if (!isRecord(heroes)) return;
  checkNames('heroes', heroes, ['default', 'levels', 'pointsPerLevel', 'heal', 'roster', 'companions'], 'unknown field', errors);
  if (!isCount(heroes.pointsPerLevel)) errors.add('heroes.pointsPerLevel', 'expected a whole number of points');
  if (!Array.isArray(heroes.levels) || heroes.levels.length === 0
    || heroes.levels.some((needed, index) => !(needed > (heroes.levels[index - 1] ?? 0)))) {
    errors.add('heroes.levels', 'expected rising positive numbers');
  }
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
    checkCompanion(path, companion, errors);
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
      || !Array.isArray(hero.tree) || hero.tree.length !== BRANCHES
      || hero.tree.some((branch) => !isText(branch?.name) || !Array.isArray(branch.skills) || branch.skills.length !== BRANCH_SKILLS)) {
      errors.add(path, `needs abilities, at least one signature, and a tree of ${BRANCHES} named branches with ${BRANCH_SKILLS} skills each`);
      continue;
    }
    const skills = hero.tree.flatMap((branch) => branch.skills);
    if (skills.some((skill) => !Array.isArray(skill?.levels) || skill.levels.length !== SKILL_LEVELS || !skill.levels.every(isRecord))) {
      errors.add(`${path}.tree`, `every skill needs ${SKILL_LEVELS} levels`);
      continue;
    }
    const ids = [...hero.signatures, ...skills].map((entry) => entry?.id);
    if (ids.some((id) => !isText(id)) || new Set(ids).size !== ids.length) {
      errors.add(path, 'signature and skill ids must be unique non-empty strings');
      continue;
    }
    // The heal is everyone's, key 5 comes from the signatures, and the other
    // numbered slots from the tree.
    checkNames(`${path}.abilities`, hero.abilities, ['attack', 'interrupt', 'guard'], 'unknown ability slot', errors);
    for (const branch of hero.tree) {
      checkNames(`${path}.tree.${branch.name}`, branch, ['name', 'skills'], 'unknown field', errors);
      for (const skill of branch.skills) checkSkill(`${path}.tree.${skill.id}`, skill, companions, errors);
    }
    const joining = skills.flatMap(({ levels }) => levels.flatMap(({ effect }) => effect?.companions ?? []));
    if (skills.some(({ levels }) => levels.some(({ effect }) => (
      Object.keys(effect?.companionStats ?? {}).some((kind) => !hero.companions?.includes(kind) && !joining.includes(kind)))))) {
      errors.add(`${path}.tree`, 'changes a companion this hero does not have');
      continue;
    }
    // Two or more last skills are a choice; all of them would be none.
    const lastSkills = hero.tree.map((branch) => pathTo(hero, branch.skills.at(-1).id));
    if (pointsSpent(hero, lastSkills.flat()) <= heroes.levels.length * heroes.pointsPerLevel + champions) {
      errors.add(`${path}.tree`, 'someone at the highest level could learn the last skill of every branch');
    }
    // Each skill at each of its levels, and all of them together.
    const builds = [
      [],
      ...skills.flatMap(({ id, levels }) => levels.map((_, index) => pathTo(hero, id, index + 1))),
      skills.flatMap(({ id, levels }) => levels.map(() => id)),
    ];
    for (const signature of hero.signatures) {
      for (const learned of builds) {
        const kit = resolveKit(heroes, { heroId, signatureId: signature.id, learned });
        const kitPath = `${path}${learned.length > 0 ? `.tree.${learned.at(-1)}` : ''}`;
        for (const slot of ABILITY_SLOTS) {
          const open = ['skill1', 'skill2', 'skill3'].includes(slot) && kit.abilities[slot] === undefined;
          if (!open) checkAbility(`${kitPath}.${slot}`, kit.abilities[slot], errors);
        }
        checkFields(`${kitPath}.passives`, kit.passives, PASSIVE_FIELDS, [], errors);
        for (const [kind, companion] of Object.entries(kit.companions)) checkCompanion(`${kitPath}.companions.${kind}`, companion, errors);
        if (kit.abilities.interrupt?.interrupts !== true) errors.add(`${kitPath}.interrupt.interrupts`, 'must be true');
        const called = [kit.abilities.signature?.extraBeasts?.kind, kit.abilities.skill3?.image?.kind].filter(Boolean);
        for (const kind of called) {
          if (!Object.hasOwn(kit.companions, kind)) errors.add(`${kitPath}.companions`, `unknown companion ${kind}`);
        }
      }
    }
    for (const slot of ['skill1', 'skill2', 'skill3']) {
      if (skills.filter((skill) => newSlotOf(skill) === slot).length !== 1) errors.add(`${path}.tree`, `needs exactly one new skill for ${slot}`);
    }
  }
}
