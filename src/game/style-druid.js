// The Druid's ways to fight: with thorns and roots, or as an animal. The wolf leaps from
// enemy to enemy, raves, and fights best alone. The raptor
// brings its enemies down, and hits those hardest. The bull runs through
// everyone with its horns, which is the charge of a Knight without the shield, see
// style-knight.js. styles.js says which move comes next, and combat.js owns the rules of
// a single blow, and those of changing shape. No THREE, no DOM.

import { isActive } from './companions.js';
import { distanceBetween, lineToward, turnToward } from './lines.js';

const EPSILON = 1e-9;
// From one enemy to the next. The bite falls when the animal arrives.
export const LEAP_SECONDS = 0.16;
// A leap ends right in front of its enemy.
const STOPS_BEFORE = 1.3;

export const createDruidState = () => ({
  // Leaps still to come: { left, next, done, bitten, slot, move, power }. `bitten` holds
  // the ids of everyone it has already been at.
  hunt: null,
  // How long the wolf still raves, and how many blows it has landed toward the next time.
  rage: 0,
  rageHits: 0,
  // Hooves in the ground: { left, stored, slot }, and how often the bull was hit lately.
  stand: null,
  red: 0,
  redTimer: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createDruidStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId, castOf,
}) {
  // Key 1 has to wait until the last leap, or until the hooves are out of the ground.
  const isBusy = () => Boolean(now().hunt || now().stand);

  // --- the pounce ------------------------------------------------------------------

  // Whoever is closest among those it has not been at yet.
  const nextPrey = ({ ability }) => (
    fight.enemiesNear('hero', ability.radius).find(({ id }) => !now().hunt.bitten.includes(id)) ?? null);

  function leap(cast, prey) {
    const { ability } = cast;
    const { hunt } = now();
    const from = heroSpot();
    const to = positionOf(prey);
    const reach = distanceBetween(from, to) - STOPS_BEFORE;
    hunt.left -= 1;
    hunt.next += ability.every;
    hunt.bitten.push(prey.id);
    emit('leaps', { ability, target: prey, from, index: hunt.done, seconds: LEAP_SECONDS });
    hunt.done += 1;
    const { x1, z1 } = lineToward(from, turnToward(from, to), Math.max(0, reach));
    if (reach > 0.3) field.moveHero(x1, z1);
    fight.later('leap-lands', cast, LEAP_SECONDS, { targetId: prey.id });
  }

  // The first leap goes for whoever it was meant for.
  function pounce(cast, target) {
    const { slot, move, power, ability } = cast;
    now().hunt = { left: ability.count, next: 0, done: 0, bitten: [], slot, move, power };
    leap(cast, target);
  }

  function tick(delta) {
    if (now().redTimer === 0) now().red = 0;
    tickStand(delta);
    if (now().chainTimer === 0) now().rageHits = 0;
    const { hunt } = now();
    if (!hunt) return;
    hunt.next -= delta;
    while (now().hunt?.next <= EPSILON) {
      const cast = castOf(hunt);
      const prey = cast.ability && hunt.left > 0 ? nextPrey(cast) : null;
      if (prey) leap(cast, prey);
      else now().hunt = null;
    }
  }

  // --- what the wolf knows ---------------------------------------------------------

  const passives = () => getKit().passives;

  // A few blows in a row bring on the frenzy, and every kill, but it never lasts longer
  // than so many seconds from now.
  function rave() {
    const { rage } = passives();
    const combat = now();
    combat.rageHits = 0;
    if (combat.rage === 0) emit('raving', {});
    combat.rage = Math.min(rage.most, combat.rage + rage.seconds);
  }

  // The hero has hurt somebody with teeth or claws.
  function bit(enemy, { source, slot, tick: isSmall }) {
    if (source !== 'hero' || slot === 'ultimate' || isSmall) return;
    const { ancientHunter, bloodThirst, rage } = passives();
    if (ancientHunter && enemy.boss && ['interrupt', 'signature'].includes(slot)) enemy.preyTimer = ancientHunter.bossSeconds;
    if (bloodThirst && getState().playerHp > 0) fight.trickle(getState().playerMaxHp * bloodThirst.healPct, 'Blood Thirst');
    const combat = now();
    if (!rage || slot !== 'attack' || combat.rage > 0) return;
    combat.rageHits += 1;
    if (combat.rageHits >= rage.hits) rave();
  }
  const killed = () => { if (passives().rage) rave(); };

  // Nobody at the hero's side, not even from the moon.
  const isAlone = () => !getState().companions.some(isActive);
  const lone = (what) => (passives().loneWolf && isAlone() ? passives().loneWolf[what] : 0);
  const isRaving = () => now().rage > 0 && Boolean(passives().rage);

  // --- what the raptor knows -------------------------------------------------------

  const isDown = (enemy) => enemy.stunTimer > 0 || enemy.rootTimer > 0 || enemy.preyTimer > 0;

  // How much harder this enemy is hit, which a T. rex does to bosses with key 1.
  function bonusAgainst(enemy, slot) {
    const { ancientHunter, kingSlayer } = passives();
    if (kingSlayer && enemy.boss && slot === 'attack') return kingSlayer.pct;
    if (!ancientHunter) return 0;
    const { pct, below, lowPct, downPct, most } = ancientHunter;
    const { playerHp, playerMaxHp } = getState();
    return Math.min(most, pct + (playerHp < playerMaxHp * below ? lowPct : 0) + (isDown(enemy) ? downPct : 0));
  }

  function weaknessOf(attacker) {
    const { primalFear } = passives();
    if (!primalFear || !attacker) return 0;
    return distanceBetween(positionOf('hero'), positionOf(attacker)) <= primalFear.radius ? primalFear.pct : 0;
  }

  // --- what the bull knows ---------------------------------------------------------

  // It does not move, hardly feels a thing, and remembers every blow.
  function stand({ slot, ability }) {
    now().stand = { left: ability.seconds, stored: 0, slot };
    emit('planted', { ability });
  }
  const standing = () => now().stand && fight.abilityFor(now().stand.slot);
  const isPlanted = () => now().stand !== null;

  function hurtBy(amount) {
    const { seeingRed } = passives();
    const combat = now();
    if (seeingRed) Object.assign(combat, { red: Math.min(seeingRed.most, combat.red + 1), redTimer: seeingRed.seconds });
    // As hard as it would have been.
    if (standing()) combat.stand.stored += amount / (1 - standing().armorPct);
  }

  function tickStand(delta) {
    const { stand: planted } = now();
    if (!planted) return;
    planted.left -= delta;
    if (planted.left > EPSILON) return;
    const cast = castOf({ slot: planted.slot });
    now().stand = null;
    if (!cast.ability) return;
    const { payback, most, radius } = cast.ability;
    const plus = Math.min(planted.stored * payback, getState().playerMaxHp * most);
    emit('paid-back', { ability: cast.ability, share: plus / (getState().playerMaxHp * most) });
    for (const enemy of fight.enemiesNear('hero', radius)) fight.hit(cast, enemy, { plus });
  }

  // The closer to its end, the harder to hurt.
  const stubborn = () => (passives().stubborn?.armorPct ?? 0) * (1 - getState().playerHp / getState().playerMaxHp);
  const seesRed = () => (passives().seeingRed?.pct ?? 0) * now().red;

  // --- the roots -------------------------------------------------------------------

  // They close over everyone around the enemy, and what they press out heals the hero.
  function crush(cast, target) {
    const { ability } = cast;
    const { x, z } = positionOf(target);
    emit('roots-crush', { ability, x, z, radius: ability.radius });
    for (const enemy of fight.enemiesNear(target, ability.radius)) fight.hit(cast, enemy);
    fight.healHero(getState().playerMaxHp * ability.healPct, ability.name);
  }

  const MOVES = { pounce, stand, crush };

  const EVENTS = {
    'leap-lands'(cast, { targetId }) {
      const target = byId(targetId);
      if (!target) return;
      emit('leap-lands', { ability: cast.ability, target });
      fight.hit(cast, target);
    },
  };

  function forget() {
    const { hunt } = now();
    if (hunt && !fight.abilityFor(hunt.slot, hunt.move)?.count) now().hunt = null;
    if (now().stand && fight.abilityFor(now().stand.slot)?.kind !== 'stand') now().stand = null;
  }

  return {
    EVENTS,
    MOVES,
    armorPct: () => 1 - [lone('armorPct'), passives().ancientScales?.armorPct ?? 0, stubborn(), standing()?.armorPct ?? 0].reduce((left, pct) => left * (1 - pct), 1),
    bit,
    bonusAgainst,
    // How quick key 1 can get, or null for no quicker than usual.
    fastest: () => (isRaving() ? passives().rage.fastest : null),
    forget,
    hastePct: () => (isRaving() ? passives().rage.hastePct : 0),
    hurtBy,
    isBusy,
    isPlanted,
    killed,
    power: () => lone('damagePct') + seesRed(),
    // A boss that a T. rex stares at takes its time.
    restPaceOf: (enemy) => (enemy.boss ? 1 / (1 + (passives().staredown?.pct ?? 0)) : 1),
    tick,
    weaknessOf,
  };
}
