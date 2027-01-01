// Companions: anything that fights beside the hero on its own, such as a wolf, or a
// golem of ice.
//
// A companion is plain data, so it can be saved and cloned. The caller supplies
// positions and movement, which lets the rendered game and the headless core
// run the same behaviour.

import { distanceBetween, isAhead, pointAlong, turnToward } from './lines.js';
import { ROOM_ENTRY_CLEARANCE, zoneContains } from './world-rules.js';

// A healer fights only with a blow of its own, and a decoy only stands there.
export const COMPANION_ROLES = Object.freeze(['striker', 'protector', 'healer', 'decoy']);

const FOLLOW_DISTANCE = 1.5;
const CATCH_UP_DISTANCE = 3.4;
const WARP_DISTANCE = 11;
const ENGAGE_DISTANCE = 12;
const STUCK_SECONDS = 1.2;
// Close enough. A last step can be so tiny that adding it to a position changes nothing.
const ARRIVED = 0.02;
// How much faster they run at most, however fast they live.
const WILD_PACE = 1.4;
// A foe changes who it attacks only for someone clearly closer, so two targets
// at the same distance do not make it dither.
const VICTIM_SWITCH_MARGIN = 0.75;
export const COMPANION_PADDING = 0.5;
// Anywhere in this much of a circle around its prey is the far side. A second one leans
// to the side, so that two do not stand on the same spot.
const FAR_SIDE_DEGREES = 60;
const LEAN = 0.9;

export function createCompanion(kind, definition, { uid = kind, seconds = null } = {}) {
  return {
    uid,
    kind,
    hp: definition.maxHp,
    maxHp: definition.maxHp,
    down: false,
    // Seconds left for a beast that only visits, or null for one that stays.
    remaining: seconds,
    cooldown: 0,
    // A healer's next turn, and whether the wind-up under way is one.
    mendWait: 0,
    mending: false,
    windup: 0,
    stuck: 0,
    following: false,
  };
}

// The same on every difficulty, so where enemies hit harder a beast falls sooner, too.
export function companionMaxHp({ companions, passives, style }, kind) {
  const { companion } = style;
  const own = companion?.kind === kind ? companion.hpPct : 0;
  return Math.round(companions[kind].maxHp * (1 + (passives.wall?.hpPct ?? 0) + own));
}

export const isActive = (companion) => !companion.down;
// One that was called for a while, on top of the hero's own.
export const isGuest = ({ uid, kind }) => uid !== kind;
export const isFighter = ({ damage }) => damage > 0;

export function getUp(companion, share = 1) {
  Object.assign(companion, {
    down: false, windup: 0, stuck: 0, hp: Math.max(1, Math.round(companion.maxHp * share)),
  });
}

export function reviveCompanions(companions) {
  const revived = [];
  for (const companion of companions) {
    if (isGuest(companion)) continue;
    if (companion.down) revived.push(companion);
    getUp(companion);
  }
  return revived;
}

export const stoodIn = (room, { x, z }) => zoneContains(room, x, z, ROOM_ENTRY_CLEARANCE);

// Companions that are not fully inside the room the hero just entered. The gate
// has closed behind the hero, on top of anyone still in it, so the caller brings
// them through.
export function leftBehind(companions, room, positionOf) {
  return companions.filter((companion) => !companion.down && !stoodIn(room, positionOf(companion)));
}

// Enemies attack whoever is closest. `victims` holds the hero and every active
// companion; `current` is who this enemy was already attacking.
export function chooseVictim(from, victims, positionOf, current = null) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const victim of victims) {
    const distance = distanceBetween(from, positionOf(victim));
    if (distance < nearestDistance) {
      nearest = victim;
      nearestDistance = distance;
    }
  }
  if (current && current !== nearest && victims.includes(current)
    && distanceBetween(from, positionOf(current)) - nearestDistance < VICTIM_SWITCH_MARGIN) {
    return current;
  }
  return nearest;
}

