// Combat rules shared by the rendered game and the headless core: what each
// ability does, how damage is worked out, and what a hit does to its target.
//
// The engine changes plain state and reports what happened through `emit`. The
// rendered game turns those reports into effects and sound; the headless core
// records them. A rule belongs here, never in one of the two callers.

import {
  companionMaxHp, createCompanion, isActive, reviveCompanions, stepCompanions,
} from './companions.js';
import { distanceToLine, lineToward, pointAlong } from './lines.js';
import { needsTarget } from './heroes.js';
import {
  ISOLATED_RADIUS,
  advanceBurn,
  clearBurn,
  difficultyMultipliers,
  igniteTarget,
  isInterruptibleAttack,
} from './world-rules.js';

const MIN_COOLDOWN = 0.3;
const WARD_DAMAGE_MULT = 1.4;
const WARD_SPEED_MULT = 1.25;
// A rush has to end next to its target; a wall in the way makes it miss.
const RUSH_REACH = 3.4;
export const RUSH_STOP_DISTANCE = 1.7;
// The target may step back while a hit is on its way.
const RANGE_GRACE = 0.6;
// How far beyond reach the hero follows an enemy before choosing another.
const FOLLOW_DISTANCE = 1.5;
// A line or a shape on the floor catches whoever stands on its edge.
const BODY_RADIUS = 0.45;
// A level gained in a fight is a second wind.
const LEVEL_HEAL_PCT = 0.25;
const ECHO_SECONDS = 0.35;
const METEOR_FALL_SECONDS = 0.45;
// Being struck back needs the attacker close by.
const RIPOSTE_REACH = 4;
const STAGGER_SECONDS = 0.28;
const SNARED_PACE = 0.45;

// Bosses and champions shrug off part of what stops anyone else.
const secondsFor = (effect, enemy) => (enemy.boss ? effect.warden ?? effect.seconds : effect.seconds);

export function createCombatState() {
  return {
    frenzy: 0,
    lifesteal: 0,
    shelter: 0,
    surge: 0,
    packFrenzy: 0,
    attackCount: 0,
    summonCount: 0,
    wall: 0,
    empowered: 0,
    spellCount: 0,
    lastStandRoom: null,
    // Caught in a web, or in someone's curse.
    snared: 0,
    // What lies on the floor for a while, and what is still about to happen.
    // Both hold plain data only, so a run can be saved in the middle of them.
    zones: [],
    pending: [],
  };
}

