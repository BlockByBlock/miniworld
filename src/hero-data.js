// Checks the heroes in data/heroes. Every hero is resolved with every
// skill of the tree, so a typo in one fails here instead of quietly doing
// nothing in a fight.

import { COMPANION_ROLES } from './game/companions.js';
import {
  ABILITY_SLOTS, bodiesOf, needsTarget, newSlotOf, resolveKit, skillText, styleText, traitText, ultimatePicture, ultimateText,
} from './game/heroes.js';
import {
  ROW_POINTS, VERSION_LEVEL, levelsUpTo, normalizeLearned, pathTo, pointsSpent, skillAs,
} from './game/skill-tree.js';
import { MOST_STONES } from './game/style-berserker.js';
import { PROJECTILES } from './game/world-rules.js';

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
// What an ultimate takes from an ordinary enemy, a big one, and a boss.
const threeSizes = shape({ foe: isPositive, tough: isPositive, boss: isPositive });
const zonePart = (more) => blow({ seconds: isPositive, every: isPositive, ...more });
const ABILITY_FIELDS = {
  name: isText,
  short: isText,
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
  radius: isPositive,
  arcDegrees: isPositive,
  rush: isFlag,
  interrupts: isFlag,
  // How many healing drafts the hero takes from whoever it hits.
  drafts: isCount,
  breaksShields: isFlag,
  // How much of what a boss has marked on the floor gets past a parry.
  bossSpellPct: isShare,
  projectile: (value) => PROJECTILES.includes(value),
  // What it leaves on an enemy.
  freeze: statusEffect,
  stun: statusEffect,
  pin: statusEffect,
  slowSeconds: isPositive,
  // A zone that is only a ring, and holds everyone once who comes into it.
  inner: isPositive,
  snags: statusEffect,
  expose: shape({ pct: isPositive, seconds: isPositive, warden: optional(isPositive), max: optional(isPositive) }),
  burn: wound({ adds: optional(isFlag) }),
  bleed: wound({ adds: optional(isFlag) }),
  poison: wound({ adds: optional(isFlag) }),
  // Who else it hits, and where.
  flurry: shape({ count: isCount, every: isPositive, onward: optional(isFlag) }),
  again: shape({ after: isPositive, pct: isPositive }),
  // Which enemies it hits harder.
  execute: shape({ below: isShare, pct: isPositive }),
  // How much harder against someone who has nothing left, and less for whoever has some.
  woundedPct: isPositive,
  // What stays on the floor or around the hero.
  at: (value) => ['hero', 'target'].includes(value),
  follow: (value) => value === 'hero',
  seconds: isPositive,
  every: isPositive,
  length: isPositive,
  width: isPositive,
  pull: isPositive,
  push: isPositive,
  finale: (value) => (value.after ? shape({ after: isPositive, pct: isShare }) : blow({ radius: isPositive, perEnemyPct: optional(isPositive) }))(value),
  healPct: isPositive,
  scorch: zonePart({ radius: isPositive, flames: isCount, slowSeconds: optional(isPositive) }),
  quake: zonePart({ radius: isPositive, slowSeconds: isPositive }),
  // An ultimate: when its first blow falls, how many there are, and what else.
  share: threeSizes,
  first: isPositive,
  count: isCount,
  grows: isFlag,
  front: isFlag,
  // How fast it drags everyone into the middle.
  drag: isPositive,
  // Whether everyone lives to see its last blow.
  spares: isFlag,
  form: shape({ seconds: isPositive, every: isPositive, size: isPositive, healPct: optional(isPositive), longest: optional(isPositive), single: optional(isFlag) }),
  stop: shape({ seconds: isPositive, pct: optional(isPositive) }),
  // How fast fights fill its bar, next to any other ultimate.
  fillPace: isPositive,
  // What it does for the hero.
  lifestealPct: isPositive,
  attackTimeMult: isPositive,
  damageTakenMult: isPositive,
  // How much less every blow hurts for as long as it lasts.
  armorPct: isShare,
  // How much harder it hits bosses and champions.
  toughPct: isPositive,
  // How fast an animal turns that runs by itself, each second.
  turnDegrees: isPositive,
  // Breaks a shield, and whoever had it takes more of every blow for a while.
  sunder: shape({ pct: isPositive, seconds: isPositive, warden: optional(isPositive) }),
  // What key 1 becomes on top of somebody who is pinned down: how much harder and faster
  // every blow is than the last, up to so many times, how fast at most, and for how long
  // each of them holds on.
  shred: isRecord,
  most: isCount,
  fastest: isPositive,
  grip: isPositive,
  // How many times as hard the next blow with key 1 is.
  crit: isPositive,
  // What the wall does to somebody.
  wall: blow({ stun: optional(statusEffect) }),
  extraBeasts: shape({ kind: isText, count: isCount, seconds: isPositive }),
  // The moves of a style, see styles.js. A family is what other skills call them.
  family: (value) => ['cut', 'axe', 'bash', 'jump', 'shot'].includes(value),
  costPct: isShare,
  // How much of the health spent on cuts a blow gives back, and how much each kill with it.
  feastPct: isShare,
  mealPct: isShare,
  // How many of those blows it takes to go mad, and after how many cuts the hero jumps on.
  feasts: isCount,
  hops: isCount,
  lunge: isPositive,
  untouchable: isFlag,
  splits: isCount,
  splitRadius: isPositive,
  jumpsPct: isPositive,
  jumpRadius: isPositive,
  through: shape({ length: isPositive, width: isPositive }),
  times: isCount,
  home: blow({ width: isPositive }),
  tremor: isCount,
  bossTremor: isCount,
  perStep: shape({ pct: isPositive, radius: isPositive }),
  // How often the cracks of a jump go off again, and how hard next to the jump.
  aftershock: shape({ count: isCount, every: isPositive, pct: isShare }),
  follows: isFlag,
  // After how many seconds the opening leap is ready again.
  readyAgain: isPositive,
  // What a boulder does to everyone around where it breaks.
  shatter: shape({ radius: isPositive, pct: isShare }),
  speed: isPositive,
  // How much harder every blow is while it lasts, or against someone just stunned.
  harderPct: isPositive,
  // The share of its damage that comes back as light.
  mendPct: isShare,
  // What a giant of iron does when its time is up.
  crash: blow({ radius: isPositive, stun: statusEffect }),
  // What key 1 becomes meanwhile.
  slams: isRecord,
  // How much of a Paladin's light every enemy it hits gives, and the ground it leaves holy.
  feeds: isShare,
  holy: zonePart({ radius: isPositive, feeds: isShare, mends: optional(isShare) }),
  // Flames it leaves on whoever it hits, and how often.
  flames: isCount,
  flamesEvery: isCount,
  // As much cold as this many shards of ice, and how many times as hard it hits ice.
  cold: isPositive,
  vsIce: isPositive,
  // A ball of ice: how often it jumps, how much harder each time, and what it does to
  // somebody alone.
  jumps: isCount,
  alone: blow({ cold: isPositive }),
  // How many seconds more a Rewind remembers after each one in a fight, and at most.
  learns: shape({ seconds: isPositive, most: isPositive }),
  hastePct: isPositive,
  // How big a wolf grows, or all of them.
  size: isPositive,
  wholePack: isFlag,
  // How many bolts fly at once, and how far apart.
  bolts: isCount,
  spreadDegrees: isPositive,
  // How much longer the great ray stays for every Charge, and how much harder it hits.
  perCharge: isPositive,
  chargePct: isPositive,
  // The mist of a Nightshade, the blow that bursts from somebody stunned, and its bigger cloud.
  mist: zonePart({ radius: isPositive, poison: optional(wound()) }),
  burst: blow({ radius: isPositive, poison: optional(wound()) }),
  cloud: zonePart({ radius: isPositive, poison: optional(wound()) }),
  // How long somebody hangs in the air.
  lifts: statusEffect,
  // What each shadow on the counter does for the hero, and within how many seconds it heals, how
  // much harder each makes the blow that spends them, and how many of them stay.
  each: shape({ pct: isPositive, armorPct: isShare, healPct: isShare, seconds: isPositive }),
  perShadow: blow({}),
  keeps: isCount,
  // An ultimate all around one enemy, where nobody can hurt the hero, until the last blow is
  // for everybody, and one that fills the counter.
  duel: isFlag,
  fills: isFlag,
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
  lifesteal: ['seconds', 'lifestealPct'],
  frenzy: ['seconds', 'attackTimeMult'],
  pack: ['seconds'],
  zone: ['seconds', 'every', 'radius', 'at'],
  ultimate: ['id', 'share', 'first'],
  madness: ['damage', 'wardenDamage', 'family', 'count', 'every', 'radius', 'lunge'],
  throw: ['damage', 'wardenDamage', 'family'],
  recall: ['damage', 'wardenDamage', 'family', 'width'],
  rethrow: ['damage', 'wardenDamage', 'family', 'width', 'times'],
  axeStorm: ['damage', 'wardenDamage', 'family', 'seconds', 'every', 'home'],
  jump: ['damage', 'wardenDamage', 'family', 'radius', 'perStep', 'rush'],
  leap: ['damage', 'wardenDamage', 'radius', 'rush'],
  boulder: ['damage', 'wardenDamage', 'length', 'width', 'speed', 'count', 'tremor', 'bossTremor', 'shatter'],
  perfect: ['damage', 'wardenDamage'],
  moment: ['seconds'],
  parry: ['seconds', 'bossSpellPct'],
  crush: ['damage', 'wardenDamage', 'radius', 'pin', 'healPct'],
  cry: ['radius'],
  rampage: ['damage', 'wardenDamage', 'seconds', 'speed', 'turnDegrees', 'radius', 'every'],
  crack: ['damage', 'wardenDamage', 'length', 'width'],
  plates: ['seconds', 'armorPct', 'healPct'],
  impale: ['damage', 'wardenDamage', 'stun'],
  ram: ['damage', 'wardenDamage', 'length', 'wall'],
  shred: ['damage', 'wardenDamage', 'harderPct', 'hastePct', 'most', 'fastest', 'grip'],
  devour: ['wardenDamage', 'seconds'],
  slam: ['damage', 'wardenDamage', 'radius', 'stun'],
  giant: ['seconds', 'crash', 'slams'],
  pillar: ['damage', 'wardenDamage', 'radius', 'mendPct'],
  hammer: ['damage', 'wardenDamage', 'length', 'width', 'mendPct'],
  fireball: ['damage', 'wardenDamage', 'projectile', 'radius'],
  meteor: ['damage', 'wardenDamage', 'radius', 'count', 'flames'],
  breath: ['damage', 'wardenDamage', 'seconds', 'every', 'length', 'arcDegrees', 'flames', 'flamesEvery'],
  spear: ['damage', 'wardenDamage', 'projectile', 'vsIce'],
  chainFrost: ['damage', 'wardenDamage', 'projectile', 'jumps', 'jumpRadius', 'harderPct', 'every', 'cold', 'alone'],
  rewind: ['damage', 'wardenDamage', 'seconds'],
  tomorrow: ['times', 'radius'],
  howl: ['seconds'],
  stampede: ['damage', 'wardenDamage', 'count'],
  alpha: ['damage', 'wardenDamage', 'seconds', 'size', 'radius'],
  sharkBite: ['damage', 'wardenDamage', 'length', 'width'],
  stormRay: ['damage', 'wardenDamage', 'seconds', 'every', 'perCharge'],
  bigBolt: ['damage', 'wardenDamage', 'family', 'length', 'width'],
  cheapSteal: ['damage', 'wardenDamage', 'drafts', 'stun', 'interrupts'],
  nightshade: ['damage', 'wardenDamage', 'arcDegrees', 'poison', 'mist', 'burst', 'cloud'],
  risingSpin: ['damage', 'wardenDamage', 'radius', 'lifts'],
  backstab: ['damage', 'wardenDamage'],
  savage: ['damage', 'wardenDamage', 'count', 'every'],
  bladeWaltz: ['damage', 'wardenDamage', 'count', 'every', 'lunge'],
  shadowRealm: ['damage', 'wardenDamage', 'most', 'each'],
  darkEnd: ['damage', 'wardenDamage', 'perShadow', 'stun'],
  assassinate: ['damage', 'wardenDamage', 'stun'],
  bigBow: ['damage', 'toughPct', 'seconds', 'bolts', 'armorPct'],
};
// What else comes with a way to fight, besides its moves.
const isSwimmer = (value) => value === 'shark';
const isRemains = (value) => value === 'petals' || value === 'smoke';
const STYLE_FIELDS = {
  name: isText,
  text: isText,
  moves: isRecord,
  hastePct: isPositive,
  // A parry on key 2, and how often a blow is turned aside by luck alone. What a good parry
  // earns, for how long, and the two blows it can be used for.
  instead: (value) => isRecord(value) && Object.keys(value).join() === 'interrupt' && value.interrupt?.kind === 'parry',
  luck: isShare,
  // Each good parry after the first, without being hurt in between, adds to it.
  reward: shape({ seconds: isPositive, healPct: isShare, streak: shape({ pct: isShare, most: isCount }), shieldSlam: isRecord, spellBreaker: isRecord }),
  skull: shape({ chance: isShare, times: isPositive, stun: statusEffect, radius: optional(isPositive) }),
  rock: shape({ pct: isShare, thorns: optional(shape({ damage: isPositive })) }),
  start: shape({ tremor: isCount, firstTimes: optional(isPositive) }),
  keepsTremor: isCount,
  // How much less every blow hurts for a moment after a landing.
  landed: shape({ armorPct: isShare, seconds: isPositive }),
  // Stones that a jump leaves standing, and what a bash does with those within reach.
  rubble: blow({
    stones: isCount, most: (value) => isCount(value) && value <= MOST_STONES, seconds: isPositive, reach: isPositive, radius: isPositive, tremor: optional(isCount),
  }),
  // How long the Tremor stays after the last hit, and how long each step of it then takes.
  tremor: shape({ holds: isPositive, fades: isPositive }),
  wider: isPositive,
  full: shape({ times: isPositive, holds: optional(statusEffect) }),
  // The shield of a Bastion: how much of it fills in a second, and for each enemy this
  // close, up to so many. What all of it does: weaker blows, slower enemies, and an echo
  // after each bash. How much faster it fills, and how much a slam leaves in it.
  shield: shape({
    fills: isShare, crowd: isShare, most: isCount, radius: isPositive, armorPct: isShare, slowPct: isShare, echoPct: isPositive, faster: optional(isPositive), keeps: optional(isShare),
  }),
  // Of a Bastion for bashes, of a Paladin for key 1 with all of the light, and of a Duelist
  // for what a good parry earns, which with a `reach` hits everyone in front.
  heavy: shape({ pct: isPositive, reach: optional(isPositive) }),
  // The third blow of key 1 hits harder and heals, at most so much of all health.
  faith: shape({ pct: isPositive, mendPct: isShare, most: optional(isShare) }),
  // How many blows of somebody who was slammed, or met by a parry, miss.
  dazzle: shape({ chance: isShare, seconds: isPositive, radius: optional(isPositive), healPct: optional(isShare) }),
  // The first seconds of every fight.
  entrance: shape({ pct: isPositive, seconds: isPositive }),
  // How often a stab or a slash brings a perfect blow, more for each enemy this close.
  spring: shape({ chance: isShare, crowd: optional(isShare), radius: optional(isPositive), again: optional(isShare) }),
  // `counts` is how many enemies an angry one counts for.
  taunt: shape({ seconds: isPositive, warden: isPositive, weakPct: isShare, counts: isCount }),
  // `from` is how full the shield has to be to reach everyone.
  reflection: shape({ pct: isPositive, healPct: optional(isShare), radius: optional(isPositive), from: optional(isShare) }),
  willOfIron: shape({ pct: isPositive, champions: optional(isFlag) }),
  // How much harder the hero hits with next to no health, and how much of it has to be gone.
  rage: shape({ pct: isPositive, fullAt: isShare }),
  // The free cuts that follow a Bloodfeast now and then. Checked as an ability, with key 1.
  madness: isRecord,
  // What a skill of another way brings after the third press of key 1, by name. Each is checked
  // as an ability, with key 1.
  comesAlong: isRecord,
  // How much of a Paladin's light each enemy they hit gives, and a blow takes. How many
  // seconds it stays, how much harder all of it hits, and how much worse it is without any.
  light: shape({
    feeds: isShare, loses: isShare, holds: isPositive, harderPct: isPositive, exposedPct: isPositive,
    faster: optional(isPositive), crowd: optional(isShare), radius: optional(isPositive), keeps: optional(isShare),
  }),
  firstLight: shape({ start: isShare, lowTimes: optional(isPositive) }),
  // From how much of the light on enemies this close miss.
  bright: shape({ radius: isPositive, chance: isShare, from: isShare, feeds: optional(isShare) }),
  // How many marks a good parry leaves on whoever it stopped, and every blow against the hero.
  judgement: blow({
    most: isCount, parry: optional(isCount), taken: optional(isCount), splash: optional(shape({ radius: isPositive, pct: isShare })), bossPct: optional(isPositive), bossMarks: optional(isCount),
  }),
  radiance: shape({ most: isPositive, armorPct: optional(isShare) }),
  flame: blow({ seconds: isPositive, max: isCount, burn: wound(), healPct: optional(isShare) }),
  wildfire: shape({ every: isPositive, radius: isPositive, count: isCount }),
  whiteHot: shape({ at: isCount, times: isPositive, radius: isPositive, pct: isPositive, flames: optional(isCount) }),
  // How many shards fill the cold bar of an enemy, and how many more each time it was full.
  // How many seconds the cold holds, and how much of the bar melts in a second after that.
  // How much slower and weaker somebody is who is all but frozen. Then the ice, and how much
  // more everyone takes in it.
  coldBar: shape({
    needs: shape({ foe: isPositive, champion: isPositive, boss: isPositive }), more: shape({ champion: isPositive, boss: isPositive }),
    holds: isPositive, melts: isPositive, most: isShare, freeze: shape({ seconds: isPositive, warden: isPositive }), morePct: isPositive,
  }),
  // Every hit on somebody frozen can send a splinter at somebody else.
  brittle: shape({ pct: isPositive, most: isCount, splinter: optional(blow({ radius: isPositive, cold: isPositive })) }),
  cleanBreak: shape({ below: isShare, times: isPositive }),
  guarded: isFlag,
  // How often a stab of a Savage Blow is critical, and how many times as hard it is then.
  stabs: shape({ chance: isShare, times: isPositive }),
  // How many quick shots open a weak spot, and how many times as hard a big bolt into it is.
  aim: shape({ steps: isCount, times: isPositive }),
  // Who comes by itself to draw the blows, for how long, and how often, and how much less every
  // blow hurts the hero while it stands.
  twin: shape({ kind: isText, seconds: isPositive, every: isPositive, armorPct: isShare }),
  // Which animal is this much sturdier, from how far away enemies go for it, and how much less
  // every blow hurts the hero while it stands.
  companion: shape({ kind: isText, hpPct: isPositive, reach: isPositive, armorPct: isShare }),
  // Which animals have another body here, and which keys another name. They do what they
  // always did.
  becomes: (value) => isRecord(value) && Object.values(value).every(shape({ name: isText, description: isText, color: isColor, swims: isSwimmer })),
  keys: (value) => isRecord(value) && Object.keys(value).every((slot) => slot === 'signature') && Object.values(value).every(shape({ name: isText, short: isText, icon: isText, color: isColor, description: isText, sound: isText })),
};
const PASSIVE_FIELDS = {
  maxHpPct: isPositive,
  regenPct: isPositive,
  thickPlates: shape({ pct: isShare }),
  // Only from this many degrees in front of the hero.
  shieldUp: shape({ pct: isShare, degrees: isPositive }),
  // Who comes when the hero has less health than this, how many, for how long, and how often.
  reinforcement: shape({ kind: isText, below: isShare, count: isCount, seconds: isPositive, wait: isPositive }),
  parry: shape({ chance: isShare, bashChance: isShare, damage: isPositive, stun: optional(statusEffect) }),
  // How many times as hard the reward of a parry or a Shield Bash hits, and what it gives back.
  answer: shape({ times: isPositive, healPct: isShare }),
  duel: shape({ pct: isPositive, max: isCount, keeps: optional(isShare) }),
  bravo: shape({ harderPct: isPositive, healPct: optional(isShare), grows: optional(isFlag) }),
  finisher: shape({ below: isShare, times: isPositive }),
  perfectDefense: shape({ seconds: isPositive, healPct: optional(isShare) }),
  tooHot: blow({ radius: isPositive, push: isPositive, throwPct: isShare, wait: isPositive, flames: isCount, expose: optional(shape({ pct: isPositive, seconds: isPositive, warden: isPositive })) }),
  spirit: blow({ count: isCount, flames: isCount }),
  // `sooner` is how many seconds of `wait` go by with everybody who freezes.
  iceRing: blow({ reach: isPositive, radius: isPositive, wait: isPositive, cold: isPositive, sooner: isPositive }),
  iceArmor: shape({ cold: isPositive, radius: optional(isPositive), pct: optional(isShare) }),
  // How much of the cold bar stays for good, and what that costs in a second.
  frostbite: shape({ stays: isShare, bite: optional(blow({})) }),
  // The dome that closes when the hero is hit: how likely at full health and nearly dead,
  // how long it lasts, how long until the next, how much weaker every hit gets, and how much
  // of what it kept away comes back. Then below how much health that is more, and at once.
  snowQueen: shape({
    chance: isShare, most: isShare, seconds: isPositive, wait: isPositive, armorPct: isShare, healPct: isPositive,
    saves: optional(shape({ below: isShare, healPct: isShare })),
  }),
  // How much of the bar of everyone near fills when somebody freezes.
  // The chance that a shard's cold freezes somebody at once, and a champion or boss. For how
  // long, if not as long as always, and how much colder everyone around them gets.
  // A Warm Heart elsewhere: health for everybody who freezes, or whom a Rewind hits, and what
  // that does to them.
  warmIce: shape({ healPct: isShare, bossPct: isShare, damage: optional(isPositive), wardenDamage: optional(isPositive) }),
  warmRewind: shape({ healPct: isShare, damage: optional(isPositive), wardenDamage: optional(isPositive) }),
  // Undo elsewhere: a blow that takes more than `above` of all health gives `share` of it back,
  // once every `wait` seconds.
  undoBlow: shape({ above: isShare, share: isShare, wait: isPositive, healPct: optional(isShare), paybackPct: optional(isPositive) }),
  flashFreeze: shape({ chance: isShare, big: isShare, freeze: optional(statusEffect), radius: optional(isPositive), share: optional(isShare) }),
  // How much of a spell comes back, and how much of a Rewind.
  echo: shape({ every: isCount, pct: isPositive, rewindPct: isShare }),
  slowWorld: shape({ pct: isShare, radius: isPositive }),
  // What every Rewind brings besides: waits that are over sooner, and a past self that throws
  // along, so much weaker.
  borrowed: shape({ seconds: isPositive, healPct: optional(isShare) }),
  stolen: shape({ pct: isPositive, most: isCount, radius: isPositive, boss: optional(isCount), powerPct: optional(isPositive) }),
  secondSelf: shape({ kind: isText, seconds: isPositive, pct: isShare }),
  // What turning back time does besides.
  rewind: shape({
    moreSeconds: optional(isPositive), harderPct: optional(isPositive), undoPct: optional(isShare), healPct: optional(isShare),
    paybackPct: optional(isPositive), still: optional(statusEffect), expose: optional(shape({ pct: isPositive, seconds: isPositive, warden: isPositive })),
  }),
  lowHealthPowerPct: isPositive,
  // Missing this much health already gives all of that.
  lowHealthFullAt: isShare,
  scald: wound(),
  // A fire that runs through a crowd: how long until each beat, how many of them somebody
  // burns for, how far it jumps, and how hard it is at least and at most.
  wildfire: shape({ every: isPositive, beats: isCount, radius: isPositive, least: blow({}), most: blow({}) }),
  // Harder blows before the third press of key 1, or with it.
  opening: shape({ damagePct: isPositive, reach: optional(isPositive), meleeReach: optional(isPositive) }),
  finish: shape({ damagePct: isPositive, bleed: optional(wound()) }),
  // What a Berserker's skills do while another way to fight leads.
  secondSkull: shape({ every: isCount, times: isPositive, stun: statusEffect, radius: optional(isPositive) }),
  // How many times as hard as the second blow the one is that follows it by itself.
  thrice: shape({ times: isPositive, stun: optional(statusEffect) }),
  stoneSkin: shape({ armorPct: isShare, seconds: isPositive, thorns: optional(shape({ damage: isPositive })) }),
  // Checked as an ability, with key 1.
  leap: isRecord,
  hurl: blow({ axes: isCount, push: isPositive, range: isPositive }),
  catching: blow({ every: isPositive, healPct: optional(isShare) }),
  firstCut: shape({ times: isPositive, splash: optional(shape({ radius: isPositive, pct: isPositive })) }),
  faster: shape({ pct: isPositive, max: isCount, seconds: isPositive, holds: optional(isFlag) }),
  fed: shape({
    every: isCount, pct: isPositive, most: optional(isCount), size: isPositive, biggest: isPositive, hpPct: optional(isPositive),
  }),
  // With `again`, the next Bloodfeast after a kill ends in madness.
  bloodlust: shape({ cuts: isCount, healPct: isShare, hotterPct: optional(isPositive), again: optional(isFlag) }),
  axes: shape({
    splitter: optional(shape({ chance: isShare, times: isPositive, push: isPositive })),
    hands: optional(shape({ more: isCount, pct: isPositive })),
    grip: optional(shape({ pct: isPositive, max: isCount, healPct: optional(isPositive) })),
  }),
  // What a Beastmaster knows: animals, electric ones from the sea, and shots.
  upAgain: shape({ hpPct: isShare, healPct: isShare, heroPct: optional(isShare) }),
  neverEnough: shape({ seconds: isPositive, most: isCount, wildPct: isPositive, harderPct: isPositive, healPct: optional(isShare) }),
  bloodScent: shape({ below: isShare, times: isPositive }),
  wall: shape({ hpPct: isPositive, reach: isPositive, shelterPct: optional(isShare) }),
  stunRay: blow({ every: isPositive, width: isPositive, stun: statusEffect }),
  torpedo: blow({ every: isCount, length: isPositive, width: isPositive, stun: optional(statusEffect) }),
  dive: blow({
    every: isPositive, radius: isPositive, dives: optional(isCount), weakPct: optional(isShare), expose: shape({ pct: isPositive, seconds: isPositive, warden: isPositive }),
  }),
  overload: blow({ after: isCount, radius: isPositive, healPct: optional(isShare) }),
  charged: shape({ pct: isPositive, through: isShare, most: optional(isCount), healPct: optional(isShare) }),
  rayGuard: blow({ every: isPositive, radius: isPositive, count: isCount, armorPct: optional(isShare), saves: optional(isPositive) }),
  megalodon: shape({ pct: isPositive, most: isCount, swallows: optional(isShare) }),
  trident: blow({ every: isCount, radius: isPositive, stun: optional(statusEffect) }),
  // What the animals of a Druid know.
  // For each enemy in the room, up to so many.
  alphaWolf: shape({ damagePct: isPositive, armorPct: isShare, most: isCount }),
  hunger: shape({ hastePct: isPositive, most: isCount, fastest: isPositive }),
  loneTarget: shape({ damagePct: isPositive, armorPct: isShare }),
  // Whoever is this close hits more weakly.
  primalFear: shape({ pct: isShare, radius: isPositive }),
  // What every hit gives back, and how much of it in a second at most.
  feast: shape({ healPct: isShare, most: isShare }),
  // How often somebody who falls leaves a potion, and a boss with every hit, up to so many.
  rip: shape({ chance: isShare, bossChance: isShare, most: isCount }),
  // Every blow taken makes the hero hit harder, and the less health, the less each one hurts.
  seeingRed: shape({ pct: isPositive, most: isCount, seconds: isPositive }),
  stubborn: shape({ below: isShare, armorPct: isShare }),
  // The anger of the last body comes along. From in front, blows are weaker and spells
  // break, except for a boss's. And each blow in a row hurts less than the last.
  // A body that lasts longer with every blow it takes, that hurts whoever comes close to
  // land one, and that no single blow does much to.
  // Nobody who fights up close dares to come near, but for bosses.
  impressiveScale: isFlag,
  // What key 1 becomes against a boss, instead of a blow for the whole room, and how much
  // longer the hero stays in this body for every blow of a boss.
  primalChallenge: shape({ times: isPositive, stays: isPositive, name: isText, icon: isText, color: isText, sound: isText }),
  wellPlated: shape({ pct: isShare }),
  // What a hero with several bodies knows in all of them: how soon they can change again, and
  // hit harder after it, roots left behind, an animal that strikes along, toughness that is
  // left over, a tree that stands by them, and flowers where somebody fell.
  quickChange: shape({ wait: isPositive, opener: optional(shape({ pct: isPositive, seconds: isPositive })) }),
  partingRoots: shape({ radius: isPositive, wait: isPositive, pin: statusEffect, blow: optional(blow({})) }),
  // How much harder spells hit, and how hard the animal strikes along, and how far around.
  stillWild: shape({ pct: isPositive, seconds: isPositive, strike: blow({}), radius: optional(isPositive) }),
  deepReserves: shape({ armorPct: isShare, fills: isPositive, lasts: isPositive }),
  heldTight: shape({ pct: isPositive, after: optional(isPositive) }),
  // Who grows beside a hero with less health than this, for how long, how often, and how far its
  // roots reach. How soon they close again, and what it does when it comes down.
  treeHelp: shape({
    kind: isText, below: isShare, seconds: isPositive, wait: isPositive, radius: isPositive, pin: statusEffect, every: optional(isPositive), crash: optional(blow({ radius: isPositive, stun: statusEffect })),
  }),
  seedlings: shape({ healPct: isShare, seconds: isPositive, reach: optional(isPositive) }),
  // How much longer a stampede runs for everyone it meets, and for how long at most.
  momentum: shape({ seconds: isPositive, longest: isPositive }),
  crestShield: shape({ degrees: isPositive, armorPct: isShare, bossPct: isShare }),
  ancientHide: shape({ pct: isShare, most: isCount, seconds: isPositive }),
  // Nothing slows it or takes hold of it, and key 1 hits bosses this much harder.
  tooBig: isFlag,
  apexPredator: shape({ pct: isPositive }),
  // Bosses take this much longer from one attack to the next.
  staredown: shape({ pct: isShare }),
  headshot: shape({ chance: isShare, times: isPositive, stun: statusEffect }),
  // How far back, how hard the shot after it is, how many steps it opens the weak spot, and
  // for how long after it nothing hurts. `escape` is how often a blow brings it, too, and `smoke`
  // stuns everyone who stood close, and slows them for a while after that.
  hopBack: shape({ meters: isPositive, times: isPositive, steps: optional(isCount), safe: optional(isPositive), escape: optional(isPositive), smoke: optional(shape({ radius: isPositive, stun: statusEffect, slowSeconds: isPositive })) }),
  // `armorPct` is how much less every blow hurts while a weak spot is open.
  holdStill: shape({ stun: statusEffect, armorPct: isShare, breaks: optional(isFlag) }),
  trophy: shape({ pct: isPositive, below: optional(isShare), lowPct: optional(isPositive) }),
  // Quick shots also slow whoever they hit.
  farAway: shape({ pct: isPositive, at: isPositive, slowSeconds: isPositive, reach: optional(isPositive) }),
  // `push` is how far every shot shoves an enemy once the hero has stood still for `most` shots,
  // and `armorPct` how much less every blow hurts meanwhile.
  steady: shape({ pct: isPositive, most: isCount, push: isPositive, armorPct: optional(isShare) }),
  // What a Rogue knows. First what each of the bombs does that all go off together.
  bomb: blow({ name: isText, icon: isText, color: isColor, radius: isPositive }),
  throwDown: blow({ radius: isPositive, stun: optional(statusEffect) }),
  lightFeet: shape({ blows: isCount, hastePct: isPositive, stumble: optional(statusEffect) }),
  feint: shape({ every: isPositive, pct: isShare }),
  // `wait` begins when the flower is gone.
  lotus: shape({ kind: isText, seconds: isPositive, wait: isPositive, poison: wound(), petals: optional(blow({ radius: isPositive })) }),
  crescendo: blow({ chance: isShare, crowd: isShare, most: isShare, radius: isPositive, again: optional(isFlag) }),
  // `growsPct` is how much harder each spin in a row is.
  encore: shape({ chance: isShare, most: isCount, growsPct: optional(isPositive) }),
  grandFinale: shape({ pct: isPositive, armorPct: isShare, radius: isPositive }),
  troupe: shape({ kind: isText, chance: isShare, seconds: isPositive, most: isCount }),
  stolenShadow: shape({ kind: isText, chance: isShare, seconds: isPositive, most: isCount }),
  terror: shape({ seconds: isPositive, pct: isPositive, slowPct: isShare, healPct: optional(isShare), radius: optional(isPositive) }),
  grudge: blow({ radius: isPositive, killTimes: isShare, scares: optional(shape({ seconds: isPositive, pct: isPositive, slowPct: isShare })) }),
  // Who loses this much of all health within so many seconds is gone for a while.
  vanish: shape({ share: isShare, within: isPositive, seconds: isPositive, times: isPositive, wait: isPositive }),
  shadowClone: shape({ kind: isText, chance: isShare, seconds: isPositive, most: isCount }),
  tradingPlaces: shape({ costs: isCount, healPct: isShare, wait: isPositive, stun: optional(statusEffect) }),
  nightfall: shape({ from: isCount, pct: isShare, radius: isPositive }),
  daggers: shape({ start: isShare, more: isShare, times: isPositive }),
  smoke: shape({ miss: isShare, bossMiss: isShare, seconds: isPositive, radius: isPositive, critPct: optional(isShare) }),
  booster: shape({ pct: isPositive, third: optional(shape({ pct: isPositive, seconds: isPositive })) }),
  boomerang: blow({ every: isPositive, backTimes: isPositive }),
  chainReaction: shape({ pct: isPositive, most: isPositive, pile: optional(shape({ from: isCount, times: isPositive })) }),
  intoSmoke: shape({ pct: isPositive, bombs: optional(isCount), lays: optional(isFlag) }),
  shifter: shape({ chance: isShare, readies: optional(isFlag) }),
  // `spare` is how many others do not matter, and `onlyStrike` keeps it to Assassinate.
  alone: shape({ pct: isPositive, spare: optional(isCount), onlyStrike: optional(isFlag) }),
};
const COMPANION_FIELDS = {
  name: isText,
  role: (value) => COMPANION_ROLES.includes(value),
  description: isText,
  assetKey: isText,
  height: isPositive,
  color: isColor,
  // A color laid over the model's own.
  tint: isColor,
  maxHp: isPositive,
  damage: isPositive,
  wardenDamage: isPositive,
  speed: isPositive,
  attackRange: isPositive,
  attackCooldown: isPositive,
  windup: isPositive,
  healPct: isPositive,
  // Some charge, throw enemies aside, call them over from this far, cannot
  // be hurt, keep harm from whoever is near, or heal everyone at once.
  charge: shape({ length: isPositive, width: isPositive, stun: statusEffect }),
  mendsAll: isFlag,
  push: isPositive,
  taunts: isPositive,
  // Fights from the far side of an enemy, so that it turns its back on the hero.
  behind: isFlag,
  untouchable: isFlag,
  // Comes only for a while, when a skill calls it.
  visits: isFlag,
  // No enemy goes for it.
  unnoticed: isFlag,
  // Every so many blows, one hits everybody around.
  spins: blow({ every: isCount, radius: isPositive }),
  // Comes out of the floor like a plant: it has no clips, and never turns.
  grows: isFlag,
  // What is left of it when it goes, and what it comes out of.
  leaves: isRemains,
  // The weapon in its hand.
  holds: isText,
  // The sea animal that is drawn in its place, see sea-props.js.
  swims: isSwimmer,
  shelter: shape({ pct: isShare, radius: isPositive }),
  clips: shape({ idle: isText, walk: isText, run: isText, attack: isText, hit: isText, death: isText }),
};
// The body of an animal, and which of its clips goes with what the hero does.
const BODY = shape({
  name: isText,
  assetKey: isText,
  height: isPositive,
  colors: (value) => isRecord(value) && Object.values(value).every(isColor),
  clips: shape({ idle: isText, run: isText, hit: isText, attack: isText, leap: isText }),
  // How many metres its feet cover in a second of its run.
  stride: isPositive,
  // When the blow falls in its own attack, in seconds.
  contact: optional(isPositive),
});
// What the hero wears and holds once the ultimate of a branch is theirs.
const LOOK = {
  assetKey: isText, height: isPositive, weapons: isRecord,
  // What shines on the body is a halo, which goes dark while an ultimate brings its own.
  halo: optional((value) => value === true),
};
const TRAIT = shape({ name: isText, icon: isText, text: isText, passives: isRecord });
// What a path makes of the hero, from this level on, and on which key.
const FORM_FIELDS = {
  body: isText,
  key: (value) => ['5', '6', '7'].includes(value),
  cost: isCount,
  // What an egg gives with every point in it, until it hatches.
  egg: shape({ damagePct: optional(isShare), armorPct: optional(isShare) }),
  // For so many seconds of fighting. They come back while the hero is in another body, all of
  // them after `refill` seconds. Once none are left, it takes `again` seconds before the next change.
  lasts: shape({ seconds: isPositive, refill: isPositive, again: isPositive }),
  // How much faster it runs than the hero on two feet.
  speedPct: isShare,
  maxHpPct: isPositive,
  damagePct: isPositive,
  armorPct: isShare,
  abilities: isRecord,
  traits: (value) => Array.isArray(value) && value.every(TRAIT),
  style: isRecord,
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
const WALKER_NEEDS = ['speed', 'attackCooldown', 'windup'];
const FIGHTER_NEEDS = [...WALKER_NEEDS, 'damage', 'wardenDamage', 'attackRange'];
const ROLE_NEEDS = { striker: FIGHTER_NEEDS, protector: FIGHTER_NEEDS, healer: [...WALKER_NEEDS, 'healPct'], decoy: ['taunts', 'visits'] };
const OWN_NEEDS = [
  ...FIGHTER_NEEDS, 'healPct', 'tint', 'charge', 'mendsAll', 'push', 'taunts', 'behind', 'untouchable', 'visits', 'unnoticed', 'spins', 'grows', 'leaves', 'holds', 'swims', 'shelter',
];
const HERO_PARTS = ['weapons', 'companions', 'passives', 'abilities', 'style', 'animals', 'forms', 'tree'];
// How many seconds an animal rests after it has fallen, and what share of its health any of
// them gets back after each fight.
const ANIMALS = shape({ rest: isPositive, recoverPct: isShare });
const BRANCHES = 3;
const ROW_SKILLS = 3;
const VERSIONS = 2;
const NEW_SLOTS = ['skill1', 'skill2', 'skill3'];
// One more for heroes who learn more than that for a key of its own.
const MORE_SLOTS = ['skill4'];
// Whatever a skill may bring or change. The ultimates are no skills.
// What a way to fight asks of whoever plays it.
const CHALLENGES = ['easy', 'normal', 'expert'];
const SKILL_SLOTS = ABILITY_SLOTS.filter((slot) => slot !== 'ultimate');
const WEAPON = shape({
  assetKey: isText,
  stow: optional(shape({ position: isVector, rotation: isVector })),
  // A tall shield, which stays on its feet however the arm moves.
  upright: optional((value) => value === true),
  // The axes that a Berserker throws look like this one.
  flies: optional((value) => value === true),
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
  const common = Object.keys(COMPANION_FIELDS).filter((field) => !OWN_NEEDS.includes(field) && !(field === 'clips' && companion?.grows));
  checkFields(path, companion, COMPANION_FIELDS, [...common, ...ROLE_NEEDS[companion?.role] ?? []], errors);
}

// One level of a skill as a checked list of names, before it is merged into a kit.
function checkSkillLevel(path, level, companions, errors) {
  if (!isRecord(level)) {
    errors.add(path, 'expected an object');
    return;
  }
  const {
    abilities = {}, passives = {}, companionStats = {}, companions: joining = [], style = {},
  } = level;
  checkNames(path, level, ['abilities', 'passives', 'companionStats', 'companions', 'style'], 'unknown effect', errors);
  checkNames(`${path}.abilities`, abilities, SKILL_SLOTS, 'unknown ability slot', errors);
  for (const kind of [...joining, ...Object.keys(companionStats)]) {
    if (!Object.hasOwn(companions, kind)) errors.add(path, `unknown companion ${kind}`);
  }
  if ([abilities, passives, companionStats, joining, style].every((part) => Object.keys(part).length === 0)) errors.add(path, 'does nothing');
}

const hasLevels = (part, count) => Array.isArray(part?.levels) && part.levels.length === count;
const levelsOf = (skill) => [skill, ...skill.versions].flatMap(({ levels }) => levels);

// What a skill does for the other ways to fight: as many levels and versions as at home.
function checkElsewhere(path, { elsewhere = [] }, companions, errors) {
  if (!Array.isArray(elsewhere)) {
    errors.add(path, 'expected a list');
    return false;
  }
  return elsewhere.every((part, index) => {
    const where = `${path}[${index}]`;
    if (!Array.isArray(part?.paths) || !isText(part.text) || !hasLevels(part, VERSION_LEVEL - 1) || !Array.isArray(part.versions)
      || part.versions.length !== VERSIONS || !part.versions.every((version) => isText(version.text) && hasLevels(version, 1))) {
      errors.add(where, `needs paths, a text, ${VERSION_LEVEL - 1} levels, and ${VERSIONS} versions with a text and one more each`);
      return false;
    }
    checkNames(where, part, ['paths', 'text', 'levels', 'versions'], 'unknown field', errors);
    for (const version of part.versions) checkNames(`${where}.versions`, version, ['text', 'levels'], 'unknown field', errors);
    levelsOf(part).forEach((level, step) => checkSkillLevel(`${where}.levels[${step}]`, level, companions, errors));
    return true;
  });
}

function checkSkill(path, skill, index, companions, errors) {
  checkNames(path, skill, ['id', 'name', 'icon', 'row', 'improves', 'onlyWith', 'elsewhere', 'text', 'levels', 'versions'], 'unknown field', errors);
  for (const field of ['name', 'icon', 'text']) if (!isText(skill[field])) errors.add(`${path}.${field}`, 'expected a non-empty string');
  if (skill.row !== Math.floor(index / ROW_SKILLS)) errors.add(`${path}.row`, `expected ${ROW_SKILLS} skills in each row, from the first one down`);
  if (!hasLevels(skill, VERSION_LEVEL - 1) || !Array.isArray(skill.versions) || skill.versions.length !== VERSIONS
    || !skill.versions.every((version) => hasLevels(version, 1))) {
    errors.add(path, `needs ${VERSION_LEVEL - 1} levels, and ${VERSIONS} versions with one more each`);
    return false;
  }
  // A key of its own is worth a few points first.
  if (skill.row === 0 && levelsOf(skill).some((level) => level?.abilities)) errors.add(`${path}.row`, 'a skill on a key cannot be in the first row');
  // One that changes a style is of no use without it, and has to say so.
  if (levelsOf(skill).some(({ style }) => style) && !Array.isArray(skill.onlyWith)) {
    errors.add(`${path}.onlyWith`, 'has to say what it works with besides its own style');
  }
  skill.levels.forEach((level, step) => checkSkillLevel(`${path}.levels[${step}]`, level, companions, errors));
  for (const [step, version] of skill.versions.entries()) {
    const where = `${path}.versions[${step}]`;
    checkNames(where, version, ['id', 'name', 'text', 'levels'], 'unknown field', errors);
    for (const field of ['id', 'name', 'text']) if (!isText(version[field])) errors.add(`${where}.${field}`, 'expected a non-empty string');
    version.levels.forEach((level, at) => checkSkillLevel(`${where}.levels[${at}]`, level, companions, errors));
  }
  if (skill.versions[0].id === skill.versions[1].id) errors.add(`${path}.versions`, 'need different ids');
  return checkElsewhere(`${path}.elsewhere`, skill, companions, errors);
}

// What a skill says at each level: every blank filled in, and never the same twice.
function checkWords(path, heroes, hero, skill, errors) {
  for (const version of skill.versions) {
    let before = null;
    for (let level = 1; level <= VERSION_LEVEL; level += 1) {
      const words = skillText(heroes, hero, skill, { level, version });
      const where = `${path}.${level < VERSION_LEVEL ? 'text' : version.id}`;
      if (/[{}]/.test(words)) errors.add(where, `has a number it cannot find at level ${level}: ${words}`);
      if (words === before) errors.add(where, `says the same at level ${level} as before`);
      before = words;
    }
  }
}

// `champions` is how many of them a run has, along with whoever else is worth a point.
// Whoever checks much the same data again and again can keep a Set as `passed`: a hero who
// was fine before is not checked again until something about them, or around them, is
// different.
export function validateHeroes(heroes, assets, errors, { assetPaths, champions = 0, passed } = {}) {
  if (!isRecord(heroes)) return;
  checkNames('heroes', heroes, ['default', 'firstPath', 'levels', 'growth', 'charge', 'pointsPerLevel', 'roster', 'companions'], 'unknown field', errors);
  if (!isCount(heroes.pointsPerLevel)) errors.add('heroes.pointsPerLevel', 'expected a whole number of points');
  if (!Array.isArray(heroes.levels) || heroes.levels.length === 0
    || heroes.levels.some((needed, index) => !(needed > (heroes.levels[index - 1] ?? 0)))) {
    errors.add('heroes.levels', 'expected rising positive numbers');
  }
  if (!shape({ vitality: isPositive, damage: isPositive })(heroes.growth)) errors.add('heroes.growth', 'expected what each level adds to vitality and damage');
  if (!shape({ foe: isPositive, tough: isPositive, boss: isPositive, hurt: isPositive })(heroes.charge)) errors.add('heroes.charge', 'expected what fills the bar for the ultimate');
  const { roster, companions } = heroes;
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
    if (companion?.holds) checkAsset(`${path}.holds`, companion.holds);
  }

  const around = passed && JSON.stringify([{ ...heroes, roster: null }, Object.keys(assets), assetPaths && [...assetPaths], champions]);
  const keyOf = (heroId) => `${heroId} ${JSON.stringify(roster[heroId])} ${around}`;
  for (const [heroId, hero] of Object.entries(roster)) {
    if (passed?.has(keyOf(heroId))) continue;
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
    const checkWeapons = (where, weapons) => {
      for (const [slot, weapon] of Object.entries(weapons ?? {})) {
        if (!['main', 'off'].includes(slot) || !WEAPON(weapon)) errors.add(`${where}.${slot}`, 'has an invalid value');
        else checkAsset(`${where}.${slot}.assetKey`, weapon.assetKey);
      }
    };
    checkWeapons(`${path}.weapons`, hero.weapons);
    for (const kind of hero.companions ?? []) {
      if (!Object.hasOwn(companions, kind)) errors.add(`${path}.companions`, `unknown companion ${kind}`);
    }
    // Whose skills are still being chosen, and says so.
    // Whoever turns into animals has their keys, and so fewer skills of their own.
    const hasBodies = isRecord(hero.forms);
    const mostSkills = ROW_SKILLS * ROW_POINTS.length;
    const leastSkills = hasBodies ? ROW_SKILLS * (ROW_POINTS.length - 1) + 1 : mostSkills;
    if (!isRecord(hero.abilities) || !isRecord(hero.style) || !Array.isArray(hero.tree) || hero.tree.length !== BRANCHES
      || hero.tree.some((branch) => !isText(branch?.name) || !isRecord(branch.style) || !isText(branch.ultimate?.id)
        || !Array.isArray(branch.skills) || (branch.forms ? branch.skills.length > 0 : branch.skills.length < leastSkills || branch.skills.length > mostSkills))) {
      errors.add(path, `needs abilities, a style, and a tree of ${BRANCHES} named branches with a style, ${ROW_SKILLS * ROW_POINTS.length} skills, and an ultimate each`);
      continue;
    }
    const skills = hero.tree.flatMap((branch) => branch.skills);
    const ids = skills.map((entry) => entry?.id);
    if (ids.some((id) => !isText(id) || id.includes('.')) || new Set(ids).size !== ids.length) {
      errors.add(path, 'skill ids must be unique non-empty strings without a dot');
      continue;
    }
    if (hasBodies ? !ANIMALS(hero.animals) : hero.animals !== undefined) errors.add(`${path}.animals`, 'has an invalid value');
    const { forms: bodies = {} } = hero;
    for (const [name, body] of Object.entries(bodies)) {
      if (!BODY(body)) errors.add(`${path}.forms.${name}`, 'has an invalid value');
      else checkAsset(`${path}.forms.${name}.assetKey`, body.assetKey);
    }
    // The other numbered slots come from the tree.
    checkNames(`${path}.abilities`, hero.abilities, ['attack', 'interrupt', 'signature', 'extra'], 'unknown ability slot', errors);
    if (heroId === heroes.default && hero.tree.find(({ name }) => name === heroes.firstPath)?.challenge !== 'easy') errors.add('heroes.firstPath', 'has to be an easy way to fight of the first hero, because beginners are sent to it');
    let complete = true;
    for (const branch of hero.tree) {
      checkNames(`${path}.tree.${branch.name}`, branch, ['name', 'challenge', 'style', 'look', 'forms', 'great', 'ultimate', 'skills'], 'unknown field', errors);
      if (branch.look !== undefined) {
        const where = `${path}.tree.${branch.name}.look`;
        checkFields(where, branch.look, LOOK, ['assetKey', 'height', 'weapons'], errors);
        checkAsset(`${where}.assetKey`, branch.look?.assetKey);
        checkWeapons(`${where}.weapons`, branch.look?.weapons);
      }
      // What a good parry earns takes the place of what was on key 2.
      const { instead, reward } = branch.style;
      if (Boolean(instead) !== Boolean(reward)) {
        errors.add(`${path}.tree.${branch.name}.style`, 'needs both a reward and something instead of key 2, or neither');
        complete = false;
      }
      if (!CHALLENGES.includes(branch.challenge)) errors.add(`${path}.tree.${branch.name}.challenge`, `expected ${CHALLENGES.join(', ')}`);
      if ((branch.forms || branch.great) && !(branch.forms?.length > 0 && branch.great)) {
        errors.add(`${path}.tree.${branch.name}.forms`, 'needs at least one form, and a great one');
        complete = false;
        continue;
      }
      bodiesOf(branch).forEach((form, index) => {
        const isGreat = form === branch.great;
        const where = `${path}.tree.${branch.name}.${isGreat ? 'great' : `forms[${index}]`}`;
        checkFields(where, form, FORM_FIELDS, isGreat ? ['body', 'speedPct'] : ['body', 'key', 'cost', 'speedPct'], errors);
        if (form.egg && index === 0) errors.add(`${where}.egg`, 'needs an animal before it');
        if (!Object.hasOwn(bodies, form.body)) errors.add(`${where}.body`, `unknown form ${form.body}`);
        if (ids.includes(form.body)) errors.add(`${where}.body`, 'has the name of a skill');
        checkNames(`${where}.abilities`, form.abilities ?? {}, SKILL_SLOTS.filter((slot) => !['attack', 'extra'].includes(slot)), 'unknown ability slot', errors);
      });
      branch.skills.forEach((skill, index) => {
        const earlier = branch.skills.slice(0, index).map(({ id }) => id);
        if (skill.improves !== undefined && ![skill.improves].flat().every((id) => earlier.includes(id))) {
          errors.add(`${path}.tree.${skill.id}.improves`, 'expected an earlier skill of the same branch');
        }
        const others = hero.tree.filter((other) => other !== branch).map(({ name }) => name);
        const paths = Array.isArray(skill.elsewhere) ? skill.elsewhere.flatMap((part) => part?.paths ?? []) : [];
        if (new Set(paths).size !== paths.length || !paths.every((name) => others.includes(name))) errors.add(`${path}.tree.${skill.id}.elsewhere`, 'expected each of the other branches once at most');
        if (skill.onlyWith?.some((id) => !ids.includes(id))) errors.add(`${path}.tree.${skill.id}.onlyWith`, 'unknown skill');
        complete = checkSkill(`${path}.tree.${skill.id}`, skill, index, companions, errors) && complete;
      });
    }
    const ultimates = hero.tree.map(({ ultimate }) => ultimate);
    if (new Set(ultimates.map(({ id }) => id)).size !== BRANCHES) errors.add(`${path}.tree`, 'needs a different ultimate in each branch');
    for (const ultimate of ultimates) {
      const where = `${path}.tree.${ultimate.id}`;
      if (ultimate.kind !== 'ultimate') errors.add(`${where}.kind`, 'expected an ultimate');
      if (assetPaths && !assetPaths.has(ultimatePicture(ultimate))) errors.add(`${where}.id`, `path does not exist: ${ultimatePicture(ultimate)}`);
      checkAbility(where, ultimate, errors);
      if (/[{}]/.test(ultimateText(heroes, ultimate, 1))) errors.add(where, `has a number it cannot find: ${ultimate.description}`);
    }
    if (!complete) continue;
    for (const owner of [hero, ...hero.tree]) {
      if (/[{}]/.test(styleText(heroes, owner, 1))) errors.add(`${path}.style`, `has a number it cannot find: ${owner.style.text}`);
    }
    const joining = skills.flatMap(levelsOf).flatMap((level) => level.companions ?? []);
    if (skills.flatMap(levelsOf).some(({ companionStats = {} }) => (
      Object.keys(companionStats).some((kind) => !hero.companions?.includes(kind) && !joining.includes(kind))))) {
      errors.add(`${path}.tree`, 'changes a companion this hero does not have');
      continue;
    }
    const abroad = skills.flatMap((skill) => hero.tree.map((leading) => skillAs(skill, leading)).filter(({ leads }) => leads));
    for (const skill of [...skills, ...abroad]) checkWords(`${path}.tree.${skill.id}${skill.leads ? `.${skill.leads.name}` : ''}`, heroes, hero, skill, errors);
    // Each skill at each of its levels in both versions, and then as much as fits
    // together, with every branch having the last word once.
    const everything = [0, 1, 2].flatMap((first) => [0, 1].map((step) => normalizeLearned(hero, [
      ...hero.tree.slice(first), ...hero.tree.slice(0, first),
    ].flatMap((branch) => branch.skills.flatMap((skill) => levelsUpTo(skill, VERSION_LEVEL, skill.versions[step]))))));
    const builds = [
      [],
      ...skills.flatMap((skill) => skill.versions.flatMap((version) => (
        Array.from({ length: VERSION_LEVEL }, (_, index) => pathTo(hero, skill.id, index + 1, version))))),
      // And with another branch that leads, because more points are in its first row.
      ...abroad.flatMap((skill) => skill.versions.flatMap((version) => Array.from({ length: VERSION_LEVEL }, (_, index) => [
        ...skill.leads.skills.filter(({ row }) => row === 0).flatMap((own) => levelsUpTo(own, VERSION_LEVEL)), ...pathTo(hero, skill.id, index + 1, version),
      ]))),
      ...everything,
    ];
    // Animals cost points, too, but only one egg hatches in a run.
    if (!hasBodies && everything.some((learned) => pointsSpent(hero, learned) <= heroes.levels.length * heroes.pointsPerLevel + champions)) {
      errors.add(`${path}.tree`, 'someone at the highest level could learn everything');
    }
    // Every animal, too.
    const animals = hero.tree.flatMap((branch) => bodiesOf(branch).map(({ body }) => ({ learned: [], animal: body })));
    for (const { learned, animal } of [...builds.map((entries) => ({ learned: entries })), ...animals]) {
      const kit = resolveKit(heroes, { heroId, learned, animal, level: heroes.levels.length + 1 });
      const kitPath = `${path}${animal ? `.forms.${animal}` : learned.length > 0 ? `.tree.${learned.at(-1)}` : ''}`;
      if (kit.learned.length !== learned.length) errors.add(kitPath, 'cannot be reached');
      for (const slot of ABILITY_SLOTS) {
        const open = (kit.form || !Object.hasOwn(hero.abilities, slot)) && kit.abilities[slot] === undefined;
        if (!open) checkAbility(`${kitPath}.${slot}`, kit.abilities[slot], errors);
        if (/[{}]/.test(kit.abilities[slot]?.description ?? '')) errors.add(`${kitPath}.${slot}.description`, `has a number it cannot find: ${kit.abilities[slot].description}`);
      }
      for (const trait of kit.form?.traits ?? []) if (/[{}]/.test(traitText(trait))) errors.add(kitPath, `has a number it cannot find: ${trait.text}`);
      checkFields(`${kitPath}.passives`, kit.passives, PASSIVE_FIELDS, [], errors);
      checkFields(`${kitPath}.style`, kit.style, STYLE_FIELDS, ['name', 'text', 'moves'], errors);
      for (const move of kit.chain) checkAbility(`${kitPath}.style.moves.${move.id}`, move, errors);
      if (kit.loaned.shred) checkAbility(`${kitPath}.shred`, kit.loaned.shred, errors);
      if (kit.loaned.madness) checkAbility(`${kitPath}.style.madness`, kit.loaned.madness, errors);
      if (kit.style.madness && !isCount(kit.style.madness.feasts)) errors.add(`${kitPath}.style.madness.feasts`, 'expected a whole number of Bloodfeasts');
      for (const id of Object.keys(kit.style.comesAlong ?? {})) checkAbility(`${kitPath}.style.comesAlong.${id}`, kit.loaned[id], errors);
      if (kit.loaned.leap) checkAbility(`${kitPath}.leap`, kit.loaned.leap, errors);
      if (kit.loaned.giantSlam) checkAbility(`${kitPath}.giantSlam`, kit.loaned.giantSlam, errors);
      if (kit.loaned.challenge) checkAbility(`${kitPath}.primalChallenge`, kit.loaned.challenge, errors);
      for (const [kind, companion] of Object.entries(kit.companions)) checkCompanion(`${kitPath}.companions.${kind}`, companion, errors);
      // An animal may do it with key 1, and so may whoever has to earn it.
      for (const id of ['shieldSlam', 'spellBreaker']) if (kit.loaned[id]) checkAbility(`${kitPath}.${id}`, kit.loaned[id], errors);
      if (![...kit.form ? kit.chain : [], kit.loaned.spellBreaker ?? kit.abilities.interrupt].some((ability) => ability?.interrupts === true)) errors.add(`${kitPath}.interrupt.interrupts`, 'must be true');
      for (const called of Object.values(kit.abilities).map((ability) => ability?.extraBeasts?.kind)) if (called && !Object.hasOwn(kit.companions, called)) errors.add(`${kitPath}.companions`, `unknown companion ${called}`);
      const { reinforcement, secondSelf, snowQueen, treeHelp } = kit.passives;
      if (snowQueen && snowQueen.chance > snowQueen.most) errors.add(`${kitPath}.passives.snowQueen`, 'has to be likeliest when nearly dead');
      for (const [name, visit] of Object.entries({ reinforcement, snowQueen })) if (visit && visit.seconds >= visit.wait) errors.add(`${kitPath}.passives.${name}`, 'has to go before the next one comes');
      if (reinforcement && !kit.companions[reinforcement.kind]?.visits) errors.add(`${kitPath}.passives.reinforcement`, 'has to call somebody who only visits');
      if (secondSelf && kit.companions[secondSelf.kind]?.role !== 'decoy') errors.add(`${kitPath}.passives.secondSelf`, 'has to call a decoy');
      if (treeHelp && kit.companions[treeHelp.kind]?.role !== 'decoy') errors.add(`${kitPath}.passives.treeHelp`, 'has to call a decoy');
      if (treeHelp && treeHelp.seconds >= treeHelp.wait) errors.add(`${kitPath}.passives.treeHelp`, 'has to go before the next one comes');
      // Whoever a skill calls has to be there to come, and only for a while.
      for (const name of ['lotus', 'troupe', 'stolenShadow', 'shadowClone']) {
        const called = kit.passives[name];
        if (called && !kit.companions[called.kind]?.visits) errors.add(`${kitPath}.passives.${name}`, 'has to call somebody who only visits');
      }
      const { twin, companion } = kit.style;
      if (twin && kit.companions[twin.kind]?.role !== 'decoy') errors.add(`${kitPath}.style.twin`, 'has to call a decoy');
      if (twin && twin.seconds >= twin.every) errors.add(`${kitPath}.style.twin`, 'has to go before the next one comes');
      for (const kind of Object.keys(kit.style.becomes ?? {})) if (!Object.hasOwn(kit.companions, kind)) errors.add(`${kitPath}.style.becomes`, `unknown companion ${kind}`);
      if (companion && !Object.hasOwn(kit.companions, companion.kind)) errors.add(`${kitPath}.style.companion`, `unknown companion ${companion.kind}`);
    }
    for (const slot of NEW_SLOTS) {
      const bringing = skills.filter((skill) => newSlotOf(skill) === slot);
      if (bringing.length !== (hasBodies ? 0 : 1)) errors.add(`${path}.tree`, hasBodies ? `needs ${slot} for an animal` : `needs exactly one new skill for ${slot}`);
    }
    for (const slot of MORE_SLOTS) if (skills.filter((skill) => newSlotOf(skill) === slot).length > 1) errors.add(`${path}.tree`, `needs no more than one new skill for ${slot}`);
  }
  if (passed && errors.isEmpty()) for (const heroId of Object.keys(roster)) passed.add(keyOf(heroId));
}
