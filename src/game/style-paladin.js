// How a Knight fights as a Paladin: every hit feeds a light that makes the next ones
// harder, and without any the hero is badly exposed. styles.js says which move comes next,
// and combat.js owns the rules of a single blow. No THREE, no DOM.

import { distanceBetween, lineToward, turnToward } from './lines.js';

const EPSILON = 1e-9;
const HAMMER_SPEED = 24;
// How much of all the light goes out each second, once it does.
const FADES = 0.4;
// Less than this is a light that is running low.
const LOW = 0.5;
// How many enemies near the hero can feed the light by themselves.
const CROWD_MOST = 5;
// Halfway between two blows, so that being blinded and being parried rarely coincide.
const BLIND_OFFSET = 0.5;

export const createPaladinState = () => ({
  // How much of the light there is, from 0 to 1, or a little more for some. And how many
  // seconds it still stays without another hit.
  light: 0,
  glow: 0,
  // Whether there is somebody to fight, so that the next fight can begin with some.
  isFighting: false,
});

// `core` is what styles.js shares with every hero's styles.
export function createPaladinStyles({
  getKit, positionOf, emit, fight, now, heroSpot, byId, comesUp,
}) {
  const styleNow = () => getKit().style;
  const most = () => styleNow().radiance?.most ?? 1;

  // --- the light -----------------------------------------------------------------------

  function setLight(wanted) {
    const combat = now();
    const before = combat.light;
    combat.light = Math.min(most(), Math.max(0, wanted));
    if (combat.light < EPSILON) combat.light = 0;
    if (before < 1 - EPSILON && combat.light >= 1 - EPSILON) emit('light-full', {});
    else if (before > 0 && combat.light === 0) emit('light-out', { isFighting: combat.isFighting });
  }

  function feed(share) {
    const { firstLight, light } = styleNow();
    if (!light) return;
    const combat = now();
    combat.glow = light.holds;
    setLight(combat.light + share * (1 + (light.faster ?? 0)) * (combat.light < LOW ? firstLight?.lowTimes ?? 1 : 1));
  }

  // Everybody that a move of key 1 hits feeds it, and is marked. The pillar sets marks off
  // instead. Whatever goes on by itself does neither.
  // Quick blows in a row, of which only the first one counts, feed and mark nothing more.
  function struck(enemy, lost, { source, slot, ability, tick, isFollowUp }) {
    const { judgement, light } = styleNow();
    if (source !== 'hero' || slot !== 'attack' || tick || isFollowUp) return;
    if (light) feed(ability.feeds ?? light.feeds);
    if (judgement && !setsOff(ability)) mark(enemy, enemy.boss ? judgement.bossMarks : 1);
  }

  // --- marks ---------------------------------------------------------------------------

  // The third press: the pillar of a Paladin, and for the others a Perfect Blow or a Slam.
  const setsOff = ({ kind }) => kind === 'pillar' || (!styleNow().light && (kind === 'perfect' || kind === 'slam'));

  function mark(enemy, count = 1) {
    const { judgement } = styleNow();
    if (judgement && !enemy.dead) enemy.guilt = Math.min(judgement.most, enemy.guilt + count);
  }

  // Whoever hits somebody they should not.
  function answer(attacker) {
    const { taken } = styleNow().judgement ?? {};
    if (taken) mark(attacker, taken);
  }

  // Strikes them, and sets off the marks they had before it, even when they fall. Returns what `strike` does.
  function judgeAll(cast, enemies, strike) {
    const guilty = styleNow().judgement && setsOff(cast.ability)
      ? enemies.filter(({ guilt }) => guilt > 0).map((enemy) => ({ enemy, guilt: enemy.guilt })) : [];
    const dealt = strike();
    for (const { enemy, guilt } of guilty) judge(cast, enemy, guilt);
    return dealt;
  }

  // --- the pillar ----------------------------------------------------------------------

  function pillar(cast, target) {
    const { ability } = cast;
    const { x, z } = positionOf(target);
    emit('pillar', { ability, x, z, radius: ability.radius });
    const near = fight.enemiesNear(target, ability.radius);
    judgeAll(cast, near, () => {
      const dealt = near.reduce((sum, enemy) => sum + fight.hit(cast, enemy), 0);
      fight.healHero(dealt * ability.mendPct, ability.name);
    });
    if (ability.holy) fight.placeZone(cast, { x, z }, { part: 'holy' });
  }

  function judge(cast, enemy, guilt) {
    const { judgement } = styleNow();
    const { splash } = judgement;
    emit('judged', { enemy, count: guilt, radius: splash?.radius ?? 0 });
    const near = splash ? fight.enemiesNear(enemy, splash.radius).filter((other) => other !== enemy) : [];
    enemy.guilt = 0;
    const scaleFor = (other) => guilt * (other.boss ? 1 + (judgement.bossPct ?? 0) : 1);
    fight.hit(cast, enemy, { blow: judgement, scale: scaleFor(enemy), tick: true });
    for (const other of near) fight.hit(cast, other, { blow: judgement, scale: scaleFor(other) * splash.pct, tick: true });
  }

  // --- the hammer ----------------------------------------------------------------------

  // Out through everyone, and home again through whoever is there by then.
  function throwHammer(cast, target) {
    const { ability } = cast;
    const hero = heroSpot();
    const line = lineToward(hero, turnToward(hero, positionOf(target)), ability.length);
    const seconds = ability.length / HAMMER_SPEED;
    emit('hammer', { ability, line, seconds });
    passBy(cast, line, (distance) => distance / HAMMER_SPEED);
    fight.later('hammer-turns', cast, seconds, { line });
  }
  function passBy(cast, line, secondsFor) {
    const start = { x: line.x0, z: line.z0 };
    for (const enemy of fight.enemiesAlong(line, cast.ability.width)) {
      fight.later('hammer-hits', cast, secondsFor(Math.min(cast.ability.length, distanceBetween(start, positionOf(enemy)))), { targetId: enemy.id });
    }
  }

  const EVENTS = {
    'hammer-hits'(cast, { targetId }) {
      const target = byId(targetId);
      if (!target) return;
      emit('hammer-hits', { target });
      const dealt = fight.hit(cast, target);
      fight.trickle(dealt * cast.ability.mendPct, cast.ability.name);
    },
    'hammer-turns'(cast, { line }) {
      const { length } = cast.ability;
      passBy(cast, line, (distance) => (length - distance) / HAMMER_SPEED);
    },
  };

  // --- a blow against the hero ---------------------------------------------------------

  // True when it is too bright to aim.
  function meetBlow({ attacker }) {
    const { bright } = styleNow();
    if (!bright || !attacker || attacker.dead || now().light < bright.from - EPSILON) return false;
    if (distanceBetween(heroSpot(), positionOf(attacker)) > bright.radius || !comesUp(now().blows + BLIND_OFFSET, bright.chance)) return false;
    emit('blinded', { enemy: attacker });
    if (bright.feeds) feed(bright.feeds);
    return true;
  }

  function hurtBy() {
    const { light } = styleNow();
    if (light && now().light > 0) setLight(now().light - light.loses * (1 - (light.keeps ?? 0)));
  }

  // --- time ----------------------------------------------------------------------------

  function tick(delta) {
    const { firstLight, light } = styleNow();
    if (!light) return;
    const combat = now();
    const wasFighting = combat.isFighting;
    combat.isFighting = fight.living().some(({ awake }) => awake);
    if (combat.isFighting && !wasFighting && firstLight && combat.light < firstLight.start) {
      combat.glow = light.holds;
      setLight(firstLight.start);
      emit('first-light', {});
    }
    // A crowd keeps feeding a light that still burns.
    if (light.crowd && combat.glow > 0) {
      const near = fight.enemiesNear('hero', light.radius).filter(({ awake }) => awake).length;
      if (near > 0) setLight(combat.light + delta * light.crowd * Math.min(CROWD_MOST, near));
    }
    if (combat.light > 0 && combat.glow === 0) setLight(combat.light - FADES * delta);
  }

  function forget() {
    const combat = now();
    combat.light = styleNow().light ? Math.min(combat.light, most()) : 0;
    if (!styleNow().judgement) for (const enemy of fight.living()) enemy.guilt = 0;
  }

  return {
    EVENTS,
    MOVES: { pillar, hammer: throwHammer },
    answer,
    // All of the light, and it takes some of every blow.
    // The more light, the harder key 1 hits, on top of what all of the light gives.
    bonusFor(ability) {
      const { heavy, light } = styleNow();
      return heavy && light && getKit().chain.includes(ability) ? heavy.pct * Math.min(1, now().light) : 0;
    },
    armorPct: () => (now().light >= 1 - EPSILON ? styleNow().radiance?.armorPct ?? 0 : 0),
    exposedPct: () => (now().light > 0 ? 0 : styleNow().light?.exposedPct ?? 0),
    feed,
    forget,
    hurtBy,
    judgeAll,
    mark,
    meetBlow,
    power: () => now().light * (styleNow().light?.harderPct ?? 0),
    struck,
    tick,
  };
}
