// How enemies fight, shared by the rendered game and the headless core.
//
// Every enemy is data in data/enemies.json: a way of standing (`close` or `far`), an
// ordinary blow, and a list of moves. A move marks shapes on the floor, waits,
// and then strikes whoever is still inside. This module changes plain state and
// reports what happened through `emit`; the callers move bodies and draw things.

import { isActive, chooseVictim } from './companions.js';
import {
  BODY_RADIUS, distanceBetween, distanceToLine, lineToward, lineWithin, pointAlong, turnToward,
} from './lines.js';
import {
  SLOWED_PACE, clearStatuses, isDisabled, isHeld, tickStatuses,
} from './statuses.js';

export const MOVE_TYPES = Object.freeze([
  'circle', 'line', 'ring', 'burst', 'leap', 'charge', 'blink', 'summon', 'heal', 'shield',
]);

// Ogres and their like, which even an ultimate does not fell at once.
const TOUGH_HP = 300;
// Enemies notice the hero one by one, and all of them after a while.
const SIGHT = 7.5;
const PACK_SIGHT = 4.5;
const PATIENCE = 5;
// The next wave comes when this few of the one before are left.
const WAVE_LEFT = 1;
// A lesson has to be over first, and leaves this long until the bell calls the next one.
export const LESSON_PAUSE = 5;
const HEAL_REACH = 8;
const CHARGE_STEP = 0.35;
// Moves that carry whoever makes them across the room.
// How close whoever is mad at the hero comes.
// How far away from somebody huge it stays.
const RESPECT = 6;
const CROSSINGS = new Set(['leap', 'charge', 'blink']);
// A charge that covers less than this share of its way ran into something.
const CHARGE_BLOCKED = 0.62;

export const isGuardian = (foe) => !foe.dead && !foe.calledBy;

export function isInside({ x, z }, shape) {
  if (shape.type === 'line') return distanceToLine({ x, z }, shape) <= shape.width / 2 + BODY_RADIUS;
  const distance = Math.hypot(x - shape.x, z - shape.z);
  if (shape.type === 'ring') return distance >= shape.inner && distance <= shape.radius;
  return distance <= shape.radius;
}

// The fields every enemy starts a run with, whatever body it has.
export function createFoeState(spawn, profile) {
  return {
    profileKey: spawn.profileKey,
    roomId: spawn.roomId,
    wave: spawn.wave ?? 1,
    calledBy: spawn.calledBy ?? null,
    boss: profile.boss === true,
    champion: profile.champion === true,
    stands: profile.stands,
    teaches: profile.teaches === true,
    tough: profile.maxHp >= TOUGH_HP,
    dead: false,
    awake: false,
    // Something in disguise shows its teeth once.
    revealed: false,
    // Not here yet: a later wave, or someone who has to be called.
    dormant: (spawn.wave ?? 1) > 1 || Boolean(spawn.calledBy),
    shield: 0,
    maxShield: 0,
    // See setStrength().
    might: 1,
    fury: 1,
    marks: 1,
    haste: 1,
    markHaste: 1,
    phase: 0,
    attackCooldown: 0,
    attackLock: 0,
    moveTimers: (profile.moves ?? []).map((move) => move.first ?? move.cooldown * 0.5),
    moveCount: 0,
    ...clearStatuses({}),
    pendingEnemyAttack: null,
    victim: null,
  };
}

