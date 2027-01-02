// How an Assassin fights: stab, stab, and six stabs at once into one enemy. Whatever hits
// the right spot drops a bomb on the floor beside them, and all of the bombs go off together when
// the hero says so. style-rogue.js has what every Rogue shares, and combat.js owns the rules of a
// single blow. No THREE, no DOM.

import { distanceBetween, pointAlong } from './lines.js';
import { byLuck } from './style-rogue.js';

const GOLDEN_ANGLE = 2.39996;
// How far from an enemy a bomb comes to lie.
const BOMB_NEAR = 0.45;
const BOMB_FAR = 0.95;
// Assassinate: how long until the hero is back where they stood.
export const STRIKE_SECONDS = 0.3;
// Nobody can hurt the hero from the strike until this long after they are back.
const SAFE_AFTER_SECONDS = 0.5;
// Through somebody, and back.
const STEP_OUT_SECONDS = 0.14;
const STEP_BACK_SECONDS = 0.36;
// What the fewer others there are left is worth: with nobody else, with one, and with two.
const SHARE_OF_ALONE = [1, 0.5, 0.25];

export const createAssassinState = () => ({
  // Bombs on the floor, { id, x, z }, and all there ever were.
  bombs: [],
  bombCount: 0,
  // Stabs so far, how many since the last one that was critical, and whether the last one was.
  stabs: 0,
  dulls: 0,
  isCritical: false,
  // Blows that could be dodged.
  dodges: 0,
  // Seconds in which nobody can touch the hero, in which they strike faster still, and until
  // the next step through an enemy.
  strikeTimer: 0,
  boostTimer: 0,
  stepWait: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createAssassinStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId, comesUp, blinkTo, spotBeside, isInSmoke, laySmoke, afterThird,
}) {
  const passives = () => getKit().passives;
  const isKeyOne = ({ id }) => getKit().chain.some((move) => move.id === id);

  // --- critical hits ------------------------------------------------------------------------

  const harderTimes = () => passives().daggers?.times ?? getKit().style.stabs?.times ?? 2;

  // How likely the next one is. It grows until one is.
  function chanceNow() {
    const { daggers, smoke } = passives();
    const chance = daggers ? daggers.start + daggers.more * now().dulls : getKit().style.stabs.chance;
    return chance + (smoke?.critPct && isInSmoke('hero') ? smoke.critPct : 0);
  }

  // How many times as hard this blow is. Savage Blow is what can be critical, and for the
  // other ways, every hit of key 1 once they know daggers well enough.
  function timesFor(ability, enemy) {
    const combat = now();
    combat.isCritical = false;
    if (ability.kind === 'assassinate') {
      emit('critical-hit', { enemy, isHuge: true });
      return harderTimes();
    }
    if (getKit().style.stabs ? ability.kind !== 'savage' : !passives().daggers || !isKeyOne(ability)) return 1;
    combat.stabs += 1;
    if (!byLuck(combat.stabs, chanceNow())) {
      combat.dulls += 1;
      return 1;
    }
    Object.assign(combat, { dulls: 0, isCritical: true });
    emit('critical-hit', { enemy, isHuge: false });
    return harderTimes();
  }

  // --- bombs -----------------------------------------------------------------------------------

  // On free floor, close to whoever was hit. Nobody needs one once the room is empty, and
  // the other ways have none.
  function dropBomb(enemy) {
    if (!getKit().style.stabs || fight.living().length === 0) return;
    const combat = now();
    combat.bombCount += 1;
    const far = BOMB_NEAR + (BOMB_FAR - BOMB_NEAR) * ((combat.bombCount * 0.6180339887) % 1);
    const { x, z } = pointAlong(positionOf(enemy), combat.bombCount * GOLDEN_ANGLE, far);
    const spot = field.freeSpot(x, z);
    const bomb = { id: combat.bombCount, x: spot.x, z: spot.z };
    combat.bombs.push(bomb);
    emit('bomb-dropped', { bomb, enemy });
  }

  // What all of them together do to each enemy, and how many of them lie close enough.
  function bombsOn(enemy) {
    const { bomb } = passives();
    return now().bombs.reduce((count, spot) => count + (distanceBetween(spot, positionOf(enemy)) <= bomb.radius ? 1 : 0), 0);
  }

  // Every bomb in the room at once. Returns why not, or null.
  function setOffBombs() {
    const combat = now();
    const { bomb, chainReaction } = passives();
    if (!bomb || combat.bombs.length === 0) return 'no-bombs';
    const struck = fight.living().map((enemy) => ({ enemy, count: bombsOn(enemy) })).filter(({ count }) => count > 0);
    const { bombs } = combat;
    combat.bombs = [];
    emit('bombs-off', { bombs, radius: bomb.radius });
    const cast = { slot: 'bomb', move: null, power: 1, echo: false, ability: { kind: 'bomb', ...bomb } };
    const together = chainReaction ? Math.min(chainReaction.most, chainReaction.pct * bombs.length) : 0;
    for (const { enemy, count } of struck) {
      const pile = chainReaction?.pile && count >= chainReaction.pile.from ? chainReaction.pile.times : 1;
      fight.hit(cast, enemy, { scale: count * (1 + together) * pile });
    }
    return null;
  }

  // --- what the keys do ----------------------------------------------------------------------------

  function stab(cast, target, index) {
    emit('stab', { ability: cast.ability, target, index });
    fight.hit(cast, target, { tick: index > 0 });
    if (now().isCritical) dropBomb(target);
  }

  const MOVES = {
    savage(cast, target) {
      const { count, every } = cast.ability;
      emit('savage-blow', { ability: cast.ability, target });
      stab(cast, target, 0);
      for (let index = 1; index < count; index += 1) fight.later('stab', { ...cast, isFollowUp: true }, index * every, { targetId: target.id, index });
      afterThird(cast, target);
    },

    // There, one strike, and back again before anybody has seen it.
    assassinate(cast, target) {
      const from = heroSpot();
      const { intoSmoke } = passives();
      const isHidden = Boolean(intoSmoke) && isInSmoke('hero');
      now().strikeTimer = STRIKE_SECONDS + SAFE_AFTER_SECONDS;
      blinkTo(spotBeside(target, { isBehind: true }), target);
      emit('assassinate', { ability: cast.ability, target, from, isHidden });
      fight.hit(cast, target, { bonus: isHidden ? intoSmoke.pct : 0 });
      for (let index = 0; index < (isHidden ? intoSmoke.bombs : 1); index += 1) dropBomb(target);
      if (intoSmoke?.lays) laySmoke(positionOf(target));
      if (cast.ability.healPct) fight.healHero(getState().playerMaxHp * cast.ability.healPct, cast.ability.name);
      fight.later('backAgain', cast, STRIKE_SECONDS, from);
    },
  };

  const EVENTS = {
    stab(cast, { targetId, index }) {
      const target = byId(targetId);
      if (target) stab({ ...cast, isFollowUp: true }, target, index);
    },
    backAgain(cast, { x, z }) {
      blinkTo({ x, z });
      emit('back-again', { x, z });
    },
    stepThrough(cast, { targetId, times }) {
      const { boomerang } = passives();
      const target = byId(targetId);
      if (!boomerang || !target) return;
      emit('stepped-through', { target, isBack: times !== 1 });
      fight.hit(cast, target, { blow: boomerang, scale: times });
    },
  };

  // After any third hit, whoever leads.
  function follow(cast, target) {
    const { boomerang, booster } = passives();
    const combat = now();
    if (booster?.third) combat.boostTimer = booster.third.seconds;
    if (!boomerang || combat.stepWait > 0 || target.dead) return;
    combat.stepWait = boomerang.every;
    emit('boomerang-step', { target });
    fight.later('stepThrough', cast, STEP_OUT_SECONDS, { targetId: target.id, times: 1 });
    fight.later('stepThrough', cast, STEP_BACK_SECONDS, { targetId: target.id, times: boomerang.backTimes });
  }

  // --- together ------------------------------------------------------------------------------------------

  // The fewer others are left in the room, the harder the hero hits this one.
  function aloneShare(enemy) {
    const { alone } = passives();
    const others = fight.living().filter((other) => other !== enemy && other.awake).length;
    return SHARE_OF_ALONE[Math.max(0, others - (alone.spare ?? 0))] ?? 0;
  }
  function bonusAgainst(enemy, slot) {
    const { alone } = passives();
    if (!alone || slot === 'bomb' || slot === 'ultimate' || (alone.onlyStrike && slot !== 'skill4')) return 0;
    return alone.pct * aloneShare(enemy);
  }

  function hastePct() {
    const { booster } = passives();
    return (booster?.pct ?? 0) + (now().boostTimer > 0 ? booster?.third?.pct ?? 0 : 0);
  }

  // By luck, and never what is marked on the floor.
  function meetBlow({ attacker, isMark }) {
    const { shifter } = passives();
    if (!shifter || isMark || !attacker) return false;
    now().dodges += 1;
    if (!comesUp(now().dodges, shifter.chance)) return false;
    emit('shifted', { enemy: attacker });
    if (shifter.readies) fight.makeReady('skill4');
    return true;
  }

  const sweepUp = () => {
    if (now().bombs.length === 0) return;
    now().bombs = [];
    emit('bombs-gone', {});
  };

  return {
    EVENTS,
    MOVES,
    bombsOn,
    bonusAgainst,
    follow,
    forget() {
      if (!getKit().style.stabs && getKit().abilities.skill4?.kind !== 'assassinate') sweepUp();
      if (!passives().booster) now().boostTimer = 0;
    },
    hastePct,
    isSafe: () => now().strikeTimer > 0,
    meetBlow,
    // What nobody has set off is gone with the fight.
    rest: sweepUp,
    setOffBombs,
    timesFor,
  };
}
