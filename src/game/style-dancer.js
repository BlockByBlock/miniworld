// How a Blade Dancer fights: cut, cut, and a leap that spins through everybody around and pulls
// one of them up. What they know comes with that third hit, and while another way leads, with its
// third hit. style-rogue.js has what every Rogue shares, and combat.js owns the rules of a
// single blow. No THREE, no DOM.

import { isActive } from './companions.js';
import { distanceBetween, pointAlong, turnToward } from './lines.js';
import { BESIDE, byLuck } from './style-rogue.js';

const EPSILON = 1e-9;
// How long somebody is in the air before they come down.
export const LIFT_SECONDS = 0.38;
// How far the thrown one flies, at most, to fall on somebody else.
const THROW_METERS = 4;
const AGAIN_SECONDS = 0.45;
// From one spin to the next enemy.
const ENCORE_REACH = 9;
const SWEEP_AGAIN_SECONDS = 0.22;
// The hero stands this close to somebody already.
const CLOSE = 1.7;

export const createDancerState = () => ({
  // Third hits that could come twice, and whether this one does.
  steps: 0,
  isAgain: false,
  // Seconds until the next heavy blow is only half as bad.
  feintWait: 0,
  lotusWait: 0,
  // How long nothing can hurt the hero, because they spin.
  spinTimer: 0,
  // Hits with key 1, and third hits, each counted for what they can bring.
  swings: 0,
  spins: 0,
  copies: 0,
  // Leaps from enemy to enemy that are still to come: { left, next, seen, targetId, slot, move, power }.
  waltz: null,
});

