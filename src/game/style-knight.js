// The Knight's three ways to fight. Duelist looks for the one perfect blow, Juggernaut
// stuns and runs down whoever is stunned, and Paladin turns light into health, and
// whatever is too much of it into a shield. styles.js says which move comes next, and
// combat.js owns the rules of a single blow. No THREE, no DOM.

import { distanceBetween, lineToward, pointAlong, turnToward } from './lines.js';

const EPSILON = 1e-9;
// A charge ends a little behind the enemy it was meant for.
const CHARGE_BEYOND = 2.2;
export const CHARGE_SECONDS = 0.18;
// Whoever is pushed along lands in a row in front of the shield.
const PLOW_AHEAD = 1.1;
const PLOW_GAP = 0.7;
const PLOW_SECONDS = 0.26;
const HAMMER_SPEED = 24;
const GUARD_SECONDS = 0.12;
const NEXT_GUARD_SECONDS = 0.13;
const GUARD_REACH = 9;
const GIANT_SIZE = 1.45;
// Halfway between two blows, so that being blinded and being parried rarely coincide.
const BLIND_OFFSET = 0.5;

export const createKnightState = () => ({
  // A perfect blow that comes before the next move of the chain: { harderPct }.
  extra: null,
  // How many in a row have killed.
  encores: 0,
  // Seconds in which every blow is perfect, nothing hurts, or the hero is made of iron.
  moment: 0,
  safe: 0,
  giant: 0,
  // Blows against the hero so far.
  blows: 0,
  // What the shield of light still holds, and when the halo burns again.
  light: 0,
  haloIn: 0,
  // Pillars in a row since a layer of it was missing.
  pillars: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createKnightStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId, castOf, comesUp,
}) {
  const styleNow = () => getKit().style;
  const passives = () => getKit().passives;
  const healShare = (share, source) => { if (share) fight.healHero(getState().playerMaxHp * share, source); };

  function keepSafe(seconds) {
    const combat = now();
    combat.safe = Math.max(combat.safe, seconds);
    emit('safe', { seconds });
  }
  const isSafe = () => now().safe > 0 || now().giant > 0;

  // --- Duelist -----------------------------------------------------------------------

  const isExtra = () => Boolean(getKit().loaned.perfect) && (now().extra !== null || now().moment > 0);
  const harderPct = () => (now().extra?.harderPct ?? 0) + (now().moment > 0 ? getKit().abilities.skill1?.harderPct ?? 0 : 0);

  // Always the weak spot. It ends whoever is nearly beaten.
  function strikePerfectly(cast, target) {
    const { encore, finisher, perfectDefense } = passives();
    const combat = now();
    const { harderPct: harder = 0, isExtra: wasExtra } = combat.taken ?? {};
    if (wasExtra) combat.extra = null;
    const isBig = target.boss || target.tough;
    const isLast = Boolean(finisher) && target.hp < target.maxHp * finisher.below;
    emit('perfect', { ability: cast.ability, target, isLast });
    fight.hit(cast, target, {
      scale: (1 + harder) * (isLast && isBig ? finisher.times : 1), atLeast: isLast && !isBig ? target.hp : 0,
    });
    if (perfectDefense) {
      keepSafe(perfectDefense.seconds);
      healShare(perfectDefense.healPct, 'Perfect Defense');
    }
    combat.encores = target.dead ? combat.encores + 1 : 0;
    if (!encore || !target.dead) return;
    combat.extra = { harderPct: encore.harderPct * (encore.grows ? combat.encores : 1) };
    healShare(encore.healPct, 'Encore');
    emit('encore', { count: combat.encores });
  }

  function startMoment({ ability }) {
    now().moment = ability.seconds;
    getState().actionCooldowns.attack = 0;
    emit('moment', { ability });
  }

  // --- Juggernaut --------------------------------------------------------------------

  // Nothing stops whoever is on the way.
  function setOut({ kind, windup }) {
    const { unstoppable } = styleNow();
    if (kind === 'charge' && unstoppable) keepSafe(windup + unstoppable.seconds);
  }

  const isDazed = ({ stunTimer, dazeTimer }) => stunTimer > 0 || dazeTimer > 0;

  // Straight through everyone, to just behind the one it was meant for.
  function charge(cast, target) {
    const { ability } = cast;
    const { pileUp, plow, unstoppable } = styleNow();
    const hero = heroSpot();
    const turn = turnToward(hero, positionOf(target));
    const line = lineToward(hero, turn, Math.min(ability.length, distanceBetween(hero, positionOf(target)) + CHARGE_BEYOND));
    const struck = fight.enemiesAlong(line, ability.width);
    const crowd = 1 + (pileUp?.pct ?? 0) * Math.max(0, struck.length - 1);
    emit('charge', { ability, line, count: struck.length });
    for (const enemy of struck) {
      fight.hit(cast, enemy, { scale: crowd * (isDazed(enemy) ? ability.vsDazed ?? 1 : 1), bonus: unstoppable?.damagePct ?? 0 });
    }
    healShare((pileUp?.healPct ?? 0) * struck.length, 'Pile-Up');
    field.moveHero(line.x1, line.z1);
    if (plow) pushAlong(cast, struck.filter(({ dead, boss }) => !dead && !boss), turn);
    const heavy = plow ? struck.filter(({ dead }) => !dead).map(({ id }) => id) : [];
    if (heavy.length > 0) fight.later('slammed-down', cast, PLOW_SECONDS, { ids: heavy });
  }

  // They end up side by side in front of the shield.
  function pushAlong(cast, enemies, turn) {
    const front = pointAlong(heroSpot(), turn, PLOW_AHEAD);
    enemies.forEach((enemy, index) => {
      const spot = pointAlong(front, turn + Math.PI / 2, (index - (enemies.length - 1) / 2) * PLOW_GAP);
      const { x, z } = positionOf(enemy);
      field.pushEnemy(enemy, spot.x - x, spot.z - z);
    });
  }

  // The shield goes into the floor.
  function slam(cast) {
    const { ability } = cast;
    emit('slam', { ability, radius: ability.radius });
    for (const enemy of fight.enemiesNear('hero', ability.radius)) fight.hit(cast, enemy);
  }

  function becomeGiant({ ability }) {
    now().giant = ability.seconds;
    emit('giant', { ability });
  }

  // Whatever a giant does with key 1 shakes the floor.
  function shakeFloor() {
    const cast = castOf({ slot: 'skill2' });
    const { tremor } = cast.ability;
    emit('tremor', { radius: tremor.radius });
    for (const enemy of fight.enemiesNear('hero', tremor.radius)) fight.hit(cast, enemy, { blow: tremor });
  }

  // --- Paladin -----------------------------------------------------------------------

  const layerSize = () => Math.max(1, Math.round(getState().playerMaxHp * (styleNow().light?.pct ?? 0)));
  const layersOf = (light) => Math.max(0, Math.ceil(light / layerSize() - EPSILON));

  // Light heals first. What nobody needs becomes a shield, up to all of its layers.
  function mend(amount, source) {
    const combat = now();
    const wanted = Math.round(amount);
    const spare = wanted - fight.healHero(wanted, source);
    const before = layersOf(combat.light);
    combat.light = Math.min(layerSize() * styleNow().light.layers, combat.light + spare);
    if (layersOf(combat.light) > before) emit('light', { layers: layersOf(combat.light) });
  }

  // Returns what gets through. Every layer that breaks may take somebody with it.
  function absorb(amount) {
    const combat = now();
    if (combat.light <= 0) return amount;
    const held = Math.min(combat.light, amount);
    const before = layersOf(combat.light);
    combat.light -= held;
    const { bursting } = styleNow();
    for (let layer = layersOf(combat.light); layer < before; layer += 1) {
      emit('light-broken', { radius: bursting?.radius ?? 0, isLast: combat.light === 0 });
      if (!bursting) continue;
      for (const enemy of fight.enemiesNear('hero', bursting.radius)) fight.hit(castOf({ slot: 'attack' }), enemy, { blow: bursting, tick: true });
    }
    return amount - held;
  }
  const isLit = () => now().light > 0;
  const power = () => (isLit() ? (styleNow().light?.harderPct ?? 0) + (styleNow().wrath?.pct ?? 0) : 0);
  // How much more every blow hurts while there is no shield.
  const exposedPct = () => (isLit() ? 0 : styleNow().light?.exposedPct ?? 0);
  const hastePct = () => (isLit() ? styleNow().wrath?.hastePct ?? 0 : 0);

  function pillar(cast, target) {
    const { ability } = cast;
    const { x, z } = positionOf(target);
    emit('pillar', { ability, x, z, radius: ability.radius });
    const dealt = fight.enemiesNear(target, ability.radius).reduce((sum, enemy) => sum + fight.hit(cast, enemy), 0);
    mend(dealt * ability.mendPct, ability.name);
    relight(dealt > 0);
  }

  // So many pillars in a row bring a layer back, however hurt the hero is.
  function relight(hasHit) {
    const combat = now();
    const { layers, relight: needed } = styleNow().light;
    if (!hasHit || layersOf(combat.light) >= layers) {
      combat.pillars = 0;
      return;
    }
    combat.pillars += 1;
    if (combat.pillars < needed) {
      emit('light-gathers', { count: combat.pillars, needed });
      return;
    }
    combat.pillars = 0;
    combat.light = Math.min(layerSize() * layers, combat.light + layerSize());
    emit('light', { layers: layersOf(combat.light) });
  }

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

  // The guardians behind the hero strike along.
  function guardsStrike(cast, target) {
    for (let index = 0; index < styleNow().guards.count; index += 1) {
      fight.later('guardian', cast, GUARD_SECONDS + index * NEXT_GUARD_SECONDS, { index, targetId: target?.id ?? null });
    }
  }

  function tick(delta) {
    const { halo } = styleNow();
    const combat = now();
    // Whoever stops for that long has to begin again.
    if (combat.chainTimer === 0) combat.pillars = 0;
    if (!halo || !isLit()) return;
    combat.haloIn -= delta;
    if (combat.haloIn > EPSILON) return;
    combat.haloIn = halo.every;
    const near = fight.enemiesNear('hero', halo.radius);
    if (near.length === 0) return;
    emit('halo', { radius: halo.radius });
    for (const enemy of near) fight.hit(castOf({ slot: 'attack' }), enemy, { blow: halo, tick: true });
    healShare(halo.healPct, 'Burning Halo');
  }

  // --- a blow against the hero ---------------------------------------------------------

  // True when nothing comes of it: too bright to aim, or turned aside.
  function meetBlow({ attacker }) {
    const combat = now();
    const { answer, parry, ringing } = passives();
    const { bright } = styleNow();
    combat.blows += 1;
    const foe = attacker && !attacker.dead ? attacker : null;
    if (foe && bright && isLit() && distanceBetween(heroSpot(), positionOf(foe)) <= bright.radius && comesUp(combat.blows + BLIND_OFFSET, bright.chance)) {
      emit('blinded', { enemy: foe });
      if (bright.stun) fight.stun(foe, bright.stun);
      return true;
    }
    if (parry && comesUp(combat.blows, parry.chance)) {
      emit('parried', { enemy: foe });
      if (parry.stun && foe) fight.stun(foe, parry.stun);
      if (foe) fight.damageEnemy(foe, parry.damage, { source: 'hero', slot: 'attack', ability: fight.abilityFor('attack') });
      if (answer) {
        combat.extra = { harderPct: answer.harderPct };
        healShare(answer.healPct, 'Riposte');
      }
      return true;
    }
    if (foe && ringing && comesUp(combat.blows, ringing.chance)) {
      emit('ringing', { enemy: foe, radius: ringing.radius ?? 0 });
      for (const enemy of new Set([foe, ...ringing.radius ? fight.enemiesNear('hero', ringing.radius) : []])) fight.stun(enemy, ringing.stun);
    }
    return false;
  }
  const armorPct = () => passives().fortress?.pct ?? 0;

  // --- together ----------------------------------------------------------------------

  const MOVES = {
    perfect: strikePerfectly, moment: startMoment, charge, slam, giant: becomeGiant, pillar, hammer: throwHammer,
  };

  const EVENTS = {
    'slammed-down'(cast, { ids }) {
      const { plow } = styleNow();
      const down = plow ? ids.map(byId).filter(Boolean) : [];
      if (down.length === 0) return;
      emit('slammed-down', { enemies: down });
      for (const enemy of down) fight.hit(cast, enemy, { blow: plow });
    },
    'hammer-hits'(cast, { targetId }) {
      const target = byId(targetId);
      if (!target) return;
      emit('hammer-hits', { target });
      fight.hit(cast, target);
    },
    'hammer-turns'(cast, { line }) {
      const { length } = cast.ability;
      passBy(cast, line, (distance) => (length - distance) / HAMMER_SPEED);
    },
    guardian(cast, { index, targetId }) {
      const { guards } = styleNow();
      const target = byId(targetId) ?? fight.enemiesNear('hero', GUARD_REACH)[0];
      if (!guards || !target) return;
      emit('guardian-strikes', { target, index });
      for (const enemy of guards.radius ? fight.enemiesNear(target, guards.radius) : [target]) {
        fight.hit(cast, enemy, { blow: guards, tick: true, scale: 1 + (guards.harderPct ?? 0) });
      }
    },
  };

  // Whatever joins in with every blow of key 1.
  function followUp(cast, target) {
    if (isLit() && styleNow().guards) guardsStrike(cast, target);
    if (now().giant > 0) shakeFloor();
  }

  function forget() {
    const combat = now();
    const { abilities, loaned } = getKit();
    if (!styleNow().light) combat.light = 0;
    else combat.light = Math.min(combat.light, layerSize() * styleNow().light.layers);
    if (!loaned.perfect) combat.extra = null;
    if (abilities.skill1?.kind !== 'moment') combat.moment = 0;
    if (abilities.skill2?.kind !== 'giant') combat.giant = 0;
  }

  return {
    EVENTS,
    MOVES,
    absorb,
    armorPct,
    exposedPct,
    followUp,
    forget,
    // How many guardians stand behind the hero right now.
    guards: () => (isLit() ? styleNow().guards?.count ?? 0 : 0),
    harderPct,
    hastePct,
    isExtra,
    isSafe,
    layers: () => layersOf(now().light),
    // The same with a fraction, for how it looks.
    lightLeft: () => (isLit() ? now().light / layerSize() : 0),
    meetBlow,
    power,
    setOut,
    size: () => (now().giant > 0 ? GIANT_SIZE : 1),
    tick,
  };
}
