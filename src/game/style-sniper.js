// How a Sniper fights: quick shots at one enemy open its weak spot, step by step, until one
// huge bolt goes right into it, while a wolf and a twin of straw draw the blows. style-beastmaster.js has the animals, styles.js says which
// move comes next, and combat.js owns the rules of a single blow. No THREE, no DOM.

import { distanceBetween, lineToward, turnToward } from './lines.js';

const BOLT_SPEED = 55;
// Whoever has moved this far has not stood still.
const STILL_METERS = 0.15;
const HOP_SECONDS = 0.28;
// The leap ends where quick shots still reach, even at somebody who moves a little.
const HOP_WITHIN = 0.85;
// How close an enemy has to be for the twin to come, and how far in front of the hero it stands.
const TWIN_NEAR = 9;
const TWIN_AHEAD = 2;

export const createSniperState = () => ({
  // Who has the weak spot, and how far open it is.
  aimId: null,
  aim: 0,
  // Seconds left of the great crossbow.
  bow: 0,
  // Seconds until the next twin of straw.
  twinWait: 0,
  // The leap back after the big bolt: { left, x, z, targetId }, in metres a second.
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
  const slow = (enemy, seconds) => { enemy.slowTimer = Math.max(enemy.slowTimer, seconds); };
  const isBowUp = () => now().bow > 0 && Boolean(getKit().loaned.pierce);

  // --- the weak spot -----------------------------------------------------------------

  const aimRules = () => getKit().style.aim ?? null;
  const isWideOpen = () => aimRules() !== null && now().aim >= aimRules().steps;
  const close = () => Object.assign(now(), { aimId: null, aim: 0 });

  // Only one enemy can have it, so another one starts from nothing.
  function open(enemy, steps) {
    const combat = now();
    if (combat.aimId !== enemy.id) close();
    const before = combat.aim;
    combat.aimId = enemy.id;
    combat.aim = Math.min(aimRules().steps, combat.aim + steps);
    if (combat.aim > before) emit('aimed', { enemy, aim: combat.aim, most: aimRules().steps });
  }

  // Quick shots until the weak spot is wide open, and then the big bolt.
  function comingMove() {
    if (!aimRules()) return null;
    return isWideOpen() ? 'pierce' : 'shot1';
  }

  // A blow closes it one step, but not while the great crossbow stands.
  function hurtBy({ attacker }) {
    const combat = now();
    getAway(attacker);
    if (combat.aim === 0 || isBowUp()) return;
    combat.aim -= 1;
    emit('aim-shaken', { enemy: byId(combat.aimId), aim: combat.aim });
  }

  // --- the big bolt ------------------------------------------------------------------

  // Straight ahead, until it is stuck in somebody. Returns who that will be, or null. `into`
  // is who has the weak spot it is meant for, or null.
  function shootAlong(cast, turn, into, { isFromBow = false } = {}) {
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
    if (first) fight.later('bolt-lands', cast, first.distance / BOLT_SPEED, { targetId: first.enemy.id, isWeak, isFromBow });
    return first?.enemy ?? null;
  }

  function shootBig(cast, target) {
    const combat = now();
    const turn = turnToward(heroSpot(), positionOf(target));
    if (isBowUp()) {
      const { bolts, spreadDegrees = 0 } = getKit().abilities.skill3;
      for (let index = 0; index < bolts; index += 1) shootAlong(cast, turn + (index - (bolts - 1) / 2) * spreadDegrees * (Math.PI / 180), null, { isFromBow: true });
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
    close();
    if (passives().hopBack) leapBack(target);
  }

  // How many times as hard as an ordinary big bolt one from the great crossbow hits.
  function bowTimes({ ability }, { boss, champion }) {
    const { skill3 } = getKit().abilities;
    if (skill3?.kind !== 'bigBow') return 1;
    return (skill3.damage / ability.damage) * (1 + (boss || champion ? skill3.toughPct : 0));
  }

  function setUpBow({ ability }) {
    now().bow = ability.seconds;
    getState().actionCooldowns.attack = 0;
    emit('bow', { ability, ...heroSpot() });
  }

  const isStanding = (kind) => getState().companions.some((companion) => companion.kind === kind && !companion.down);

  // Blows hurt less behind the great crossbow, with steady hands, while a weak spot is open,
  // and as long as the companion or the twin of straw stands.
  function armorPct() {
    const { bow, steady, aim } = now();
    const { passives: { steady: hands, holdStill }, style: { companion, twin }, abilities: { skill3 } } = getKit();
    let left = 1;
    if (bow > 0) left *= 1 - (skill3?.armorPct ?? 0);
    if (steady > 0) left *= 1 - (hands?.armorPct ?? 0);
    if (aim > 0) left *= 1 - (holdStill?.armorPct ?? 0);
    for (const friend of [companion, twin]) if (friend && isStanding(friend.kind)) left *= 1 - friend.armorPct;
    return 1 - left;
  }

  // --- the leap back -----------------------------------------------------------------

  const quickShot = () => castOf({ slot: 'attack', move: 'shot1', power: passives().hopBack.times });
  const reachOf = (ability) => (isShot(ability) ? passives().farAway?.reach ?? 0 : 0);
  const shotRange = (ability) => ability.range + reachOf(ability);

  // Away from one enemy, and the shot at the end of it goes at this or another one.
  function leapBack(target, prey = target) {
    const { x, z } = heroSpot();
    const from = positionOf(target);
    const distance = Math.hypot(x - from.x, z - from.z);
    const meters = now().snared > 0 ? 0 : Math.max(0, Math.min(passives().hopBack.meters, shotRange(quickShot().ability) * HOP_WITHIN - distance));
    const pace = meters / HOP_SECONDS / (distance || 1);
    now().hop = { left: HOP_SECONDS, x: (x - from.x) * pace, z: (z - from.z) * pace, targetId: prey.id };
    emit('hopped-back', { x, z, seconds: HOP_SECONDS });
    const { safe, smoke } = passives().hopBack;
    if (smoke) {
      emit('smoke-bomb', { x, z, radius: smoke.radius });
      for (const enemy of fight.enemiesNear('hero', smoke.radius)) {
        fight.stun(enemy, smoke.stun);
        // Whoever comes out of it can hardly see, so the slow begins when the stun ends.
        slow(enemy, enemy.stunTimer + smoke.slowSeconds);
      }
    }
    // Nobody hits what they cannot catch.
    if (!safe) return;
    now().safe = Math.max(now().safe, HOP_SECONDS + safe);
    emit('safe', { seconds: HOP_SECONDS + safe });
  }

  // Whoever is hit leaps away from it, too, but not every time. This is all of Hop Back that
  // the other ways to fight have, and it needs no weak spot.
  function getAway(attacker) {
    const combat = now();
    const { hopBack } = passives();
    if (!hopBack?.escape || combat.hopWait > 0 || combat.hop || !attacker || attacker.dead || getState().playerHp <= 0) return;
    combat.hopWait = hopBack.escape;
    leapBack(attacker, byId(combat.aimId) ?? attacker);
  }

  // The shot at the end of it, at whoever is next when the big bolt was the end of them.
  function shootAfterLeap(targetId) {
    const cast = quickShot();
    const target = byId(targetId) ?? fight.enemiesNear('hero', shotRange(cast.ability)).find(({ awake }) => awake);
    if (!target) return;
    emit('back-shot', { ability: cast.ability, target });
    fight.fly(cast, target, () => {
      fight.hit(cast, target);
      landed(cast, target);
    });
    if (aimRules()) open(target, passives().hopBack.steps);
  }

  function tickLeap(delta) {
    const combat = now();
    const { hop } = combat;
    if (!hop) return;
    if (getState().playerHp <= 0 || !passives().hopBack) {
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

  // --- what keeps enemies away -------------------------------------------------------

  // Back, but never so far that quick shots do not reach them. Bosses are too heavy.
  function shove(enemy, meters) {
    if (enemy.boss) return;
    const { chain, loaned } = getKit();
    const room = shotRange(chain.find(isShot) ?? loaned.pierce) * HOP_WITHIN - distanceBetween(heroSpot(), positionOf(enemy));
    if (room <= 0) return;
    fight.pushAway(enemy, 'hero', Math.min(meters, room));
    emit('shoved', { enemy });
  }

  // A shot is there. A quick one slows whoever it hits, and once the hero has stood still for
  // long enough, every shot shoves them.
  function landed({ ability }, enemy) {
    if (!isShot(ability) || enemy.dead) return;
    const { farAway, steady } = passives();
    if (farAway && ability.kind === 'bolt') slow(enemy, farAway.slowSeconds);
    if (steady && now().steady >= steady.most) shove(enemy, steady.push);
  }

  // What a big bolt does besides, right into the weak spot.
  function leaveMarks(target) {
    const { holdStill } = passives();
    if (holdStill?.breaks) fight.breakAttack(target);
    if (holdStill) fight.stun(target, holdStill.stun);
  }

  // --- the twin of straw -------------------------------------------------------------

  // The closest one that has seen the hero, or null.
  function nextFoe() {
    const hero = heroSpot();
    let closest = null;
    let reach = TWIN_NEAR;
    for (const enemy of fight.living()) {
      const distance = distanceBetween(hero, positionOf(enemy));
      if (!enemy.awake || distance > reach) continue;
      closest = enemy;
      reach = distance;
    }
    return closest;
  }

  // It comes by itself, and stands between the hero and whoever is closest.
  function callTwin() {
    const { twin } = getKit().style;
    if (!twin || now().twinWait > 0 || getState().playerHp <= 0) return;
    const enemy = nextFoe();
    if (!enemy) return;
    now().twinWait = twin.every;
    const hero = heroSpot();
    const { x, z } = positionOf(enemy);
    const distance = Math.hypot(x - hero.x, z - hero.z) || 1;
    const share = Math.min(TWIN_AHEAD, distance / 2) / distance;
    const companion = fight.callBeast(twin.kind, twin.seconds);
    // From where the hero stands, because there may be a wall in between.
    field.putCompanion(companion, hero.x, hero.z);
    field.runCompanion(companion, (x - hero.x) * share, (z - hero.z) * share);
    emit('twin-stands', { companion });
  }

  // --- time goes by ------------------------------------------------------------------

  function tick(delta) {
    const combat = now();
    if (combat.aimId !== null && !byId(combat.aimId)) close();
    tickLeap(delta);
    callTwin();
    if (!passives().steady) return;
    const { x, z } = heroSpot();
    if (!combat.stood || Math.hypot(x - combat.stood.x, z - combat.stood.z) > STILL_METERS) Object.assign(combat, { stood: { x, z }, steady: 0 });
    if (!fight.living().some((enemy) => enemy.awake)) combat.steady = 0;
  }

  // --- together ----------------------------------------------------------------------

  const MOVES = { bigBolt: shootBig, bigBow: setUpBow };

  const EVENTS = {
    'bolt-lands'(cast, { targetId, isWeak, isFromBow }) {
      const target = byId(targetId);
      if (!target) return;
      emit('bolt-lands', { target, isWeak });
      fight.hit(cast, target, { scale: isWeak ? aimRules()?.times ?? 1 : isFromBow ? bowTimes(cast, target) : 1 });
      if (isWeak && !target.dead) leaveMarks(target);
      landed(cast, target);
    },
  };

  function forget() {
    const combat = now();
    if (getKit().abilities.skill3?.kind !== 'bigBow') combat.bow = 0;
    if (!passives().steady) combat.steady = 0;
    if (!aimRules()) close();
    if (!passives().hopBack) Object.assign(combat, { hop: null, hopWait: 0 });
  }

  return {
    EVENTS,
    MOVES,
    // How far open the weak spot is, from 0 to 1.
    aimShare: () => (isWideOpen() ? 1 : now().aim / (aimRules()?.steps ?? 1)),
    armorPct,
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
    landed,
    killed(victim) {
      if (victim.id === now().aimId) close();
    },
    luckyShot,
    reachOf,
    tick,
    timesFor,
  };
}
