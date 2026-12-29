// What a skill leaves behind: a zone on the floor for a while, or something that
// is still about to happen. combat.js owns the rules of a single blow; this module
// says when and where the next ones fall.
//
// Zones and events live in state.combat as plain data, so a run can be saved in
// the middle of them. Neither holds an ability, only its slot, because a skill
// can change while its effect is still going on.

import { nearestTo } from './companions.js';
import {
  BODY_RADIUS, distanceBetween, distanceToLine, lineToward, pointAlong, turnToward,
} from './lines.js';

const EPSILON = 1e-9;
const METEOR_FALL_SECONDS = 0.45;
// How fast a zone goes after its target, and where a pull lets go.
const CHASE_SPEED = 5.5;
const PULL_STOPS = 0.7;
// Fire on the same spot keeps one patch burning instead of piling up.
const SAME_SPOT = 1.6;
// A zone's last blow is still the spell itself, with what makes that stronger.
const SPELL_TRAITS = ['damagePct', 'vsFrozenPct', 'thaw'];

// What each kind of event needs its ability to have, so that nothing goes on once
// the skill behind it is gone.
const EVENT_NEEDS = {
  return: 'returnsAfter', lodge: 'lodge', chase: 'chase', spikes: 'spikes', flurry: 'flurry', hunt: 'hunts',
  aftershock: 'aftershock', nova: 'shell',
};