// `core` is what styles.js shares with every hero's styles, and `afterThird(cast, target)` is
// what the third hit brings.
export function createDancerStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId, castOf, comesUp, blinkTo, afterThird,
}) {
  const passives = () => getKit().passives;
  const awakeWithin = (reach) => fight.enemiesNear('hero', reach).filter(({ awake }) => awake);

  // --- the third hit ------------------------------------------------------------------

  // Where the hero lands beside an enemy.
  function landingBy(target) {
    const from = heroSpot();
    const spot = positionOf(target);
    if (distanceBetween(from, spot) <= CLOSE) return from;
    const { x, z } = pointAlong(spot, turnToward(spot, from), BESIDE);
    return field.freeSpot(x, z);
  }

  // From the leap on, and not only from the blow.
  function setOut(move) {
    if (move?.kind === 'risingSpin') now().spinTimer = move.windup + LIFT_SECONDS;
  }

  function spin(cast, target, nth = 0) {
    const { ability } = cast;
    now().spinTimer = LIFT_SECONDS;
    const from = heroSpot();
    const landing = landingBy(target);
    if (landing !== from) field.moveHero(landing.x, landing.z);
    field.turnHero(turnToward(landing, positionOf(target)));
    plantLotus(cast, from);
    const isLifted = !target.boss;
    emit('rising-spin', { ability, target, isLifted, nth, x: landing.x, z: landing.z });
    const bonus = nth * (passives().encore?.growsPct ?? 0);
    const caught = new Set([target, ...fight.enemiesNear(landing, ability.radius)]);
    for (const enemy of caught) fight.hit(cast, enemy, { bonus });
    if (isLifted && !target.dead) fight.stun(target, ability.lifts);
    afterThird(cast, target);
    callEncore(cast, target, nth);
    callTroupe();
  }

  // Every spin has the same chance of another one, until there were enough in a row.
  function callEncore(cast, target, nth) {
    const { encore } = passives();
    if (!encore || nth >= encore.most) return;
    now().spins += 1;
    if (byLuck(now().spins, encore.chance)) fight.later('encoreSpin', cast, AGAIN_SECONDS, { targetId: target.id, nth: nth + 1 });
  }

  // For somebody new first, and else for the same one again.
  function spinAgain(cast, { targetId, nth }) {
    const near = awakeWithin(ENCORE_REACH);
    const target = near.find(({ id }) => id !== targetId) ?? byId(targetId);
    if (!target) return;
    emit('encore-spin', { target, nth });
    spin(cast, target, nth);
  }

  // --- what comes with it ----------------------------------------------------------------

  // Whoever was lifted comes down on somebody else. Nobody lifts a boss, so the hero comes
  // down on it instead.
  function comeDown(cast, { targetId, x, z, isLifted }) {
    const { throwDown } = passives();
    if (!throwDown) return;
    const target = byId(targetId);
    let spot = target ? positionOf(target) : { x, z };
    if (target && isLifted) {
      const other = fight.enemiesNear(target, THROW_METERS, target)[0];
      if (other) field.pushEnemy(target, positionOf(other).x - spot.x, positionOf(other).z - spot.z);
      spot = positionOf(target);
    }
    spot = { x: spot.x, z: spot.z };
    emit('thrown-down', { ...spot, radius: throwDown.radius, target });
    for (const enemy of fight.enemiesNear(spot, throwDown.radius)) fight.hit(cast, enemy, { blow: throwDown });
  }

  // After any third hit, whoever leads.
  function follow(cast, target) {
    const { lightFeet, throwDown } = passives();
    if (throwDown) {
      const { x, z } = positionOf(target);
      fight.later('throwDown', cast, LIFT_SECONDS, { targetId: target.id, x, z, isLifted: cast.ability.kind === 'risingSpin' && !target.boss });
    }
    // Not for the spins that come by themselves.
    if (!lightFeet || now().taken?.move !== cast.move) return;
    now().steps += 1;
    if (!byLuck(now().steps, lightFeet.chance)) return;
    now().isAgain = true;
    emit('third-again', { target });
    if (lightFeet.stumble && !target.dead) fight.stun(target, lightFeet.stumble);
  }

  // Whether the move that is just over comes next, too.
  function takeAgain() {
    const { isAgain } = now();
    now().isAgain = false;
    return isAgain;
  }

  // It grows where the hero took off, and whoever strikes at it is poisoned.
  function plantLotus(cast, { x, z }) {
    const { lotus } = passives();
    if (!lotus || now().lotusWait > 0) return;
    now().lotusWait = lotus.seconds + lotus.wait;
    const flower = fight.callBeast(lotus.kind, lotus.seconds);
    field.putCompanion(flower, x, z);
    emit('lotus', { x, z, seconds: lotus.seconds });
  }

  function companionStruck({ kind }, { attacker }) {
    const { lotus } = passives();
    if (!lotus || kind !== lotus.kind || !attacker || attacker.dead) return;
    fight.wound(attacker, 'poison', lotus.poison);
    emit('poisoned', { enemy: attacker });
  }

  // Its petals fly out when it is over, whether somebody cut it down or not.
  function companionGone(companion) {
    const { lotus } = passives();
    if (!lotus?.petals || companion.kind !== lotus.kind) return;
    const { x, z } = positionOf(companion);
    emit('petals', { x, z, radius: lotus.petals.radius });
    fight.strikeAt(castOf({ slot: 'attack' }), { x, z }, lotus.petals);
  }

  function callTroupe() {
    const { troupe } = passives();
    if (!troupe) return;
    const combat = now();
    combat.copies += 1;
    if (!comesUp(combat.copies, troupe.chance)) return;
    const here = getState().companions.filter((companion) => companion.kind === troupe.kind && isActive(companion));
    if (here.length >= troupe.most) return;
    fight.callBeast(troupe.kind, troupe.seconds);
    emit('troupe', {});
  }

  // --- key 1 ------------------------------------------------------------------------------

  // Now and then a hit goes on in a wide crescent, more often the more there are to cut.
  function sweepOn(cast) {
    const { crescendo } = passives();
    if (!crescendo) return;
    const near = fight.enemiesNear('hero', crescendo.radius);
    const combat = now();
    combat.swings += 1;
    if (!comesUp(combat.swings, Math.min(crescendo.most, crescendo.chance + crescendo.crowd * (near.length - 1)))) return;
    crescent(cast);
    if (crescendo.again) fight.later('crescent', cast, SWEEP_AGAIN_SECONDS, { isBack: true });
  }

  function crescent(cast, { isBack = false } = {}) {
    const { crescendo } = passives();
    if (!crescendo) return;
    emit('crescent', { radius: crescendo.radius, isBack });
    for (const enemy of fight.enemiesNear('hero', crescendo.radius)) fight.hit(cast, enemy, { blow: crescendo, tick: true });
  }

  // --- the waltz ---------------------------------------------------------------------------

  function endWaltz() {
    const { waltz } = now();
    now().waltz = null;
    const cast = castOf(waltz);
    const { finale } = cast.ability;
    emit('waltz-over', { ability: cast.ability, radius: finale?.radius ?? 0 });
    if (finale) for (const enemy of fight.enemiesNear('hero', finale.radius)) fight.hit(cast, enemy, { blow: finale });
  }

  function leapOn() {
    const { waltz } = now();
    const cast = castOf(waltz);
    const near = awakeWithin(cast.ability.lunge);
    const first = waltz.targetId === null ? null : byId(waltz.targetId);
    const target = first ?? near.find(({ id }) => !waltz.seen.includes(id)) ?? near.at(-1);
    waltz.targetId = null;
    if (!target) {
      endWaltz();
      return;
    }
    // Once everybody had a turn, it starts over.
    if (!waltz.seen.includes(target.id)) waltz.seen.push(target.id);
    else if (near.length > 1) waltz.seen = [target.id];
    const spot = positionOf(target);
    // To the far side of them, and so right through.
    const { x, z } = pointAlong(spot, turnToward(heroSpot(), spot), BESIDE);
    const landing = field.freeSpot(x, z);
    emit('waltz-leap', { ability: cast.ability, target, from: heroSpot(), to: landing });
    blinkTo(landing, target);
    waltz.next += cast.ability.every;
    waltz.left -= 1;
    fight.hit(cast, target);
    if (now().waltz?.left <= 0) endWaltz();
  }

  const MOVES = {
    risingSpin: (cast, target) => spin(cast, target),
    bladeWaltz({ slot, move, power, ability }, target) {
      now().waltz = { left: ability.count, next: 0, seen: [], targetId: target.id, slot, move, power };
      emit('waltz', { ability });
    },
  };
  const EVENTS = { encoreSpin: spinAgain, throwDown: comeDown, crescent };

  // --- blows against the hero ---------------------------------------------------------------

  // A feint that is learned well lets nothing through.
  function meetBlow(info) {
    const { feint } = passives();
    const combat = now();
    if (feint?.pct !== 1 || !isHeavy(info) || combat.feintWait > 0) return false;
    combat.feintWait = feint.every;
    emit('feinted', { share: 1 });
    return true;
  }

  const isHeavy = ({ attacker, isMark }) => Boolean(isMark || attacker?.boss);

  // How much of a blow gets through.
  function pastFeint(info) {
    const { feint } = passives();
    if (!feint || feint.pct === 1 || !isHeavy(info) || now().feintWait > 0) return 1;
    now().feintWait = feint.every;
    emit('feinted', { share: feint.pct });
    return 1 - feint.pct;
  }

  // --- together -------------------------------------------------------------------------------

  // With only one enemy near, there is nobody else to look at.
  const isFinale = () => Boolean(passives().grandFinale) && awakeWithin(passives().grandFinale.radius).length === 1;
  const power = () => (isFinale() ? passives().grandFinale.pct : 0);
  const armorPct = () => (isFinale() ? passives().grandFinale.armorPct : 0);

  function tick(delta) {
    const { waltz } = now();
    if (!waltz) return;
    waltz.next -= delta;
    while (now().waltz?.next <= EPSILON) leapOn();
  }

  function forget() {
    const combat = now();
    if (combat.waltz && getKit().abilities[combat.waltz.slot]?.kind !== 'bladeWaltz') combat.waltz = null;
  }

  return {
    EVENTS,
    MOVES,
    armorPct,
    companionGone,
    companionStruck,
    follow,
    followUp: (cast) => sweepOn(cast),
    forget,
    hastePct: () => passives().lightFeet?.hastePct ?? 0,
    isBusy: () => now().waltz !== null,
    isSafe: () => now().waltz !== null || now().spinTimer > 0,
    meetBlow,
    pastFeint,
    power,
    setOut,
    takeAgain,
    tick,
  };
}
