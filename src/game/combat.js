// Combat rules shared by the rendered game and the headless core: what each
// ability does, how damage is worked out, and what a hit does to its target.
// What a skill leaves on the floor or in the air is in lasting.js, how key 1 goes from
// one move to the next in styles.js, and the one great skill of a run in ultimate.js.
//
// The engine changes plain state and reports what happened through `emit`. The
// rendered game turns those reports into effects and sound; the headless core
// records them. A rule belongs here, never in one of the two callers.

import {
  companionMaxHp, createCompanion, getUp, isActive, isGuest, reviveCompanions, stepCompanions,
} from './companions.js';
import { DRAFT_HEAL_PCT } from './gear.js';
import { createLasting } from './lasting.js';
import {
  BODY_RADIUS, distanceBetween, distanceToLine, lineToward, turnToward,
} from './lines.js';
import { needsTarget } from './heroes.js';
import { formOf, formsOpen } from './skill-tree.js';
import {
  WOUNDS, advanceWound, clearStatuses, exposureOf, isWounded, wound,
} from './statuses.js';
import { comesUp, createStyleState, createStyles } from './styles.js';
import { createUltimate } from './ultimate.js';
import { difficultyMultipliers, isInterruptibleAttack, mostFromOneBlow } from './world-rules.js';

const MIN_COOLDOWN = 0.3;
// Between one change of shape and the next.
export const CHANGE_SECONDS = 3;
// A rush has to end next to its target; a wall in the way makes it miss.
const RUSH_REACH = 3.4;
export const RUSH_STOP_DISTANCE = 1.7;
// The target may step back while a hit is on its way.
const RANGE_GRACE = 0.6;
// How far beyond reach the hero follows an enemy before choosing another.
const FOLLOW_DISTANCE = 1.5;
// A level gained in a fight is a second wind.
const LEVEL_HEAL_PCT = 0.25;
const ECHO_SECONDS = 0.35;
// Between a main attack and its second strike.
const KNELL_SECONDS = 0.18;
const STAGGER_SECONDS = 0.28;
// Whoever was stunned is easy prey for this much longer.
const DAZE_SECONDS = 1.5;
// Held again before this much is over, and it is still the same roots.
const STILL_HELD_SECONDS = 0.3;
const SNARED_PACE = 0.45;
// A charging beast stops a little behind the enemy it was after.
const CHARGE_BEYOND = 1.6;
// Thick blood runs faster the more of it is lost.
const REGEN_WHEN_HURT = 2;
// Swings never get faster than this, however much speeds them up.
const FASTEST_SWING = 0.22;
const ACROSS_THE_ROOM = 40;
// Whoever is dragged somewhere ends up this close to it.
const DRAW_STOPS = 2;
// What an echo can repeat.
const SPELLS = new Set(['bolt', 'blast', 'zone', 'fireball', 'meteor', 'spear', 'chainFrost', 'rewind']);
// These go on without the enemy they were meant for.
const LANDS_ANYWAY = new Set([
  'jump', 'leap', 'recall', 'rethrow', 'axeStorm', 'slam', 'meteor', 'rewind', 'howl', 'stampede', 'sharkBite', 'bigBolt',
]);

// Bosses and champions shrug off part of what stops anyone else.
const secondsFor = (effect, enemy) => (enemy.boss ? effect.warden ?? effect.seconds / 2 : effect.seconds);

// Seconds left of what the hero is under, or of what they have to wait for.
const TIMERS = [
  'frenzy', 'lifesteal', 'snared', 'chainTimer', 'tempoTimer', 'moment', 'safe', 'giant', 'glow', 'soldierWait', 'ringWait', 'dome', 'domeWait',
  'wild', 'alpha', 'bow', 'hopWait', 'twinWait', 'rayWait', 'diveWait', 'zapWait', 'rayRest', 'seaPause',
  'swift', 'shellWait', 'swordUp', 'reward', 'entrance', 'changeWait', 'redTimer', 'hideTimer', 'wildTimer', 'openerTimer', 'partingWait', 'treeWait', 'challengeWait', 'undoWait',
  'cheapTimer', 'feintWait', 'lotusWait', 'spinTimer', 'splashWait', 'vanished', 'vanishWait', 'ambushTimer', 'tradeWait', 'strikeTimer', 'boostTimer', 'stepWait',
];

export function createCombatState() {
  return {
    ...createStyleState(),
    ...Object.fromEntries(TIMERS.map((timer) => [timer, 0])),
    // Key 1, spells, kills, and whatever was called or placed, all counted from the start.
    attackCount: 0,
    spellCount: 0,
    killCount: 0,
    summonCount: 0,
    // Main attacks that have landed since the last one that struck twice.
    knell: 0,
    // Blows that got through to somebody who wears the Winter Phial.
    chills: 0,
    // Key 1 on the same enemy without a break.
    streakId: null,
    streak: 0,
    // Health that is not a whole point yet.
    trickle: 0,
    // What lies on the floor for a while, and what is still about to happen.
    // Both hold plain data only, so a run can be saved in the middle of them.
    zones: [],
    pending: [],
    // How full the bar for the ultimate is, from 0 to 1, and the one under way.
    charge: 0,
    ultimate: null,
    // The animal the hero is right now, or null, and how long the abilities of every
    // body they are not in still have to wait.
    animal: null,
    resting: {},
    // The great power of an ancient animal: how many seconds of it are left, or null for all
    // of them, and how long the hero has to wait once it has run out.
    ancientLeft: null,
    ancientWait: 0,
    // Each body has a health of its own: how full those are that the hero is not in, with
    // nothing here for a full one, and how many more seconds the fallen ones are out.
    vitality: {},
    fallen: {},
  };
}