// fight  what combat.js offers: { abilityFor, living, enemiesNear, enemiesAlong,
//        whoIs, hit, strikeAt, freeze, release, burst, pounce, healHero, aim }
export function createLasting({ getState, getKit, positionOf, field, emit, fight }) {
  const zonesNow = () => getState().combat.zones;

  // --- what is about to happen -------------------------------------------------

  // `cast` is the use of an ability it belongs to.
  function later(type, { slot, power, from }, seconds, details = {}) {
    getState().combat.pending.push({ type, slot, power, from, in: seconds, ...details });
  }

  function tickPending(delta) {
    const { combat } = getState();
    if (combat.pending.length === 0) return;
    for (const event of combat.pending) event.in -= delta;
    const due = combat.pending.filter((event) => event.in <= EPSILON);
    combat.pending = combat.pending.filter((event) => event.in > EPSILON);
    for (const event of due) happen(event);
  }

  const byId = (id) => fight.living().find((enemy) => enemy.id === id) ?? null;
  const closestTo = (point) => nearestTo(point, fight.living(), positionOf);

  // The line from where something lies back to the hero, and whoever is on it.
  function comeBack(cast, { x, z }, options) {
    const { slot, ability } = cast;
    const hero = positionOf('hero');
    const line = { x0: x, z0: z, x1: hero.x, z1: hero.z };
    emit('line-back', { slot, ability, line });
    for (const enemy of fight.enemiesAlong(line, ability.width)) fight.hit(cast, enemy, options);
  }

  function happen(event) {
    const { slot, power, from } = event;
    const ability = fight.abilityFor(slot);
    if (!ability) return;
    const cast = { slot, ability, power, from, echo: false };
    const here = { x: event.x, z: event.z };
    switch (event.type) {
      // It comes back to wherever the hero is now.
      case 'return':
        comeBack(cast, { x: event.line.x1, z: event.line.z1 });
        break;
      case 'lodge': {
        const target = byId(event.targetId);
        comeBack(cast, target ? positionOf(target) : here, { statuses: false });
        break;
      }
      case 'chase': {
        const target = byId(event.targetId) ?? closestTo(here);
        if (!target) break;
        const line = lineToward(here, turnToward(here, positionOf(target)), ability.chase.length);
        emit('lines', { slot, ability, lines: [line], chasing: true });
        for (const enemy of fight.enemiesAlong(line, ability.width)) fight.hit(cast, enemy);
        if (event.left > 1) later('chase', cast, ability.chase.every, { left: event.left - 1, targetId: target.id, x: line.x1, z: line.z1 });
        break;
      }
      // Both are a blow that falls on a spot, named like the part of the ability.
      case 'spikes':
      case 'aftershock': {
        const blow = ability[event.type];
        emit(event.type, { slot, ability, ...here, radius: blow.radius });
        fight.strikeAt(cast, here, blow);
        break;
      }
      case 'flurry': {
        const target = byId(event.targetId);
        if (!target) break;
        emit('flurry', { slot, ability, target, index: event.index });
        fight.hit(cast, target);
        break;
      }
      case 'knell': {
        const target = byId(event.targetId);
        if (!target) break;
        emit('knell', { slot, ability, target });
        fight.hit(cast, target, { scale: event.scale });
        break;
      }
      case 'hunt': {
        const target = closestTo(here);
        if (target) fight.pounce(cast, target, event.left);
        break;
      }
      case 'nova':
        emit('nova', { slot, ability });
        fight.burst(cast);
        break;
      case 'meteor': {
        const meteor = ability[event.part];
        const near = fight.enemiesNear('hero', Infinity).slice(0, 6);
        if (!meteor || near.length === 0) break;
        // Each falls on someone else, the first on whoever the spell was meant for,
        // and can be seen coming.
        const target = (event.index === 0 && byId(event.targetId)) || near[event.index % near.length];
        const { x, z } = positionOf(target);
        const seconds = meteor.fall ?? METEOR_FALL_SECONDS;
        emit('meteor-falling', { slot, ability, x, z, seconds, radius: meteor.radius });
        later('meteor-lands', cast, seconds, { x, z, part: event.part });
        break;
      }
      case 'meteor-lands': {
        const meteor = ability[event.part];
        if (!meteor) break;
        emit('meteor-landed', { slot, ability, ...here, radius: meteor.radius });
        fight.strikeAt(cast, here, meteor);
        break;
      }
      case 'echo': {
        // Whoever was to repeat the spell may be gone.
        if (!fight.whoIs(from)) break;
        fight.release(slot, byId(event.targetId) ?? fight.aim(slot), { echo: true, power, from });
        break;
      }
      default:
        throw new Error(`Unknown event "${event.type}".`);
    }
  }

  // Nobody is left to hold on to: the axe drops out at once.
  function dropLodged(enemy) {
    for (const event of getState().combat.pending) {
      if (event.type !== 'lodge' || event.targetId !== enemy.id) continue;
      const { x, z } = positionOf(enemy);
      Object.assign(event, { x, z, in: 0 });
    }
  }

  // --- zones -------------------------------------------------------------------

  // A zone follows its ability, or one part of it, such as the spin of a cleave.
  function rulesOf({ slot, part }) {
    const ability = fight.abilityFor(slot);
    if (!part) return ability?.kind === 'zone' ? ability : null;
    return ability?.[part] ? { radius: ability.radius, ...ability[part] } : null;
  }

  function placeZone(cast, { x, z }, { part = null, turn = 0, follow = null, targetId = null } = {}) {
    const { combat } = getState();
    const { slot, power, from } = cast;
    const rules = rulesOf({ slot, part });
    const same = part === 'scorch' && zonesNow().find((zone) => zone.part === part && Math.hypot(zone.x - x, zone.z - z) < SAME_SPOT);
    if (same) {
      same.remaining = rules.seconds;
      return same;
    }
    combat.summonCount += 1;
    const zone = {
      id: combat.summonCount, slot, part, power, from, x, z, turn, follow, targetId,
      remaining: rules.seconds, every: rules.every, next: rules.every,
      // How many it has caught, and how long the hero has stayed in it.
      caught: 0, held: 0,
      again: rules.impact?.again ?? null,
    };
    combat.zones.push(zone);
    emit('zone', { zone, ability: cast.ability, rules });
    // A trap is sprung at once.
    if (rules.snare) stepZone(zone, rules);
    return zone;
  }

  function isInside(entity, zone, { length, radius }) {
    const point = positionOf(entity);
    if (length) {
      // A wall stands across the way the hero was facing.
      const start = pointAlong(zone, zone.turn + Math.PI / 2, -length / 2);
      return distanceToLine(point, lineToward(start, zone.turn + Math.PI / 2, length)) <= radius + BODY_RADIUS;
    }
    return distanceBetween(point, zone) <= radius;
  }

  const castOf = ({ slot, power, from }) => ({ slot, power, from, ability: fight.abilityFor(slot), echo: false });

  function stepZone(zone, rules) {
    const cast = castOf(zone);
    const near = fight.living();
    const inside = near.filter((enemy) => isInside(enemy, zone, rules));
    if (rules.damage) {
      for (const enemy of inside) {
        const held = rules.snare && zone.caught < rules.snare.count && !(enemy.stunTimer > 0);
        if (held) zone.caught += 1;
        const blow = { ...rules, stun: held ? rules.snare : undefined, freeze: undefined, interrupts: false };
        fight.hit(cast, enemy, { blow, tick: true });
      }
    }
    if (rules.chill) {
      for (const enemy of near) {
        if (enemy.frozenTimer > 0) enemy.chill = 0;
        else if (inside.includes(enemy)) enemy.chill += zone.every;
        // Another storm may still have them.
        else if (!zonesNow().some((other) => rulesOf(other)?.chill && isInside(enemy, other, rulesOf(other)))) enemy.chill = 0;
        if (enemy.chill < rules.chill.after - EPSILON) continue;
        enemy.chill = 0;
        fight.freeze(enemy, rules.chill);
      }
    }
    if (rules.blades) throwBlades(zone, rules.blades);
    if (rules.healPct && isInside('hero', zone, rules)) fight.healHero(getState().playerMaxHp * rules.healPct, cast.ability.name);
  }

  // They fly out in all directions, and each time through the widest gap that is left.
  function throwBlades(zone, blades) {
    const cast = castOf(zone);
    zone.turn += ((Math.PI * 2) / blades.count) * 0.6180339887;
    const lines = Array.from({ length: blades.count }, (_, index) => (
      lineToward(zone, zone.turn + (index / blades.count) * Math.PI * 2, blades.length)));
    emit('blades', { slot: zone.slot, ability: cast.ability, lines });
    const struck = new Set(lines.flatMap((line) => fight.enemiesAlong(line, blades.width)));
    for (const enemy of struck) fight.hit(cast, enemy, { blow: blades, tick: true });
  }

  function moveZone(zone, delta) {
    if (zone.follow === 'hero') {
      const caster = fight.whoIs(zone.from);
      if (caster) Object.assign(zone, { x: positionOf(caster).x, z: positionOf(caster).z });
    }
    if (zone.follow === 'target') {
      const target = byId(zone.targetId) ?? closestTo(zone);
      if (!target) return;
      zone.targetId = target.id;
      const { x, z } = positionOf(target);
      const distance = Math.hypot(x - zone.x, z - zone.z);
      const share = distance > 0 ? Math.min(1, (CHASE_SPEED * delta) / distance) : 0;
      zone.x += (x - zone.x) * share;
      zone.z += (z - zone.z) * share;
    }
  }

  // Bosses are too heavy to be moved.
  function pullIn(zone, rules, delta) {
    for (const enemy of fight.living()) {
      if (enemy.boss || !isInside(enemy, zone, { radius: rules.pullRadius ?? rules.radius })) continue;
      const { x, z } = positionOf(enemy);
      const distance = Math.hypot(zone.x - x, zone.z - z);
      if (rules.holds) enemy.rootTimer = Math.max(enemy.rootTimer, 0.3);
      if (distance <= PULL_STOPS) continue;
      const step = Math.min(distance - PULL_STOPS, rules.pull * delta) / distance;
      field.pushEnemy(enemy, (zone.x - x) * step, (zone.z - z) * step);
    }
  }

  function finish(zone, rules) {
    const cast = castOf(zone);
    const traits = Object.fromEntries(SPELL_TRAITS.map((trait) => [trait, cast.ability[trait]]));
    const caught = fight.living().filter((enemy) => isInside(enemy, zone, { ...rules, radius: rules.finale.radius }));
    emit('finale', { zone, ability: cast.ability, radius: rules.finale.radius });
    const crowd = 1 + (rules.finale.perEnemyPct ?? 0) * Math.max(0, caught.length - 1);
    for (const enemy of caught) fight.hit(cast, enemy, { blow: { ...traits, ...rules.finale }, scale: crowd });
  }

  function dropZones(isOver) {
    const { combat } = getState();
    const over = combat.zones.filter(isOver);
    combat.zones = combat.zones.filter((zone) => !over.includes(zone));
    for (const zone of over) emit('zone-over', { zone });
  }

  function tickZones(delta) {
    if (zonesNow().length === 0) return;
    for (const zone of [...zonesNow()]) {
      const rules = rulesOf(zone);
      if (!rules) continue;
      moveZone(zone, delta);
      if (rules.pull) pullIn(zone, rules, delta);
      if (rules.gathering) zone.held = isInside('hero', zone, rules) ? zone.held + delta : 0;
      zone.remaining -= delta;
      zone.next -= delta;
      while (zone.next <= EPSILON) {
        zone.next += zone.every;
        stepZone(zone, rules);
      }
      if (zone.again !== null) {
        zone.again -= delta;
        if (zone.again <= EPSILON && zone.remaining > EPSILON) {
          zone.again += rules.impact.again;
          land(castOf(zone), zone);
        }
      }
      if (zone.remaining > EPSILON) continue;
      if (rules.finale) finish(zone, rules);
      dropZones((other) => other === zone);
    }
  }

  // Something heavy comes down on one spot.
  function land(cast, { x, z }) {
    const { impact } = cast.ability;
    emit('impact', { slot: cast.slot, ability: cast.ability, x, z, radius: impact.radius });
    fight.strikeAt(cast, { x, z }, impact);
  }

  // The most that any zone around the hero gives them. `share` works it out.
  const best = (share) => zonesNow().reduce((most, zone) => {
    const rules = rulesOf(zone);
    return rules && isInside('hero', zone, rules) ? Math.max(most, share(rules, zone)) : most;
  }, 0);
  const empowerment = () => best(({ empowerPct = 0, gathering }, { held }) => (
    empowerPct + (gathering ? Math.min(gathering.max, Math.floor(held) * gathering.pct) : 0)));
  const shelter = () => best(({ shelterPct = 0 }) => shelterPct);

  // Whatever a lost skill left on the floor or in the air goes with it.
  function forget() {
    const { combat } = getState();
    const { echo, double } = getKit().passives;
    combat.pending = combat.pending.filter(({ type, slot, part }) => {
      if (type === 'echo' && !echo && !double) return false;
      const ability = fight.abilityFor(slot);
      const need = part ?? EVENT_NEEDS[type];
      return ability && (!need || ability[need]);
    });
    dropZones((zone) => !rulesOf(zone));
  }

  // The hero leaves by the stairs, and all of it stays behind.
  function leaveBehind() {
    getState().combat.pending = [];
    dropZones(() => true);
  }

  return {
    dropLodged, empowerment, forget, land, later, leaveBehind, placeZone, shelter, tickPending, tickZones,
  };
}
