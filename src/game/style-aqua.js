// The Aqua Master, one of the Beastmaster's three ways to fight: an electric ray that stuns,
// a shark that bites, and a dolphin that dives into a crowd. Every attack with key 1
// leaves the hero with a Charge, and the Storm Ray spends them all. styles.js says which
// move comes next, and combat.js owns the rules of a single blow. No THREE, no DOM.

import { distanceBetween, lineToward, turnToward } from './lines.js';

const EPSILON = 1e-9;
// How often the hero looks who is near.
const LOOK_SECONDS = 0.1;
export const MOST_CHARGES = 5;
// From the first ripple on the floor until the jaws close.
const BITE_SECONDS = 0.24;
const TORPEDO_SPEED = 30;
const GLIDE_SPEED = 16;
// How far a ray glides, and how far behind the hero it comes from.
const GLIDE_METERS = 22;
const GLIDE_BEHIND = 5;
// From the moment a dolphin breaks out of the ground until it comes down.
const DIVE_SECONDS = 0.6;
// After a ray or a dolphin that comes by itself, the next one waits this long, or the big
// one would hide the other.
const SEA_PAUSE_SECONDS = 2;
// Between the last shock and the explosion.
const OVERLOAD_SECONDS = 0.12;
const FALL_SECONDS = 0.32;
// The Storm Ray needs a moment to come down.
const STORM_COMES_SECONDS = 0.5;
// A shark that has eaten its fill is this many times as big.
const BIGGEST_SHARK = 1.9;

