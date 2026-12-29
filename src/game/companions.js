// Companions: anything that fights beside the hero on its own. Beasts use this
// today; skeletons and party members are meant to be more entries in the same
// data, with their own role and way of returning.
//
// A companion is plain data, so it can be saved and cloned. The caller supplies
// positions and movement, which lets the rendered game and the headless core
// run the same behaviour.

import { distanceBetween } from './lines.js';
import { ROOM_ENTRY_CLEARANCE, zoneContains } from './world-rules.js';

// A healer fights only with a blow of its own, a decoy just stands there to be
// attacked, and a double follows the hero and does what combat.js says.
export const COMPANION_ROLES = Object.freeze(['striker', 'protector', 'healer', 'decoy', 'double']);
// 'summon': comes back when called again or when the room is cleared.
// 'seal': stays down until the next seal is claimed.
export const COMPANION_RETURNS = Object.freeze(['summon', 'seal']);

const FOLLOW_DISTANCE = 1.5;
const CATCH_UP_DISTANCE = 3.4;
const WARP_DISTANCE = 11;
const ENGAGE_DISTANCE = 12;
const STUCK_SECONDS = 1.2;
// A foe changes who it attacks only for someone clearly closer, so two targets
// at the same distance do not make it dither.
const VICTIM_SWITCH_MARGIN = 0.75;
export const COMPANION_PADDING = 0.5;

export function createCompanion(kind, definition, { uid = kind, seconds = null } = {}) {
  return {
    uid,
    kind,
    hp: definition.maxHp,
    maxHp: definition.maxHp,
    down: false,
    // Seconds left for a beast that only visits, or null for one that stays.
    remaining: seconds,
    // How long it has been down, for one that gets up again by itself.
    downFor: 0,
    cooldown: 0,
    // A healer's next turn, and whether the wind-up under way is one.
    mendWait: 0,
    mending: false,
    windup: 0,
    stuck: 0,
    following: false,
  };
}

// Tougher where enemies hit harder, so a beast holds as long on every difficulty.
export function companionMaxHp({ companions, passives }, kind, enemyDamageMult) {
  return Math.round(companions[kind].maxHp * enemyDamageMult * (1 + (passives.beastHpPct ?? 0)));
}

export const isActive = (companion) => !companion.down;
// One that was called for a while, or until it falls, on top of the hero's own.
export const isGuest = ({ uid, kind }) => uid !== kind;
export const isFighter = ({ role, damage }) => damage > 0 && role !== 'decoy' && role !== 'double';

export function getUp(companion, share = 1) {
  Object.assign(companion, {
    down: false, downFor: 0, windup: 0, stuck: 0, hp: Math.max(1, Math.round(companion.maxHp * share)),
  });
}

export function reviveCompanions(companions, definitions, returns) {
  const revived = [];
  for (const companion of companions) {
    if (isGuest(companion) || definitions[companion.kind].returns !== returns) continue;
    if (companion.down) revived.push(companion);
    getUp(companion);
  }
  return revived;
}

// Companions that are not fully inside the room the hero just entered. The gate
// has closed behind the hero, on top of anyone still in it, so the caller brings
// them through.
export function leftBehind(companions, room, positionOf) {
  return companions.filter((companion) => {
    if (companion.down) return false;
    const { x, z } = positionOf(companion);
    return !zoneContains(room, x, z, ROOM_ENTRY_CLEARANCE);
  });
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

function chooseCompanionTarget(role, { self, hero, focus, foes, positionOf }) {
  if (role === 'protector') return nearestTo(hero, foes, positionOf);
  return foes.includes(focus) ? focus : nearestTo(self, foes, positionOf);
}

// Advances every companion by `delta` seconds.
//
// host.positionOf(entity)            -> { x, z }
// host.move(companion, dx, dz)       moves with collisions, returns distance covered
// host.warp(companion)               puts it beside the hero
// host.act(companion, name, target)  reports 'idle' | 'walk' | 'run' | 'attack'
// host.strike(companion, target)     lands a hit
// host.someoneHurt()                 whether a healer has anyone to heal
// host.mend(companion)               heals whoever needs it most
export function stepCompanions({
  companions, definitions, delta, heroPosition, focus, foes, frenzied, host,
}) {
  const near = foes.filter((foe) => distanceBetween(heroPosition, host.positionOf(foe)) <= ENGAGE_DISTANCE);
  let followIndex = 0;
  for (const companion of companions) {
    if (companion.down) continue;
    // Another companion may have just killed one of them.
    const engaged = near.some((foe) => foe.dead) ? near.filter((foe) => !foe.dead) : near;
    const definition = definitions[companion.kind];
    const self = host.positionOf(companion);
    const haste = frenzied ? 2 : 1;
    companion.cooldown = Math.max(0, companion.cooldown - delta * haste);
    if (definition.role === 'decoy') {
      host.act(companion, 'idle', null);
      continue;
    }
    const heals = definition.role === 'healer';
    companion.mendWait = Math.max(0, companion.mendWait - delta * haste);
    const target = engaged.length > 0 && isFighter(definition)
      ? chooseCompanionTarget(definition.role, {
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

    const goal = target ? host.positionOf(target) : followPoint(heroPosition, self, slot);
    const distance = distanceBetween(self, goal);
    const fromHero = distanceBetween(self, heroPosition);
    if (fromHero > WARP_DISTANCE || companion.stuck > STUCK_SECONDS) {
      companion.stuck = 0;
      host.warp(companion);
      continue;
    }
    const stopAt = target ? definition.attackRange * 0.85 : 0.35;
    if (distance <= stopAt) {
      companion.stuck = 0;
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
    const step = Math.min(distance - stopAt, definition.speed * (hurry ? 1.15 : 0.8) * (frenzied ? 1.25 : 1) * delta);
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
