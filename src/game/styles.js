// How a hero fights with key 1 once a branch has given them a style: a chain of
// different moves, one after the other. What each hero's moves do, and what they leave
// behind, is in style-berserker.js, style-knight.js and style-mage.js. combat.js owns the
// rules of a single blow. No THREE, no DOM.
//
// All of it lives in state.combat as plain data, so a run can be saved in the middle.

import { createBerserkerState, createBerserkerStyles } from './style-berserker.js';
import { createKnightState, createKnightStyles } from './style-knight.js';
import { createMageState, createMageStyles } from './style-mage.js';

// The chain starts over when the hero does nothing for this long.
export const CHAIN_SECONDS = 5;
// "A share of the time" without rolling dice: an even spread that never repeats.
export const comesUp = (count, chance) => (count * 0.6180339887) % 1 < chance;

export function createStyleState() {
  return {
    // Which move of the chain comes next, and how long it waits for it.
    step: 0,
    chainTimer: 0,
    // The move the hero has set out on: { move, isExtra, harderPct }.
    taken: null,
    // Every hit in a row makes the next one quicker.
    tempo: 0,
    tempoTimer: 0,
    ...createBerserkerState(),
    ...createKnightState(),
    ...createMageState(),
  };
}

// fight  what combat.js offers: { living, enemiesNear, enemiesAlong, abilityFor, hit, strikeAt,
//        damageEnemy, wound, freeze, stun, root, healHero, pushAway, fly, later, placeZone,
//        killCount }
export function createStyles(host) {
  const { getState, getKit, positionOf, fight } = host;
  const now = () => getState().combat;
  const core = {
    ...host,
    now,
    comesUp,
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
      const step = getKit().chain?.findIndex(({ id }) => id === move) ?? -1;
      if (step >= 0) Object.assign(now(), { step, chainTimer: CHAIN_SECONDS });
    },
  };
  const berserker = createBerserkerStyles(core);
  const knight = createKnightStyles(core);
  const mage = createMageStyles(core);
  const all = [berserker, knight, mage];

  // --- the chain -------------------------------------------------------------------

  // The move that comes next, unless a perfect blow takes its place.
  function comingMove() {
    const { chain } = getKit();
    if (knight.isExtra()) return 'perfect';
    const { id } = chain[now().step % chain.length];
    return mage.isPutOff(id) ? chain[0].id : id;
  }

  // The hero sets out on a move, and may take their time for it. Whatever happens on
  // the way, it stays that one.
  function setOut() {
    const combat = now();
    if (!getKit().chain || combat.taken) return;
    combat.chainTimer = CHAIN_SECONDS;
    combat.taken = { move: comingMove(), isExtra: knight.isExtra(), harderPct: knight.harderPct() };
    knight.setOut(fight.abilityFor('attack', combat.taken.move));
  }
  const moveTaken = () => now().taken?.move ?? null;
  const giveUp = () => { now().taken = null; };

  // A blow that comes on top does not use up a move.
  function nextMove() {
    const { chain } = getKit();
    if (!chain) return;
    const combat = now();
    if (!combat.taken?.isExtra) combat.step = (combat.step + 1) % chain.length;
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
  const hastePct = () => now().tempo * (getKit().passives.faster?.pct ?? 0) + (getKit().style?.hastePct ?? 0) + knight.hastePct() + mage.hastePct();

  // --- together ----------------------------------------------------------------------

  const MOVES = { ...berserker.MOVES, ...knight.MOVES, ...mage.MOVES };
  const isMove = ({ kind }) => Object.hasOwn(MOVES, kind);
  const use = (cast, target) => MOVES[cast.ability.kind](cast, target);
  const EVENTS = { ...berserker.EVENTS, ...knight.EVENTS, ...mage.EVENTS };
  const handles = (type) => Object.hasOwn(EVENTS, type);
  const happen = (cast, event) => EVENTS[event.type](cast, event);

  function tick(delta) {
    const combat = now();
    if (combat.chainTimer === 0) combat.step = berserker.openingStep();
    if (combat.tempoTimer === 0 && !(getKit().passives.faster?.holds && fight.living().some(({ awake }) => awake))) combat.tempo = 0;
    for (const styles of all) styles.tick(delta);
  }

  // Whatever the hero no longer knows goes, and another way to fight starts afresh.
  function forget() {
    const combat = now();
    const { chain } = getKit();
    // A level gained by a blow comes in the middle of it.
    if (combat.taken && !fight.abilityFor('attack', combat.taken.move)) combat.taken = null;
    if (combat.step >= (chain?.length ?? 1)) combat.step = 0;
    if (!getKit().passives.faster) combat.tempo = 0;
    for (const styles of all) styles.forget();
  }

  return {
    ...berserker,
    ...knight,
    ...mage,
    armorPct: () => 1 - all.reduce((left, styles) => left * (1 - styles.armorPct()), 1),
    comingMove,
    followUp(cast, target) {
      knight.followUp(cast, target);
      mage.followUp(cast, target);
    },
    forget,
    giveUp,
    handles,
    happen,
    hastePct,
    isBusy: () => berserker.isBusy() || mage.isBusy(),
    isMove,
    isSafe: () => berserker.isSafe() || knight.isSafe(),
    moveTaken,
    nextMove,
    power: () => all.reduce((sum, styles) => sum + styles.power(), 0),
    quicken,
    rest() {
      berserker.rest();
      mage.rest();
    },
    setOut,
    size: () => berserker.size() * knight.size(),
    tick,
    use,
  };
}