// getState()       { currentRoomId, companions, playerHp }
// profiles         data/enemies.json
// boundsOf(roomId) { minX, maxX, minZ, maxZ }
// trapsIn(roomId)  what lies in wait in a room's floor
// listFoes()       every enemy, dead and dormant ones included
// positionOf(e)    { x, z } of 'hero', a companion, or an enemy
// combat           { victimsFor, paceOf, restPaceOf, hurt, hurtFoe, snare, mightOf }
// host             { move(foe, dx, dz, { ghost }) -> distance covered,
//                    place(foe, x, z), face(foe, point), act(foe, name, { landsIn }) }
export function createFoes({ getState, profiles, boundsOf, trapsIn = () => [], listFoes, positionOf, combat, host, emit }) {
  let roomId = null;
  // Seconds until the next lesson at the bell.
  let lessonPause = LESSON_PAUSE;
  let sinceEntry = 0;
  let traps = [];

  const isHere = (foe) => foe.roomId === roomId && !foe.dead && !foe.dormant;
  const living = () => listFoes().filter(isHere);
  const profileOf = (foe) => profiles[foe.profileKey];

  // --- attacks ---------------------------------------------------------------

  function shapesFor(foe, move, victim) {
    const self = positionOf(foe);
    const aim = positionOf(victim);
    const turn = turnToward(self, aim);
    const count = move.count ?? 1;
    switch (move.type) {
      case 'circle': case 'leap': {
        const center = move.at === 'self' ? self : aim;
        // The first one lands on its mark, and the others around it.
        return Array.from({ length: count }, (_, index) => {
          const spot = index === 0 ? center
            : pointAlong(center, turn + (index / (count - 1)) * Math.PI * 2 + foe.moveCount, move.spread);
          return { type: 'circle', x: spot.x, z: spot.z, radius: move.radius };
        });
      }
      case 'burst':
        return [{ type: 'circle', x: self.x, z: self.z, radius: move.radius }];
      case 'ring':
        return [{ type: 'ring', x: self.x, z: self.z, inner: move.inner, radius: move.radius }];
      case 'line': case 'charge': {
        const degrees = (move.degrees ?? 0) * (Math.PI / 180);
        // A fan opens toward the victim; a full wheel starts there.
        const first = degrees * count >= Math.PI * 2 - 0.01 ? 0 : -((count - 1) / 2) * degrees;
        return Array.from({ length: count }, (_, index) => ({
          type: 'line', ...lineWithin(lineToward(self, turn + first + index * degrees, move.length), boundsOf(foe.roomId)), width: move.width,
        }));
      }
      case 'blink':
        return [{ type: 'circle', x: aim.x, z: aim.z, radius: move.radius }];
      default:
        return [];
    }
  }

  function begin(foe, move, victim) {
    foe.moveCount += 1;
    const attack = {
      kind: 'cast',
      label: move.label,
      color: move.color,
      move,
      shapes: shapesFor(foe, move, victim),
      damage: (move.damage ?? 0) * foe.marks,
      duration: move.windup,
      remaining: move.windup,
      interruptible: move.interruptible !== false,
      byBoss: foe.boss,
      aimedAt: victim,
    };
    foe.pendingEnemyAttack = attack;
    foe.attackLock = move.windup + (move.recovery ?? 0.35);
    host.face(foe, positionOf(victim));
    host.act(foe, move.act ?? 'cast', { landsIn: move.windup });
    emit('threat', { foe, attack });
  }

  // Everyone standing in the marks when they go off.
  // `origin` is where it all came from, if whoever did it has moved on since.
  function strikeShapes(attack, foe, origin = foe && positionOf(foe)) {
    const { move, shapes } = attack;
    const might = foe?.might ?? 1;
    // Whatever does not come with a body behind it is a spell.
    const isSpell = foe !== null && !CROSSINGS.has(move.type);
    const victims = ['hero', ...getState().companions.filter(isActive)];
    const caught = victims.filter((victim) => shapes.some((shape) => isInside(positionOf(victim), shape)));
    if (move.foeDamage) {
      for (const other of living()) {
        if (other === foe || !shapes.some((shape) => isInside(positionOf(other), shape))) continue;
        combat.hurtFoe(other, move.foeDamage, { source: foe ? 'foe' : 'trap', by: foe });
      }
    }
    emit('struck', { foe, attack, hitHero: caught.includes('hero') });
    for (const victim of caught) {
      if (victim === 'hero' && move.snare) combat.snare(move.snare, { origin });
      if (attack.damage > 0) {
        combat.hurt(victim, attack.damage * might, {
          source: foe?.name ?? attack.label, label: attack.label, attacker: foe, isBossTelegraph: foe?.boss === true, isMark: true, isSpell, origin,
        });
      }
    }
    if (!caught.includes('hero') && (attack.aimedAt === 'hero' || foe?.boss)) emit('dodged', { foe, attack });
  }

  function land(foe) {
    const attack = foe.pendingEnemyAttack;
    const { move } = attack;
    foe.pendingEnemyAttack = null;
    switch (move.type) {
      case 'leap': {
        const [mark] = attack.shapes;
        host.place(foe, mark.x, mark.z);
        strikeShapes(attack, foe);
        break;
      }
      case 'charge': {
        const [line] = attack.shapes;
        const before = { x: positionOf(foe).x, z: positionOf(foe).z };
        // The wall may have cut the way short.
        const way = Math.hypot(line.x1 - line.x0, line.z1 - line.z0);
        const steps = Math.max(1, Math.ceil(way / CHARGE_STEP));
        for (let step = 0; step < steps; step += 1) {
          const covered = host.move(foe, (line.x1 - line.x0) / steps, (line.z1 - line.z0) / steps, {});
          if (covered < (way / steps) * 0.3) break;
        }
        const covered = distanceBetween(before, positionOf(foe));
        const after = positionOf(foe);
        const path = { ...attack, shapes: [{ ...line, x1: after.x, z1: after.z }] };
        emit('charged', { foe, from: before, color: attack.color });
        strikeShapes(path, foe, before);
        if (move.dazed && covered < move.length * CHARGE_BLOCKED) {
          foe.stunTimer = Math.max(foe.stunTimer, move.dazed);
          emit('dazed', { foe });
        }
        break;
      }
      case 'burst':
        strikeShapes(attack, foe);
        if (move.fatal && !foe.dead) {
          foe.shield = 0;
          combat.hurtFoe(foe, foe.hp, { source: 'foe', by: foe });
        }
        break;
      case 'summon':
        summon(foe, move);
        break;
      default:
        strikeShapes(attack, foe);
    }
  }

  function summon(foe, move) {
    const { x, z } = positionOf(foe);
    const ready = listFoes().filter((other) => other.calledBy === foe.id && (other.dormant || other.dead));
    const called = ready.slice(0, move.count);
    called.forEach((other, index) => {
      const spot = pointAlong({ x, z }, (index / called.length) * Math.PI * 2 + foe.moveCount, 2.2);
      wake(other);
      host.place(other, spot.x, spot.z);
      other.awake = true;
      emit('arrived', { foe: other, called: true });
    });
    if (called.length > 0) emit('summoned', { foe, called });
  }

  function wake(foe) {
    Object.assign(clearStatuses(foe), {
      dead: false, dormant: false, hp: foe.maxHp, attackCooldown: 0.8, attackLock: 0.6, pendingEnemyAttack: null,
    });
  }

  function weakestAlly(foe) {
    const self = positionOf(foe);
    let weakest = null;
    for (const ally of living()) {
      if (ally === foe || ally.hp >= ally.maxHp || distanceBetween(self, positionOf(ally)) > HEAL_REACH) continue;
      if (!weakest || ally.hp / ally.maxHp < weakest.hp / weakest.maxHp) weakest = ally;
    }
    return weakest;
  }

  // Whoever is farthest away thinks they are safe.
  function farthestVictim(foe) {
    const self = positionOf(foe);
    return combat.victimsFor(foe)
      .map((victim) => ({ victim, distance: distanceBetween(self, positionOf(victim)) }))
      .sort((first, second) => second.distance - first.distance)[0].victim;
  }

  // Starts a move if it makes sense now. Returns whether it did.
  function tryMove(foe, move, victim, distance) {
    if ((move.phase ?? 0) > foe.phase) return false;
    // Nobody leaps with a bolt through their foot.
    if (isHeld(foe) && CROSSINGS.has(move.type)) return false;
    if (move.type === 'heal') {
      const ally = weakestAlly(foe);
      if (!ally) return false;
      // It grows only half as fast, or a room with two healers would never be cleared.
      const restored = Math.min(Math.round((move.heal * (1 + foe.might)) / 2), ally.maxHp - ally.hp);
      ally.hp += restored;
      foe.attackLock = 0.75;
      host.face(foe, positionOf(ally));
      host.act(foe, 'cast', { landsIn: 0.3 });
      emit('mended-foe', { foe, ally, restored });
      return true;
    }
    if (move.type === 'shield') {
      if (foe.shield > 0) return false;
      foe.shield = foe.maxShield;
      foe.attackLock = 0.7;
      host.act(foe, 'cast', { landsIn: 0.4 });
      emit('shielded', { foe });
      return true;
    }
    if (move.type === 'summon') {
      const ready = listFoes().some((other) => other.calledBy === foe.id && (other.dormant || other.dead));
      if (!ready) return false;
      begin(foe, move, victim);
      return true;
    }
    if (move.type === 'blink') {
      const prey = farthestVictim(foe);
      const aim = positionOf(prey);
      const from = positionOf(foe);
      if (distanceBetween(from, aim) < 3) return false;
      const turn = turnToward(from, aim);
      const left = { x: from.x, z: from.z };
      const spot = pointAlong(aim, turn, 1.3);
      host.place(foe, spot.x, spot.z);
      emit('blinked', { foe, from: left });
      begin(foe, move, prey);
      return true;
    }
    const prey = move.hunts ? farthestVictim(foe) : victim;
    const reach = move.hunts ? distanceBetween(positionOf(foe), positionOf(prey)) : distance;
    if (reach > (move.range ?? Infinity) || reach < (move.minRange ?? 0)) return false;
    begin(foe, move, prey);
    return true;
  }

  // --- one enemy -------------------------------------------------------------

  function stride(foe, aim, sign, delta, speed) {
    const self = positionOf(foe);
    const distance = distanceBetween(self, aim) || 1;
    const step = speed * (foe.slowTimer > 0 ? SLOWED_PACE : 1) * delta * sign;
    const profile = profileOf(foe);
    host.move(foe, ((aim.x - self.x) / distance) * step, ((aim.z - self.z) / distance) * step, { ghost: profile.ghost === true });
  }

  function walk(foe, aim, sign, delta, speed) {
    if (!isHeld(foe)) stride(foe, aim, sign, delta, speed);
    host.act(foe, isHeld(foe) ? 'idle' : 'run');
  }

  function notice(foe, distance) {
    // Not living(), which would make a new list for every sleeper in every step.
    const seesFriend = () => listFoes().some((other) => isHere(other) && other.awake && other !== foe
      && distanceBetween(positionOf(other), positionOf(foe)) < PACK_SIGHT);
    const sight = profileOf(foe).sight ?? SIGHT;
    // Something in disguise waits for its prey to come close.
    if (profileOf(foe).disguised) return distance < sight;
    return distance < sight || sinceEntry > PATIENCE || (sinceEntry > 1.2 && seesFriend());
  }

  function advancePhase(foe) {
    const { phases = [] } = profileOf(foe);
    const next = phases[foe.phase];
    if (!next || foe.hp > foe.maxHp * next.below) return;
    foe.phase += 1;
    foe.moveTimers = profileOf(foe).moves.map((move, index) => (
      (move.phase ?? 0) === foe.phase ? move.first ?? 1 : Math.min(foe.moveTimers[index], 2)));
    foe.attackCooldown = Math.min(foe.attackCooldown, 0.6);
    if (next.shield) {
      foe.maxShield = Math.max(foe.maxShield, Math.round(next.shield * (foe.maxHp / profileOf(foe).maxHp)));
      foe.shield = foe.maxShield;
    }
    emit('phase', { foe, phase: foe.phase, label: next.label });
  }

  const awayFrom = (from, self) => ({ x: 2 * self.x - from.x, z: 2 * self.z - from.z });

  // Step by step away from somebody huge, without turning its back.
  function shyAway(foe, self, delta, speed) {
    const hero = positionOf('hero');
    const { x, z } = self;
    if (!isHeld(foe) && distanceBetween(self, hero) < RESPECT) stride(foe, hero, -1, delta, speed);
    // Nor does it run against a wall.
    host.act(foe, distanceBetween({ x, z }, positionOf(foe)) > speed * delta * 0.3 ? 'run' : 'idle');
    host.face(foe, hero);
  }

  function stepFoe(foe, seconds) {
    const profile = profileOf(foe);
    tickStatuses(foe, seconds);
    // Time may pass more slowly for some of them.
    const delta = seconds * combat.paceOf(foe);
    // And some only take longer from one attack to the next. The warning before it stays.
    const waited = delta * combat.restPaceOf(foe);
    foe.attackCooldown = Math.max(0, foe.attackCooldown - waited);
    foe.attackLock = Math.max(0, foe.attackLock - delta);
    const self = positionOf(foe);
    const victim = chooseVictim(self, combat.victimsFor(foe), positionOf, foe.victim);
    foe.victim = victim;
    // With nobody to see, it looks the other way.
    const aim = victim ? positionOf(victim) : awayFrom(positionOf('hero'), self);
    const distance = victim ? distanceBetween(self, aim) : Infinity;
    if (!foe.awake) {
      if (!notice(foe, distance)) {
        host.act(foe, 'idle');
        return;
      }
      foe.awake = true;
    }
    if (profile.disguised && !foe.revealed) {
      foe.revealed = true;
      emit('revealed', { foe });
    }
    const swift = 1 + (profile.phases?.[foe.phase - 1]?.haste ?? 0);
    foe.moveTimers.forEach((timer, index) => { foe.moveTimers[index] = Math.max(0, timer - waited * swift); });
    advancePhase(foe);
    const attack = foe.pendingEnemyAttack;
    // Nothing stops a boss in the middle of a leap or a charge.
    const isUnstoppable = foe.boss && attack?.kind === 'cast' && !attack.interruptible;
    if (isDisabled(foe) && !isUnstoppable) {
      foe.pendingEnemyAttack = null;
      host.act(foe, 'idle');
      return;
    }
    if (attack) {
      attack.remaining -= delta;
      if (attack.remaining > 0) return;
      if (attack.kind === 'melee') landBlow(foe, attack);
      else land(foe);
      return;
    }
    if (foe.attackLock > 0) {
      host.face(foe, aim);
      return;
    }
    if (!victim && combat.isCowed(foe)) {
      shyAway(foe, self, delta, profile.speed);
      return;
    }
    if (!victim) {
      host.face(foe, aim);
      host.act(foe, 'idle');
      return;
    }
    for (const [index, move] of (profile.moves ?? []).entries()) {
      if (foe.moveTimers[index] > 0 || !tryMove(foe, move, victim, distance)) continue;
      // Healing and calling for help take as long as ever.
      foe.moveTimers[index] = move.cooldown / (move.damage ? foe.markHaste : 1);
      return;
    }
    const speed = profile.speed * swift;
    if (distance > profile.desiredRange) {
      walk(foe, aim, 1, delta, speed * (profile.chaseMult ?? 1));
      return;
    }
    if (profile.stands === 'far' && distance < profile.desiredRange - 1.6) {
      walk(foe, aim, -1, delta, speed * 0.75);
      return;
    }
    host.face(foe, aim);
    if (profile.damage && foe.attackCooldown <= 0 && distance <= profile.attackRange) {
      foe.pendingEnemyAttack = {
        kind: 'melee', victim, label: profile.blow ?? 'STRIKE', damage: profile.damage,
        duration: profile.windup, remaining: profile.windup, interruptible: false,
      };
      foe.attackCooldown = profile.attackCooldown / swift / foe.haste;
      foe.attackLock = profile.windup + 0.38;
      host.act(foe, 'strike', { landsIn: profile.windup });
      return;
    }
    host.act(foe, 'idle');
  }

  function landBlow(foe, { victim, damage, label }) {
    foe.pendingEnemyAttack = null;
    if (victim !== 'hero' && !isActive(victim)) return;
    if (distanceBetween(positionOf(foe), positionOf(victim)) > profileOf(foe).attackRange) {
      if (victim === 'hero') emit('missed-blow', { foe });
      return;
    }
    combat.hurt(victim, damage * foe.might, { source: foe.name, label, attacker: foe });
  }

  // --- the room --------------------------------------------------------------

  // Traps mark the floor like anyone else, and do not care who stands there.
  function stepTraps(delta) {
    for (const trap of traps) {
      if (trap.attack) {
        trap.attack.remaining -= delta;
        if (trap.attack.remaining > 0) continue;
        const { attack } = trap;
        trap.attack = null;
        strikeShapes(attack, null);
        continue;
      }
      trap.wait -= delta;
      if (trap.wait > 0) continue;
      trap.wait = trap.every;
      const shape = { type: 'circle', x: trap.x, z: trap.z, radius: trap.radius };
      trap.attack = {
        kind: 'trap', label: trap.label, color: trap.color, move: { type: 'circle', trap: trap.kind, foeDamage: trap.foeDamage },
        shapes: [shape], damage: trap.damage, duration: trap.warn, remaining: trap.warn, interruptible: false,
      };
      emit('threat', { foe: null, attack: trap.attack });
    }
  }

  // Nobody is left to set them off, so a warning goes out.
  function restTraps() {
    for (const trap of traps) {
      if (!trap.attack) continue;
      trap.attack.remaining = 0;
      trap.attack = null;
    }
  }

  function callWaves(delta) {
    // Most steps have no later wave to think about, and then this makes no lists.
    if (!listFoes().some((foe) => foe.roomId === roomId && foe.dormant && isGuardian(foe))) return;
    const guardians = listFoes().filter((foe) => foe.roomId === roomId && isGuardian(foe));
    const waiting = guardians.filter(({ dormant }) => dormant);
    if (guardians.length - waiting.length > WAVE_LEFT) return;
    const isLesson = waiting.some(({ teaches }) => teaches);
    if (isLesson && guardians.length > waiting.length) return;
    lessonPause -= delta;
    if (isLesson && lessonPause > 0) return;
    lessonPause = LESSON_PAUSE;
    const next = Math.min(...waiting.map(({ wave }) => wave));
    const arriving = waiting.filter(({ wave }) => wave === next);
    for (const foe of arriving) {
      wake(foe);
      foe.awake = true;
      emit('arrived', { foe, called: false });
    }
    emit('wave', { wave: next, count: arriving.length, isLesson });
  }

  // What was called up falls with whoever called it.
  function crumble() {
    for (const foe of listFoes()) {
      if (!foe.calledBy || foe.dead || foe.dormant) continue;
      if (!listFoes().find(({ id }) => id === foe.calledBy).dead) continue;
      foe.hp = 0;
      foe.dead = true;
      foe.pendingEnemyAttack = null;
      emit('crumbled', { foe });
    }
  }

  // Starts over in whatever room the hero is in now.
  function enterRoom() {
    roomId = getState().currentRoomId;
    sinceEntry = 0;
    traps = trapsIn(roomId).map((trap) => ({ ...trap, wait: trap.first ?? trap.every, attack: null }));
  }

  return {
    enterRoom,
    step(delta) {
      if (getState().currentRoomId !== roomId) enterRoom();
      crumble();
      const foes = living();
      if (foes.length === 0 && !listFoes().some((foe) => foe.roomId === roomId && isGuardian(foe))) {
        restTraps();
        return;
      }
      sinceEntry += delta;
      const heroFell = () => getState().playerHp <= 0;
      for (const foe of foes) if (!foe.dead && !heroFell()) stepFoe(foe, delta);
      if (heroFell()) return;
      callWaves(delta);
      stepTraps(delta);
    },
    // Every blow that is on its way to the hero, for anyone who wants to parry it.
    swings: () => living().filter(({ pendingEnemyAttack: blow }) => blow?.kind === 'melee' && blow.victim === 'hero')
      .map(({ id, pendingEnemyAttack: { remaining } }) => ({ id, remaining })),
    // Every mark on the floor right now, for anyone who wants to get out of it.
    threats() {
      return [
        ...living().filter(({ pendingEnemyAttack }) => pendingEnemyAttack?.shapes?.length > 0).map(({ pendingEnemyAttack }) => pendingEnemyAttack),
        ...traps.filter(({ attack }) => attack).map(({ attack }) => attack),
      ];
    },
  };
}
