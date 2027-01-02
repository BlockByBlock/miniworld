// How a hero fights with key 1 once a branch has given them a style: a chain of
// different moves, one after the other. What each hero's moves do, and what they leave
// behind, is in a file for each hero, such as style-mage.js. Some have more than
// one. combat.js owns the rules
// of a single blow. No THREE, no DOM.
//
// All of it lives in state.combat as plain data, so a run can be saved in the middle.

import { createAlongStyles } from './style-along.js';
import { createAquaState, createAquaStyles } from './style-aqua.js';
import { createAssassinState, createAssassinStyles } from './style-assassin.js';
import { createBastionState, createBastionStyles } from './style-bastion.js';
import { createBeastmasterState, createBeastmasterStyles } from './style-beastmaster.js';
import { createBerserkerState, createBerserkerStyles } from './style-berserker.js';
import { createDancerState, createDancerStyles } from './style-dancer.js';
import { createDruidState, createDruidStyles } from './style-druid.js';
import { createFrostState, createFrostStyles } from './style-frost.js';
import { createKnightState, createKnightStyles } from './style-knight.js';
import { createMageState, createMageStyles } from './style-mage.js';
import { createPaladinState, createPaladinStyles } from './style-paladin.js';
import { createRogueState, createRogueStyles } from './style-rogue.js';
import { createShadowState, createShadowStyles } from './style-shadow.js';
import { createSniperState, createSniperStyles } from './style-sniper.js';
import { createTimeState, createTimeStyles } from './style-time.js';
import { createWildfireState, createWildfireStyles } from './style-wildfire.js';

// The chain starts over when the hero does nothing for this long.
export const CHAIN_SECONDS = 5;
// "A share of the time" without rolling dice: an even spread that never repeats.
const spread = (count) => (count * 0.6180339887) % 1;
export const comesUp = (count, chance) => spread(count) < chance;

export function createStyleState() {
  return {
    // Which move of the chain comes next, and how long it waits for it.
    step: 0,
    chainTimer: 0,
    // The move the hero has set out on: { move, isExtra, isReward, harderPct }.
    taken: null,
    // Every hit in a row makes the next one quicker.
    tempo: 0,
    tempoTimer: 0,
    ...createBerserkerState(),
    ...createKnightState(),
    ...createBastionState(),
    ...createPaladinState(),
    ...createMageState(),
    ...createFrostState(),
    ...createTimeState(),
    ...createWildfireState(),
    ...createBeastmasterState(),
    ...createSniperState(),
    ...createAquaState(),
    ...createDruidState(),
    ...createRogueState(),
    ...createDancerState(),
    ...createShadowState(),
    ...createAssassinState(),
  };
}

