// What a skill leaves behind: a zone on the floor for a while, or something that
// is still about to happen. combat.js owns the rules of a single blow; this module
// says when and where the next ones fall.
//
// Zones and events live in state.combat as plain data, so a run can be saved in
// the middle of them. Neither holds an ability, only its slot, because a skill
// can change while its effect is still going on.

import { distanceBetween, turnToward } from './lines.js';

const EPSILON = 1e-9;
// Where a pull lets go.
const PULL_STOPS = 0.7;
// Fire on the same spot keeps one patch burning instead of piling up.
const SAME_SPOT = 1.6;
// Whoever a zone pushes away ends up this far inside its edge.
const PUSH_STOPS = 0.8;
// One that roams has been to an enemy when it is this close.
const VISITED = 0.4;

// What each kind of event needs its ability to have, so that nothing goes on once
// the skill behind it is gone.
const EVENT_NEEDS = { flurry: 'flurry' };

// fight  what combat.js offers: { abilityFor, living, enemiesNear, enemiesAlong,
//        hit, strikeAgain, freeze, release, healHero, aim, and
//        ofStyle(event, cast), which says whether styles.js has seen to it }
export function createLasting({ getState, getKit, positionOf, field, emit, fight }) {
  const zonesNow = () => getState().combat.zones;

  // --- what is about to happen -------------------------------------------------

  // `cast` is the use of an ability it belongs to.
  function later(type, { slot, move = null, power }, seconds, details = {}) {
    getState().combat.pending.push({
      type, slot, move, power, in: seconds, ...details,
    });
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

  function happen(event) {
    const { slot, move, power } = event;
    const ability = fight.abilityFor(slot, move);
    if (!ability) return;
    const cast = { slot, move, ability, power, echo: false };
    if (fight.ofStyle(event, cast)) return;
    switch (event.type) {
      case 'flurry': {
        const target = byId(event.targetId);
        if (!target) break;
        emit('flurry', { slot, ability, target, index: event.index });
        fight.strikeAgain(cast, target);
        break;
      }
      case 'knell': {
        const target = byId(event.targetId);
        if (!target) break;
        emit('knell', { slot, ability, target });
        fight.hit(cast, target, { scale: event.scale });
        break;
      }
      case 'echo':
        fight.release(slot, byId(event.targetId) ?? fight.aim(slot), { echo: true, power, move });
        break;
      default:
        throw new Error(`Unknown event "${event.type}".`);
    }
  }

  // --- zones -------------------------------------------------------------------

  // A zone follows its ability, or one part of it, such as the
  // fire a bolt leaves on the floor.
  function rulesOf({ slot, move, part }) {
    const ability = fight.abilityFor(slot, move);
    if (!part) return ability?.kind === 'zone' ? ability : null;
    return ability?.[part] ? { radius: ability.radius, ...ability[part] } : null;
  }

  function placeZone(cast, { x, z }, { part = null, turn = 0, follow = null } = {}) {
    const { combat } = getState();
    const { slot, move, power } = cast;
    const rules = rulesOf({ slot, move, part });
    const same = part === 'scorch' && zonesNow().find((zone) => zone.part === part && Math.hypot(zone.x - x, zone.z - z) < SAME_SPOT);
    if (same) {
      same.remaining = rules.seconds;
      return same;
    }
    combat.summonCount += 1;
    const zone = {
      id: combat.summonCount, slot, move, part, power, x, z, turn, follow,
      remaining: rules.seconds, every: rules.every, next: rules.every, preyId: null,
    };
    combat.zones.push(zone);
    emit('zone', { zone, ability: cast.ability, rules });
    return zone;
  }

  const isInside = (entity, zone, { radius }) => distanceBetween(positionOf(entity), zone) <= radius;

  const castOf = ({ slot, move, power }) => ({
    slot, move, power, ability: fight.abilityFor(slot, move), echo: false,
  });

  function stepZone(zone, rules) {
    const cast = castOf(zone);
    const near = fight.living();
    const inside = near.filter((enemy) => isInside(enemy, zone, rules));
    if (rules.damage) {
      const blow = { ...rules, freeze: undefined, interrupts: false };
      for (const enemy of inside) fight.hit(cast, enemy, { blow, tick: true });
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
    if (rules.healPct && isInside('hero', zone, rules)) fight.healHero(getState().playerMaxHp * rules.healPct, cast.ability.name);
  }

  // It walks from one enemy to the next by itself, always to whoever is farthest away.
  function roam(zone, { roams }, delta) {
    const away = (enemy) => distanceBetween(positionOf(enemy), zone);
    let prey = byId(zone.preyId);
    if (!prey || away(prey) < VISITED) {
      prey = fight.living().filter(({ awake }) => awake).reduce((farthest, enemy) => (farthest && away(farthest) >= away(enemy) ? farthest : enemy), null);
      zone.preyId = prey?.id ?? null;
    }
    if (!prey || away(prey) < EPSILON) return;
    const { x, z } = positionOf(prey);
    const share = Math.min(1, (roams * delta) / away(prey));
    zone.x += (x - zone.x) * share;
    zone.z += (z - zone.z) * share;
  }

  // Bosses are too heavy to be moved.
  function pullIn(zone, rules, delta) {
    for (const enemy of fight.living()) {
      if (enemy.boss || !isInside(enemy, zone, rules)) continue;
      const { x, z } = positionOf(enemy);
      const distance = Math.hypot(zone.x - x, zone.z - z);
      if (distance <= PULL_STOPS) continue;
      const step = Math.min(distance - PULL_STOPS, rules.pull * delta) / distance;
      field.pushEnemy(enemy, (zone.x - x) * step, (zone.z - z) * step);
    }
  }

  // Nobody walks through this one: whoever tries stays near its edge.
  function pushOut(zone, rules, delta) {
    for (const enemy of fight.living()) {
      if (enemy.boss) continue;
      const { x, z } = positionOf(enemy);
      const distance = Math.hypot(x - zone.x, z - zone.z);
      const step = Math.min(rules.radius - PUSH_STOPS - distance, rules.push * delta);
      if (step <= 0) continue;
      const turn = distance > EPSILON ? turnToward(zone, { x, z }) : zone.turn;
      field.pushEnemy(enemy, Math.sin(turn) * step, Math.cos(turn) * step);
    }
  }

  function finish(zone, rules) {
    const cast = castOf(zone);
    const { damagePct } = cast.ability;
    const caught = fight.living().filter((enemy) => isInside(enemy, zone, { ...rules, radius: rules.finale.radius }));
    emit('finale', { zone, ability: cast.ability, radius: rules.finale.radius });
    const crowd = 1 + (rules.finale.perEnemyPct ?? 0) * Math.max(0, caught.length - 1);
    for (const enemy of caught) fight.hit(cast, enemy, { blow: { damagePct, ...rules.finale }, scale: crowd });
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
      if (zone.follow) Object.assign(zone, { x: positionOf('hero').x, z: positionOf('hero').z });
      if (rules.roams) roam(zone, rules, delta);
      if (rules.pull) pullIn(zone, rules, delta);
      if (rules.push) pushOut(zone, rules, delta);
      zone.remaining -= delta;
      zone.next -= delta;
      while (zone.next <= EPSILON) {
        zone.next += zone.every;
        stepZone(zone, rules);
      }
      if (zone.remaining > EPSILON) continue;
      if (rules.finale) finish(zone, rules);
      dropZones((other) => other === zone);
    }
  }

  // Some let nothing in at all.
  const isSafe = () => zonesNow().some((zone) => {
    const rules = rulesOf(zone);
    return rules?.untouchable && isInside('hero', zone, rules);
  });

  // Whatever a lost skill left on the floor or in the air goes with it.
  function forget() {
    const { combat } = getState();
    const { echo } = getKit().passives;
    combat.pending = combat.pending.filter(({ type, slot, move, part }) => {
      if (type === 'echo' && !echo) return false;
      const ability = fight.abilityFor(slot, move);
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
    forget, isSafe, later, leaveBehind, placeZone, tickPending, tickZones,
  };
}
