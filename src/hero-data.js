// Checks the `heroes` section of world.json. Every hero is resolved with every
// skill of the tree, so a typo in one fails here instead of quietly doing
// nothing in a fight.

import { COMPANION_RETURNS, COMPANION_ROLES } from './game/companions.js';
import {
  ABILITY_SLOTS, needsTarget, newSlotOf, resolveKit, skillText, ultimateText,
} from './game/heroes.js';
import {
  SKILL_LEVELS, VERSION_LEVEL, levelsUpTo, normalizeLearned, pathTo, pointsSpent, rivalsOf,
} from './game/skill-tree.js';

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

const isShare = (value) => isPositive(value) && value <= 1;
// Bosses shake most things off sooner. Without a time of their own, in half of it.
const statusEffect = shape({ seconds: isPositive, warden: optional(isPositive) });
const wound = (more = {}) => shape({ damage: isPositive, seconds: isPositive, ...more });
// A blow of its own, with what else it takes.
const blow = (more) => shape({ damage: isPositive, wardenDamage: isPositive, ...more });
const isWhole = (value) => Number.isInteger(value) && value > 0;
// What an ultimate takes from an ordinary enemy, a big one, and a boss.
const threeSizes = shape({ foe: isPositive, tough: isPositive, boss: isPositive });
const zonePart = (more) => blow({ seconds: isPositive, every: isPositive, ...more });
const ABILITY_FIELDS = {
  name: isText,
  short: isText,
  // Which effect to show, where it is not the one of the icon.
  // What an ability looks like when its icon does not say so.
  look: isText,
  id: isText,
  kind: isText,
  icon: isText,
  color: isColor,
  description: isText,
  cooldown: isPositive,
  charges: (value) => isCount(value) && value > 1,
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
  breaksShields: isFlag,
  castWhileMoving: isFlag,
  projectile: (value) => ['fire', 'frost', 'arrow', 'silence', 'shield', 'axe'].includes(value),
  // What it leaves on an enemy.
  freeze: statusEffect,
  stun: statusEffect,
  fear: statusEffect,
  pin: shape({ seconds: isPositive, again: isPositive }),
  slowSeconds: isPositive,
  expose: shape({ pct: isPositive, seconds: isPositive, warden: optional(isPositive), max: optional(isPositive) }),
  burn: wound({ adds: optional(isFlag) }),
  bleed: wound({ hurtPct: optional(isPositive) }),
  poison: wound(),
  // Who else it hits, and where.
  cleave: shape({ count: isCount, pct: isPositive, radius: isPositive }),
  splash: shape({ pct: isPositive, radius: isPositive, statuses: optional(isFlag) }),
  bounce: shape({ count: isCount, pct: isPositive, radius: isPositive, statuses: optional(isFlag) }),
  pierce: shape({ length: isPositive, width: isPositive, pct: isPositive, fan: optional(shape({ count: isCount, degrees: isPositive })) }),
  fan: shape({ count: isCount, degrees: isPositive }),
  crowdPct: isPositive,
  flourish: shape({ every: isCount, pct: isPositive, radius: isPositive }),
  wave: blow({ every: isCount, length: isPositive, width: isPositive }),
  tremor: blow({ chance: isShare, radius: isPositive }),
  flurry: shape({ count: isCount, every: isPositive }),
  hop: shape({ enemies: isCount, times: isCount }),
  hunts: isCount,
  again: (value) => value === true || shape({ after: isPositive, pct: isPositive })(value),
  // Which enemies it hits harder.
  vsFrozenPct: isPositive,
  thaw: shape({ pct: isPositive }),
  vsIsolatedPct: isPositive,
  vsHealthyPct: isPositive,
  vsFarPct: isPositive,
  heat: shape({ pct: isPositive, max: isCount }),
  execute: shape({
    below: isShare, pct: isPositive, kills: optional(shape({ below: isShare, bossPct: isPositive })), reward: optional(shape({ hits: isCount, pct: isPositive })),
  }),
  // What comes a moment later.
  aftershock: blow({ after: isPositive, radius: isPositive, stun: optional(statusEffect) }),
  spikes: blow({ radius: isPositive, stun: statusEffect }),
  chase: shape({ times: isCount, every: isPositive, length: isPositive }),
  lodge: shape({ seconds: isPositive }),
  returnsAfter: isPositive,
  meteors: blow({ count: isCount, radius: isPositive, every: isPositive, fall: optional(isPositive) }),
  rain: blow({ every: isCount, radius: isPositive }),
  // What stays on the floor or around the hero.
  at: (value) => ['hero', 'target'].includes(value),
  follow: (value) => ['hero', 'target'].includes(value),
  seconds: isPositive,
  every: isPositive,
  length: isPositive,
  width: isPositive,
  pull: isPositive,
  holds: isFlag,
  finale: (value) => (value.after ? shape({ after: isPositive, pct: isShare }) : blow({ radius: isPositive, perEnemyPct: optional(isPositive) }))(value),
  chill: shape({ after: isPositive, seconds: isPositive, warden: optional(isPositive) }),
  snare: shape({ count: isCount, seconds: isPositive, warden: isPositive }),
  shelterPct: isShare,
  healPct: isPositive,
  empowerPct: isPositive,
  gathering: shape({ pct: isPositive, max: isPositive }),
  impact: blow({ radius: isPositive, stun: statusEffect, again: optional(isPositive), at: optional((value) => value === 'target') }),
  spin: zonePart({
    pull: optional(isPositive), pullRadius: optional(isPositive), blades: optional(blow({ count: isCount, length: isPositive, width: isPositive })),
  }),
  scorch: zonePart({ radius: isPositive }),
  volcano: zonePart({ radius: isPositive }),
  quake: zonePart({ radius: isPositive, slowSeconds: isPositive }),
  // An ultimate: when its first blow falls, how many there are, and what else.
  share: threeSizes,
  first: isPositive,
  count: isWhole,
  grows: isFlag,
  front: isFlag,
  freezeEvery: isWhole,
  form: shape({ seconds: isPositive, every: isPositive, size: isPositive, healPct: optional(isPositive) }),
  stop: shape({ seconds: isPositive, pct: optional(isPositive) }),
  // What it does for the hero.
  distance: isPositive,
  dash: isFlag,
  image: shape({
    kind: isText, seconds: isPositive, burst: optional(shape({ damage: isPositive, radius: isPositive })), castPct: optional(isPositive),
  }),
  shell: shape({ seconds: isPositive, healPct: isShare }),
  empower: shape({ hits: isCount, pct: isPositive }),
  beastPct: isPositive,
  wardSeconds: isPositive,
  lifestealPct: isPositive,
  attackTimeMult: isPositive,
  damageTakenMult: isPositive,
  fortress: isFlag,
  payback: shape({ damage: isPositive, wardenDamage: isPositive, pct: isPositive, radius: isPositive }),
  extraBeasts: shape({
    kind: isText, count: isCount, seconds: optional(isPositive), most: optional(isCount), howlPct: optional(isPositive),
  }),
};
const ABILITY_BASICS = [
  'name', 'kind', 'icon', 'color', 'description', 'range', 'windup', 'recovery', 'clip',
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
  ultimate: ['id', 'share', 'first'],
};
const isSlotList = (value) => Array.isArray(value) && value.length > 0 && value.every((slot) => ABILITY_SLOTS.includes(slot));
const PASSIVE_FIELDS = {
  maxHpPct: isPositive,
  regenPct: isPositive,
  cooldownPct: isShare,
  stoneStance: shape({ pct: isShare, after: isPositive }),
  riposte: shape({ damage: isPositive, reach: isPositive, alwaysPct: optional(isPositive), stun: optional(statusEffect) }),
  lastStand: shape({
    seconds: isPositive, hpPct: isShare, furyPct: optional(isPositive),
    burst: optional(shape({ damage: isPositive, radius: isPositive, stun: statusEffect })),
  }),
  killSurge: shape({
    healPct: isPositive, speedPct: isPositive, seconds: isPositive, trophyPct: optional(isPositive), trophies: optional(isCount), shieldPct: optional(isPositive),
  }),
  freezing: shape({ longerPct: isPositive, perHit: isPositive }),
  icyDeath: shape({
    damage: isPositive, radius: isPositive, freeze: optional(statusEffect), healPct: optional(isPositive), soonerSeconds: optional(isPositive),
  }),
  chainReaction: shape({ damage: isPositive, radius: isPositive }),
  wardBurst: shape({
    damage: isPositive, radius: isPositive, push: isPositive, perBlowPct: optional(isPositive), mostBlows: optional(isCount),
  }),
  flow: shape({ pct: isPositive, max: isCount, seconds: isPositive }),
  secondWind: shape({ every: isCount }),
  echo: shape({ every: isCount, pct: isPositive, big: optional(isFlag) }),
  double: shape({ seconds: isPositive, pct: isPositive, wait: isPositive }),
  lowHealthPowerPct: isPositive,
  edge: shape({ below: isShare, pct: isPositive, damageTakenMult: isShare }),
  frenzyPerKill: isPositive,
  frenzyHaste: shape({ pct: isPositive, max: isCount }),
  frenzyHealPct: isPositive,
  undyingFrenzy: isFlag,
  secondHeartPct: isShare,
  giant: shape({ size: isPositive, reach: isPositive, pct: isPositive, damage: isPositive, radius: isPositive }),
  readyOnKill: isSlotList,
  soonerOnKill: isPositive,
  doubleTroublePct: isPositive,
  rampage: shape({ pct: isPositive, max: isCount, seconds: isPositive }),
  beastHpPct: isPositive,
  beastDamagePct: isPositive,
  beastTaunt: isPositive,
  beastsReturn: shape({ seconds: isPositive, hpPct: isShare }),
  packStrikeEvery: isCount,
  bites: shape({
    bleed: optional(wound()), vsBleedingPct: optional(isPositive), beastHealPct: optional(isPositive), heroHealPct: optional(isPositive),
  }),
  guardian: shape({ kind: isText, share: isShare }),
  sharedHealing: shape({ damageTakenMult: isPositive, seconds: isPositive }),
  wildGrowth: shape({ pct: isPositive, seconds: isPositive, size: isPositive }),
  lifeBondPct: isPositive,
  markPct: isPositive,
  markAll: isFlag,
  markGrowth: shape({ pct: isPositive, max: isPositive }),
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
  // Some throw enemies aside, cannot be hurt, or keep harm from whoever is near.
  push: isPositive,
  untouchable: isFlag,
  shelter: shape({ pct: isShare, radius: isPositive }),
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
const ROLE_NEEDS = { striker: FIGHTER_NEEDS, protector: FIGHTER_NEEDS, healer: ['healPct'], decoy: [], double: [] };
const OWN_NEEDS = [...FIGHTER_NEEDS, 'healPct', 'push', 'untouchable', 'shelter'];
const HERO_PARTS = ['weapons', 'companions', 'passives', 'abilities', 'tree'];
const BRANCHES = 3;
const BRANCH_SKILLS = [4, 5];
const VERSIONS = 2;
const NEW_SLOTS = ['skill1', 'skill2', 'skill3'];
// Whatever a skill may bring or change. The ultimates are no skills.
const SKILL_SLOTS = ABILITY_SLOTS.filter((slot) => slot !== 'ultimate');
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
  // An ultimate waits for its bar, and everything else for a while.
  const waits = ability.kind === 'ultimate' ? [] : ['cooldown'];
  checkFields(path, ability, ABILITY_FIELDS, [...ABILITY_BASICS, ...waits, ...KIND_NEEDS[ability.kind]], errors);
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
  if (!isRecord(level)) {
    errors.add(path, 'expected an object');
    return;
  }
  const { abilities = {}, passives = {}, companionStats = {}, companions: joining = [] } = level;
  checkNames(path, level, ['abilities', 'passives', 'companionStats', 'companions'], 'unknown effect', errors);
  checkNames(`${path}.abilities`, abilities, SKILL_SLOTS, 'unknown ability slot', errors);
  for (const kind of [...joining, ...Object.keys(companionStats)]) {
    if (!Object.hasOwn(companions, kind)) errors.add(path, `unknown companion ${kind}`);
  }
  if ([abilities, passives, companionStats, joining].every((part) => Object.keys(part).length === 0)) errors.add(path, 'does nothing');
}

