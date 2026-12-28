// Combat rules shared by the rendered game and the headless core: what each
// ability does, how damage is worked out, and what a hit does to its target.
//
// The engine changes plain state and reports what happened through `emit`. The
// rendered game turns those reports into effects and sound; the headless core
// records them. A rule belongs here, never in one of the two callers.

import { createCompanion, isActive, reviveCompanions, stepCompanions } from './companions.js';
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

const warden = (enemy) => enemy.profileKey === 'warden';
const secondsFor = (effect, enemy) => (warden(enemy) ? effect.warden ?? effect.seconds : effect.seconds);

export function createCombatState() {
  return {
    frenzy: 0,
    lifesteal: 0,
    shelter: 0,
    surge: 0,
    packFrenzy: 0,
    attackCount: 0,
    summonCount: 0,
  };
}

// getState()       { playerHp, playerMaxHp, playerBuffTimer, actionCooldowns, difficulty,
//                    signatureUnlocked, combat, companions }
// getKit()         resolveKit() result
// getRelic()       equipped item definition or null
// listEnemies()    every enemy, dead ones included
// canReach(enemy)  whether the enemy is in a room that is open to the hero
// positionOf(e)    { x, z } of the hero ('hero'), an enemy, or a companion
// launch(slot, ability, target, arrive)  sends a bolt and calls arrive() when it lands
// companionHost    movement callbacks for stepCompanions()
// placeCompanion(companion)  gives a new or returning companion its position
export function createCombat({
  getState, getKit, getRelic, difficulties, listEnemies, canReach, positionOf,
  launch, companionHost, placeCompanion, emit,
}) {
  // The enemy the hero last struck. Strikers go for it first.
  let focus = null;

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
    return Math.max(MIN_COOLDOWN, abilityFor(slot).cooldown * relicMult * attackTimeMult(slot));
  }

  const windupFor = (slot) => abilityFor(slot).windup * attackTimeMult(slot);
  const recoveryFor = (slot) => abilityFor(slot).recovery * attackTimeMult(slot);

  function moveSpeedMult() {
    const { combat, playerBuffTimer } = getState();
    const surge = combat.surge > 0 ? getKit().passives.killSurge?.speedPct ?? 0 : 0;
    return (1 + surge) * (playerBuffTimer > 0 ? WARD_SPEED_MULT : 1);
  }

  // How close an enemy has to be for an ability, or null when that never matters.
  function reachFor(slot) {
    const ability = abilityFor(slot);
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
    if (slot === 'signature' && !state.signatureUnlocked) return 'locked';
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

  // Resolves an ability once its wind-up ends.
  function release(slot, target) {
    const ability = abilityFor(slot);
    const state = getState();
    if (needsTarget(ability)) {
      const reach = ability.rush ? RUSH_REACH : ability.range + RANGE_GRACE;
      if (!target || target.dead || !canReach(target) || distanceTo(target) > reach) {
        emit('missed', { slot, ability });
        return;
      }
    }
    emit('released', { slot, ability, target });
    switch (ability.kind) {
      case 'melee':
        strike(slot, target);
        break;
      case 'bolt':
        launch(slot, ability, target, () => {
          // A gate may have closed on the target while the bolt was in the air.
          if (!target.dead && canReach(target)) {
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
        break;
      case 'blast':
        for (const enemy of enemiesNear(target, ability.radius)) hit(slot, enemy);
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
    focus = target;
    // Work out who else is hit before anyone dies or moves.
    const inArc = ability.arcDegrees ? enemiesInArc(target, ability) : [];
    const cleaved = ability.cleave ? enemiesNear(target, ability.cleave.radius, target).slice(0, ability.cleave.count) : [];
    const splashed = ability.splash ? enemiesNear(target, ability.splash.radius, target) : [];
    hit(slot, target);
    for (const enemy of inArc) hit(slot, enemy);
    for (const enemy of cleaved) hit(slot, enemy, ability.cleave.pct);
    for (const enemy of splashed) hit(slot, enemy, ability.splash.pct, { statuses: false });
    if (slot === 'attack') countAttack(target);
  }

  function enemiesInArc(target, ability) {
    const hero = positionOf('hero');
    const aim = positionOf(target);
    const facing = Math.atan2(aim.x - hero.x, aim.z - hero.z);
    const half = (ability.arcDegrees / 2) * (Math.PI / 180);
    return enemiesNear('hero', ability.range, target).filter((enemy) => {
      const point = positionOf(enemy);
      const turn = Math.atan2(point.x - hero.x, point.z - hero.z) - facing;
      return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) <= half;
    });
  }

  function countAttack(target) {
    const every = getKit().passives.packStrikeEvery;
    if (!every) return;
    const { combat, companions } = getState();
    combat.attackCount += 1;
    if (combat.attackCount < every) return;
    combat.attackCount = 0;
    for (const companion of companions) {
      if (isActive(companion) && !target.dead) companionStrike(companion, target, 'second-bite');
    }
  }

  function damageFor(slot, enemy) {
    const state = getState();
    const { passives } = getKit();
    const ability = abilityFor(slot);
    let bonus = ability.damagePct ?? 0;
    if (ability.vsFrozenPct && enemy.frozenTimer > 0) bonus += ability.vsFrozenPct;
    if (ability.vsIsolatedPct && enemiesNear(enemy, ISOLATED_RADIUS, enemy).length === 0) bonus += ability.vsIsolatedPct;
    if (ability.execute && enemy.hp / enemy.maxHp < ability.execute.below) bonus += ability.execute.pct;
    if (passives.lowHealthPowerPct) bonus += passives.lowHealthPowerPct * (1 - state.playerHp / state.playerMaxHp);
    const ward = state.playerBuffTimer > 0 ? WARD_DAMAGE_MULT : 1;
    const relic = getRelic()?.damage?.[slot] ?? 1;
    return (warden(enemy) ? ability.wardenDamage : ability.damage) * (1 + bonus) * ward * relic;
  }

  function hit(slot, enemy, scale = 1, { statuses = true } = {}) {
    if (enemy.dead) return;
    const ability = abilityFor(slot);
    const amount = Math.max(1, Math.round(damageFor(slot, enemy) * scale));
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
    }
    damageEnemy(enemy, amount, { source: 'hero', slot, ability, shattered });
    if (statuses && ability.burn && !enemy.dead) igniteTarget(enemy, ability.burn.damage, ability.burn.seconds);
  }

  // Any hit from an interrupting ability also cancels an ordinary swing.
  function interrupt(enemy, slot) {
    const attack = enemy.pendingEnemyAttack;
    if (!attack) return;
    enemy.pendingEnemyAttack = null;
    if (isInterruptibleAttack(attack)) emit('interrupted', { enemy, attack, slot });
  }

  function damageEnemy(enemy, amount, info) {
    // Two blows can land in the same moment; only the first one kills.
    if (enemy.dead) return;
    enemy.awake = true;
    enemy.hp = Math.max(0, enemy.hp - amount);
    emit('enemy-hit', { enemy, amount, ...info });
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
    enemy.dead = true;
    enemy.pendingEnemyAttack = null;
    clearBurn(enemy);
    enemy.frozenTimer = 0;
    enemy.stunTimer = 0;
    if (focus === enemy) focus = null;
    emit('enemy-killed', { enemy, ...info });
    const surge = getKit().passives.killSurge;
    if (surge) {
      state.combat.surge = surge.seconds;
      healHero(surge.heal, getKit().talent.name);
      emit('surge', {});
    }
    if (!listEnemies().some((other) => !other.dead && other.roomId === enemy.roomId)) roomCleared();
  }

  function roomCleared() {
    const state = getState();
    const earned = !state.signatureUnlocked;
    state.signatureUnlocked = true;
    revive('summon');
    emit('room-cleared', { signatureEarned: earned });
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
    return raw * enemyDamageMult * shelter;
  }

  // `victim` is 'hero' or a companion.
  function hurt(victim, raw, info = {}) {
    return victim === 'hero' ? hurtHero(raw, info) : hurtCompanion(victim, raw, info);
  }

  function hurtHero(raw, info) {
    const state = getState();
    const frenzy = state.combat.frenzy > 0 ? getKit().abilities.signature.damageTakenMult ?? 1 : 1;
    const amount = Math.max(1, Math.round(incomingDamage(raw) * frenzy));
    const absorbed = state.playerBuffTimer > 0;
    if (!absorbed) state.playerHp = Math.max(0, state.playerHp - amount);
    emit('hero-hit', { amount, absorbed, ...info });
    if (state.playerHp <= 0) emit('hero-down', info);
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

  function addCompanion(kind, options) {
    const companion = createCompanion(kind, getKit().companions[kind], options);
    // Tougher where enemies hit harder, so beasts hold as long on every difficulty.
    const { enemyDamageMult } = difficultyMultipliers(getState().difficulty, difficulties);
    companion.maxHp = Math.round(companion.maxHp * enemyDamageMult);
    companion.hp = companion.maxHp;
    getState().companions.push(companion);
    placeCompanion(companion);
    emit('companion-up', { companion });
    return companion;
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
    for (const [kind, definition] of Object.entries(getKit().companions)) {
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

  function companionStrike(companion, target, label = 'companion') {
    const definition = getKit().companions[companion.kind];
    damageEnemy(target, warden(target) ? definition.wardenDamage : definition.damage, {
      source: 'companion', companion, definition, label,
    });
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
      host: { ...companionHost, positionOf, strike: companionStrike },
    });
  }

  // --- time ----------------------------------------------------------------

  function tick(delta) {
    const state = getState();
    const countDown = (value) => (value - delta > 1e-9 ? value - delta : 0);
    for (const slot of Object.keys(state.actionCooldowns)) {
      state.actionCooldowns[slot] = countDown(state.actionCooldowns[slot]);
    }
    state.playerBuffTimer = countDown(state.playerBuffTimer);
    for (const timer of ['frenzy', 'lifesteal', 'shelter', 'surge', 'packFrenzy']) {
      state.combat[timer] = countDown(state.combat[timer]);
    }
  }

  function tickBurns(delta) {
    for (const enemy of listEnemies()) {
      const amount = advanceBurn(enemy, delta);
      if (amount > 0) damageEnemy(enemy, amount, { source: 'burn' });
    }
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
    hurt,
    healHero,
    moveSpeedMult,
    pickTarget,
    reachFor,
    recoveryFor,
    release,
    resetCompanions,
    revive,
    roomCleared,
    tick,
    tickBurns,
    updateCompanions,
    windupFor,
  };
}