export const createAquaState = () => ({
  // Gathered with key 1, and spent by the Storm Ray.
  charges: 0,
  // Until the next ray, the next dolphin, and the next zap.
  rayWait: 0,
  diveWait: 0,
  zapWait: 0,
  // Until one of the two may come after the other, and how long each has waited for that.
  seaPause: 0,
  isSeaAwake: false,
  rayLate: 0,
  diveLate: 0,
  // Shots since the last one that was a shark, and attacks since the last trident.
  dryShots: 0,
  waves: 0,
  aquaPeekIn: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createAquaStyles({
  getState, getKit, positionOf, emit, fight, now, heroSpot, byId, castOf,
}) {
  const passives = () => getKit().passives;
  const isBig = ({ boss, tough }) => Boolean(boss || tough);
  // What the animals do by themselves is no blow of key 1, but it grows with it.
  const seaCast = () => castOf({ slot: 'attack' });
  const awake = () => fight.enemiesNear('hero', Infinity).filter((enemy) => enemy.awake);
  const nearest = () => fight.enemiesNear('hero', Infinity)[0] ?? null;

  // --- Charges -------------------------------------------------------------------------

  // Whether there is anything to do with them.
  const hasCharges = () => Boolean(getKit().style.moves.bite || passives().charged || getKit().abilities.skill2?.kind === 'stormRay');
  const mostCharges = () => passives().charged?.most ?? MOST_CHARGES;

  function gainCharge() {
    const combat = now();
    if (!hasCharges()) return;
    if (combat.charges >= mostCharges()) {
      // Whoever is full has some left for their wounds.
      const { charged } = passives();
      if (charged?.healPct) fight.trickle(getState().playerMaxHp * charged.healPct, 'Charged Up');
      return;
    }
    combat.charges += 1;
    if (combat.charges === mostCharges()) emit('fully-charged', { charges: combat.charges });
  }

  // --- a shock -------------------------------------------------------------------------

  // Every hit by an animal of the sea. So many of them on the same enemy explode, whether
  // or not that enemy lives to see it.
  function shock(cast, enemy, options) {
    const { overload } = passives();
    if (overload) {
      enemy.shocks += 1;
      if (enemy.shocks >= overload.after) {
        enemy.shocks = 0;
        const { x, z } = positionOf(enemy);
        fight.later('overloads', seaCast(), OVERLOAD_SECONDS, { x, z });
      }
    }
    fight.hit(cast, enemy, options);
  }

  // --- the shark -----------------------------------------------------------------------

  // How far a Megalodon has come, from 0 to 1.
  function grown() {
    const { megalodon } = passives();
    return megalodon ? Math.min(1, fight.killCount() / megalodon.most) : 0;
  }
  const sharkSize = () => 1 + (BIGGEST_SHARK - 1) * grown();

  function sharkBites(cast, enemy, options = {}) {
    const { megalodon } = passives();
    // In Jaws of the Storm that is up to the greatest of all sharks.
    const isSwallowed = Boolean(megalodon?.swallows) && !fight.isSparing() && !isBig(enemy) && !(enemy.shield > 0) && enemy.hp < enemy.maxHp * megalodon.swallows;
    if (isSwallowed) emit('swallowed', { target: enemy });
    shock(cast, enemy, {
      ...options, scale: 1 + (megalodon ? megalodon.pct * megalodon.most * grown() : 0), atLeast: isSwallowed ? enemy.hp : 0,
    });
  }

  // Out of the ground in front of the hero, and through everyone there.
  function bite(cast, target) {
    const aim = target?.dead === false ? target : nearest();
    if (!aim) return;
    const { ability } = cast;
    const line = lineToward(heroSpot(), turnToward(heroSpot(), positionOf(aim)), ability.length);
    emit('shark-bites', { ability, line, seconds: BITE_SECONDS, size: sharkSize() });
    fight.later('jaws-close', cast, BITE_SECONDS, line);
  }

  // Whether this shot is a shark instead. It counts, so it may be asked only once for each.
  function isTorpedo({ slot, ability, echo }) {
    const { torpedo } = passives();
    if (!torpedo || echo || slot !== 'attack' || ability.kind !== 'bolt' || ability.family !== 'shot') return false;
    const combat = now();
    combat.dryShots += 1;
    if (combat.dryShots < torpedo.every) return false;
    combat.dryShots = 0;
    return true;
  }

  function sendTorpedo(cast, target) {
    const { torpedo } = passives();
    const hero = heroSpot();
    const line = lineToward(hero, turnToward(hero, positionOf(target)), torpedo.length);
    emit('torpedo', { line, width: torpedo.width, seconds: torpedo.length / TORPEDO_SPEED, size: sharkSize() });
    for (const enemy of fight.enemiesAlong(line, torpedo.width)) {
      fight.later('torpedo-through', seaCast(), distanceBetween(hero, positionOf(enemy)) / TORPEDO_SPEED, { targetId: enemy.id });
    }
  }

  // --- the ray ------------------------------------------------------------------------

  // From behind the hero, and over whoever they are fighting.
  function glide(prey) {
    const { stunRay } = passives();
    const hero = heroSpot();
    const turn = turnToward(hero, positionOf(prey));
    const from = { x: hero.x - Math.sin(turn) * GLIDE_BEHIND, z: hero.z - Math.cos(turn) * GLIDE_BEHIND };
    const line = lineToward(from, turn, GLIDE_METERS);
    emit('ray-glides', { line, width: stunRay.width, seconds: GLIDE_METERS / GLIDE_SPEED });
    for (const enemy of fight.enemiesAlong(line, stunRay.width)) {
      const { x, z } = positionOf(enemy);
      const along = Math.max(0, (x - from.x) * Math.sin(turn) + (z - from.z) * Math.cos(turn));
      fight.later('ray-passes', seaCast(), along / GLIDE_SPEED, { targetId: enemy.id });
    }
  }

  // Over the whole room, for longer with every Charge it takes along.
  function callStormRay(cast) {
    const { ability } = cast;
    const combat = now();
    const { charges } = combat;
    combat.charges = 0;
    const seconds = ability.seconds + ability.perCharge * charges;
    const power = cast.power * (1 + (ability.chargePct ?? 0) * charges);
    emit('storm-ray', { ability, charges, comes: STORM_COMES_SECONDS, seconds: STORM_COMES_SECONDS + seconds });
    for (let index = 0; index < Math.round(seconds / ability.every); index += 1) {
      fight.later('storm-ray-strikes', { ...cast, power }, STORM_COMES_SECONDS + index * ability.every, { index });
    }
  }

  // --- the dolphin ----------------------------------------------------------------------

  // Onto whoever has the most others around them, or else whoever is closest. It starts
  // `from` the hero's side, or from where it has just come down.
  function dive(enemies, { from = heroSpot(), number = 1 } = {}) {
    const { dive: { radius } } = passives();
    let [target, most] = [null, 0];
    for (const enemy of enemies) {
      const crowd = fight.enemiesNear(enemy, radius).length;
      if (crowd > most) [target, most] = [enemy, crowd];
    }
    const { x, z } = positionOf(target);
    emit('dolphin-dives', { target, from: { x: from.x, z: from.z }, seconds: DIVE_SECONDS });
    fight.later('dolphin-lands', seaCast(), DIVE_SECONDS, { targetId: target.id, x, z, number });
  }

  // --- the trident ----------------------------------------------------------------------

  // Key 1 has gone off once more, and now and then the sea answers.
  function followUp({ slot, echo }, target) {
    if (slot !== 'attack' || echo) return;
    gainCharge();
    const { trident } = passives();
    if (!trident) return;
    const combat = now();
    combat.waves += 1;
    const aim = target?.dead === false ? target : nearest();
    if (combat.waves < trident.every || !aim) return;
    combat.waves = 0;
    const { x, z } = positionOf(aim);
    emit('trident-falls', { x, z, seconds: FALL_SECONDS, radius: trident.radius });
    fight.later('trident-lands', seaCast(), FALL_SECONDS, { x, z });
  }

  // --- time goes by ---------------------------------------------------------------------

  // Whether it is time for the ray or the dolphin. Whoever had to wait for the other comes
  // that much sooner the next time, so that both keep their pace.
  function takesTurn(wait, late, every) {
    const combat = now();
    if (combat[wait] > 0) return false;
    if (combat.seaPause > 0) {
      combat[late] += LOOK_SECONDS;
      return false;
    }
    combat[wait] = every - combat[late];
    combat[late] = 0;
    combat.seaPause = SEA_PAUSE_SECONDS;
    return true;
  }

  // What the animals do by themselves, as long as there is somebody to fight.
  function swimOn() {
    const combat = now();
    const { stunRay, dive: diving, rayGuard } = passives();
    if (!stunRay && !diving && !rayGuard) return;
    const enemies = awake();
    if (enemies.length === 0) {
      combat.isSeaAwake = false;
      return;
    }
    if (stunRay && takesTurn('rayWait', 'rayLate', stunRay.every)) {
      // When a fight begins both are ready, and the dolphin comes half a beat later.
      if (diving && !combat.isSeaAwake) combat.diveWait = Math.max(combat.diveWait, diving.every / 2);
      // Whoever the hero is fighting, or else whoever is closest.
      glide(enemies.find(({ id }) => id === combat.streakId) ?? enemies[0]);
    }
    if (diving && takesTurn('diveWait', 'diveLate', diving.every)) dive(enemies);
    combat.isSeaAwake = true;
    if (rayGuard && combat.zapWait === 0) {
      const near = enemies.filter((enemy) => distanceBetween(heroSpot(), positionOf(enemy)) <= rayGuard.radius);
      if (near.length === 0) return;
      combat.zapWait = rayGuard.every;
      emit('ray-zaps', { enemies: near });
      for (const enemy of near) shock(seaCast(), enemy, { blow: rayGuard, tick: true });
    }
  }

  function tick(delta) {
    const combat = now();
    combat.aquaPeekIn -= delta;
    if (combat.aquaPeekIn > EPSILON) return;
    combat.aquaPeekIn = LOOK_SECONDS;
    swimOn();
  }

  // --- a blow against the hero ----------------------------------------------------------

  // The small ray takes one for the hero, and then needs a rest. True when it did.
  function meetBlow({ attacker }) {
    const { rayGuard } = passives();
    const combat = now();
    if (!rayGuard?.saves || combat.rayRest > 0) return false;
    combat.rayRest = rayGuard.saves;
    emit('ray-saves', { enemy: attacker && !attacker.dead ? attacker : null });
    return true;
  }

  // --- together -------------------------------------------------------------------------

  const MOVES = { sharkBite: bite, stormRay: callStormRay };

  // Whatever was still on its way when its skill was taken back comes to nothing.
  const EVENTS = {
    'jaws-close'(cast, { x0, z0, x1, z1 }) {
      const enemies = fight.enemiesAlong({ x0, z0, x1, z1 }, cast.ability.width);
      emit('jaws-close', { enemies });
      for (const enemy of enemies) sharkBites(cast, enemy);
    },
    'torpedo-through'(cast, { targetId }) {
      const { torpedo } = passives();
      const target = byId(targetId);
      if (!torpedo || !target) return;
      emit('torpedo-through', { target });
      sharkBites(cast, target, { blow: torpedo });
    },
    'ray-passes'(cast, { targetId }) {
      const { stunRay } = passives();
      const target = byId(targetId);
      if (!stunRay || !target) return;
      emit('ray-passes', { target });
      shock(cast, target, { blow: stunRay, tick: true });
    },
    'dolphin-lands'(cast, { targetId, x, z, number }) {
      const { dive: landing } = passives();
      if (!landing) return;
      // It follows whoever it is after, and comes down where they were if they are gone.
      const target = byId(targetId);
      const spot = target ? positionOf(target) : { x, z };
      const wet = fight.enemiesNear({ x: spot.x, z: spot.z }, landing.radius);
      emit('dolphin-lands', { x: spot.x, z: spot.z, radius: landing.radius, enemies: wet });
      for (const enemy of wet) {
        // Whoever is wet through hits more weakly, too.
        if (landing.weakPct) enemy.soakedTimer = enemy.boss ? landing.expose.warden : landing.expose.seconds;
        shock(cast, enemy, { blow: landing, tick: true });
      }
      if (number >= (landing.dives ?? 1)) return;
      // On to those who are still dry, if there are any.
      const left = awake();
      const dry = left.filter((enemy) => !wet.includes(enemy));
      if (left.length > 0) dive(dry.length > 0 ? dry : left, { from: { x: spot.x, z: spot.z }, number: number + 1 });
    },
    'storm-ray-strikes'(cast, { index }) {
      const enemies = fight.living();
      emit('storm-ray-strikes', { enemies, index });
      for (const enemy of enemies) shock(cast, enemy, { tick: true });
    },
    overloads(cast, { x, z }) {
      const { overload } = passives();
      if (!overload) return;
      emit('overloads', { x, z, radius: overload.radius });
      if (overload.healPct) fight.healHero(getState().playerMaxHp * overload.healPct, 'Overload');
      for (const enemy of fight.enemiesNear({ x, z }, overload.radius)) fight.hit(cast, enemy, { blow: overload, tick: true });
    },
    'trident-lands'(cast, { x, z }) {
      const { trident } = passives();
      if (!trident) return;
      emit('trident-lands', { x, z, radius: trident.radius });
      for (const enemy of fight.enemiesNear({ x, z }, trident.radius)) fight.hit(cast, enemy, { blow: trident });
    },
  };

  function forget() {
    const combat = now();
    combat.charges = hasCharges() ? Math.min(combat.charges, mostCharges()) : 0;
    if (!passives().overload) for (const enemy of fight.living()) enemy.shocks = 0;
  }

  return {
    EVENTS,
    MOVES,
    meetBlow,
    weaknessOf: (attacker) => (attacker?.soakedTimer > 0 ? passives().dive?.weakPct ?? 0 : 0),
    armorPct: () => passives().rayGuard?.armorPct ?? 0,
    // Whoever is full of lightning feels every blow more.
    exposedPct: () => (getKit().style.charge?.exposedPct ?? 0) * now().charges,
    followUp,
    forget,
    isTorpedo,
    power: () => (passives().charged?.pct ?? 0) * now().charges,
    sendTorpedo,
    sharkSize,
    // The share of a blow that goes right through a shield.
    throughShields: () => Math.min(1, (passives().charged?.through ?? 0) * now().charges),
    tick,
  };
}