const hasLevels = (part, count) => Array.isArray(part?.levels) && part.levels.length === count;

function checkSkill(path, skill, index, companions, errors) {
  checkNames(path, skill, ['id', 'name', 'icon', 'needs', 'improves', 'claims', 'text', 'levels', 'versions'], 'unknown field', errors);
  for (const field of ['name', 'icon', 'text']) if (!isText(skill[field])) errors.add(`${path}.${field}`, 'expected a non-empty string');
  // Everything but the first skill waits for the first one.
  if (index === 0 ? skill.needs !== undefined : !(isCount(skill.needs) && skill.needs < SKILL_LEVELS)) {
    errors.add(`${path}.needs`, 'expected the level its first skill has to reach, below the highest');
  }
  if (skill.claims !== undefined && skill.claims !== 'signature') errors.add(`${path}.claims`, 'can only claim the signature');
  if (!hasLevels(skill, VERSION_LEVEL - 1) || !Array.isArray(skill.versions) || skill.versions.length !== VERSIONS
    || !skill.versions.every((version) => hasLevels(version, SKILL_LEVELS - VERSION_LEVEL + 1))) {
    errors.add(path, `needs ${VERSION_LEVEL - 1} levels, and ${VERSIONS} versions with ${SKILL_LEVELS - VERSION_LEVEL + 1} more each`);
    return false;
  }
  skill.levels.forEach((level, step) => checkSkillLevel(`${path}.levels[${step}]`, level, companions, errors));
  for (const [step, version] of skill.versions.entries()) {
    const where = `${path}.versions[${step}]`;
    checkNames(where, version, ['id', 'name', 'text', 'levels'], 'unknown field', errors);
    for (const field of ['id', 'name', 'text']) if (!isText(version[field])) errors.add(`${where}.${field}`, 'expected a non-empty string');
    version.levels.forEach((level, at) => checkSkillLevel(`${where}.levels[${at}]`, level, companions, errors));
  }
  if (skill.versions[0].id === skill.versions[1].id) errors.add(`${path}.versions`, 'need different ids');
  return true;
}