// The first of them, where two are equally close.
export function nearestTo(point, foes, positionOf) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const foe of foes) {
    const distance = distanceBetween(point, positionOf(foe));
    if (distance < nearestDistance) {
      nearest = foe;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function chooseCompanionTarget(isGuard, { self, hero, focus, foes, positionOf }) {
  if (isGuard) return nearestTo(hero, foes, positionOf);
  return foes.includes(focus) ? focus : nearestTo(self, foes, positionOf);
}

// Where one that draws enemies away still has to go: to the far side of its prey, so that
// whoever turns to it turns their back on the hero. Null once it is there, or when
// something is in the way.
function farSideOf(prey, { self, hero, companion, reach, slot }) {
  const away = turnToward(hero, prey) + (slot % 2) * LEAN;
  return companion.stuck > 0 || isAhead(prey, self, away, FAR_SIDE_DEGREES) ? null : pointAlong(prey, away, reach);
}

// Advances every companion by `delta` seconds. `haste` is how many times as fast they
// live right now, and `isGuarding` sends all of them at whoever is closest to the hero.
//
// host.positionOf(entity)            -> { x, z }
// host.move(companion, dx, dz)       moves with collisions, returns distance covered
// host.warp(companion)               puts it beside the hero
// host.leap(companion, target)       puts it beside its prey, over whatever is in the way
// host.act(companion, name, target)  reports 'idle' | 'walk' | 'run' | 'attack'
// host.strike(companion, target)     lands a hit
// host.someoneHurt()                 whether a healer has anyone to heal
// host.mend(companion)               heals whoever needs it most
export function stepCompanions({
  companions, definitions, delta, heroPosition, focus, foes, haste = 1, isGuarding = false, host,
}) {
  const near = foes.filter((foe) => distanceBetween(heroPosition, host.positionOf(foe)) <= ENGAGE_DISTANCE);
  let followIndex = 0;
  for (const companion of companions) {
    if (companion.down) continue;
    // Another companion may have just killed one of them.
    const engaged = near.some((foe) => foe.dead) ? near.filter((foe) => !foe.dead) : near;
    const definition = definitions[companion.kind];
    const self = host.positionOf(companion);
    if (definition.role === 'decoy') {
      host.act(companion, 'idle', definition.grows ? null : nearestTo(self, engaged, host.positionOf));
      continue;
    }
    companion.cooldown = Math.max(0, companion.cooldown - delta * haste);
    const heals = definition.role === 'healer';
    companion.mendWait = Math.max(0, companion.mendWait - delta * haste);
    const target = engaged.length > 0 && isFighter(definition)
      ? chooseCompanionTarget(isGuarding || definition.role === 'protector', {
        self, hero: heroPosition, focus, foes: engaged, positionOf: host.positionOf,
      })
      : null;
    const slot = followIndex;
    followIndex += 1;

    if (companion.windup > 0) {
      companion.windup -= delta * haste;
      if (companion.windup > 0) continue;
      companion.windup = 0;
      if (companion.mending) host.mend(companion);
      else if (target && distanceBetween(self, host.positionOf(target)) <= definition.attackRange + 0.6) {
        host.strike(companion, target);
      }
      continue;
    }

    companion.mending = heals && companion.mendWait <= 0 && host.someoneHurt();
    if (companion.mending) {
      companion.mendWait = definition.attackCooldown;
      companion.windup = definition.windup;
      host.act(companion, 'attack', null);
      continue;
    }

    const reach = definition.attackRange * 0.85;
    const farSide = target && definition.behind
      ? farSideOf(host.positionOf(target), { self, hero: heroPosition, companion, reach, slot }) : null;
    const goal = farSide ?? (target ? host.positionOf(target) : followPoint(heroPosition, self, slot));
    const distance = distanceBetween(self, goal);
    const fromHero = distanceBetween(self, heroPosition);
    // Nobody leaves a fight to go back to the hero.
    if (companion.stuck > STUCK_SECONDS || (!target && fromHero > WARP_DISTANCE)) {
      companion.stuck = 0;
      if (target) host.leap(companion, target);
      else host.warp(companion);
      continue;
    }
    const stopAt = target && !farSide ? reach : 0.35;
    if (distance <= stopAt + ARRIVED) {
      // One that could not get to the far side fights from here, and does not try again.
      if (!definition.behind) companion.stuck = 0;
      if (target && companion.cooldown <= 0) {
        companion.cooldown = definition.attackCooldown;
        companion.windup = definition.windup;
        host.act(companion, 'attack', target);
      } else {
        host.act(companion, 'idle', target);
      }
      continue;
    }
    // Stay put while the hero is close and nothing is happening.
    if (!target && fromHero <= FOLLOW_DISTANCE + 0.6 && !companion.following) {
      host.act(companion, 'idle', null);
      continue;
    }
    companion.following = !target && fromHero > FOLLOW_DISTANCE;
    const hurry = Boolean(target) || fromHero > CATCH_UP_DISTANCE;
    const step = Math.min(distance - stopAt, definition.speed * (hurry ? 1.15 : 0.8) * Math.min(haste, WILD_PACE) * delta);
    const covered = host.move(companion, ((goal.x - self.x) / distance) * step, ((goal.z - self.z) / distance) * step);
    companion.stuck = covered < step * 0.25 ? companion.stuck + delta : 0;
    host.act(companion, hurry ? 'run' : 'walk', target);
  }
}

// A spot beside the hero on the side the companion is already on, so it trails
// along instead of circling.
function followPoint(hero, self, slot) {
  const dx = self.x - hero.x;
  const dz = self.z - hero.z;
  const length = Math.hypot(dx, dz) || 1;
  const spread = (slot % 2 === 0 ? 1 : -1) * 0.55 * Math.ceil((slot + 1) / 2);
  return {
    x: hero.x + (dx / length) * FOLLOW_DISTANCE - (dz / length) * spread,
    z: hero.z + (dz / length) * FOLLOW_DISTANCE + (dx / length) * spread,
  };
}