// getState()       { playerHp, playerMaxHp, actionCooldowns, difficulty,
//                    signatureUnlocked, combat, companions, level, currentRoomId, drafts }
// getKit()         resolveKit() result
// renewKit()       resolves the kit again, because the hero has reached a new level
// getGear()        what everything the hero wears adds up to, see resolveGear()
// getLevel()       the level the experience so far is worth
// giftOf(effect)   what the people saved in Ravenrest add, see giftBonus()
// listEnemies()    every enemy, dead ones included
// listGone()       those of the journeys that are over, which nobody can meet again
// canReach(enemy)  whether the enemy is in a room that is open to the hero
// positionOf(e)    { x, z } of the hero ('hero'), an enemy, a companion, or a plain { x, z }
// launch(slot, ability, target, arrive, { echo })  sends a bolt, and calls arrive() when
//                  it lands
// companionHost    movement callbacks for stepCompanions()
// placeCompanion(companion)  gives a new or returning companion its position
// field            { moveHero(x, z), blinkHero(x, z), which is there at once, freeSpot(x, z),
//                  the free floor closest to a point, turnHero(turn), steering(), which is where the player
//                  wants an animal to run that runs by itself, or null, pushEnemy(enemy, dx, dz),
//                    putCompanion(companion, x, z), runCompanion(companion, dx, dz),
//                    isInRoom(companion) says whether it is in the room with the hero, and
//                    room() is that room, { minX, maxX, minZ, maxZ }, or null }
//
// A `cast` is one use of an ability: { slot, move, ability, power, echo }. `move`
// says which one of the chain on key 1 it is, and `power` multiplies its damage. An echo
// is a spell from a moment ago, going off again by itself.
export function createCombat({
  getState, getKit, renewKit = () => {}, getGear, getLevel, giftOf = () => 0, difficulties, listEnemies, listGone = () => [], canReach,
  positionOf, launch, companionHost, placeCompanion, field: ground, emit,
}) {
  // Nothing moves somebody with a spike through them.
  const field = {
    ...ground,
    pushEnemy: (enemy, dx, dz) => { if (!enemy.impaled) ground.pushEnemy(enemy, dx, dz); },
  };
  // The enemy the hero last struck. Strikers go for it first.
  let focus = null;

  // Key 1 can be a chain of moves: the one that comes next, or the one asked for.
  function abilityFor(slot, move = null) {
    const { abilities, chain, loaned } = getKit();
    if (slot !== 'attack' || !chain) return abilities[slot];
    const id = move ?? styles.comingMove();
    return chain.find((one) => one.id === id) ?? loaned[id];
  }
  // The one the hero is getting ready for. For key 1 that can be another than comes next by now.
  const abilityUnderWay = (slot) => abilityFor(slot, slot === 'attack' ? styles.moveTaken() : null);
  const living = () => listEnemies().filter((enemy) => !enemy.dead && canReach(enemy));
  const distanceTo = (enemy, from = 'hero') => distanceBetween(positionOf(from), positionOf(enemy));

  const lasting = createLasting({
    getState,
    getKit,
    positionOf,
    field,
    emit,
    fight: {
      abilityFor,
      living,
      enemiesNear,
      enemiesAlong,
      hit,
      strikeAgain: strikeAll,
      root,
      release,
      healHero,
      feedLight: (share) => styles.feedLight(share),
      aim: (slot) => (needsTarget(abilityFor(slot)) ? pickTarget(slot, focus) : null),
      ofStyle: (event, cast) => styles.handles(event.type) && (styles.happen(cast, event), true),
    },
  });
  const { later } = lasting;

  const styles = createStyles({
    getState,
    getKit,
    positionOf,
    field,
    emit,
    fight: {
      abilityFor,
      living,
      enemiesNear,
      enemiesAlong,
      hit,
      strikeAt,
      damageEnemy,
      isSparing: () => ultimate.isSparing(),
      mostExtra: () => ultimate.mostExtra(),
      wound,
      freeze,
      root,
      stun,
      expose,
      anger,
      breakAttack,
      makeReady: (slot) => makeReady(slot),
      sooner,
      strikeAgain: strikeAll,
      cooldownFor,
      standUp,
      healHero,
      trickle,
      breakShield,
      pushAway,
      fly,
      later,
      placeZone: lasting.placeZone,
      killCount: fallenSoFar,
      callBeast,
      raiseBeasts,
      healBeasts,
    },
  });

  const ultimate = createUltimate({
    getState,
    getKit,
    positionOf,
    emit,
    fight: {
      abilityFor,
      living,
      damageEnemy,
      hitShield: (enemy, amount, info) => hitShield(enemy, amount, info),
      leaveStatuses,
      leaveWounds,
      healEveryone,
      drawIn,
      growGreat,
      shrinkBack,
      bonusAgainst: styles.bonusAgainst,
      fillShadows: styles.fillShadows,
      stepUp: (enemy) => styles.blinkTo(styles.spotBeside(enemy), enemy),
      stepAround: styles.circle,
      stepBack: styles.blinkTo,
      getReady: () => { for (const slot of Object.keys(getState().actionCooldowns)) makeReady(slot); },
    },
  });

  // --- how fast, how far, and whether at all ----------------------------------

  function attackTimeMult(slot) {
    if (slot !== 'attack') return 1;
    const frenzied = getState().combat.frenzy > 0 ? getKit().abilities.signature.attackTimeMult ?? 1 : 1;
    return frenzied / (1 + styles.hastePct());
  }

  // `ability` can also be a move of key 1 that is not the next one.
  function cooldownFor(slot, { kind, cooldown } = abilityFor(slot)) {
    // Nothing makes somebody parry more often.
    if (kind === 'parry') return cooldown;
    const gearMult = getGear().cooldown[slot] ?? 1;
    return Math.max(
      Math.min(styles.fastest() ?? MIN_COOLDOWN, cooldown),
      cooldown * gearMult * (1 - giftOf('cooldownPct')) * attackTimeMult(slot),
    );
  }

  const swingMult = (slot) => Math.max(FASTEST_SWING, attackTimeMult(slot));
  const windupFor = (slot) => abilityFor(slot).windup * swingMult(slot);
  const recoveryFor = (slot) => abilityFor(slot).recovery * swingMult(slot);

  const isRooted = () => styles.isPlanted() || ultimate.isPosing();

  // The relic that changes an ability in this way, if the hero wears one.
  const twistOf = (effect) => (getGear().twist?.effect === effect ? getGear().twist : null);

  function moveSpeedMult() {
    const { combat } = getState();
    if (isRooted()) return 0;
    const swift = combat.swift > 0 ? twistOf('swiftDraft')?.value ?? 0 : 0;
    return (1 + swift) * (1 + (getKit().form?.speedPct ?? 0)) * (combat.snared > 0 ? SNARED_PACE : 1);
  }

  // Swings reach through the whole room in the shape some ultimates give the hero. For
  // some of them an enemy has to be near, though.
  const rangeFor = (slot, ability = abilityFor(slot)) => (
    slot === 'attack' && ultimate.form() && !ultimate.form().single && ability.kind !== 'impale' ? ACROSS_THE_ROOM : ability.range + styles.reachOf(ability));

  // How close an enemy has to be for an ability, or null when that never matters.
  function reachFor(slot) {
    const ability = abilityFor(slot);
    if (!ability) return null;
    if (needsTarget(ability)) return rangeFor(slot);
    return ability.kind === 'burst' ? ability.radius : null;
  }

  // Who an ability goes for when the player has not chosen: for an interrupt,
  // someone casting; then the enemy already being fought, unless it got away;
  // then whoever is closest.
  function pickTarget(slot, current = null) {
    // Nobody else matters to an animal on top of its prey.
    if (slot === 'attack' && styles.prey()) return styles.prey();
    const near = enemiesNear('hero', Infinity);
    const reach = reachFor(slot);
    const within = (enemy, distance) => near.includes(enemy) && distanceTo(enemy) <= distance;
    const caster = abilityFor(slot).interrupts
      && near.find((enemy) => isInterruptibleAttack(enemy.pendingEnemyAttack) && within(enemy, reach));
    if (caster) return caster;
    const chosen = styles.choose(abilityFor(slot), near.filter((enemy) => within(enemy, reach)));
    if (chosen !== undefined) return chosen;
    return within(current, reach + FOLLOW_DISTANCE) ? current : near[0] ?? null;
  }

  // A Spell Breaker is for whoever casts, whoever else was meant.
  const meantTarget = (slot, target) => (
    abilityFor(slot)?.id === 'spellBreaker' && !isInterruptibleAttack(target?.pendingEnemyAttack) ? pickTarget(slot) : target);

  // Why an ability cannot be used right now, or null when it can. An ability that
  // hits all around the hero takes a target only to check that it will hit.
  function blockReason(slot, target) {
    const state = getState();
    const ability = abilityFor(slot);
    if (!ability) return 'not-learned';
    if (styles.isAhead()) return 'under-way';
    if (slot === 'signature' && !state.signatureUnlocked && !getKit().form) return 'locked';
    if (ability.kind === 'ultimate') return ultimate.blockReason();
    if (ability.kind === 'tomorrow' && ultimate.isStopped()) return 'no-tomorrow';
    if (slot === 'attack' && styles.isBusy()) return 'under-way';
    if (slot === 'attack' && styles.isParrying()) return 'parrying';
    if (ability.kind === 'rampage' && state.combat.rampage) return 'under-way';
    if (needsTarget(ability) && (!target || target.dead || !canReach(target))) return 'invalid-target';
    if (state.actionCooldowns[slot] > 0) return 'cooldown';
    if (isRooted() && (ability.rush || ability.kind === 'rampage')) return 'rooted';
    if (ability.kind === 'heal' && state.playerHp >= state.playerMaxHp) return 'hp-full';
    if (target && reachFor(slot) !== null && distanceTo(target) > reachFor(slot)) return 'out-of-range';
    return null;
  }

  // The same key ends a stampede. Returns whether there was one.
  const halt = (slot) => getState().combat.rampage?.slot === slot && styles.stopRunning();

  // --- waiting for an ability ---------------------------------------------------

  // The cooldown starts with the wind-up, so a kill caused by the ability can
  // still affect it.
  function begin(slot) {
    if (slot === 'attack') styles.setOut();
    // An ultimate waits for its bar instead.
    if (abilityFor(slot).kind !== 'ultimate') getState().actionCooldowns[slot] = cooldownFor(slot);
  }

  function sooner(slot, seconds) {
    const { actionCooldowns } = getState();
    if (!(actionCooldowns[slot] > 0)) return;
    actionCooldowns[slot] = Math.max(0, actionCooldowns[slot] - seconds);
    if (actionCooldowns[slot] === 0) emit('ready', { slot });
  }
  const makeReady = (slot) => sooner(slot, Infinity);

  // --- using an ability -----------------------------------------------------------

  // Resolves an ability once its wind-up ends.
  function release(slot, target, { echo = false, power = 1, move = null } = {}) {
    // Key 1 stays the move the hero set out on.
    const isOwnMove = slot === 'attack' && !echo;
    if (isOwnMove) styles.setOut();
    const plain = abilityFor(slot, isOwnMove ? styles.moveTaken() : move);
    const ability = isOwnMove ? styles.meantFor(plain, target) : plain;
    // Taken back between the wind-up and now.
    if (!ability) return;
    if (needsTarget(ability) && !LANDS_ANYWAY.has(ability.kind)) {
      const reach = ability.rush ? RUSH_REACH : rangeFor(slot, ability) + RANGE_GRACE;
      if (!target || target.dead || !canReach(target) || distanceTo(target) > reach) {
        if (isOwnMove) styles.giveUp();
        if (!echo) emit('missed', { slot, ability });
        return;
      }
    }
    const cast = {
      slot, move: slot === 'attack' && getKit().chain ? ability.id : null, ability, echo, power: isOwnMove ? power * styles.takeCrit(target, ability) : power,
    };
    emit('released', { slot, ability, target, echo });
    if (!echo) countUse(cast, target);
    styles.released(cast);
    const isTorpedo = styles.isTorpedo(cast);
    if (styles.isMove(ability) || isTorpedo) {
      if (slot === 'attack' && !echo) {
        if (target) {
          countSwing(target);
          ringKnell(cast, target);
        }
        ultimate.sweep(facing(target), target);
      }
      if (isTorpedo) styles.sendTorpedo(cast, target);
      else styles.use(cast, target);
    } else {
      resolve(cast, target);
    }
    if (isOwnMove) {
      styles.followUp(cast, target);
      styles.nextMove();
    }
  }

  function resolve(cast, target) {
    const { ability } = cast;
    const state = getState();
    const { combat } = state;
    switch (ability.kind) {
      case 'melee':
        if (ability.costPct) styles.pay(ability);
        strike(cast, target);
        for (let index = 1; index < (ability.flurry?.count ?? 1); index += 1) {
          later('flurry', cast, index * ability.flurry.every, { targetId: target.id, index });
        }
        if (ability.shred) styles.cling(cast, target);
        break;
      case 'bolt':
        throwBolts(cast, target);
        break;
      case 'burst':
        for (const enemy of enemiesNear('hero', ability.radius)) hit(cast, enemy);
        break;
      case 'blast':
        for (const enemy of enemiesNear(target, ability.radius)) hit(cast, enemy);
        break;
      case 'zone':
        leaveZone(cast, target);
        break;
      case 'heal':
        healHero(state.playerMaxHp * ability.healPct, ability.name, { countsForDeed: true });
        break;
      case 'lifesteal':
        combat.lifesteal = ability.seconds;
        break;
      case 'frenzy':
        combat.frenzy = ability.seconds;
        state.actionCooldowns.attack = 0;
        break;
      case 'pack':
        callPack(ability);
        break;
      case 'cry':
        cry(cast);
        break;
      case 'devour':
        devour(cast, target);
        break;
      case 'ultimate':
        ultimate.start(facing(target ?? enemiesNear('hero', Infinity)[0]));
        break;
      default:
        throw new Error(`Unknown ability kind "${ability.kind}".`);
    }
  }

  // Something flies at an enemy. It hits nobody when they have fallen on the way, unless
  // it is `isSure` to go off where they stood.
  function fly({ slot, move, ability, echo }, target, arrive, { isSure = false } = {}) {
    launch(slot, ability, target, () => {
      // The skill may be gone, or a gate closed on the target, while it was in the air.
      if (!abilityFor(slot, move) || (!isSure && (target.dead || !canReach(target)))) return;
      emit('landed', { slot, ability, target });
      arrive();
    }, { echo });
  }

  // One bolt, or several, each at somebody else. With nobody else there, they all go
  // for the same one.
  function throwBolts(cast, target) {
    const { splits = 1, splitRadius } = cast.ability;
    const others = splits > 1 ? enemiesNear(target, splitRadius, target) : [];
    for (let index = 0; index < splits; index += 1) {
      const aim = index === 0 ? target : others[index - 1] ?? target;
      // Of the cold ones, only the one that was aimed is cold. The others are plain sparks.
      const isPlain = index > 0 && Boolean(cast.ability.cold);
      const thrown = isPlain ? { ...cast, ability: { ...cast.ability, cold: undefined, projectile: 'pulse' } } : cast;
      fly(thrown, aim, () => {
        if (index === 0) strike(thrown, aim);
        else strikeOne(thrown, aim, isPlain);
        styles.landed(thrown, aim);
      });
    }
  }

  // Some spells go off twice.
  function countUse(cast, target) {
    const { echo } = getKit().passives;
    if (!echo || !SPELLS.has(cast.ability.kind)) return;
    const { combat } = getState();
    combat.spellCount += 1;
    if (combat.spellCount % echo.every !== 0) return;
    // A Rewind does everything again already.
    const pct = cast.ability.kind === 'rewind' ? echo.rewindPct : echo.pct;
    later('echo', cast, ECHO_SECONDS, { targetId: target?.id ?? null, power: cast.power * pct });
  }

  // --- shapes ----------------------------------------------------------------------

  // The direction to a target.
  const facing = (target) => (target ? turnToward(positionOf('hero'), positionOf(target)) : 0);

  function enemiesNear(center, radius, exclude = null) {
    return living()
      .filter((enemy) => enemy !== exclude && distanceTo(enemy, center) <= radius)
      .sort((first, second) => distanceTo(first, center) - distanceTo(second, center));
  }

  function enemiesAlong(line, width) {
    return living().filter((enemy) => distanceToLine(positionOf(enemy), line) <= width / 2 + BODY_RADIUS);
  }

  const enemiesAt = (point, radius) => living().filter((enemy) => distanceBetween(positionOf(enemy), point) <= radius);

  function enemiesInArc(target, { arcDegrees }, reach) {
    const hero = positionOf('hero');
    const aim = facing(target);
    const half = (arcDegrees / 2) * (Math.PI / 180);
    return enemiesNear('hero', reach, target).filter((enemy) => {
      const turn = turnToward(hero, positionOf(enemy)) - aim;
      return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) <= half;
    });
  }

  // One blow that lands on a spot, with its own damage and what it does to people.
  function strikeAt(cast, point, blow) {
    for (const enemy of enemiesAt(point, blow.radius)) hit(cast, enemy, { blow });
  }

  function leaveZone(cast, target) {
    const { ability } = cast;
    const { x, z } = positionOf(ability.at === 'target' ? target : 'hero');
    lasting.placeZone(cast, { x, z }, { turn: facing(target), follow: ability.follow ?? null });
  }

  // --- what a relic adds to an ability ---------------------------------------------

  // Every so many main attacks land twice.
  function ringKnell(cast, target) {
    const knell = twistOf('knell');
    if (!knell || target.dead) return;
    const { combat } = getState();
    combat.knell = (combat.knell + 1) % knell.every;
    if (combat.knell === 0) later('knell', cast, KNELL_SECONDS, { targetId: target.id, scale: knell.value });
  }

  // Key 2 hits one more: the closest that it does not reach anyway.
  function forkedFrom({ slot, ability, echo }, target) {
    const fork = slot === 'interrupt' && !echo ? twistOf('fork') : null;
    if (!fork) return null;
    const inArc = ability.arcDegrees ? enemiesInArc(target, ability, rangeFor(slot, ability)) : [];
    const enemy = enemiesNear(target, fork.radius, target).find((other) => !inArc.includes(other));
    return enemy ? { enemy, scale: fork.value } : null;
  }

  // A heavy blow that throws everyone back. Bosses are too heavy.
  function blowAway(share) {
    const gust = twistOf('gust');
    if (!gust || share < gust.above) return;
    emit('gust', { radius: gust.radius });
    for (const enemy of enemiesNear('hero', gust.radius)) if (!enemy.boss) pushAway(enemy, 'hero', gust.value);
  }

  // The shell of a crab takes the first blow of a fight, and one every so often after it.
  function shellHolds() {
    const shell = twistOf('shell');
    const { combat } = getState();
    if (!shell || combat.shellWait > 0) return false;
    combat.shellWait = 60 / shell.value;
    return true;
  }

  // A draft heals at once, in the middle of anything. Returns why it cannot be drunk,
  // or null.
  function drinkDraft(name) {
    const state = getState();
    if (state.drafts <= 0) return 'no-drafts';
    if (!someoneHurt()) return 'hp-full';
    state.drafts -= 1;
    const restored = healHero(state.playerMaxHp * DRAFT_HEAL_PCT * (1 + (twistOf('brew')?.value ?? 0)), name, { countsForDeed: true });
    healBeasts(DRAFT_HEAL_PCT);
    const swift = twistOf('swiftDraft');
    if (swift) state.combat.swift = swift.seconds;
    emit('draft-drunk', { restored, swift: swift?.seconds ?? 0 });
    return null;
  }

  // --- a blow --------------------------------------------------------------------

  // What each swing of key 1 brings along.
  function countSwing(target) {
    const { combat } = getState();
    const { passives } = getKit();
    // Someone who has warmed up against one enemy may take that along to the next.
    combat.streak = combat.streakId === target.id ? combat.streak + 1 : Math.floor(combat.streak * (passives.duel?.keeps ?? 0));
    combat.streakId = target.id;
    combat.attackCount += 1;
    styles.quicken();
  }

  // A swing or a bolt reaches its target.
  // What comes with every blow of key 1, whatever it does.
  function countBlow(cast, target) {
    countSwing(target);
    ultimate.sweep(facing(target), target, { isSingle: cast.move === 'challenge' });
    if (!target.dead) ringKnell(cast, target);
  }

  function strike(cast, target) {
    const { slot, echo } = cast;
    focus = target;
    if (slot === 'attack' && !echo) countBlow(cast, target);
    if (target.dead) return;
    // Work out who else is hit before anyone dies or moves.
    const forked = forkedFrom(cast, target);
    strikeAll(cast, target);
    if (!forked) return;
    emit('forked', { slot, ability: cast.ability, from: target, to: forked.enemy });
    hit(cast, forked.enemy, { scale: forked.scale });
  }

  // Now and then a shot goes right through the head.
  function strikeOne(cast, enemy, tick = false) {
    const lucky = styles.luckyShot(cast.ability);
    if (lucky) emit('headshot', { target: enemy });
    // A `tick` sends no splinter off somebody frozen, which would be cold again.
    hit(cast, enemy, { scale: lucky?.times ?? 1, tick });
    if (lucky?.stun && !enemy.dead) stun(enemy, lucky.stun);
  }

  // The blow itself, on everyone it reaches from there.
  function strikeAll(cast, target) {
    const { slot, ability } = cast;
    // Work out who else is hit before anyone dies or moves.
    const inArc = ability.arcDegrees ? enemiesInArc(target, ability, rangeFor(slot, ability)) : [];
    const lucky = styles.luckyBash(cast);
    const dazed = lucky ? [target, ...inArc, ...enemiesNear(target, lucky.radius ?? 0)] : [];
    if (lucky) emit('skull-bash', { target, radius: lucky.radius ?? 0 });
    if (ability.kind === 'bolt') strikeOne(cast, target);
    else for (const enemy of [target, ...inArc]) hit(cast, enemy, { scale: lucky?.times ?? 1 });
    for (const enemy of dazed) if (!enemy.dead) stun(enemy, lucky.stun);
    if (ability.tremor) styles.bashed(cast, 1 + inArc.length);
    if (ability.feastPct) styles.feast(cast);
  }

  // How much of their health the hero is missing, from 0 to 1.
  const hurtShare = () => 1 - getState().playerHp / getState().playerMaxHp;

  // What makes everything the hero does hit harder right now.
  function heroBonus() {
    const { passives } = getKit();
    let bonus = giftOf('damagePct') + styles.power() + (getKit().egg?.damagePct ?? 0);
    if (passives.lowHealthPowerPct) bonus += passives.lowHealthPowerPct * Math.min(1, hurtShare() / (passives.lowHealthFullAt ?? 1));
    return bonus;
  }

  // What makes a blow hit this enemy harder.
  function targetBonus(enemy, blow, slot) {
    const { streak, streakId } = getState().combat;
    const { duel } = getKit().passives;
    let bonus = duel && streakId === enemy.id ? duel.pct * Math.min(duel.max, streak) : 0;
    bonus += styles.bonusAgainst(enemy, slot);
    if (blow.execute && enemy.hp < enemy.maxHp * blow.execute.below) bonus += blow.execute.pct;
    if (blow.woundedPct) bonus += blow.woundedPct * (1 - enemy.hp / enemy.maxHp);
    return bonus;
  }

  function damageFor({ slot, ability, power }, enemy, blow, extra) {
    const gear = getGear().damage[slot] ?? 1;
    const bonus = extra + heroBonus() + targetBonus(enemy, blow, slot) + styles.bonusFor(ability);
    // The body the hero is in makes all of it stronger.
    const body = 1 + (getKit().form?.damagePct ?? 0);
    return (enemy.boss ? blow.wardenDamage : blow.damage) * body * (1 + bonus) * gear * power;
  }

  // One blow against one enemy. `blow` is the ability, or the part of it that hits,
  // `plus` comes on top of its damage, and `tick` marks one of many small hits from
  // something that lasts. Returns how hard it was.
  function hit(cast, enemy, {
    blow = cast.ability, scale = 1, bonus = 0, plus = 0, atLeast = 0, statuses = true, tick = false,
  } = {}) {
    if (enemy.dead) return 0;
    const { slot, ability } = cast;
    const first = firstBlood(cast, enemy);
    const times = scale * (first?.times ?? 1) * (blow === ability ? styles.timesFor(ability, enemy) : 1);
    const amount = Math.max(1, atLeast, Math.round(damageFor(cast, enemy, blow, bonus) * times + plus));
    if (statuses) leaveStatuses(slot, enemy, blow);
    const near = first?.splash ? enemiesNear(enemy, first.splash.radius, enemy) : [];
    damageEnemy(enemy, amount, {
      source: 'hero',
      slot,
      ability,
      tick,
      isFirst: Boolean(first),
      isFollowUp: cast.isFollowUp,
    });
    if (near.length > 0) spray(cast, enemy, near, first, amount);
    if (enemy.dead) return amount;
    if (statuses) leaveWounds(enemy, blow);
    const bleed = styles.finishingBleed(ability);
    if (bleed) wound(enemy, 'bleed', bleed);
    return amount;
  }

  // The first cut an enemy gets is the worst one. Returns what makes it so, or null.
  function firstBlood({ slot, ability }, enemy) {
    if (slot !== 'attack' && ability.family !== 'cut') return null;
    const { firstCut } = getKit().passives;
    const isFirst = !enemy.wasCut;
    enemy.wasCut = true;
    return isFirst && firstCut ? firstCut : null;
  }

  // Everyone around it gets some of it.
  function spray(cast, enemy, near, { splash }, amount) {
    emit('blood-spray', { enemy, radius: splash.radius });
    for (const other of near) damageEnemy(other, amount * splash.pct, { source: 'hero', slot: cast.slot, ability: cast.ability, tick: true });
  }

  // Whoever is held stays where they are.
  function root(enemy, effect, grip = 'vines') {
    // Whoever is held already looks it.
    const isNew = enemy.rootTimer < STILL_HELD_SECONDS;
    enemy.rootTimer = Math.max(enemy.rootTimer, secondsFor(effect, enemy));
    const { heldTight } = getKit().passives;
    if (heldTight) enemy.heldTimer = Math.max(enemy.heldTimer, enemy.rootTimer + (heldTight.after ?? 0));
    emit('enemy-status', { enemy, status: 'pinned' });
    // A Druid holds somebody with something that can be seen.
    if (isNew && getKit().hero.forms) emit('gripped', { enemy, grip, seconds: enemy.rootTimer });
  }

  // All ice is alike, whether a cold bar was full or not.
  function freeze(enemy, effect) {
    if (enemy.dead) return;
    const isNew = enemy.frozenTimer <= 0;
    enemy.frozenTimer = Math.max(enemy.frozenTimer, secondsFor(effect, enemy));
    enemy.frozenFor = enemy.frozenTimer;
    emit('enemy-status', { enemy, status: 'frozen' });
    if (isNew) styles.froze(enemy);
  }

  function stun(enemy, effect) {
    enemy.stunTimer = Math.max(enemy.stunTimer, secondsFor(effect, enemy));
    enemy.dazeTimer = Math.max(enemy.dazeTimer, secondsFor(effect, enemy) + DAZE_SECONDS);
    emit('enemy-status', { enemy, status: 'stunned' });
  }

  // What stops an enemy or gets in its way.
  function leaveStatuses(slot, enemy, blow) {
    if (blow.interrupts) interrupt(enemy, slot);
    if (blow.sunder) breakShield(enemy, { slot, ability: blow });
    if (blow.freeze) freeze(enemy, blow.freeze);
    if (blow.stun) stun(enemy, blow.stun);
    if (blow.slowSeconds) enemy.slowTimer = Math.max(enemy.slowTimer, blow.slowSeconds);
    if (blow.pin) root(enemy, blow.pin, slot === 'attack' ? 'roots' : 'vines');
  }

  // It takes more from everyone for a while.
  function expose(enemy, effect) {
    const { pct, max } = effect;
    const before = exposureOf(enemy);
    enemy.exposePct = max ? Math.min(max, before + pct) : Math.max(before, pct);
    enemy.exposeTimer = Math.max(enemy.exposeTimer, secondsFor(effect, enemy));
  }

  // It attacks more weakly for a while, see style-bastion.js.
  function anger(enemy, effect) {
    enemy.angryTimer = Math.max(enemy.angryTimer, secondsFor(effect, enemy));
  }

  // What goes on hurting it, or makes the next blows hurt more.
  function leaveWounds(enemy, blow) {
    if (blow.expose) expose(enemy, blow.expose);
    if (blow.sunder) expose(enemy, blow.sunder);
    for (const kind of WOUNDS) if (blow[kind]) wound(enemy, kind, blow[kind]);
    if (blow.flames) styles.setAlight(enemy, blow.flames);
    if (blow.cold) styles.addCold(enemy, blow.cold);
  }

  // Any hit from an interrupting ability also cancels an ordinary swing. A leap or
  // a charge has to be dodged.
  function interrupt(enemy, slot) {
    const attack = enemy.pendingEnemyAttack;
    if (!attack || (attack.kind !== 'melee' && !isInterruptibleAttack(attack))) return;
    enemy.pendingEnemyAttack = null;
    if (isInterruptibleAttack(attack)) emit('interrupted', { enemy, attack, slot });
  }

  // Whatever it was up to, even in the middle of a leap or a charge.
  function breakAttack(enemy) {
    const attack = enemy.pendingEnemyAttack;
    if (!attack) return;
    enemy.pendingEnemyAttack = null;
    if (attack.kind === 'cast') emit('interrupted', { enemy, attack, slot: 'attack' });
  }

  // A shield takes the blow for whoever holds it. Whatever interrupts breaks it at once.
  function hitShield(enemy, amount, info) {
    const left = info.slot === 'interrupt' || info.ability?.interrupts || info.ability?.breaksShields ? 0 : Math.max(0, enemy.shield - amount);
    const taken = enemy.shield - left;
    enemy.shield = left;
    emit(left > 0 ? 'shield-hit' : 'shield-broken', { enemy, amount: taken, ...info });
  }

  function breakShield(enemy, { slot, ability }) {
    if (enemy.shield > 0) hitShield(enemy, enemy.shield, { source: 'hero', slot, ability });
  }

  // Something other than the hero hurts an enemy: a trap, or one of their own.
  const hurtFoe = (enemy, amount, info) => damageEnemy(enemy, amount, info);

  function snare(seconds, info = {}) {
    const { combat } = getState();
    if (isUntouchable() || styles.isSwordUp() || getKit().passives.tooBig || styles.isInFront(info)) return;
    combat.snared = Math.max(combat.snared, seconds);
    styles.letGo({ isThrown: true });
    emit('snared', { seconds });
  }

  function damageEnemy(enemy, raw, info) {
    // Two blows can land in the same moment; only the first one kills.
    if (enemy.dead) return;
    // What time held back was counted when it was struck, and is not made stronger again.
    let amount = Math.max(1, Math.round(raw * (1 + exposureOf(enemy) + styles.moreOn(enemy)) + (info.held ?? 0)));
    enemy.awake = true;
    if (ultimate.holdsBack(enemy, amount, info)) return;
    const { combat } = getState();
    const { abilities } = getKit();
    if (enemy.shield > 0) {
      hitShield(enemy, amount, info);
      // Some of it may go right through.
      amount = info.source === 'hero' ? Math.round(amount * styles.throughShields()) : 0;
      if (amount <= 0) return;
    }
    // The end of an ultimate is still to come, and nobody falls before it, whoever hits
    // them. What they were spared is added to that.
    if (amount >= enemy.hp && !enemy.isPracticeDummy && ultimate.isSparing()) {
      const left = Math.max(0, enemy.hp - 1);
      enemy.held = (enemy.held ?? 0) + amount - left;
      if (left === 0) return;
      amount = left;
    }
    if (!['foe', 'trap'].includes(info.source)) ultimate.fillFrom(enemy, Math.min(enemy.hp, amount));
    styles.struck(enemy, Math.min(enemy.hp, amount), info);
    enemy.hp = Math.max(0, enemy.hp - amount);
    styles.bit(enemy, info);
    const staggers = info.source === 'hero' && !info.tick && !enemy.boss && !enemy.champion;
    // Quick blows stagger briefly, so hammering key 1 cannot hold a foe still.
    if (staggers) enemy.attackLock = Math.max(enemy.attackLock ?? 0, info.slot === 'attack' ? cooldownFor('attack') * 0.3 : STAGGER_SECONDS);
    emit('enemy-hit', { enemy, amount, staggers, ...info });
    if (info.source === 'hero' && combat.lifesteal > 0) healHero(amount * abilities.extra.lifestealPct, abilities.extra.name);
    if (enemy.hp > 0) return;
    // The practice target in town never falls.
    if (enemy.isPracticeDummy) {
      enemy.hp = enemy.maxHp;
      return;
    }
    enemy.dead = true;
    enemy.pendingEnemyAttack = null;
    clearStatuses(enemy);
    if (focus === enemy) focus = null;
    emit('enemy-killed', { enemy, ...info });
    rewardKill(info, enemy);
    syncLevel();
    if (!enemy.calledBy && !listEnemies().some((other) => !other.dead && !other.calledBy && other.roomId === enemy.roomId)) roomCleared(enemy);
  }

  // What the hero gets out of a kill. Whatever they set on fire or made bleed
  // counts as theirs.
  function rewardKill(info, victim) {
    getState().combat.killCount += 1;
    if (info.source === 'foe' || info.source === 'trap') return;
    styles.killed(info, victim);
    if (twistOf('feed')) healHero(getState().playerMaxHp * twistOf('feed').value, getGear().twist.name);
  }

  // `last` is whoever fell last. What the room holds lies where they stood.
  function roomCleared(last) {
    const state = getState();
    // One thing at a time: the lesson at the bell is about skill points.
    const earned = !state.signatureUnlocked && !last.teaches;
    state.signatureUnlocked ||= earned;
    styles.rest();
    revive();
    restAnimals();
    state.combat.shellWait = 0;
    emit('room-cleared', { signatureEarned: earned, last });
    syncLevel();
  }

  // Notices a level gained since the last look, whoever landed the blow. A new
  // level makes the hero tougher and stronger at once.
  function syncLevel() {
    const state = getState();
    const level = getLevel();
    const gained = level - state.level;
    state.level = level;
    if (gained <= 0) return;
    renewKit();
    kitChanged();
    healHero(getKit().humanMaxHp * LEVEL_HEAL_PCT, 'New level');
    emit('level-up', { level, gained });
  }

  // --- the hero's kit changes ----------------------------------------------------

  // Whatever a skill left on the floor, in the air, or on the hero goes with it.
  function endWhatNobodyKnows() {
    lasting.forget();
    styles.forget();
  }

  // After learning or taking back a skill, or growing a level: vitality, beasts, and
  // anything still under way follow the new kit.
  function kitChanged() {
    const state = getState();
    const { animal } = state.combat;
    // Whoever takes back the side they chose is on two feet again.
    if (animal && !getState().combat.ultimate && !formsNow().some(({ body }) => body === animal)) {
      setAnimal(null);
      return;
    }
    const kit = getKit();
    // Both ways alike, or taking a skill back and forth would heal.
    state.playerHp = Math.max(1, Math.min(state.playerHp + kit.maxHp - state.playerMaxHp, kit.maxHp));
    state.playerMaxHp = kit.maxHp;
    endWhatNobodyKnows();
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

  // The animals the hero has learned to turn into.
  const formsNow = () => formsOpen(getKit().hero, getState().learned ?? []);

  // How long the hero can be in this body, or null for as long as they like.
  const limitOf = (body) => formOf(getKit().hero, body)?.lasts ?? null;

  // It only counts while there is somebody to fight, and comes back in any other body.
  function tickAncient(delta) {
    const { combat } = getState();
    combat.ancientWait = countDown(combat.ancientWait, delta);
    const limit = limitOf(combat.animal);
    if (!limit) {
      refillAncient(delta);
      return;
    }
    if (!living().some(({ awake }) => awake)) return;
    combat.ancientLeft = Math.max(0, (combat.ancientLeft ?? limit.seconds) - delta);
    if (combat.ancientLeft > 0 || styles.isBusy()) return;
    combat.ancientWait = limit.again;
    calmDown();
  }

  function refillAncient(delta) {
    const { combat } = getState();
    if (combat.ancientLeft === null) return;
    const limit = formsNow().find(({ lasts }) => lasts)?.lasts;
    if (!limit) return;
    combat.ancientLeft += (limit.seconds / limit.refill) * delta;
    if (combat.ancientLeft >= limit.seconds) combat.ancientLeft = null;
  }

  function tickFallen(delta) {
    const { fallen } = getState().combat;
    for (const body in fallen) {
      fallen[body] = countDown(fallen[body], delta);
      if (fallen[body] === 0) delete fallen[body];
    }
  }

  // Back to two feet, whether the hero likes it or not.
  function calmDown() {
    setAnimal(null);
    emit('changed-form', { form: null, isOver: true });
  }

  // An animal that has nothing left is not the end of the hero, who is back on two feet with
  // as much health as before. The rest of the blow is lost on the animal.
  function animalFalls() {
    const { combat } = getState();
    const { animal: body } = combat;
    calmDown();
    delete combat.vitality[body];
    combat.fallen[body] = getKit().hero.animals.rest;
    combat.changeWait = changeSeconds();
    emit('animal-fell', { body, rest: getKit().hero.animals.rest });
  }

  // How many seconds an animal needs yet, before the hero can turn into it again.
  function restOf(body) {
    const { ancientWait, fallen } = getState().combat;
    return Math.max(limitOf(body) ? ancientWait : 0, fallen[body] ?? 0);
  }

  // How much of its health a body has, from 0 to 1. The human's is there for `null`.
  function vitalityOf(body) {
    const { combat, playerHp, playerMaxHp } = getState();
    if (combat.animal === body) return playerHp / playerMaxHp;
    return combat.fallen[body] ? 0 : combat.vitality[body ?? 'human'] ?? 1;
  }

  // Between two fights the animals get some of theirs back, in or out of them.
  function restAnimals() {
    const { animals } = getKit().hero;
    if (!animals) return;
    const { combat } = getState();
    for (const [body, share] of Object.entries(combat.vitality)) {
      if (body !== 'human') combat.vitality[body] = Math.min(1, share + animals.recoverPct);
    }
    if (combat.animal && !ultimate.form()) healHero(getState().playerMaxHp * animals.recoverPct, 'Rest', { quiet: true });
  }

  // Why the hero cannot take this shape right now, or null when they can.
  function changeBlock(body) {
    const { combat } = getState();
    if (body !== combat.animal && !formsNow().some((form) => form.body === body)) return 'not-learned';
    if (combat.ultimate || styles.isBusy()) return 'under-way';
    if (body !== combat.animal && restOf(body) > 0) return 'resting';
    return combat.changeWait > 0 ? 'cooldown' : null;
  }

  const changeSeconds = () => getKit().passives.quickChange?.wait ?? CHANGE_SECONDS;

  // Into an animal, or with the same one again back to two feet. Each body
  // keeps its own health, and its abilities go on waiting while the hero is in another.
  function changeForm(body) {
    const reason = changeBlock(body);
    if (reason) return reason;
    setAnimal(body === getState().combat.animal ? null : body);
    getState().combat.changeWait = changeSeconds();
    emit('changed-form', { form: getKit().form });
    return null;
  }

  // An ultimate can give the hero the greatest body of all, with all of its keys ready.
  function growGreat() {
    const { combat } = getState();
    const { hero, abilities } = getKit();
    const { great } = hero.tree.find(({ ultimate: { id } }) => id === abilities.ultimate.id);
    if (!great) return;
    combat.ultimate.former = { animal: combat.animal };
    combat.snared = 0;
    delete combat.resting[great.body];
    delete combat.vitality[great.body];
    setAnimal(great.body);
  }

  // Back to whoever they were before.
  function shrinkBack() {
    const { ultimate: under } = getState().combat;
    if (!under?.former) return;
    const { animal } = under.former;
    under.former = null;
    setAnimal(animal);
  }

  function setAnimal(animal) {
    const state = getState();
    const { combat, actionCooldowns } = state;
    const before = combat.animal;
    combat.vitality[before ?? 'human'] = state.playerHp / state.playerMaxHp;
    const share = combat.vitality[animal ?? 'human'] ?? 1;
    delete combat.vitality[animal ?? 'human'];
    // Heal is the same in every body.
    const { heal, ...left } = actionCooldowns;
    combat.resting[combat.animal ?? 'human'] = left;
    for (const slot of Object.keys(left)) actionCooldowns[slot] = combat.resting[animal ?? 'human']?.[slot] ?? 0;
    delete combat.resting[animal ?? 'human'];
    // What one body works itself up into ends with it.
    Object.assign(combat, { animal, step: 0, taken: null, ram: null, rampage: null, prey: null, crit: 0, red: 0, redTimer: 0, hide: 0, hideTimer: 0 });
    renewKit();
    kitChanged();
    state.playerHp = Math.max(1, Math.round(state.playerMaxHp * share));
    styles.changedInto(animal, before);
  }

  // --- the hero is hurt, or healed -------------------------------------------------

  // Returns how much of it was needed. `quiet` marks a trickle nobody has to see.
  function healHero(amount, source, { countsForDeed = false, quiet = false } = {}) {
    const state = getState();
    const restored = Math.max(0, Math.min(Math.round(amount), state.playerMaxHp - state.playerHp));
    state.playerHp += restored;
    if (restored > 0 || countsForDeed) emit('hero-healed', { amount: restored, source, countsForDeed, quiet });
    return restored;
  }

  // The hero and every companion, by a share of what each has at most.
  function healEveryone(share, source, { onlyHero = false } = {}) {
    const { companions, playerMaxHp } = getState();
    healHero(playerMaxHp * share, source);
    if (onlyHero) return;
    for (const companion of companions) {
      if (isActive(companion)) companion.hp = Math.min(companion.maxHp, companion.hp + Math.round(companion.maxHp * share));
    }
  }

  // Healing that comes in fractions of a point.
  function trickle(amount, source = 'Regeneration') {
    const { combat } = getState();
    combat.trickle += amount;
    const whole = Math.floor(combat.trickle);
    if (whole <= 0) return;
    combat.trickle -= whole;
    healHero(whole, source, { quiet: true });
  }

  // What a blow against the hero or a companion comes to, before what only protects the hero.
  function incomingDamage(raw, victim, { attacker } = {}) {
    const state = getState();
    const { companions } = getKit();
    const { enemyDamageMult } = difficultyMultipliers(state.difficulty, difficulties);
    // A spirit nearby keeps harm away.
    const calm = state.companions.reduce((most, companion) => {
      const { shelter: area } = companions[companion.kind];
      return area && isActive(companion) && distanceTo(victim, companion) <= area.radius ? Math.max(most, area.pct) : most;
    }, 0);
    // A beast has as much health at any level, so only the hero feels all of it. The most
    // that one blow can take goes by the human, or a bigger body would bring bigger wounds.
    const blow = victim === 'hero' && attacker?.fury
      ? Math.min(raw * attacker.fury, getKit().humanMaxHp * mostFromOneBlow(attacker)) : raw;
    return blow * enemyDamageMult * (1 - calm) * (1 - giftOf('shelterPct')) * (1 - styles.weaknessOf(attacker));
  }

  // The same, for what only protects the hero.
  function heroDefence() {
    const frenzied = getState().combat.frenzy > 0 ? getKit().abilities.signature.damageTakenMult ?? 1 : 1;
    return frenzied * (1 + styles.exposedPct()) * (1 - styles.armorPct()) * (1 - (getKit().form?.armorPct ?? 0)) * (1 - (getKit().egg?.armorPct ?? 0)) * (1 - getGear().shelterPct);
  }

  // Everyone an enemy may attack. Next to one that calls for attention, only that one,
  // or all the beasts.
  function victimsFor(enemy) {
    const { companions } = getKit();
    const others = getState().companions.filter((companion) => isActive(companion) && !companions[companion.kind].untouchable && !companions[companion.kind].unnoticed);
    const loud = others.filter(({ kind }) => companions[kind].taunts);
    const heard = loud.filter((companion) => distanceTo(enemy, companion) <= companions[companion.kind].taunts);
    if (heard.length > 0) return heard;
    const reach = styles.guardReach();
    if (reach > 0 && others.some((companion) => distanceTo(enemy, companion) <= reach)) return others;
    return styles.isGone() || styles.isUnseen(enemy) || styles.isCowed(enemy) ? others : ['hero', ...others];
  }

  // `victim` is 'hero' or a companion. `info.attacker` is the enemy who struck.
  function hurt(victim, raw, info = {}) {
    return victim === 'hero' ? hurtHero(raw, info) : hurtCompanion(victim, incomingDamage(raw, victim, info), info);
  }

  // Moments in which nothing can happen to the hero.
  const isUntouchable = () => ultimate.isSafe() || styles.isSafe();

  function hurtHero(raw, info) {
    const state = getState();
    const { combat } = state;
    // Several blows can land in the same moment, and nobody falls twice.
    if (state.playerHp <= 0) return;
    const whole = incomingDamage(raw, 'hero', info);
    const isUnhurt = isUntouchable();
    if (isUnhurt && !styles.isSwordUp()) {
      emit('shrugged-off', info);
      return;
    }
    if (styles.meetBlow(info) || isUnhurt) return;
    const absorbed = shellHolds();
    // How much of it gets past a crest of bone.
    const past = absorbed ? 1 : styles.pastCrest(info);
    if (past === 0) {
      emit('spell-broken', info);
      return;
    }
    if (!absorbed) styles.brace(info);
    let amount = Math.max(1, Math.round(Math.min(whole * heroDefence() * past, styles.mostFromOneBlow())));
    if (!absorbed) {
      state.playerHp = Math.max(0, state.playerHp - amount);
      ultimate.fillFromHurt(amount / state.playerMaxHp);
      // The shape some ultimates give the hero cannot fall.
      if (state.playerHp <= 0 && ultimate.form()) state.playerHp = 1;
      if (state.playerHp <= 0 && combat.animal) animalFalls();
      styles.hurtBy(amount, { ...info, whole });
      if (state.playerHp > 0) blowAway(amount / state.playerMaxHp);
    }
    emit('hero-hit', { amount, absorbed, ...info });
    if (state.playerHp <= 0) {
      emit('hero-down', info);
      return;
    }
    strikeBack({ ...info, whole });
  }

  // Some pay for every blow they land.
  function strikeBack(info) {
    const { attacker } = info;
    if (!attacker || attacker.dead) return;
    const { combat } = getState();
    const { scald } = getKit().passives;
    const chill = twistOf('chill');
    if (chill && comesUp(combat.chills += 1, chill.value)) freeze(attacker, chill);
    if (scald) wound(attacker, 'burn', scald);
    if (styles.thorns() > 0) damageEnemy(attacker, styles.thorns(), { source: 'hero', slot: 'attack', ability: abilityFor('attack'), tick: true });
    if (!attacker.dead) styles.answer(attacker, info);
  }

  function hurtCompanion(companion, raw, info) {
    if (companion.down || getKit().companions[companion.kind].untouchable || styles.isUnhurt(companion)) return;
    const amount = Math.max(1, Math.round(raw));
    companion.hp = Math.max(0, companion.hp - amount);
    emit('companion-hit', { companion, amount, ...info });
    styles.companionStruck(companion, info);
    if (companion.hp > 0) return;
    companion.down = true;
    companion.windup = 0;
    emit('companion-down', { companion });
    styles.companionFell(companion);
  }

  // --- companions ----------------------------------------------------------

  const maxHpOf = (kind) => companionMaxHp(getKit(), kind);

  function addCompanion(kind, options) {
    const companion = createCompanion(kind, getKit().companions[kind], options);
    companion.maxHp = maxHpOf(kind);
    companion.hp = companion.maxHp;
    getState().companions.push(companion);
    placeCompanion(companion);
    emit('companion-up', { companion });
    return companion;
  }

  // The companions a hero has at the start of a run.
  function resetCompanions() {
    const { companions } = getState();
    for (const companion of companions.splice(0)) {
      companion.down = true;
      emit('companion-left', { companion });
    }
    focus = null;
    addStartingCompanions();
  }

  function addStartingCompanions() {
    const { companions } = getState();
    for (const [kind, { visits }] of Object.entries(getKit().companions)) {
      if (visits) continue;
      if (!companions.some(({ uid }) => uid === kind)) addCompanion(kind);
    }
  }

  function revive() {
    reviveCompanions(getState().companions).forEach(standUp);
  }

  // Where it fell, unless the hero has left it behind.
  function standUp(companion) {
    const { x, z } = positionOf(companion);
    const isInRoom = field.isInRoom(companion);
    placeCompanion(companion);
    if (isInRoom) field.putCompanion(companion, x, z);
    emit('companion-up', { companion });
  }

  function callPack({ seconds, extraBeasts }) {
    revive();
    if (extraBeasts) callBeasts(extraBeasts);
    styles.goWild(seconds);
  }

  function callBeasts({ kind, count, seconds }) {
    const here = getState().companions.filter((companion) => isGuest(companion) && companion.kind === kind && isActive(companion));
    // Those who are still here stay on for as long as the new ones.
    for (const companion of here) companion.remaining = seconds;
    for (let index = here.length; index < count; index += 1) callBeast(kind, seconds);
  }

  // A voice that leaves whatever it does on everybody who hears it.
  function cry({ slot, ability }) {
    for (const enemy of enemiesNear('hero', ability.radius)) {
      enemy.awake = true;
      leaveStatuses(slot, enemy, ability);
      leaveWounds(enemy, ability);
    }
    if (ability.crit) styles.promiseCrit(ability.crit);
  }

  // Swallows an enemy whole. Only a boss or a champion is too big for that. The hero stays
  // in the body of their ultimate for as long as the swallowing takes on top.
  function devour(cast, target) {
    const { slot, ability } = cast;
    const { ultimate: under } = getState().combat;
    const isWhole = !target.boss;
    countBlow(cast, target);
    emit('devoured', { ability, target, isWhole });
    breakShield(target, { slot, ability });
    if (!isWhole) {
      hit(cast, target);
      return;
    }
    if (under) under.extra = Math.min(ultimate.mostExtra(), under.extra + ability.seconds);
    damageEnemy(target, target.hp, { source: 'hero', slot, ability });
  }

  // One more beside the hero, for a while.
  function callBeast(kind, seconds) {
    const { combat } = getState();
    combat.summonCount += 1;
    return addCompanion(kind, { uid: `${kind}-visitor-${combat.summonCount}`, seconds });
  }

  // Those who have fallen get up again with a share of their health.
  function raiseBeasts(share, kinds = null) {
    for (const companion of getState().companions) {
      if (!companion.down || isGuest(companion) || kinds?.includes(companion.kind) === false) continue;
      getUp(companion, share);
      standUp(companion);
    }
  }

  function healBeasts(share) {
    for (const companion of getState().companions) {
      if (isActive(companion)) companion.hp = Math.min(companion.maxHp, companion.hp + Math.round(companion.maxHp * share));
    }
  }

  // It lands beside its prey, not inside it.
  function leapAt(companion, target) {
    const { x, z } = positionOf(target);
    emit('leapt', { companion, target });
    field.putCompanion(companion, x, z);
    field.runCompanion(companion, 0.9, 0.5);
  }

  // One that charges runs right through everybody on its way, and throws them in the air.
  function companionStrike(companion, target) {
    const { charge, spins } = getKit().companions[companion.kind];
    if (!charge) {
      companion.blows = (companion.blows ?? 0) + 1;
      if (spins && companion.blows % spins.every === 0) spinAround(companion, spins);
      else bite(companion, target);
      return;
    }
    const from = { x: positionOf(companion).x, z: positionOf(companion).z };
    const way = Math.min(charge.length, distanceBetween(from, positionOf(target)) + CHARGE_BEYOND);
    const line = lineToward(from, turnToward(from, positionOf(target)), way);
    const struck = enemiesAlong(line, charge.width);
    emit('beast-charges', { companion, line });
    field.runCompanion(companion, line.x1 - line.x0, line.z1 - line.z0);
    for (const enemy of struck) {
      bite(companion, enemy);
      if (enemy.dead) continue;
      emit('tossed', { enemy });
      stun(enemy, charge.stun);
    }
  }

  // A dancer does what the hero does.
  function spinAround(companion, spins) {
    emit('companion-spins', { companion, radius: spins.radius });
    for (const enemy of enemiesNear(companion, spins.radius)) bite(companion, enemy, { ...getKit().companions[companion.kind], ...spins });
  }

  function bite(companion, target, definition = getKit().companions[companion.kind]) {
    damageEnemy(target, (target.boss ? definition.wardenDamage : definition.damage) * styles.biteTimes(target), {
      source: 'companion', companion, definition, label: 'companion',
    });
    styles.bitten(companion, target);
    if (target.dead) return;
    if (definition.push && !target.boss) pushAway(target, companion, definition.push);
  }

  function pushAway(enemy, from, distance) {
    const start = positionOf(from);
    const { x, z } = positionOf(enemy);
    const length = Math.hypot(x - start.x, z - start.z) || 1;
    field.pushEnemy(enemy, ((x - start.x) / length) * distance, ((z - start.z) / length) * distance);
  }

  // Drags enemies toward the hero, or toward a spot. Bosses are too heavy.
  function drawIn(distance, to = 'hero') {
    const goal = positionOf(to);
    for (const enemy of enemiesNear(to, Infinity)) {
      if (enemy.boss) continue;
      const { x, z } = positionOf(enemy);
      const away = Math.hypot(goal.x - x, goal.z - z);
      if (away <= DRAW_STOPS) continue;
      const step = Math.min(away - DRAW_STOPS, distance) / away;
      field.pushEnemy(enemy, (goal.x - x) * step, (goal.z - z) * step);
    }
  }

  // A healer looks after the hero and every companion.
  function someoneHurt() {
    const { companions, playerHp, playerMaxHp } = getState();
    return playerHp < playerMaxHp || companions.some((companion) => isActive(companion) && companion.hp < companion.maxHp);
  }

  // Everyone who is hurt, the worst off first.
  function patients() {
    const { companions, playerHp, playerMaxHp } = getState();
    return [
      { who: 'hero', hp: playerHp, maxHp: playerMaxHp },
      ...companions.filter(isActive).map((companion) => ({ who: companion, hp: companion.hp, maxHp: companion.maxHp })),
    ].filter(({ hp, maxHp }) => hp < maxHp).sort((first, second) => first.hp / first.maxHp - second.hp / second.maxHp);
  }

  function mend(companion) {
    const definition = getKit().companions[companion.kind];
    for (const patient of patients().slice(0, definition.mendsAll ? Infinity : 1)) {
      const amount = Math.round(patient.maxHp * definition.healPct);
      if (patient.who === 'hero') healHero(amount, definition.name);
      else patient.who.hp = Math.min(patient.maxHp, patient.hp + amount);
      emit('mended', { companion, patient: patient.who, amount });
    }
  }

  let host = null;
  function updateCompanions(delta, foes) {
    const { companions } = getState();
    if (companions.length === 0) return;
    for (const companion of [...companions]) {
      if (!isGuest(companion)) continue;
      if (companion.remaining !== null) companion.remaining -= delta;
      if (!companion.down && !(companion.remaining !== null && companion.remaining <= 0)) continue;
      companions.splice(companions.indexOf(companion), 1);
      // An enemy may still be swinging at it.
      companion.down = true;
      styles.companionGone(companion);
      emit('companion-left', { companion });
    }
    host ??= {
      ...companionHost, positionOf, leap: leapAt, strike: companionStrike, mend, someoneHurt,
    };
    stepCompanions({
      companions,
      definitions: getKit().companions,
      delta,
      heroPosition: positionOf('hero'),
      focus,
      foes,
      haste: styles.beastHaste(),
      isGuarding: styles.guardReach() > 0,
      host,
    });
  }

  // --- time ----------------------------------------------------------------

  const countDown = (value, delta) => (value - delta > 1e-9 ? value - delta : 0);

  function tick(delta) {
    const state = getState();
    const { actionCooldowns, combat } = state;
    // for...in, because this runs every frame and Object.keys() makes an array.
    for (const slot in actionCooldowns) actionCooldowns[slot] = countDown(actionCooldowns[slot], delta);
    for (const body in combat.resting) {
      const waits = combat.resting[body];
      for (const slot in waits) waits[slot] = countDown(waits[slot], delta);
    }
    for (const timer of TIMERS) combat[timer] = countDown(combat[timer], delta);
    regenerate(delta);
    lasting.tickPending(delta);
    lasting.tickZones(delta);
    styles.tick(delta);
    ultimate.tick(delta);
    tickAncient(delta);
    tickFallen(delta);
  }

  function regenerate(delta) {
    const { regenPct } = getKit().passives;
    const { playerHp, playerMaxHp } = getState();
    if (regenPct && playerHp > 0 && playerHp < playerMaxHp) trickle(playerMaxHp * regenPct * (1 + REGEN_WHEN_HURT * hurtShare()) * delta);
  }

  function tickWounds(delta) {
    // Nobody bleeds while time stands still.
    if (ultimate.isStopped()) return;
    for (const enemy of listEnemies()) {
      if (!isWounded(enemy)) continue;
      for (const kind of WOUNDS) {
        const amount = advanceWound(enemy, kind, delta);
        if (amount > 0) damageEnemy(enemy, amount, { source: kind });
      }
    }
  }

  // Whatever is on the floor or in the air stays behind when the hero leaves by
  // the stairs.
  function leaveBehind() {
    lasting.leaveBehind();
    Object.assign(getState().combat, { axes: [], flown: [], stones: [], mad: null, storm: null, taken: null, breath: null, ram: null, rampage: null, prey: null, tree: null, flowers: [], ahead: null, fires: [], bombs: [], smokes: [], waltz: null });
    ultimate.end({ isLeaving: true });
    focus = null;
  }

  function clearEffects() {
    const state = getState();
    if (state.combat.animal) setAnimal(null);
    // What the hero has gathered for an ultimate stays with them.
    state.combat = { ...createCombatState(), charge: state.combat.charge };
    for (const slot of Object.keys(state.actionCooldowns)) state.actionCooldowns[slot] = 0;
    focus = null;
    styles.getReady();
  }

  // Everyone who has fallen in this run, or those of one kind, whoever struck them down.
  function fallenSoFar(isCounted = () => true) {
    let count = 0;
    for (const all of [listGone(), listEnemies()]) for (const enemy of all) if (enemy.dead && !enemy.calledBy && isCounted(enemy)) count += 1;
    return count;
  }

  // What a hero has just unlocked is ready at once.
  function fillCharge() {
    getState().combat.charge = 1;
  }

  return {
    abilityFor,
    abilityUnderWay,
    begin,
    blockReason,
    changeBlock,
    changeForm,
    restOf,
    vitalityOf,
    changeSeconds,
    formsNow,
    clearEffects,
    cooldownFor,
    drinkDraft,
    fillCharge,
    // How fast time passes for all of the enemies.
    foePace: () => (styles.isAhead() ? 0 : ultimate.foePace()),
    // Some enemies are slower than the others.
    paceOf: styles.paceOf,
    // How fast an enemy gets ready for its next attack.
    restPaceOf: styles.restPaceOf,
    // Whether an animal is as big as a house right now.
    isAlpha: styles.isAlpha,
    form: ultimate.form,
    // How full the shield of a Bastion is.
    filledShield: styles.filledShield,
    aimShare: styles.aimShare,
    leaveBehind,
    hurt,
    hurtFoe,
    healHero,
    kitChanged,
    halt,
    isCowed: styles.isCowed,
    // Whether the hero or a beast that still stands has lost any health.
    isSomeoneHurt: someoneHurt,
    moveSpeedMult,
    meantTarget,
    pickUse: styles.pickUse,
    streakTimes: styles.streakTimes,
    canBreak: styles.canBreak,
    setOffBombs: styles.setOffBombs,
    pickTarget,
    reachFor,
    recoveryFor,
    // Lets the ultimate go off in an empty room, for show.
    rehearse: (turn) => ultimate.start(turn, { isRehearsal: true }),
    release,
    resetCompanions,
    roomCleared,
    // How big the hero is by now.
    size: () => ultimate.form()?.size ?? styles.size(),
    snare,
    // How big the shark of an Aqua Master has grown.
    sharkSize: styles.sharkSize,
    tick,
    tickWounds,
    updateCompanions,
    victimsFor,
    windupFor,
  };
}