// What a skill says at each level: every blank filled in, and never the same twice.
function checkWords(path, heroes, hero, skill, errors) {
  for (const version of skill.versions) {
    let before = null;
    for (let level = 1; level <= SKILL_LEVELS; level += 1) {
      const words = skillText(heroes, hero, skill, { level, version });
      const where = `${path}.${level < VERSION_LEVEL ? 'text' : version.id}`;
      if (/[{}]/.test(words)) errors.add(where, `has a number it cannot find at level ${level}: ${words}`);
      if (words === before) errors.add(where, `says the same at level ${level} as before`);
      before = words;
    }
  }
}

// `champions` is how many of them a run has, each worth a point.
export function validateHeroes(heroes, assets, errors, { assetPaths, champions = 0 } = {}) {
  if (!isRecord(heroes)) return;
  checkNames('heroes', heroes, ['default', 'levels', 'growth', 'charge', 'pointsPerLevel', 'heal', 'roster', 'companions'], 'unknown field', errors);
  if (!isCount(heroes.pointsPerLevel)) errors.add('heroes.pointsPerLevel', 'expected a whole number of points');
  if (!Array.isArray(heroes.levels) || heroes.levels.length === 0
    || heroes.levels.some((needed, index) => !(needed > (heroes.levels[index - 1] ?? 0)))) {
    errors.add('heroes.levels', 'expected rising positive numbers');
  }
  if (!shape({ vitality: isPositive, damage: isPositive })(heroes.growth)) errors.add('heroes.growth', 'expected what each level adds to vitality and damage');
  if (!shape({ foe: isPositive, tough: isPositive, boss: isPositive, hurt: isPositive })(heroes.charge)) errors.add('heroes.charge', 'expected what fills the bar for the ultimate');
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
    if (!isRecord(hero.abilities) || !Array.isArray(hero.tree) || hero.tree.length !== BRANCHES
      || hero.tree.some((branch) => !isText(branch?.name) || !isText(branch.ultimate?.id) || !BRANCH_SKILLS.includes(branch.skills?.length))) {
      errors.add(path, `needs abilities and a tree of ${BRANCHES} named branches with ${BRANCH_SKILLS.join(' or ')} skills and an ultimate each`);
      continue;
    }
    const skills = hero.tree.flatMap((branch) => branch.skills);
    const ids = skills.map((entry) => entry?.id);
    if (ids.some((id) => !isText(id) || id.includes('.')) || new Set(ids).size !== ids.length) {
      errors.add(path, 'skill ids must be unique non-empty strings without a dot');
      continue;
    }
    // The heal is everyone's, and the other numbered slots come from the tree.
    checkNames(`${path}.abilities`, hero.abilities, ['attack', 'interrupt', 'guard', 'signature'], 'unknown ability slot', errors);
    let complete = true;
    for (const branch of hero.tree) {
      checkNames(`${path}.tree.${branch.name}`, branch, ['name', 'ultimate', 'skills'], 'unknown field', errors);
      branch.skills.forEach((skill, index) => {
        if (skill.improves !== undefined && !branch.skills.slice(1, index).some(({ id }) => id === skill.improves)) {
          errors.add(`${path}.tree.${skill.id}.improves`, 'expected an earlier skill of the same branch');
        }
        complete = checkSkill(`${path}.tree.${skill.id}`, skill, index, companions, errors) && complete;
      });
    }
    const ultimates = hero.tree.map(({ ultimate }) => ultimate);
    if (new Set(ultimates.map(({ id }) => id)).size !== BRANCHES) errors.add(`${path}.tree`, 'needs a different ultimate in each branch');
    for (const ultimate of ultimates) {
      const where = `${path}.tree.${ultimate.id}`;
      if (ultimate.kind !== 'ultimate') errors.add(`${where}.kind`, 'expected an ultimate');
      checkAbility(where, ultimate, errors);
      if (/[{}]/.test(ultimateText(heroes, ultimate, 1))) errors.add(where, `has a number it cannot find: ${ultimate.description}`);
    }
    if (!complete) continue;
    const levelsOf = (skill) => [skill, ...skill.versions].flatMap(({ levels }) => levels);
    const joining = skills.flatMap(levelsOf).flatMap((level) => level.companions ?? []);
    if (skills.flatMap(levelsOf).some(({ companionStats = {} }) => (
      Object.keys(companionStats).some((kind) => !hero.companions?.includes(kind) && !joining.includes(kind))))) {
      errors.add(`${path}.tree`, 'changes a companion this hero does not have');
      continue;
    }
    for (const skill of skills) checkWords(`${path}.tree.${skill.id}`, heroes, hero, skill, errors);
    // Each skill at each of its levels in both versions, and then as much as fits
    // together, with every branch having the last word once.
    const everything = [0, 1, 2].flatMap((first) => [0, 1].map((step) => normalizeLearned(hero, [
      ...hero.tree.slice(first), ...hero.tree.slice(0, first),
    ].flatMap((branch) => branch.skills.flatMap((skill) => levelsUpTo(skill, SKILL_LEVELS, skill.versions[step]))))));
    const builds = [
      [],
      ...skills.flatMap((skill) => skill.versions.flatMap((version) => (
        Array.from({ length: SKILL_LEVELS }, (_, index) => pathTo(hero, skill.id, index + 1, version))))),
      ...everything,
    ];
    if (everything.some((learned) => pointsSpent(hero, learned) <= heroes.levels.length * heroes.pointsPerLevel + champions)) {
      errors.add(`${path}.tree`, 'someone at the highest level could learn everything');
    }
    for (const learned of builds) {
      const kit = resolveKit(heroes, { heroId, learned, level: heroes.levels.length + 1 });
      const kitPath = `${path}${learned.length > 0 ? `.tree.${learned.at(-1)}` : ''}`;
      if (kit.learned.length !== learned.length) errors.add(kitPath, 'cannot be reached');
      for (const slot of ABILITY_SLOTS) {
        const open = !Object.hasOwn(hero.abilities, slot) && slot !== 'heal' && kit.abilities[slot] === undefined;
        if (!open) checkAbility(`${kitPath}.${slot}`, kit.abilities[slot], errors);
      }
      checkFields(`${kitPath}.passives`, kit.passives, PASSIVE_FIELDS, [], errors);
      for (const [kind, companion] of Object.entries(kit.companions)) checkCompanion(`${kitPath}.companions.${kind}`, companion, errors);
      if (kit.abilities.interrupt?.interrupts !== true) errors.add(`${kitPath}.interrupt.interrupts`, 'must be true');
      const called = [kit.abilities.signature?.extraBeasts?.kind, kit.abilities.skill3?.image?.kind, kit.passives.guardian?.kind, kit.passives.double && 'double'];
      for (const kind of called.filter(Boolean)) {
        if (!Object.hasOwn(kit.companions, kind)) errors.add(`${kitPath}.companions`, `unknown companion ${kind}`);
      }
    }
    for (const slot of NEW_SLOTS) {
      const bringing = skills.filter((skill) => newSlotOf(skill) === slot);
      if (bringing.length !== 1) errors.add(`${path}.tree`, `needs exactly one new skill for ${slot}`);
    }
    if (skills.some((skill) => newSlotOf(skill) === 'signature' && rivalsOf(hero, skill).length === 0)) {
      errors.add(`${path}.tree`, 'a skill that brings a new key 5 ability has to claim it');
    }
  }
}
