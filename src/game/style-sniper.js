// How a Sniper fights: quick shots at one enemy open its weak spot, step by step, until one
// huge bolt goes right into it. style-beastmaster.js has the animals, styles.js says which
// move comes next, and combat.js owns the rules of a single blow. No THREE, no DOM.

import { distanceBetween, lineToward, turnToward } from './lines.js';

const BOLT_SPEED = 55;
// Whoever has moved this far has not stood still.
const STILL_METERS = 0.15;
const HOP_SECONDS = 0.28;
// The leap ends where quick shots still reach, even at somebody who moves a little.
const HOP_WITHIN = 0.85;

export const createSniperState = () => ({
  // Who has the weak spot, how far open it is, and how many big bolts it has taken.
  aimId: null,
  aim: 0,
  spent: 0,
  // Seconds left of the great crossbow.
  bow: 0,
  // The leap back after the last big bolt: { left, x, z, targetId }, in metres a second.
  hop: null,
  // Shots in a row without a step, and where the hero stood for them.
  steady: 0,
  stood: null,
  // Quick shots so far.
  shots: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createSniperStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId, castOf, comesUp,
}) {
  const passives = () => getKit().passives;
  const isShot = ({ family }) => family === 'shot';
  const isBowUp = () => now().bow > 0 && Boolean(getKit().loaned.pierce);

  // --- the weak spot -----------------------------------------------------------------

  const aimRules = () => getKit().style.aim ?? null;
  const isWideOpen = () => aimRules() !== null && (now().spent > 0 || now().aim >= aimRules().steps);
  const close = () => Object.assign(now(), { aimId: null, aim: 0, spent: 0 });

  // Only one enemy can have it, so another one starts from nothing.
  function open(enemy, steps) {
    const combat = now();
    if (combat.aimId !== enemy.id) close();
    const before = combat.aim;
    combat.aimId = enemy.id;
    combat.aim = Math.min(aimRules().steps, combat.aim + steps);
    if (combat.aim > before) emit('aimed', { enemy, aim: combat.aim, most: aimRules().steps });
  }

  // Quick shots until the weak spot is wide open, and then every big bolt there is.
  const bigBolts = () => getKit().chain.filter(({ kind }) => kind === 'bigBolt');
  function comingMove() {
    if (!aimRules()) return null;
    return isWideOpen() ? bigBolts()[now().spent]?.id ?? 'shot1' : 'shot1';
  }

  // A blow closes it one step. Nothing does while the great crossbow stands, or once the
  // first big bolt is in.
  function hurtBy() {
    const combat = now();
    if (combat.aim === 0 || combat.spent > 0 || isBowUp()) return;
    combat.aim -= 1;
    emit('aim-shaken', { enemy: byId(combat.aimId), aim: combat.aim });
  }

  // --- the big bolt ------------------------------------------------------------------

  // Straight ahead, until it is stuck in somebody. Returns who that will be, or null.
  function shootAlong(cast, turn, into) {
    const { ability } = cast;
    const hero = heroSpot();
    const line = lineToward(hero, turn, ability.length);
    const [first] = fight.enemiesAlong(line, ability.width)
      .map((enemy) => ({ enemy, distance: distanceBetween(hero, positionOf(enemy)) }))
      .sort((one, other) => one.distance - other.distance);
    const share = first ? Math.min(1, first.distance / ability.length) : 1;
    const flight = { ...line, x1: line.x0 + (line.x1 - line.x0) * share, z1: line.z0 + (line.z1 - line.z0) * share };
    const isWeak = Boolean(first) && first.enemy === into;
    emit('big-bolt', { ability, line: flight, seconds: (ability.length * share) / BOLT_SPEED, isWeak });
    if (first) fight.later('bolt-lands', cast, first.distance / BOLT_SPEED, { targetId: first.enemy.id, isWeak });
    return first?.enemy ?? null;
  }

  function shootBig(cast, target) {
    const combat = now();
    const turn = turnToward(heroSpot(), positionOf(target));
    if (isBowUp()) {
      const { bolts, spreadDegrees = 0 } = getKit().abilities.skill3;
      for (let index = 0; index < bolts; index += 1) shootAlong(cast, turn + (index - (bolts - 1) / 2) * spreadDegrees * (Math.PI / 180), null);
      if (aimRules() && (combat.aimId === null || combat.aimId === target.id)) open(target, 1);
      return;
    }
    if (!aimRules()) {
      shootAlong(cast, turn, null);
      return;
    }
    const isMeant = combat.aimId === target.id;
    const struck = shootAlong(cast, turn, isMeant ? target : null);
    if (!isMeant) {
      close();
      return;
    }
    // Somebody was in the way. The weak spot is as open as ever, so the next bolt can go
    // at once.
    if (struck !== target) {
      emit('bolt-blocked', { target: struck });
      fight.makeReady('attack');
      return;
    }
    combat.spent += 1;
    if (combat.spent < bigBolts().length) return;
    close();
    if (passives().hopBack) leapBack(target);
  }

  function setUpBow({ ability }) {
    now().bow = ability.seconds;
    getState().actionCooldowns.attack = 0;
    emit('bow', { ability, ...heroSpot() });
  }

  // --- the leap back -----------------------------------------------------------------

  const quickShot = () => castOf({ slot: 'attack', move: 'shot1', power: passives().hopBack.times });
  const reachOf = (ability) => (isShot(ability) ? passives().farAway?.reach ?? 0 : 0);
  const shotRange = (ability) => ability.range + reachOf(ability);

  function leapBack(target) {
    const { x, z } = heroSpot();
    const from = positionOf(target);
    const distance = Math.hypot(x - from.x, z - from.z);
    const meters = now().snared > 0 ? 0 : Math.max(0, Math.min(passives().hopBack.meters, shotRange(quickShot().ability) * HOP_WITHIN - distance));
    const pace = meters / HOP_SECONDS / (distance || 1);
    now().hop = { left: HOP_SECONDS, x: (x - from.x) * pace, z: (z - from.z) * pace, targetId: target.id };
    emit('hopped-back', { x, z, seconds: HOP_SECONDS });
  }

  // The shot at the end of it, at whoever is next when the big bolt was the end of them.
  function shootAfterLeap(targetId) {
    const cast = quickShot();
    const target = byId(targetId) ?? fight.enemiesNear('hero', shotRange(cast.ability)).find(({ awake }) => awake);
    if (!target) return;
    emit('back-shot', { ability: cast.ability, target });
    fight.fly(cast, target, () => fight.hit(cast, target));
    open(target, passives().hopBack.steps);
  }

  function tickLeap(delta) {
    const combat = now();
    const { hop } = combat;
    if (!hop) return;
    if (getState().playerHp <= 0 || !aimRules() || !passives().hopBack) {
      combat.hop = null;
      return;
    }
    const seconds = Math.min(delta, hop.left);
    if (hop.x !== 0 || hop.z !== 0) field.pushHero(hop.x * seconds, hop.z * seconds);
    // A leap is not a step.
    if (combat.stood) combat.stood = heroSpot();
    hop.left -= delta;
    if (hop.left > 0) return;
    combat.hop = null;
    shootAfterLeap(hop.targetId);
  }

  // --- what makes a shot harder ------------------------------------------------------

  // One quick shot in a few goes right through the head. Returns what makes it so.
  function luckyShot(ability) {
    const { headshot } = passives();
    if (!headshot || !isShot(ability) || ability.kind !== 'bolt') return null;
    now().shots += 1;
    return comesUp(now().shots, headshot.chance) ? headshot : null;
  }

  // Only the biggest are worth a place on the wall.
  function trophyPct(ability, enemy) {
    const { trophy } = passives();
    if (!trophy || ability.kind !== 'bigBolt' || (!enemy.boss && !enemy.champion)) return 0;
    return trophy.below && enemy.hp < enemy.maxHp * trophy.below ? trophy.lowPct : trophy.pct;
  }

  // The way it has come, and how still the hero stood.
  function timesFor(ability, enemy) {
    if (!isShot(ability)) return 1;
    const { farAway, steady } = passives();
    let bonus = 0;
    if (farAway) bonus += farAway.pct * Math.min(1, distanceBetween(heroSpot(), positionOf(enemy)) / farAway.at);
    if (steady) bonus += steady.pct * now().steady;
    return (1 + bonus) * (1 + trophyPct(ability, enemy));
  }

  // An open wound hurts more, whatever the hero does to it.
  const woundPct = (enemy) => (enemy.woundTimer > 0 ? passives().openWound?.pct ?? 0 : 0);
  const biteTimes = (enemy) => 1 + (passives().openWound?.wolf ? woundPct(enemy) : 0);

  // What a big bolt does besides, right into the weak spot.
  function leaveMarks(target) {
    const { holdStill, openWound } = passives();
    if (holdStill?.breaks) fight.breakAttack(target);
    if (holdStill) fight.stun(target, holdStill.stun);
    if (openWound) target.woundTimer = openWound.seconds;
  }

  // --- time goes by ------------------------------------------------------------------

  function tick(delta) {
    const combat = now();
    if (combat.aimId !== null && !byId(combat.aimId)) close();
    tickLeap(delta);
    if (!passives().steady) return;
    const { x, z } = heroSpot();
    if (!combat.stood || Math.hypot(x - combat.stood.x, z - combat.stood.z) > STILL_METERS) Object.assign(combat, { stood: { x, z }, steady: 0 });
    if (!fight.living().some((enemy) => enemy.awake)) combat.steady = 0;
  }

  // --- together ----------------------------------------------------------------------

  const MOVES = { bigBolt: shootBig, bigBow: setUpBow };

  const EVENTS = {
    'bolt-lands'(cast, { targetId, isWeak }) {
      const target = byId(targetId);
      if (!target) return;
      emit('bolt-lands', { target, isWeak });
      fight.hit(cast, target, { scale: isWeak ? aimRules()?.times ?? 1 : 1 });
      if (isWeak && !target.dead) leaveMarks(target);
    },
  };

  function forget() {
    const combat = now();
    if (getKit().abilities.skill3?.kind !== 'bigBow') combat.bow = 0;
    if (!passives().steady) combat.steady = 0;
    if (!aimRules()) close();
  }

  return {
    EVENTS,
    MOVES,
    // How far open the weak spot is, from 0 to 1.
    aimShare: () => (isWideOpen() ? 1 : now().aim / (aimRules()?.steps ?? 1)),
    armorPct: () => (now().steady > 0 ? passives().steady?.armorPct ?? 0 : 0),
    biteTimes,
    comingMove,
    // After every shot.
    followUp({ ability }, target) {
      const { steady } = passives();
      if (!isShot(ability)) return;
      if (steady) now().steady = Math.min(steady.most, now().steady + 1);
      if (aimRules() && ability.kind === 'bolt' && target && !target.dead) open(target, 1);
    },
    forget,
    hastePct: () => (isBowUp() ? getKit().abilities.skill3.hastePct ?? 0 : 0),
    hurtBy,
    isBowUp,
    killed(victim) {
      if (victim.id === now().aimId) close();
    },
    luckyShot,
    reachOf,
    tick,
    timesFor,
    woundPct,
  };
}