// fight  what combat.js offers: { living, enemiesNear, enemiesAlong, abilityFor, hit, strikeAt,
//        damageEnemy, wound, freeze, stun, root, expose, healHero, pushAway, fly, later,
//        placeZone, killCount, callBeast, anger, raiseBeasts, healBeasts, trickle, breakAttack,
//        makeReady, sooner, cooldownFor, standUp, strikeAgain }
export function createStyles(host) {
  const { getState, getKit, positionOf, fight } = host;
  const now = () => getState().combat;
  const core = {
    ...host,
    now,
    comesUp,
    spread,
    heroSpot() {
      const { x, z } = positionOf('hero');
      return { x, z };
    },
    byId: (id) => fight.living().find((enemy) => enemy.id === id) ?? null,
    castOf: ({ slot, move = null, power = 1 }) => ({
      slot, move, power, echo: false, ability: fight.abilityFor(slot, move),
    }),
    // Makes a move the next one, if it is one of the chain.
    prime(move) {
      const step = getKit().chain.findIndex(({ id }) => id === move);
      if (step >= 0) Object.assign(now(), { step, chainTimer: CHAIN_SECONDS });
    },
  };
  const berserker = createBerserkerStyles(core);
  const paladin = createPaladinStyles(core);
  const { mark, judgeAll } = paladin;
  const knight = createKnightStyles({ ...core, mark, judgeAll });
  const bastion = createBastionStyles({ ...core, dazzle: knight.dazzle, judgeAll });
  const wildfire = createWildfireStyles(core);
  const time = createTimeStyles({ ...core, land: landAtOnce, ignite: wildfire.ignite });
  const thirdPress = { borrowTime: () => time.borrowTime(), ignite: wildfire.ignite };
  const mage = createMageStyles({ ...core, ...thirdPress });
  const frost = createFrostStyles({ ...core, ...thirdPress });
  const beastmaster = createBeastmasterStyles(core);
  const sniper = createSniperStyles(core);
  const aqua = createAquaStyles(core);
  const druid = createDruidStyles(core);
  const rogue = createRogueStyles(core);
  // What a Rogue knows comes with the third hit, whichever way it is theirs.
  function afterThird(cast, target) {
    for (const way of [dancer, shadow, assassin]) way.follow(cast, target);
  }
  const ofRogue = { ...core, ...rogue, afterThird };
  const dancer = createDancerStyles(ofRogue);
  const shadow = createShadowStyles(ofRogue);
  const assassin = createAssassinStyles(ofRogue);
  const along = createAlongStyles({ ...core, use: (cast, target) => use(cast, target) });
  const all = [berserker, knight, bastion, paladin, mage, frost, time, wildfire, beastmaster, sniper, aqua, druid, rogue, dancer, shadow, assassin, along];

  // A move of key 1 that lands on all of them in the same moment, see jumpAhead() in
  // style-time.js. A Rewind and a Meteor reach who they always do.
  function landAtOnce(cast, target, enemies) {
    const { kind, splits = 1 } = cast.ability;
    if (kind === 'bolt') for (const enemy of enemies) fight.hit(cast, enemy, { scale: splits, tick: enemy !== target });
    else if (kind !== 'fireball' && kind !== 'spear') use(cast, target);
    else {
      if (kind === 'fireball') mage.explode(cast, positionOf(target), enemies, time.isRepeat());
      else for (const enemy of enemies) frost.pierce(cast, enemy);
      time.borrowTime();
      wildfire.ignite(target);
    }
  }

  // --- the chain -------------------------------------------------------------------

  // The move that comes next, unless what a parry has earned, a perfect blow, or the great
  // crossbow takes its place, or somebody lies under the hero.
  function comingMove() {
    const { chain } = getKit();
    if (berserker.isLeapReady()) return 'leap';
    if (knight.rewardMove()) return knight.rewardMove();
    if (knight.isExtra()) return 'perfect';
    if (sniper.isBowUp()) return 'pierce';
    if (druid.prey()) return 'shred';
    const move = bastion.comingMove(now().step) ?? sniper.comingMove();
    if (move) return move;
    const { id } = chain[now().step % chain.length];
    return druid.isPutOff(chain[now().step % chain.length]) ? chain[0].id : id;
  }

  // The hero sets out on a move, and may take their time for it. Whatever happens on
  // the way, it stays that one.
  function setOut() {
    const combat = now();
    if (combat.taken) return;
    combat.chainTimer = CHAIN_SECONDS;
    knight.lowerSword();
    const isReward = knight.rewardMove() !== null;
    combat.taken = { move: comingMove(), isReward, isExtra: isReward || berserker.isLeapReady() || knight.isExtra() || bastion.isSafe() || sniper.isBowUp() || druid.prey() !== null || druid.isPutOff(getKit().chain[combat.step % getKit().chain.length]), harderPct: knight.harderPct() };
    dancer.setOut(getKit().chain.find(({ id }) => id === combat.taken.move));
  }
  const moveTaken = () => now().taken?.move ?? null;
  const giveUp = () => { now().taken = null; };

  // A blow that comes on top does not use up a move.
  function nextMove() {
    const { chain } = getKit();
    const combat = now();
    // A Bastion skips the slam until the shield is full, so its next step follows from the move.
    const at = getKit().style.shield ? chain.findIndex(({ id }) => id === combat.taken?.move) : combat.step;
    const isAgain = dancer.takeAgain();
    if (!combat.taken?.isExtra && !isAgain) combat.step = (at + 1) % chain.length;
    combat.taken = null;
    combat.chainTimer = CHAIN_SECONDS;
  }

  // Each swing in a row is quicker than the last.
  function quicken() {
    const { faster } = getKit().passives;
    if (!faster) return;
    const combat = now();
    combat.tempo = Math.min(faster.max, combat.tempo + 1);
    combat.tempoTimer = faster.seconds;
  }
  const hastePct = () => now().tempo * (getKit().passives.faster?.pct ?? 0) + (getKit().style.hastePct ?? 0)
    + time.hastePct() + sniper.hastePct() + druid.hastePct() + dancer.hastePct() + assassin.hastePct();

  // --- together ----------------------------------------------------------------------

  const MOVES = { ...berserker.MOVES, ...knight.MOVES, ...bastion.MOVES, ...paladin.MOVES, ...mage.MOVES, ...frost.MOVES, ...time.MOVES, ...beastmaster.MOVES, ...sniper.MOVES, ...aqua.MOVES, ...druid.MOVES, ...rogue.MOVES, ...dancer.MOVES, ...shadow.MOVES, ...assassin.MOVES };
  const isMove = ({ kind }) => Object.hasOwn(MOVES, kind);
  const use = (cast, target) => MOVES[cast.ability.kind](cast, target);
  const EVENTS = { ...berserker.EVENTS, ...bastion.EVENTS, ...paladin.EVENTS, ...mage.EVENTS, ...frost.EVENTS, ...time.EVENTS, ...beastmaster.EVENTS, ...sniper.EVENTS, ...aqua.EVENTS, ...dancer.EVENTS, ...assassin.EVENTS, ...along.EVENTS };
  const handles = (type) => Object.hasOwn(EVENTS, type);
  const happen = (cast, event) => EVENTS[event.type](cast, event);

  function tick(delta) {
    const combat = now();
    if (combat.chainTimer === 0) combat.step = berserker.openingStep();
    if (combat.tempoTimer === 0 && !(getKit().passives.faster?.holds && fight.living().some(({ awake }) => awake))) combat.tempo = 0;
    for (const styles of all) styles.tick?.(delta);
  }

  // Whatever the hero no longer knows goes, and another way to fight starts afresh.
  function forget() {
    const combat = now();
    const { chain } = getKit();
    // A level gained by a blow comes in the middle of it.
    if (combat.taken && !fight.abilityFor('attack', combat.taken.move)) combat.taken = null;
    if (combat.step >= chain.length) combat.step = 0;
    if (!getKit().passives.faster) combat.tempo = 0;
    for (const styles of all) styles.forget();
  }

  return {
    ...berserker,
    ...mage,
    ...frost,
    ...beastmaster,
    ...sniper,
    ...aqua,
    bit: druid.bit,
    bonusAgainst: (enemy, slot) => druid.bonusAgainst(enemy, slot) + assassin.bonusAgainst(enemy, slot),
    // Who a Rogue goes for.
    choose: rogue.choose,
    blinkTo: rogue.blinkTo,
    circle: rogue.circle,
    spotBeside: rogue.spotBeside,
    companionFell: shadow.companionFell,
    companionGone: dancer.companionGone,
    companionStruck: dancer.companionStruck,
    fillShadows: shadow.fillShadows,
    isGone: shadow.isGone,
    moreOn: (enemy) => frost.moreOn(enemy) + shadow.moreOn(enemy),
    setOffBombs: assassin.setOffBombs,
    // Whoever is hit pays for it.
    answer(attacker, info) {
      frost.answer(attacker);
      paladin.answer(attacker);
      bastion.answer(attacker, info);
    },
    armorPct: () => 1 - all.reduce((left, styles) => left * (1 - (styles.armorPct?.() ?? 0)), 1),
    comingMove,
    exposedPct: paladin.exposedPct,
    feedLight: paladin.feed,
    filledShield: bastion.filled,
    followUp(cast, target) {
      knight.followUp(cast, target);
      berserker.followUp(cast, target);
      mage.followUp(cast, target);
      time.followUp(cast, target);
      sniper.followUp(cast, target);
      aqua.followUp(cast, target);
      druid.followUp(cast, target);
      dancer.followUp(cast);
      along.followUp(cast, target);
    },
    forget,
    giveUp,
    handles,
    happen,
    hastePct,
    isBusy: () => berserker.isBusy() || mage.isBusy() || time.isAhead() || druid.isBusy() || dancer.isBusy(),
    hurtBy(amount, info) {
      frost.hurtBy(amount);
      time.hurtBy(amount, info);
      bastion.hurtBy();
      knight.hurtBy();
      paladin.hurtBy();
      druid.hurtBy(info);
      sniper.hurtBy(info);
      shadow.hurtBy(amount, info);
    },
    isAhead: time.isAhead,
    isMove,
    cling: druid.cling,
    letGo: druid.letGo,
    isUnseen: druid.isUnseen,
    isCowed: druid.isCowed,
    meantFor: druid.meantFor,
    stopRunning: druid.stopRunning,
    promiseCrit: druid.promiseCrit,
    // How many times as hard the next hit with key 1 is.
    takeCrit: (target, ability) => druid.takeCrit(target) * shadow.takeAmbush(ability),
    bonusFor: (ability) => berserker.bonusFor(ability) + bastion.bonusFor(ability) + paladin.bonusFor(ability),
    // How fast time passes for an enemy.
    paceOf: (enemy) => time.paceOf(enemy) * frost.paceOf(enemy) * bastion.paceOf(enemy),
    prey: druid.prey,
    isInFront: druid.isInFront,
    isPlanted: () => druid.isPlanted() || time.isAhead(),
    changedInto: druid.changedInto,
    mostFromOneBlow: druid.mostFromOneBlow,
    isParrying: knight.isParrying,
    isSwordUp: knight.isSwordUp,
    pickUse: knight.pickUse,
    streakTimes: knight.streakTimes,
    canBreak: knight.canBreak,
    released(cast) {
      knight.released(cast);
      berserker.released(cast);
    },
    // Too bright to aim, or turned aside.
    meetBlow(info) {
      now().blows += 1;
      // What meets a raised sword is parried, and never simply misses.
      if (knight.isSwordUp()) return knight.meetBlow(info) || aqua.meetBlow(info);
      return paladin.meetBlow(info) || knight.missesDazzled(info) || knight.meetBlow(info) || aqua.meetBlow(info) || berserker.meetBlow(info)
        || shadow.meetBlow(info) || rogue.meetBlow(info) || assassin.meetBlow(info) || dancer.meetBlow(info);
    },
    // How much of a blow gets past what the hero holds in front of them.
    pastCrest: (info) => druid.pastCrest(info) * bastion.behindShield(info) * knight.pastSword() * dancer.pastFeint(info),
    isSafe: () => berserker.isSafe() || knight.isSafe() || bastion.isSafe() || time.isAhead() || dancer.isSafe() || assassin.isSafe(),
    // Only what the hero struck down feeds them, and any kill keeps the animals wild.
    killed({ source, ability }, victim) {
      if (source !== 'companion') berserker.killed(victim, { ability });
      beastmaster.killed();
      sniper.killed(victim);
      druid.killed(victim);
      shadow.killed(victim);
    },
    landed: sniper.landed,
    moveTaken,
    nextMove,
    power: () => berserker.power() + knight.power() + paladin.power() + time.power() + aqua.power() + druid.power() + dancer.power() + shadow.power(),
    quicken,
    reachOf: (ability) => berserker.reachOf(ability) + sniper.reachOf(ability),
    restPaceOf: (enemy) => druid.restPaceOf(enemy) * shadow.restPaceOf(enemy),
    rest() {
      berserker.rest();
      time.rest();
      shadow.rest();
      assassin.rest();
    },
    fastest: druid.fastest,
    setOut,
    size: () => berserker.size() * bastion.size(),
    struck(enemy, lost, info) {
      time.struck(enemy, lost, info);
      frost.struck(enemy, lost, info);
      paladin.struck(enemy, lost, info);
      bastion.struck(enemy, lost, info);
      shadow.struck(enemy, lost, info);
    },
    tick,
    timesFor: (ability, enemy) => sniper.timesFor(ability, enemy) * knight.timesFor(ability) * assassin.timesFor(ability, enemy),
    use,
    // How much weaker this enemy hits.
    weaknessOf: (attacker) => 1 - (1 - frost.weaknessOf(attacker)) * (1 - druid.weaknessOf(attacker)) * (1 - bastion.weaknessOf(attacker)) * (1 - aqua.weaknessOf(attacker)),
  };
}