// getState()       { playerHp, playerMaxHp, playerBuffTimer, actionCooldowns, difficulty,
//                    signatureUnlocked, combat, companions, level, currentRoomId }
// getKit()         resolveKit() result
// getRelic()       equipped item definition or null
// getLevel()       the level the experience so far is worth
// giftOf(effect)   what the people saved in Ravenrest add, see giftBonus()
// listEnemies()    every enemy, dead ones included
// canReach(enemy)  whether the enemy is in a room that is open to the hero
// positionOf(e)    { x, z } of the hero ('hero'), an enemy, or a companion
// launch(slot, ability, target, arrive)  sends a bolt and calls arrive() when it lands
// companionHost    movement callbacks for stepCompanions()
// placeCompanion(companion)  gives a new or returning companion its position
// field            { moveHero(x, z, { how }), pushEnemy(enemy, dx, dz),
//                    putCompanion(companion, x, z), heading() }, where heading() is
//                    the turn the player steers toward, or null
export function createCombat({
  getState, getKit, getRelic, getLevel, giftOf = () => 0, difficulties, listEnemies, canReach, positionOf,
  launch, companionHost, placeCompanion, field, emit,
}) {
  // The enemy the hero last struck. Strikers go for it first.
  let focus = null;
  // Who fell in this burst of ice, and how many bursts are going off inside it.
  const fallen = [];
  let bursting = 0;

  const abilityFor = (slot) => getKit().abilities[slot];
  const living = () => listEnemies().filter((enemy) => !enemy.dead && canReach(enemy));
  const distanceTo = (enemy, from = 'hero') => {
    const a = positionOf(from);
    const b = positionOf(enemy);
    return Math.hypot(a.x - b.x, a.z - b.z);
  };

  function attackTimeMult(slot) {
    const { combat } = getState();
    return slot === 'attack' && combat.frenzy > 0 ? getKit().abilities.signature.attackTimeMult ?? 1 : 1;
  }

  function cooldownFor(slot) {
    const relicMult = getRelic()?.cooldown?.[slot] ?? 1;
    const calm = 1 - (getKit().passives.cooldownPct ?? 0);
    return Math.max(MIN_COOLDOWN, abilityFor(slot).cooldown * relicMult * calm * (1 - giftOf('cooldownPct')) * attackTimeMult(slot));
  }

  const windupFor = (slot) => abilityFor(slot).windup * attackTimeMult(slot);
  const recoveryFor = (slot) => abilityFor(slot).recovery * attackTimeMult(slot);

  function moveSpeedMult() {
    const { combat, playerBuffTimer } = getState();
    const surge = combat.surge > 0 ? getKit().passives.killSurge?.speedPct ?? 0 : 0;
    return (1 + surge) * (playerBuffTimer > 0 ? WARD_SPEED_MULT : 1) * (combat.snared > 0 ? SNARED_PACE : 1);
  }

  // How close an enemy has to be for an ability, or null when that never matters.
  function reachFor(slot) {
    const ability = abilityFor(slot);
    if (!ability) return null;
    if (needsTarget(ability)) return ability.range;
    return ability.kind === 'burst' ? ability.radius : null;
  }

  // Who an ability goes for when the player has not chosen: for an interrupt,
  // someone casting; then the enemy already being fought, unless it got away;
  // then whoever is closest.
  function pickTarget(slot, current = null) {
    const near = enemiesNear('hero', Infinity);
    const reach = reachFor(slot);
    const within = (enemy, distance) => near.includes(enemy) && distanceTo(enemy) <= distance;
    const caster = abilityFor(slot).interrupts
      && near.find((enemy) => isInterruptibleAttack(enemy.pendingEnemyAttack) && within(enemy, reach));
    if (caster) return caster;
    return within(current, reach + FOLLOW_DISTANCE) ? current : near[0] ?? null;
  }

  // Why an ability cannot be used right now, or null when it can. An ability that
  // hits all around the hero takes a target only to check that it will hit.
  function blockReason(slot, target) {
    const state = getState();
    const ability = abilityFor(slot);
    if (!ability) return 'not-learned';
    if (slot === 'signature' && !state.signatureUnlocked) return 'locked';
    if (ability.kind === 'pounce' && beasts().length === 0) return 'no-beasts';
    if (needsTarget(ability) && (!target || target.dead || !canReach(target))) return 'invalid-target';
    if (state.actionCooldowns[slot] > 0) return 'cooldown';
    if (ability.kind === 'heal' && state.playerHp >= state.playerMaxHp && !healsCompanions()) return 'hp-full';
    if (target && reachFor(slot) !== null && distanceTo(target) > reachFor(slot)) return 'out-of-range';
    return null;
  }

  function healsCompanions() {
    return Boolean(getKit().passives.sharedHealing)
      && getState().companions.some((companion) => isActive(companion) && companion.hp < companion.maxHp);
  }

  // The cooldown starts with the wind-up, so a kill caused by the ability can
  // still affect it.
  function begin(slot) {
    getState().actionCooldowns[slot] = cooldownFor(slot);
  }

  // Resolves an ability once its wind-up ends. An echo is a spell that the hero
  // cast a moment ago, going off again by itself.
  function release(slot, target, { echo = false } = {}) {
    const ability = abilityFor(slot);
    const state = getState();
    // Taken back between the wind-up and now.
    if (!ability) return;
    if (needsTarget(ability)) {
      const reach = ability.rush ? RUSH_REACH : ability.range + RANGE_GRACE;
      if (!target || target.dead || !canReach(target) || distanceTo(target) > reach) {
        if (!echo) emit('missed', { slot, ability });
        return;
      }
    }
    emit('released', { slot, ability, target, echo });
    if (!echo) countSpell(slot, ability);
    switch (ability.kind) {
      case 'melee':
        strike(slot, target);
        break;
      case 'bolt':
        launch(slot, ability, target, () => {
          // A gate may have closed on the target while the bolt was in the air.
          if (abilityFor(slot) && !target.dead && canReach(target)) {
            emit('landed', { slot, ability, target });
            strike(slot, target);
          }
        });
        break;
      case 'burst':
        for (const enemy of enemiesNear('hero', ability.radius)) hit(slot, enemy);
        if (ability.wardSeconds) {
          state.playerBuffTimer = Math.max(state.playerBuffTimer, ability.wardSeconds);
          emit('warded', { seconds: ability.wardSeconds });
        }
        if (ability.empower) state.combat.empowered = ability.empower.hits;
        if (ability.spin) {
          placeZone(slot, positionOf('hero'), { seconds: ability.spin.seconds, every: ability.spin.every, follow: true });
        }
        break;
      case 'blast':
        for (const enemy of enemiesNear(target, ability.radius)) hit(slot, enemy);
        break;
      case 'line':
        strikeLines(slot, ability, target);
        break;
      case 'zone': {
        const spot = ability.at === 'target' ? target : 'hero';
        const { x, z } = positionOf(spot);
        placeZone(slot, { x, z }, { seconds: ability.seconds, every: ability.every, turn: facing(target) });
        if (ability.impact) {
          const landing = { ...ability, ...ability.impact };
          for (const enemy of enemiesNear(spot, ability.radius)) hit(slot, enemy, 1, { ability: landing });
        }
        break;
      }
      case 'wall':
        state.combat.wall = ability.seconds;
        break;
      case 'blink':
        blink(ability);
        break;
      case 'pounce':
        for (const companion of beasts()) {
          if (target.dead) break;
          const { x, z } = positionOf(target);
          field.putCompanion(companion, x, z);
          companionStrike(companion, target, 'pounce', ability.beastPct);
        }
        break;
      case 'heal': {
        healHero(state.playerMaxHp * ability.healPct, ability.name, { countsForDeed: true });
        const shared = getKit().passives.sharedHealing;
        if (shared) {
          for (const companion of state.companions) if (isActive(companion)) companion.hp = companion.maxHp;
          state.combat.shelter = shared.seconds;
        }
        break;
      }
      case 'ward':
        state.playerBuffTimer = ability.seconds;
        emit('warded', { seconds: ability.seconds });
        break;
      case 'lifesteal':
        state.combat.lifesteal = ability.seconds;
        break;
      case 'frenzy':
        state.combat.frenzy = ability.seconds;
        state.actionCooldowns.attack = 0;
        break;
      case 'pack':
        callPack(ability);
        break;
      default:
        throw new Error(`Unknown ability kind "${ability.kind}".`);
    }
    if (ability.meteors) {
      for (let index = 0; index < ability.meteors.count; index += 1) {
        later('meteor', slot, 0.3 + index * ability.meteors.every, { index });
      }
    }
  }

  // --- skills that reach farther than one blow -------------------------------

  const beasts = () => getState().companions
    .filter((companion) => isActive(companion) && !['decoy', 'healer'].includes(getKit().companions[companion.kind].role));

  // The direction from the hero to a target, or where the hero is heading.
  function facing(target) {
    if (!target) return 0;
    const from = positionOf('hero');
    const to = positionOf(target);
    return Math.atan2(to.x - from.x, to.z - from.z);
  }

  function later(type, slot, seconds, details = {}) {
    getState().combat.pending.push({ type, slot, in: seconds, ...details });
  }

  function countSpell(slot, ability) {
    const every = getKit().passives.echoEvery;
    if (!every || !['bolt', 'blast', 'burst', 'zone'].includes(ability.kind)) return;
    const { combat } = getState();
    combat.spellCount += 1;
    if (combat.spellCount % every === 0) later('echo', slot, ECHO_SECONDS);
  }

  function enemiesAlong(line, width) {
    return living().filter((enemy) => distanceToLine(positionOf(enemy), line) <= width / 2 + BODY_RADIUS);
  }

  function strikeLines(slot, ability, target) {
    const hero = positionOf('hero');
    const { count = 1, degrees = 0 } = ability.fan ?? {};
    // A dash ends just behind the target instead of at full length.
    const length = ability.dash ? Math.min(ability.length, distanceTo(target) + 2.4) : ability.length;
    const lines = Array.from({ length: count }, (_, index) => (
      lineToward(hero, facing(target) + (index - (count - 1) / 2) * degrees * (Math.PI / 180), length)));
    focus = target;
    emit('lines', { slot, ability, lines });
    const struck = new Set(lines.flatMap((line) => enemiesAlong(line, ability.width)));
    for (const enemy of struck) hit(slot, enemy);
    if (ability.dash) field.moveHero(lines[0].x1, lines[0].z1, { how: 'dash' });
    if (ability.returnsAfter) later('return', slot, ability.returnsAfter, { line: lines[0] });
  }

  // Away from the closest enemy, or wherever the player is steering.
  function blink(ability) {
    const { x, z } = positionOf('hero');
    const [closest] = enemiesNear('hero', Infinity);
    const heading = field.heading() ?? (closest ? facing(closest) + Math.PI : 0);
    const { x1, z1 } = lineToward({ x, z }, heading, ability.distance);
    field.moveHero(x1, z1, { how: 'blink' });
    const { combat } = getState();
    combat.summonCount += 1;
    addCompanion(ability.image.kind, {
      uid: `${ability.image.kind}-${combat.summonCount}`, seconds: ability.image.seconds,
    }, { x, z });
  }

  function placeZone(slot, { x, z }, { seconds, every, turn = 0, follow = false }) {
    const { combat } = getState();
    combat.summonCount += 1;
    const zone = {
      id: combat.summonCount, slot, x, z, turn, follow, remaining: seconds, every, next: every, caught: 0,
    };
    combat.zones.push(zone);
    emit('zone', { zone, ability: abilityFor(slot) });
    // A trap is sprung at once.
    if (abilityFor(slot).snare) stepZone(zone);
  }

  function isInside(entity, zone, ability) {
    const point = positionOf(entity);
    if (ability.length && ability.kind === 'zone') {
      // A wall stands across the way the hero was facing.
      const start = pointAlong(zone, zone.turn + Math.PI / 2, -ability.length / 2);
      return distanceToLine(point, lineToward(start, zone.turn + Math.PI / 2, ability.length)) <= ability.radius + BODY_RADIUS;
    }
    return Math.hypot(point.x - zone.x, point.z - zone.z) <= ability.radius;
  }

  function stepZone(zone) {
    const state = getState();
    const ability = abilityFor(zone.slot);
    const inside = ability.damage ? living().filter((enemy) => isInside(enemy, zone, ability)) : [];
    for (const enemy of inside) {
      const held = ability.snare && zone.caught < ability.snare.count && !(enemy.stunTimer > 0);
      if (held) zone.caught += 1;
      hit(zone.slot, enemy, ability.spin?.pct ?? 1, {
        ability: held ? { ...ability, stun: ability.snare } : { ...ability, stun: undefined, freeze: undefined, interrupts: false },
        tick: true,
      });
    }
    if (ability.healPct && isInside('hero', zone, ability)) healHero(state.playerMaxHp * ability.healPct, ability.name);
  }

  function tickZones(delta) {
    const { combat } = getState();
    for (const zone of [...combat.zones]) {
      if (zone.follow) Object.assign(zone, { x: positionOf('hero').x, z: positionOf('hero').z });
      zone.remaining -= delta;
      zone.next -= delta;
      while (zone.next <= 1e-9) {
        zone.next += zone.every;
        stepZone(zone);
      }
      if (zone.remaining > 1e-9) continue;
      combat.zones = combat.zones.filter((other) => other !== zone);
      emit('zone-over', { zone });
    }
  }

  function tickPending(delta) {
    const { combat } = getState();
    for (const event of combat.pending) event.in -= delta;
    const due = combat.pending.filter((event) => event.in <= 1e-9);
    combat.pending = combat.pending.filter((event) => event.in > 1e-9);
    for (const event of due) happen(event);
  }

  function happen(event) {
    const { slot } = event;
    const ability = abilityFor(slot);
    if (!ability) return;
    const strikeAround = (radius, pct) => {
      for (const enemy of living()) {
        const { x, z } = positionOf(enemy);
        if (Math.hypot(x - event.x, z - event.z) <= radius) hit(slot, enemy, pct, { statuses: false });
      }
    };
    switch (event.type) {
      case 'return':
        // It comes back to wherever the hero is now.
        event.line = { x0: event.line.x1, z0: event.line.z1, x1: positionOf('hero').x, z1: positionOf('hero').z };
        emit('line-back', { slot, ability, line: event.line });
        for (const enemy of enemiesAlong(event.line, ability.width)) hit(slot, enemy);
        break;
      case 'aftershock':
        emit('aftershock', { slot, ability, x: event.x, z: event.z, radius: ability.aftershock.radius });
        strikeAround(ability.aftershock.radius, ability.aftershock.pct);
        break;
      case 'meteor': {
        const near = enemiesNear('hero', Infinity).slice(0, 6);
        if (near.length === 0) break;
        // Each falls on someone else, and can be seen coming.
        const { x, z } = positionOf(near[event.index % near.length]);
        emit('meteor-falling', { slot, ability, x, z, seconds: METEOR_FALL_SECONDS });
        later('meteor-lands', slot, METEOR_FALL_SECONDS, { x, z });
        break;
      }
      case 'meteor-lands':
        emit('meteor-landed', { slot, ability, x: event.x, z: event.z, radius: ability.meteors.radius });
        strikeAround(ability.meteors.radius, ability.meteors.pct);
        break;
      case 'echo':
        release(slot, needsTarget(ability) ? pickTarget(slot, focus) : null, { echo: true });
        break;
      default:
        throw new Error(`Unknown event "${event.type}".`);
    }
  }

  function enemiesNear(center, radius, exclude = null) {
    return living()
      .filter((enemy) => enemy !== exclude)
      .map((enemy) => ({ enemy, distance: distanceTo(enemy, center) }))
      .filter(({ distance }) => distance <= radius)
      .sort((first, second) => first.distance - second.distance)
      .map(({ enemy }) => enemy);
  }

  function strike(slot, target) {
    const ability = abilityFor(slot);
    if (focus !== target && getKit().passives.markPct) emit('marked', { enemy: target });
    focus = target;
    // Work out who else is hit before anyone dies or moves.
    const inArc = ability.arcDegrees ? enemiesInArc(target, ability) : [];
    const cleaved = ability.cleave ? enemiesNear(target, ability.cleave.radius, target).slice(0, ability.cleave.count) : [];
    const splashed = ability.splash ? enemiesNear(target, ability.splash.radius, target) : [];
    const { x, z } = positionOf(target);
    const behind = ability.pierce
      ? enemiesAlong(lineToward({ x, z }, facing(target), ability.pierce.length), ability.pierce.width).filter((enemy) => enemy !== target)
      : [];
    hit(slot, target);
    for (const enemy of inArc) hit(slot, enemy);
    for (const enemy of cleaved) hit(slot, enemy, ability.cleave.pct);
    for (const enemy of splashed) hit(slot, enemy, ability.splash.pct, { statuses: ability.splash.statuses === true });
    if (behind.length > 0) emit('pierced', { slot, ability, from: { x, z }, turn: facing(target) });
    for (const enemy of behind) hit(slot, enemy, ability.pierce.pct, { statuses: false });
    if (ability.aftershock) later('aftershock', slot, ability.aftershock.after, { x, z });
    if (slot !== 'attack') return;
    const { combat } = getState();
    combat.empowered = Math.max(0, combat.empowered - 1);
    countAttack(target);
  }

  function enemiesInArc(target, ability) {
    const hero = positionOf('hero');
    const aim = facing(target);
    const half = (ability.arcDegrees / 2) * (Math.PI / 180);
    return enemiesNear('hero', ability.range, target).filter((enemy) => {
      const point = positionOf(enemy);
      const turn = Math.atan2(point.x - hero.x, point.z - hero.z) - aim;
      return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) <= half;
    });
  }

  function countAttack(target) {
    const every = getKit().passives.packStrikeEvery;
    if (!every) return;
    const { combat } = getState();
    combat.attackCount += 1;
    if (combat.attackCount < every) return;
    combat.attackCount = 0;
    for (const companion of beasts()) if (!target.dead) companionStrike(companion, target, 'second-bite');
  }

  // The share a banner adds while the hero stands near it.
  function bannerPct() {
    return getState().combat.zones.reduce((sum, zone) => {
      const ability = abilityFor(zone.slot);
      return ability.empowerPct && isInside('hero', zone, ability) ? Math.max(sum, ability.empowerPct) : sum;
    }, 0);
  }

  function damageFor(slot, enemy, ability) {
    const state = getState();
    const { abilities, passives } = getKit();
    let bonus = (ability.damagePct ?? 0) + bannerPct() + giftOf('damagePct');
    if (state.combat.wall > 0) bonus += abilities.skill2.damagePct ?? 0;
    if (passives.markPct && enemy === focus) bonus += passives.markPct;
    if (slot === 'attack' && state.combat.empowered > 0) bonus += abilities.skill1?.empower?.pct ?? 0;
    if (ability.vsFrozenPct && enemy.frozenTimer > 0) bonus += ability.vsFrozenPct;
    if (ability.vsIsolatedPct && enemiesNear(enemy, ISOLATED_RADIUS, enemy).length === 0) bonus += ability.vsIsolatedPct;
    if (ability.execute && enemy.hp / enemy.maxHp < ability.execute.below) bonus += ability.execute.pct;
    if (passives.lowHealthPowerPct) bonus += passives.lowHealthPowerPct * (1 - state.playerHp / state.playerMaxHp);
    const ward = state.playerBuffTimer > 0 ? WARD_DAMAGE_MULT : 1;
    const relic = getRelic()?.damage?.[slot] ?? 1;
    return (enemy.boss ? ability.wardenDamage : ability.damage) * (1 + bonus) * ward * relic;
  }

  // `tick` marks one of many small hits, from something lying on the floor.
  function hit(slot, enemy, scale = 1, { statuses = true, ability = abilityFor(slot), tick = false } = {}) {
    if (enemy.dead) return;
    const amount = Math.max(1, Math.round(damageFor(slot, enemy, ability) * scale));
    const shattered = Boolean(ability.vsFrozenPct) && enemy.frozenTimer > 0;
    if (statuses) {
      if (ability.interrupts) interrupt(enemy, slot);
      if (ability.freeze) {
        enemy.frozenTimer = Math.max(enemy.frozenTimer, secondsFor(ability.freeze, enemy));
        emit('enemy-status', { enemy, status: 'frozen' });
      }
      if (ability.stun) {
        enemy.stunTimer = Math.max(enemy.stunTimer, secondsFor(ability.stun, enemy));
        emit('enemy-status', { enemy, status: 'stunned' });
      }
      if (ability.slowSeconds) enemy.slowTimer = Math.max(enemy.slowTimer ?? 0, ability.slowSeconds);
    }
    damageEnemy(enemy, amount, { source: 'hero', slot, ability, shattered, tick });
    if (statuses && ability.burn && !enemy.dead) igniteTarget(enemy, ability.burn.damage, ability.burn.seconds);
  }

  // Any hit from an interrupting ability also cancels an ordinary swing. A leap or
  // a charge has to be dodged.
  function interrupt(enemy, slot) {
    const attack = enemy.pendingEnemyAttack;
    if (!attack || (attack.kind !== 'melee' && !isInterruptibleAttack(attack))) return;
    enemy.pendingEnemyAttack = null;
    if (isInterruptibleAttack(attack)) emit('interrupted', { enemy, attack, slot });
  }

  // A shield takes the blow for whoever holds it. Key 2 breaks it at once.
  function hitShield(enemy, amount, info) {
    const left = info.slot === 'interrupt' ? 0 : Math.max(0, enemy.shield - amount);
    const taken = enemy.shield - left;
    enemy.shield = left;
    emit(left > 0 ? 'shield-hit' : 'shield-broken', { enemy, amount: taken, ...info });
  }

  // Something other than the hero hurts an enemy: a trap, or one of their own.
  const hurtFoe = (enemy, amount, info) => damageEnemy(enemy, Math.round(amount), info);

  function snare(seconds) {
    const { combat, playerBuffTimer } = getState();
    if (playerBuffTimer > 0) return;
    combat.snared = Math.max(combat.snared, seconds);
    emit('snared', { seconds });
  }

  function damageEnemy(enemy, amount, info) {
    // Two blows can land in the same moment; only the first one kills.
    if (enemy.dead) return;
    enemy.awake = true;
    if (enemy.shield > 0) {
      hitShield(enemy, amount, info);
      return;
    }
    enemy.hp = Math.max(0, enemy.hp - amount);
    const staggers = info.source === 'hero' && !info.tick && !enemy.boss && !enemy.champion;
    // Quick blows stagger briefly, so hammering key 1 cannot hold a foe still.
    if (staggers) enemy.attackLock = Math.max(enemy.attackLock ?? 0, info.slot === 'attack' ? cooldownFor('attack') * 0.3 : STAGGER_SECONDS);
    emit('enemy-hit', { enemy, amount, staggers, ...info });
    const state = getState();
    if (info.source === 'hero' && state.combat.lifesteal > 0) {
      healHero(amount * getKit().abilities.guard.lifestealPct, getKit().abilities.guard.name);
    }
    if (enemy.hp > 0) return;
    // The practice target in town never falls.
    if (enemy.isPracticeDummy) {
      enemy.hp = enemy.maxHp;
      return;
    }
    const wasFrozen = enemy.frozenTimer > 0;
    enemy.dead = true;
    enemy.pendingEnemyAttack = null;
    clearBurn(enemy);
    enemy.frozenTimer = 0;
    enemy.stunTimer = 0;
    if (focus === enemy) focus = null;
    emit('enemy-killed', { enemy, ...info });
    const { passives } = getKit();
    if (passives.killSurge) {
      state.combat.surge = passives.killSurge.seconds;
      healHero(passives.killSurge.heal, 'Surge');
      emit('surge', {});
    }
    if (passives.frenzyPerKill && state.combat.frenzy > 0) state.combat.frenzy += passives.frenzyPerKill;
    if (info.source === 'hero') for (const slot of passives.readyOnKill ?? []) state.actionCooldowns[slot] = 0;
    fallen.push(enemy);
    if (passives.icyDeath && wasFrozen) {
      emit('icy-death', { enemy, radius: passives.icyDeath.radius });
      bursting += 1;
      for (const other of enemiesNear(enemy, passives.icyDeath.radius, enemy)) {
        damageEnemy(other, passives.icyDeath.damage, { source: 'hero', slot: 'interrupt', ability: abilityFor('interrupt') });
      }
      bursting -= 1;
    }
    syncLevel();
    // One burst can set off the next, and the room is cleared once, after the last.
    if (bursting > 0) return;
    const guardian = fallen.splice(0).find(({ calledBy }) => !calledBy);
    if (guardian && !listEnemies().some((other) => !other.dead && !other.calledBy && other.roomId === guardian.roomId)) roomCleared();
  }

  function roomCleared() {
    const state = getState();
    const earned = !state.signatureUnlocked;
    state.signatureUnlocked = true;
    revive('summon');
    emit('room-cleared', { signatureEarned: earned });
    syncLevel();
  }

  // Notices a level gained since the last look, whoever landed the blow.
  function syncLevel() {
    const state = getState();
    const level = getLevel();
    const gained = level - state.level;
    state.level = level;
    if (gained <= 0) return;
    healHero(state.playerMaxHp * LEVEL_HEAL_PCT, 'New level');
    emit('level-up', { level, gained });
  }

  // Whatever a skill left on the floor, in the air, or on the hero goes with it.
  function endWhatNobodyKnows({ abilities }) {
    const { combat } = getState();
    const needs = {
      return: 'returnsAfter', aftershock: 'aftershock', meteor: 'meteors', 'meteor-lands': 'meteors',
    };
    combat.pending = combat.pending.filter(({ type, slot }) => abilities[slot] && (!needs[type] || abilities[slot][needs[type]]));
    if (!abilities.skill2 || abilities.skill2.kind !== 'wall') combat.wall = 0;
    if (!abilities.skill1?.empower) combat.empowered = 0;
    const over = combat.zones.filter(({ slot, follow }) => !abilities[slot] || (follow && !abilities[slot].spin));
    combat.zones = combat.zones.filter((zone) => !over.includes(zone));
    for (const zone of over) emit('zone-over', { zone });
  }

  // After learning or taking back a skill: vitality, beasts, and anything still
  // under way follow the new kit.
  function kitChanged() {
    const state = getState();
    const kit = getKit();
    // Both ways alike, or taking a skill back and forth would heal.
    state.playerHp = Math.max(1, Math.min(state.playerHp + kit.maxHp - state.playerMaxHp, kit.maxHp));
    state.playerMaxHp = kit.maxHp;
    endWhatNobodyKnows(kit);
    for (let index = state.companions.length - 1; index >= 0; index -= 1) {
      const companion = state.companions[index];
      if (!kit.companions[companion.kind]) {
        state.companions.splice(index, 1);
        companion.down = true;
        emit('companion-left', { companion });
        continue;
      }
      const maxHp = maxHpOf(companion.kind);
      companion.hp = companion.down ? companion.hp : Math.max(1, Math.round(companion.hp * (maxHp / companion.maxHp)));
      companion.maxHp = maxHp;
      emit('companion-changed', { companion });
    }
    addStartingCompanions();
  }

  function healHero(amount, source, { countsForDeed = false } = {}) {
    const state = getState();
    const restored = Math.min(Math.round(amount), state.playerMaxHp - state.playerHp);
    if (restored > 0) state.playerHp += restored;
    if (restored > 0 || countsForDeed) emit('hero-healed', { amount: Math.max(0, restored), source, countsForDeed });
    return Math.max(0, restored);
  }

  function incomingDamage(raw) {
    const state = getState();
    const { enemyDamageMult } = difficultyMultipliers(state.difficulty, difficulties);
    const shelter = state.combat.shelter > 0 ? getKit().passives.sharedHealing?.damageTakenMult ?? 1 : 1;
    return raw * enemyDamageMult * shelter * (1 - giftOf('shelterPct'));
  }

  // Everyone an enemy may attack. Behind a Shield Wall, only the hero.
  function victimsFor(enemy) {
    const state = getState();
    const wall = state.combat.wall > 0 ? getKit().abilities.skill2 : null;
    if (wall && distanceTo(enemy) <= wall.radius) return ['hero'];
    return ['hero', ...state.companions.filter(isActive)];
  }

  // `victim` is 'hero' or a companion. `info.attacker` is the enemy who struck.
  function hurt(victim, raw, info = {}) {
    return victim === 'hero' ? hurtHero(raw, info) : hurtCompanion(victim, raw, info);
  }

  function hurtHero(raw, info) {
    const state = getState();
    const { combat } = state;
    // Several blows can land in the same moment, and nobody falls twice.
    if (state.playerHp <= 0) return;
    const { abilities, passives } = getKit();
    const frenzy = combat.frenzy > 0 ? abilities.signature.damageTakenMult ?? 1 : 1;
    const wall = combat.wall > 0 ? abilities.skill2.damageTakenMult : 1;
    const amount = Math.max(1, Math.round(incomingDamage(raw) * frenzy * wall));
    const absorbed = state.playerBuffTimer > 0;
    if (!absorbed) state.playerHp = Math.max(0, state.playerHp - amount);
    const saved = state.playerHp <= 0 && survives();
    emit('hero-hit', { amount, absorbed, ...info });
    if (saved) emit('last-stand', {});
    if (state.playerHp <= 0) {
      emit('hero-down', info);
      return;
    }
    const { attacker } = info;
    if (passives.riposte && (absorbed || combat.wall > 0) && attacker && !attacker.dead && distanceTo(attacker) <= RIPOSTE_REACH) {
      emit('riposte', { enemy: attacker });
      damageEnemy(attacker, passives.riposte, { source: 'hero', slot: 'interrupt', ability: abilities.interrupt });
    }
  }

  // Whether something keeps the hero alive through a blow that should kill.
  function survives() {
    const state = getState();
    const { passives } = getKit();
    if (passives.undyingFrenzy && state.combat.frenzy > 0) {
      state.playerHp = 1;
      return true;
    }
    if (!passives.lastStandSeconds || state.combat.lastStandRoom === state.currentRoomId) return false;
    state.playerHp = Math.max(1, Math.round(state.playerMaxHp * (passives.lastStandHpPct ?? 0)));
    state.combat.lastStandRoom = state.currentRoomId;
    state.playerBuffTimer = Math.max(state.playerBuffTimer, passives.lastStandSeconds);
    emit('warded', { seconds: passives.lastStandSeconds });
    return true;
  }

  function hurtCompanion(companion, raw, info) {
    if (companion.down) return;
    const amount = Math.max(1, Math.round(incomingDamage(raw)));
    companion.hp = Math.max(0, companion.hp - amount);
    emit('companion-hit', { companion, amount, ...info });
    if (companion.hp > 0) return;
    companion.down = true;
    companion.windup = 0;
    emit('companion-down', { companion });
  }

  // --- companions ----------------------------------------------------------

  const maxHpOf = (kind) => companionMaxHp(
    getKit(), kind, difficultyMultipliers(getState().difficulty, difficulties).enemyDamageMult,
  );

  // Beside the hero, unless they belong somewhere else.
  function addCompanion(kind, options, spot = null) {
    const companion = createCompanion(kind, getKit().companions[kind], options);
    companion.maxHp = maxHpOf(kind);
    companion.hp = companion.maxHp;
    getState().companions.push(companion);
    placeCompanion(companion);
    if (spot) field.putCompanion(companion, spot.x, spot.z);
    emit('companion-up', { companion });
  }

  // The companions a hero has at the start of a run, plus any already summoned
  // when a saved run resumes.
  function resetCompanions(summoned = []) {
    const { companions } = getState();
    for (const companion of companions.splice(0)) {
      companion.down = true;
      emit('companion-left', { companion });
    }
    focus = null;
    addStartingCompanions(summoned);
  }

  function addStartingCompanions(summoned = []) {
    const { companions } = getState();
    for (const [kind, definition] of Object.entries(getKit().companions)) {
      if (companions.some(({ uid }) => uid === kind)) continue;
      if (definition.from === 'start' || summoned.includes(kind)) addCompanion(kind);
    }
  }

  function revive(returns) {
    for (const companion of reviveCompanions(getState().companions, getKit().companions, returns)) {
      placeCompanion(companion);
      emit('companion-up', { companion });
    }
  }

  function callPack(ability) {
    const { companions, combat } = getState();
    revive('summon');
    for (const [kind, definition] of Object.entries(getKit().companions)) {
      if (definition.from === 'signature' && !companions.some((companion) => companion.uid === kind)) addCompanion(kind);
    }
    if (ability.extraBeasts) {
      const { kind, count, seconds } = ability.extraBeasts;
      for (let index = 0; index < count; index += 1) {
        combat.summonCount += 1;
        addCompanion(kind, { uid: `${kind}-visitor-${combat.summonCount}`, seconds });
      }
    }
    combat.packFrenzy = ability.seconds;
  }

  function companionStrike(companion, target, label = 'companion', scale = 1) {
    const { companions, passives } = getKit();
    const definition = companions[companion.kind];
    const mark = target === focus ? 1 + (passives.markPct ?? 0) : 1;
    const damage = target.boss ? definition.wardenDamage : definition.damage;
    damageEnemy(target, Math.round(damage * scale * mark), {
      source: 'companion', companion, definition, label,
    });
  }

  // Everyone a healer looks after, as who they are and how much health is left.
  function patients() {
    const { companions, playerHp, playerMaxHp } = getState();
    return [
      { who: 'hero', hp: playerHp, maxHp: playerMaxHp },
      ...companions.filter((companion) => isActive(companion) && getKit().companions[companion.kind].role !== 'decoy')
        .map((companion) => ({ who: companion, hp: companion.hp, maxHp: companion.maxHp })),
    ].filter(({ hp, maxHp }) => hp < maxHp).sort((first, second) => first.hp / first.maxHp - second.hp / second.maxHp);
  }

  function mend(companion) {
    const [patient] = patients();
    if (!patient) return;
    const definition = getKit().companions[companion.kind];
    const amount = Math.round(patient.maxHp * definition.healPct);
    if (patient.who === 'hero') healHero(amount, definition.name);
    else patient.who.hp = Math.min(patient.maxHp, patient.hp + amount);
    emit('mended', { companion, patient: patient.who, amount });
  }

  function updateCompanions(delta, foes) {
    const { companions, combat } = getState();
    if (companions.length === 0) return;
    for (let index = companions.length - 1; index >= 0; index -= 1) {
      const companion = companions[index];
      if (companion.remaining === null) continue;
      companion.remaining -= delta;
      if (companion.remaining > 0 && !companion.down) continue;
      companions.splice(index, 1);
      // An enemy may still be swinging at it.
      companion.down = true;
      emit('companion-left', { companion });
    }
    stepCompanions({
      companions,
      definitions: getKit().companions,
      delta,
      heroPosition: positionOf('hero'),
      focus,
      foes,
      frenzied: combat.packFrenzy > 0,
      host: { ...companionHost, positionOf, strike: companionStrike, mend, someoneHurt: () => patients().length > 0 },
    });
  }

  // --- time ----------------------------------------------------------------

  function tick(delta) {
    const state = getState();
    const countDown = (value) => (value - delta > 1e-9 ? value - delta : 0);
    for (const slot of Object.keys(state.actionCooldowns)) {
      state.actionCooldowns[slot] = countDown(state.actionCooldowns[slot]);
    }
    const warded = state.playerBuffTimer > 0;
    state.playerBuffTimer = countDown(state.playerBuffTimer);
    for (const timer of ['frenzy', 'lifesteal', 'shelter', 'surge', 'packFrenzy', 'wall', 'snared']) {
      state.combat[timer] = countDown(state.combat[timer]);
    }
    if (warded && state.playerBuffTimer === 0) burstWard();
    tickPending(delta);
    tickZones(delta);
  }

  function burstWard() {
    const burst = getKit().passives.wardBurst;
    if (!burst) return;
    const hero = positionOf('hero');
    emit('ward-burst', { radius: burst.radius });
    for (const enemy of enemiesNear('hero', burst.radius)) {
      const { x, z } = positionOf(enemy);
      const distance = Math.hypot(x - hero.x, z - hero.z) || 1;
      damageEnemy(enemy, burst.damage, { source: 'hero', slot: 'guard', ability: abilityFor('guard') });
      if (!enemy.dead && !enemy.boss) field.pushEnemy(enemy, ((x - hero.x) / distance) * burst.push, ((z - hero.z) / distance) * burst.push);
    }
  }

  function tickBurns(delta) {
    for (const enemy of listEnemies()) {
      const amount = advanceBurn(enemy, delta);
      if (amount > 0) damageEnemy(enemy, amount, { source: 'burn' });
    }
  }

  // Whatever is on the floor or in the air stays behind when the hero leaves by
  // the stairs.
  function leaveBehind() {
    const { combat } = getState();
    combat.pending = [];
    for (const zone of combat.zones.splice(0)) emit('zone-over', { zone });
    focus = null;
  }

  function clearEffects() {
    const state = getState();
    state.combat = createCombatState();
    state.playerBuffTimer = 0;
    for (const slot of Object.keys(state.actionCooldowns)) state.actionCooldowns[slot] = 0;
    focus = null;
  }

  return {
    abilityFor,
    begin,
    blockReason,
    clearEffects,
    cooldownFor,
    leaveBehind,
    hurt,
    hurtFoe,
    healHero,
    kitChanged,
    moveSpeedMult,
    pickTarget,
    reachFor,
    recoveryFor,
    release,
    resetCompanions,
    revive,
    roomCleared,
    snare,
    syncLevel,
    tick,
    tickBurns,
    updateCompanions,
    victimsFor,
    windupFor,
  };
}
