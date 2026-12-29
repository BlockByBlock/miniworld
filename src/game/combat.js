// Combat rules shared by the rendered game and the headless core: what each
// ability does, how damage is worked out, and what a hit does to its target.
// What a skill leaves on the floor or in the air is in lasting.js, and the one
// great skill of a run in ultimate.js.
//
// The engine changes plain state and reports what happened through `emit`. The
// rendered game turns those reports into effects and sound; the headless core
// records them. A rule belongs here, never in one of the two callers.

import {
  companionMaxHp, createCompanion, getUp, isActive, isFighter, isGuest, reviveCompanions, stepCompanions,
} from './companions.js';
import { DRAFT_HEAL } from './gear.js';
import { createLasting } from './lasting.js';
import {
  BODY_RADIUS, distanceBetween, distanceToLine, lineToward, turnToward,
} from './lines.js';
import { needsTarget } from './heroes.js';
import {
  WOUNDS, advanceWound, clearStatuses, exposureOf, wound,
} from './statuses.js';
import { createUltimate } from './ultimate.js';
import { ISOLATED_RADIUS, difficultyMultipliers, isInterruptibleAttack } from './world-rules.js';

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
// A level gained in a fight is a second wind.
const LEVEL_HEAL_PCT = 0.25;
const ECHO_SECONDS = 0.35;
const HUNT_SECONDS = 0.4;
const SPIKE_SECONDS = 0.25;
// Between a main attack and its second strike.
const KNELL_SECONDS = 0.18;
// Being struck back needs the attacker close by.
const RIPOSTE_REACH = 4;
const STAGGER_SECONDS = 0.28;
const SNARED_PACE = 0.45;
// Thick blood runs faster the more of it is lost.
const REGEN_WHEN_HURT = 2;
// Swings never get faster than this, however much speeds them up.
const FASTEST_SWING = 0.22;
const ACROSS_THE_ROOM = 40;
// Mirror images that can stand at once.
export const MOST_IMAGES = 2;
// Whoever is dragged toward the hero ends up this close.
const DRAW_STOPS = 2;
// What an echo or a double can repeat.
const SPELLS = new Set(['bolt', 'blast', 'burst', 'zone', 'blink']);
const LEARNED_SLOTS = ['signature', 'skill1', 'skill2', 'skill3'];
// "A share of the time" without rolling dice: an even spread that never repeats.
const comesUp = (count, chance) => (count * 0.6180339887) % 1 < chance;

// Bosses and champions shrug off part of what stops anyone else.
const secondsFor = (effect, enemy) => (enemy.boss ? effect.warden ?? effect.seconds / 2 : effect.seconds);

// Seconds left of what the hero is under, or of what they have to wait for.
const TIMERS = [
  'frenzy', 'lifesteal', 'shelter', 'surge', 'packFrenzy', 'wall', 'snared', 'shell', 'growth', 'flowTimer', 'rampageTimer', 'doubleWait',
  'swift',
];

export function createCombatState() {
  return {
    ...Object.fromEntries(TIMERS.map((timer) => [timer, 0])),
    // Key 1, spells, kills, and whatever was called or placed, all counted from the start.
    attackCount: 0,
    spellCount: 0,
    killCount: 0,
    summonCount: 0,
    // Main attacks that have landed since the last one that struck twice.
    knell: 0,
    // Key 1 on the same enemy without a break.
    streakId: null,
    streak: 0,
    // The next few swings hit harder, and so does an ability a kill made ready.
    empowered: 0,
    empoweredPct: 0,
    primed: [],
    // What adds up in a fight, and is gone when it is over or takes too long.
    lastSlot: null,
    flow: 0,
    rampage: 0,
    frenzyKills: 0,
    trophies: 0,
    fury: 0,
    hops: 0,
    // Damage that something else has taken for the hero.
    barrier: 0,
    heldBack: 0,
    wardBlows: 0,
    // Seconds spent standing still, and health that is not a whole point yet.
    still: 0,
    trickle: 0,
    // Seconds until every charge of an ability with several is back, by slot.
    recharge: {},
    lastStandRoom: null,
    // What lies on the floor for a while, and what is still about to happen.
    // Both hold plain data only, so a run can be saved in the middle of them.
    zones: [],
    pending: [],
    // How full the bar for the ultimate is, from 0 to 1, and the one under way.
    charge: 0,
    ultimate: null,
  };
}

// getState()       { playerHp, playerMaxHp, playerBuffTimer, actionCooldowns, difficulty,
//                    signatureUnlocked, combat, companions, level, currentRoomId, drafts }
// getKit()         resolveKit() result
// renewKit()       resolves the kit again, because the hero has reached a new level
// getGear()        what everything the hero wears adds up to, see resolveGear()
// getLevel()       the level the experience so far is worth
// giftOf(effect)   what the people saved in Ravenrest add, see giftBonus()
// listEnemies()    every enemy, dead ones included
// canReach(enemy)  whether the enemy is in a room that is open to the hero
// positionOf(e)    { x, z } of the hero ('hero'), an enemy, or a companion
// launch(slot, ability, target, arrive, { from, echo })  sends a bolt from the hero or a
//                  companion, and calls arrive() when it lands
// companionHost    movement callbacks for stepCompanions()
// placeCompanion(companion)  gives a new or returning companion its position
// field            { moveHero(x, z, { how }), pushEnemy(enemy, dx, dz),
//                    putCompanion(companion, x, z), heading() }, where heading() is
//                    the turn the player steers toward, or null
//
// A `cast` is one use of an ability: { slot, ability, power, from, echo }. `power`
// multiplies its damage, and `from` is 'hero' or the uid of the companion who
// repeats it. An echo is a spell from a moment ago, going off again by itself.
export function createCombat({
  getState, getKit, renewKit = () => {}, getGear, getLevel, giftOf = () => 0, difficulties, listEnemies, canReach,
  positionOf, launch, companionHost, placeCompanion, field, emit,
}) {
  // The enemy the hero last struck. Strikers go for it first.
  let focus = null;
  // Who fell in this burst, and how many bursts are going off inside it.
  const fallen = [];
  let bursting = 0;
  // Where the hero stood a moment ago.
  let stoodAt = null;

  const abilityFor = (slot) => getKit().abilities[slot];
  const living = () => listEnemies().filter((enemy) => !enemy.dead && canReach(enemy));
  const distanceTo = (enemy, from = 'hero') => distanceBetween(positionOf(from), positionOf(enemy));
  const heroSpot = () => {
    const { x, z } = positionOf('hero');
    return { x, z };
  };
  const whoIs = (from) => (from === 'hero' ? 'hero' : getState().companions.find((companion) => companion.uid === from && isActive(companion)) ?? null);
  const beasts = () => getState().companions
    .filter((companion) => isActive(companion) && isFighter(getKit().companions[companion.kind]));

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
      whoIs,
      hit,
      strikeAt,
      freeze,
      release,
      burst,
      pounce,
      healHero,
      aim: (slot) => (needsTarget(abilityFor(slot)) ? pickTarget(slot, focus) : null),
    },
  });
  const { later } = lasting;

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
      getReady: () => { for (const slot of Object.keys(getState().actionCooldowns)) makeReady(slot); },
    },
  });

  // --- how fast, how far, and whether at all ----------------------------------

  // Everything goes faster in a rampage.
  function haste() {
    const { rampage } = getKit().passives;
    return 1 + (rampage ? getState().combat.rampage * rampage.pct : 0);
  }

  function attackTimeMult(slot) {
    const { combat } = getState();
    if (slot !== 'attack' || combat.frenzy <= 0) return 1;
    const { abilities, passives } = getKit();
    return (abilities.signature.attackTimeMult ?? 1) / (1 + combat.frenzyKills * (passives.frenzyHaste?.pct ?? 0));
  }

  function cooldownFor(slot) {
    const gearMult = getGear().cooldown[slot] ?? 1;
    const calm = 1 - (getKit().passives.cooldownPct ?? 0);
    return Math.max(
      Math.min(MIN_COOLDOWN, abilityFor(slot).cooldown),
      abilityFor(slot).cooldown * gearMult * calm * (1 - giftOf('cooldownPct')) * attackTimeMult(slot),
    );
  }

  const swingMult = (slot) => Math.max(FASTEST_SWING, attackTimeMult(slot) / haste());
  const windupFor = (slot) => abilityFor(slot).windup * swingMult(slot);
  const recoveryFor = (slot) => abilityFor(slot).recovery * swingMult(slot);

  // Inside the ice, or behind a fortress: nothing gets through, and nobody walks.
  const isShut = () => {
    const { combat } = getState();
    return combat.shell > 0 || (combat.wall > 0 && abilityFor('skill2')?.fortress === true);
  };
  const isRooted = () => isShut() || ultimate.isPosing();

  // The relic that changes an ability in this way, if the hero wears one.
  const twistOf = (effect) => (getGear().twist?.effect === effect ? getGear().twist : null);

  function moveSpeedMult() {
    const { combat, playerBuffTimer } = getState();
    if (isRooted()) return 0;
    const swift = combat.swift > 0 ? twistOf('swiftDraft')?.value ?? 0 : 0;
    const surge = combat.surge > 0 ? getKit().passives.killSurge?.speedPct ?? 0 : 0;
    return (1 + surge) * (1 + swift) * haste() * (playerBuffTimer > 0 ? WARD_SPEED_MULT : 1) * (combat.snared > 0 ? SNARED_PACE : 1);
  }

  // Swings reach farther while the hero is a giant, and through the whole room in
  // the shape some ultimates give them.
  const giant = () => (getState().combat.frenzy > 0 ? getKit().passives.giant ?? null : null);
  const rangeFor = (slot) => {
    if (slot !== 'attack') return abilityFor(slot).range;
    return ultimate.form() ? ACROSS_THE_ROOM : abilityFor(slot).range + (giant()?.reach ?? 0);
  };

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
    if (ability.kind === 'ultimate') return ultimate.blockReason();
    if (ability.kind === 'pounce' && beasts().length === 0) return 'no-beasts';
    if (needsTarget(ability) && (!target || target.dead || !canReach(target))) return 'invalid-target';
    if (state.actionCooldowns[slot] > 0) return 'cooldown';
    if (isRooted() && (ability.rush || ability.dash || ability.kind === 'blink')) return 'rooted';
    if (ability.kind === 'heal' && state.playerHp >= state.playerMaxHp && !healsCompanions()) return 'hp-full';
    if (target && reachFor(slot) !== null && distanceTo(target) > reachFor(slot)) return 'out-of-range';
    return null;
  }

  function healsCompanions() {
    const { sharedHealing, wildGrowth } = getKit().passives;
    return Boolean(wildGrowth && beasts().length > 0) || (Boolean(sharedHealing)
      && getState().companions.some((companion) => isActive(companion) && companion.hp < companion.maxHp));
  }

  // --- waiting for an ability ---------------------------------------------------

  // The cooldown starts with the wind-up, so a kill caused by the ability can
  // still affect it. One with several charges is ready again as long as one is left.
  function begin(slot) {
    const { actionCooldowns, combat } = getState();
    // It waits for its bar instead.
    if (abilityFor(slot).kind === 'ultimate') return;
    const { charges = 1 } = abilityFor(slot);
    const cooldown = cooldownFor(slot);
    if (charges > 1) {
      combat.recharge[slot] = (combat.recharge[slot] ?? 0) + cooldown;
      actionCooldowns[slot] = Math.max(MIN_COOLDOWN, combat.recharge[slot] - cooldown * (charges - 1));
    } else {
      actionCooldowns[slot] = cooldown;
    }
  }

  // How many uses are ready, or null for an ability without charges.
  function chargesLeft(slot) {
    const { charges = 1 } = abilityFor(slot) ?? {};
    if (charges < 2) return null;
    // What makes the cooldown shorter may have come after the charges were spent.
    return Math.max(0, charges - Math.ceil((getState().combat.recharge[slot] ?? 0) / cooldownFor(slot) - 1e-9));
  }

  function sooner(slot, seconds) {
    const { actionCooldowns, combat } = getState();
    if (!(actionCooldowns[slot] > 0)) return;
    actionCooldowns[slot] = Math.max(0, actionCooldowns[slot] - seconds);
    if (combat.recharge[slot]) combat.recharge[slot] = Math.max(0, combat.recharge[slot] - seconds);
    if (actionCooldowns[slot] === 0) emit('ready', { slot });
  }
  const makeReady = (slot) => sooner(slot, Infinity);

  // --- using an ability -----------------------------------------------------------

  // Resolves an ability once its wind-up ends.
  function release(slot, target, { echo = false, power = 1, from = 'hero' } = {}) {
    const ability = abilityFor(slot);
    const state = getState();
    // Taken back between the wind-up and now.
    if (!ability) return;
    if (needsTarget(ability)) {
      const reach = ability.rush ? RUSH_REACH : rangeFor(slot) + RANGE_GRACE;
      if (!target || target.dead || !canReach(target) || (from === 'hero' && distanceTo(target) > reach)) {
        if (!echo) emit('missed', { slot, ability });
        return;
      }
    }
    const { combat } = state;
    const cast = { slot, ability, from, echo, power };
    if (!echo && combat.primed.includes(slot)) {
      combat.primed = combat.primed.filter((other) => other !== slot);
      cast.power *= 1 + (getKit().passives.doubleTroublePct ?? 0);
    }
    emit('released', { slot, ability, target, echo, from });
    if (!echo) countUse(cast, target);
    if (slot === 'guard' && twistOf('gust')) blowAway(twistOf('gust'));
    switch (ability.kind) {
      case 'melee':
        strike(cast, target);
        for (let index = 1; index < (ability.flurry?.count ?? 1); index += 1) {
          later('flurry', cast, index * ability.flurry.every, { targetId: target.id, index });
        }
        break;
      case 'bolt':
        launch(slot, ability, target, () => {
          // A gate may have closed on the target while the bolt was in the air.
          if (abilityFor(slot) && !target.dead && canReach(target)) {
            emit('landed', { slot, ability, target });
            strike(cast, target);
          }
        }, { from: whoIs(from) ?? 'hero', echo });
        break;
      case 'burst':
        if (ability.shell) {
          if (!echo) {
            combat.shell = ability.shell.seconds;
            healHero(state.playerMaxHp * ability.shell.healPct, ability.name);
            emit('shell', { seconds: ability.shell.seconds });
          }
          later('nova', cast, ability.shell.seconds);
        } else {
          burst(cast);
        }
        break;
      case 'blast':
        for (const enemy of enemiesNear(target, ability.radius)) hit(cast, enemy);
        break;
      case 'line':
        strikeLines(cast, target);
        break;
      case 'zone':
        leaveZone(cast, target);
        break;
      case 'wall':
        combat.wall = ability.seconds;
        combat.heldBack = 0;
        break;
      case 'blink':
        blink(cast);
        break;
      case 'pounce':
        pounce(cast, target, ability.hunts ?? 0);
        break;
      case 'heal':
        heal(ability);
        break;
      case 'ward':
        state.playerBuffTimer = ability.seconds;
        combat.wardBlows = 0;
        emit('warded', { seconds: ability.seconds });
        break;
      case 'lifesteal':
        combat.lifesteal = ability.seconds;
        break;
      case 'frenzy':
        combat.frenzy = ability.seconds;
        combat.frenzyKills = 0;
        state.actionCooldowns.attack = 0;
        break;
      case 'pack':
        callPack(ability);
        break;
      case 'ultimate':
        ultimate.start(facing(target ?? enemiesNear('hero', Infinity)[0]));
        break;
      default:
        throw new Error(`Unknown ability kind "${ability.kind}".`);
    }
    for (let index = 0; index < (ability.meteors?.count ?? 0); index += 1) {
      later('meteor', cast, 0.3 + index * ability.meteors.every, { part: 'meteors', index, targetId: target?.id ?? null });
    }
  }

  // Whatever goes by how often, or in which order, the hero uses their abilities.
  function countUse(cast, target) {
    const { slot, ability } = cast;
    const { companions, combat } = getState();
    const { passives } = getKit();
    const targetId = target?.id ?? null;
    if (passives.flow && combat.lastSlot !== slot) {
      combat.flow = Math.min(passives.flow.max, combat.flow + 1);
      combat.flowTimer = passives.flow.seconds;
    }
    combat.lastSlot = slot;
    if (!SPELLS.has(ability.kind)) return;
    if (passives.echo && (passives.echo.big ? LEARNED_SLOTS.includes(slot) : ability.kind !== 'blink')) {
      combat.spellCount += 1;
      if (combat.spellCount % passives.echo.every === 0) {
        later('echo', cast, ECHO_SECONDS, { targetId, power: cast.power * passives.echo.pct });
      }
    }
    if (slot === 'attack' && ability.rain) {
      combat.attackCount += 1;
      if (combat.attackCount % ability.rain.every === 0) later('meteor', cast, 0.2, { part: 'rain', index: 0, targetId });
    }
    if (passives.double && slot === 'signature' && combat.doubleWait <= 0) {
      combat.doubleWait = passives.double.wait;
      combat.summonCount += 1;
      addCompanion('double', { uid: `double-${combat.summonCount}`, seconds: passives.double.seconds });
    }
    // Copies of the hero join in: a double always, a mirror image only with Fire.
    if (ability.kind === 'blink') return;
    for (const { uid, kind, down } of companions) {
      const pct = kind === 'double' ? passives.double?.pct : slot === 'attack' && abilityFor('skill3')?.image?.kind === kind && abilityFor('skill3').image.castPct;
      if (pct && !down) later('echo', cast, ECHO_SECONDS, { targetId, from: uid, power: cast.power * pct });
    }
  }

  // --- shapes ----------------------------------------------------------------------

  // The direction to a target from whoever casts.
  const facing = (target, from = 'hero') => (target ? turnToward(positionOf(from), positionOf(target)) : 0);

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

  // Damage that no ability decides, such as a burst of light.
  function blastAround(point, { damage, radius, stun: daze }, { slot = 'guard', except = null, tick = false } = {}) {
    for (const enemy of enemiesAt(point, radius)) {
      if (enemy === except) continue;
      if (daze) stun(enemy, daze);
      damageEnemy(enemy, damage, { source: 'hero', slot, ability: abilityFor(slot), tick });
    }
  }

  function burst(cast) {
    const { ability, from } = cast;
    const state = getState();
    const center = whoIs(from) ?? 'hero';
    for (const enemy of enemiesNear(center, ability.radius)) hit(cast, enemy);
    if (ability.wardSeconds) {
      state.playerBuffTimer = Math.max(state.playerBuffTimer, ability.wardSeconds);
      emit('warded', { seconds: ability.wardSeconds });
    }
    if (ability.empower) empower(ability.empower);
    if (ability.spin) lasting.placeZone(cast, positionOf(center), { part: 'spin', follow: 'hero' });
    if (ability.aftershock) later('aftershock', cast, ability.aftershock.after, heroSpot());
  }

  // The next few swings hit harder.
  function empower({ hits, pct }) {
    const { combat } = getState();
    combat.empoweredPct = combat.empowered > 0 ? Math.max(combat.empoweredPct, pct) : pct;
    combat.empowered = Math.max(combat.empowered, hits);
  }

  function leaveZone(cast, target) {
    const { ability, from } = cast;
    const spot = ability.at === 'target' ? target : whoIs(from) ?? 'hero';
    const { x, z } = positionOf(spot);
    const zone = lasting.placeZone(cast, { x, z }, { turn: facing(target, whoIs(from) ?? 'hero'), follow: ability.follow ?? null, targetId: target?.id ?? null });
    if (!ability.impact) return;
    const aimed = ability.impact.at === 'target' ? pickTarget(cast.slot, focus) : null;
    lasting.land(cast, aimed ? positionOf(aimed) : zone);
  }

  function strikeLines(cast, target) {
    const { slot, ability } = cast;
    const hero = heroSpot();
    const { count = 1, degrees = 0 } = ability.fan ?? {};
    // A dash ends just behind the target, and a crack that does something there
    // ends at its feet, instead of at full length.
    const beyond = ability.dash ? 2.4 : 0.6;
    const length = ability.dash || ability.spikes || ability.chase ? Math.min(ability.length, distanceTo(target) + beyond) : ability.length;
    const lines = Array.from({ length: count }, (_, index) => {
      const offset = index - (count - 1) / 2;
      return lineToward(hero, facing(target) + offset * degrees * (Math.PI / 180), offset === 0 ? length : ability.length);
    });
    const middle = lines[(count - 1) / 2];
    focus = target;
    emit('lines', { slot, ability, lines });
    const struck = [...new Set(lines.flatMap((line) => enemiesAlong(line, ability.width)))];
    for (const enemy of struck) hit(cast, enemy);
    if (ability.dash) field.moveHero(middle.x1, middle.z1, { how: 'dash' });
    if (ability.returnsAfter) later('return', cast, ability.returnsAfter, { line: middle });
    if (ability.spikes) later('spikes', cast, SPIKE_SECONDS, { x: middle.x1, z: middle.z1 });
    if (ability.chase) later('chase', cast, ability.chase.every, { left: ability.chase.times, targetId: target.id, x: middle.x1, z: middle.z1 });
    if (ability.volcano) lasting.placeZone(cast, hero, { part: 'volcano' });
    if (ability.quake) lasting.placeZone(cast, hero, { part: 'quake' });
    if (ability.again && struck.some(({ dead }) => dead)) makeReady(slot);
  }

  // Away from the closest enemy, or wherever the player is steering. An echo leaves
  // another image where the hero is, and moves nobody.
  function blink({ ability, echo }) {
    const { x, z } = positionOf('hero');
    if (!echo) {
      const [closest] = enemiesNear('hero', Infinity);
      const heading = field.heading() ?? (closest ? facing(closest) + Math.PI : 0);
      const { x1, z1 } = lineToward({ x, z }, heading, ability.distance);
      field.moveHero(x1, z1, { how: 'blink' });
    }
    const { combat, companions } = getState();
    const images = companions.filter((companion) => companion.kind === ability.image.kind && isActive(companion));
    if (images.length >= MOST_IMAGES) {
      companions.splice(companions.indexOf(images[0]), 1);
      sendAway(images[0]);
    }
    combat.summonCount += 1;
    addCompanion(ability.image.kind, {
      uid: `${ability.image.kind}-${combat.summonCount}`, seconds: ability.image.seconds,
    }, { x, z });
  }

  // All beasts at once. If their prey falls, they may go on to the next.
  function pounce(cast, target, huntsLeft) {
    const { x, z } = positionOf(target);
    focus = target;
    emit('pounce', { target });
    for (const companion of beasts()) {
      if (target.dead) break;
      field.putCompanion(companion, x, z);
      companionStrike(companion, target, 'pounce', cast.ability.beastPct * cast.power);
    }
    if (target.dead) {
      if (huntsLeft > 0) later('hunt', cast, HUNT_SECONDS, { left: huntsLeft - 1, x, z });
    } else if (cast.ability.stun) {
      stun(target, cast.ability.stun);
    }
  }

  function heal(ability) {
    const { combat, companions, playerMaxHp } = getState();
    const { sharedHealing, wildGrowth } = getKit().passives;
    healHero(playerMaxHp * ability.healPct, ability.name, { countsForDeed: true });
    if (sharedHealing) {
      for (const companion of companions) if (isActive(companion)) companion.hp = companion.maxHp;
      combat.shelter = sharedHealing.seconds;
    }
    if (wildGrowth) {
      combat.growth = wildGrowth.seconds;
      emit('growth', { seconds: wildGrowth.seconds });
    }
    const frost = twistOf('frostHeal');
    if (!frost) return;
    emit('frost-heal', { radius: frost.radius });
    for (const enemy of enemiesNear('hero', frost.radius)) freeze(enemy, { seconds: frost.value });
  }

  // A guard that throws everyone back. Bosses are too heavy.
  function blowAway({ radius, value }) {
    emit('gust', { radius });
    for (const enemy of enemiesNear('hero', radius)) if (!enemy.boss) pushAway(enemy, 'hero', value);
  }

  // A draft heals at once, in the middle of anything. Returns why it cannot be drunk,
  // or null.
  function drinkDraft(name) {
    const state = getState();
    if (state.drafts <= 0) return 'no-drafts';
    if (state.playerHp >= state.playerMaxHp) return 'hp-full';
    state.drafts -= 1;
    const restored = healHero(DRAFT_HEAL, name, { countsForDeed: true });
    const swift = twistOf('swiftDraft');
    if (swift) state.combat.swift = swift.seconds;
    emit('draft-drunk', { restored, swift: swift?.seconds ?? 0 });
    return null;
  }

  // --- a blow --------------------------------------------------------------------

  // What each swing of key 1 brings along. Returns what is special about this one.
  function countSwing(ability, target) {
    const { combat } = getState();
    const { passives } = getKit();
    combat.streak = combat.streakId === target.id ? combat.streak + 1 : 0;
    combat.streakId = target.id;
    // Fire that brings meteors has counted this one already.
    if (!ability.rain) combat.attackCount += 1;
    const count = combat.attackCount;
    const boost = combat.empowered > 0 ? combat.empoweredPct : 0;
    combat.empowered = Math.max(0, combat.empowered - 1);
    return {
      boost,
      flourish: ability.flourish && count % ability.flourish.every === 0,
      wave: ability.wave && count % ability.wave.every === 0,
      tremor: ability.tremor && comesUp(count, ability.tremor.chance),
      bite: passives.packStrikeEvery && count % passives.packStrikeEvery === 0,
    };
  }

  // A swing or a bolt reaches its target, and whoever else it reaches from there.
  function strike(cast, target) {
    const { slot, ability, echo } = cast;
    const { combat } = getState();
    const { passives } = getKit();
    if (focus !== target && passives.markPct && !passives.markAll) emit('marked', { enemy: target });
    focus = target;
    const swing = slot === 'attack' && !echo ? countSwing(ability, target) : {};
    const hero = heroSpot();
    const { x, z } = positionOf(target);
    const turn = facing(target);
    if (slot === 'attack' && !echo) ultimate.sweep(turn);
    if (target.dead) return;
    const knell = slot === 'attack' && !echo && twistOf('knell');
    if (knell) {
      combat.knell = (combat.knell + 1) % knell.every;
      if (combat.knell === 0) later('knell', cast, KNELL_SECONDS, { targetId: target.id, scale: knell.value });
    }
    if (swing.flourish) {
      emit('flourish', { slot, ability });
      for (const enemy of new Set([target, ...enemiesNear('hero', ability.flourish.radius)])) {
        hit(cast, enemy, { scale: ability.flourish.pct, bonus: swing.boost });
      }
      return;
    }
    // Work out who else is hit before anyone dies or moves.
    const inArc = ability.arcDegrees ? enemiesInArc(target, ability, rangeFor(slot)) : [];
    const cleaved = ability.cleave ? enemiesNear(target, ability.cleave.radius, target).slice(0, ability.cleave.count) : [];
    const splashed = ability.splash ? enemiesNear(target, ability.splash.radius, target) : [];
    const bounced = ability.bounce ? bouncePath(target, ability.bounce) : [];
    const paths = ability.pierce ? piercePaths({ x, z }, turn, ability.pierce) : [];
    const behind = [...new Set(paths.flatMap((line) => enemiesAlong(line, ability.pierce.width)))].filter((enemy) => enemy !== target);
    // The closest one that this does not reach anyway.
    const fork = slot === 'interrupt' && !echo ? twistOf('fork') : null;
    const forked = fork && enemiesNear(target, fork.radius, target)
      .find((enemy) => ![inArc, cleaved, splashed, bounced, behind].some((others) => others.includes(enemy)));
    const bonus = (swing.boost ?? 0) + (ability.crowdPct ?? 0) * inArc.length;
    const tremor = swing.tremor ? enemiesAt({ x, z }, ability.tremor.radius) : [];
    hit(cast, target, { bonus });
    for (const enemy of inArc) hit(cast, enemy, { bonus });
    for (const enemy of cleaved) hit(cast, enemy, { bonus, scale: ability.cleave.pct });
    for (const enemy of splashed) hit(cast, enemy, { scale: ability.splash.pct, statuses: ability.splash.statuses === true });
    if (bounced.length > 0) emit('bounced', { slot, ability, path: [target, ...bounced] });
    for (const enemy of bounced) hit(cast, enemy, { scale: ability.bounce.pct, statuses: ability.bounce.statuses === true });
    if (behind.length > 0 || ability.pierce?.fan) emit('pierced', { slot, ability, lines: paths });
    for (const enemy of behind) hit(cast, enemy, { scale: ability.pierce.pct, statuses: Boolean(ability.pin) });
    if (forked) {
      emit('forked', { slot, ability, from: target, to: forked });
      hit(cast, forked, { scale: fork.value });
    }
    if (ability.aftershock) later('aftershock', cast, ability.aftershock.after, { x, z });
    if (ability.scorch) lasting.placeZone(cast, { x, z }, { part: 'scorch' });
    if (ability.lodge) {
      later('lodge', cast, target.dead ? 0 : ability.lodge.seconds, { targetId: target.id, x, z });
      emit('lodged', { slot, ability, target, seconds: ability.lodge.seconds });
    }
    if (ability.hop) hop(slot, ability.hop, 1 + splashed.length);
    if (swing.wave) {
      const line = lineToward(hero, turn, ability.wave.length);
      emit('shockwave', { slot, ability, line });
      for (const enemy of enemiesAlong(line, ability.wave.width)) hit(cast, enemy, { blow: ability.wave });
    }
    if (swing.tremor) {
      emit('aftershock', { slot, ability, x, z, radius: ability.tremor.radius });
      for (const enemy of tremor) hit(cast, enemy, { blow: ability.tremor });
    }
    if (slot === 'attack' && giant()) {
      emit('stomp', { radius: giant().radius });
      blastAround(hero, giant(), { slot, tick: true });
    }
    if (swing.bite) for (const companion of beasts()) if (!target.dead) companionStrike(companion, target, 'second-bite');
  }

  // Landing on a crowd makes the leap ready again, a few times in a row.
  function hop(slot, { enemies, times }, landedOn) {
    const { combat } = getState();
    if (landedOn >= enemies && combat.hops < times) {
      combat.hops += 1;
      makeReady(slot);
    } else {
      combat.hops = 0;
    }
  }

  // From one enemy to the closest one that has not been hit yet.
  function bouncePath(target, { count, radius }) {
    const path = [target];
    while (path.length <= count) {
      const next = enemiesNear(path.at(-1), radius).find((enemy) => !path.includes(enemy));
      if (!next) break;
      path.push(next);
    }
    return path.slice(1);
  }

  const piercePaths = (point, turn, { length, fan: { count, degrees } = { count: 1, degrees: 0 } }) => Array.from(
    { length: count },
    (_, index) => lineToward(point, turn + (index - (count - 1) / 2) * degrees * (Math.PI / 180), length),
  );

  // How much of their health the hero is missing, from 0 to 1.
  const hurtShare = () => 1 - getState().playerHp / getState().playerMaxHp;

  // What makes everything the hero does hit harder right now.
  function heroBonus(slot) {
    const { combat } = getState();
    const { abilities, passives } = getKit();
    let bonus = lasting.empowerment() + giftOf('damagePct') + combat.fury;
    if (combat.wall > 0) bonus += abilities.skill2.damagePct ?? 0;
    if (passives.lowHealthPowerPct) bonus += passives.lowHealthPowerPct * hurtShare();
    if (passives.edge && 1 - hurtShare() < passives.edge.below) bonus += passives.edge.pct;
    if (passives.killSurge?.trophyPct) bonus += passives.killSurge.trophyPct * combat.trophies;
    if (passives.flow) bonus += passives.flow.pct * combat.flow;
    if (slot === 'attack') bonus += giant()?.pct ?? 0;
    return bonus;
  }

  // The hunter's mark, for the hero and the beasts alike.
  function markOn(enemy) {
    const { markPct = 0, markAll, markGrowth } = getKit().passives;
    if (!markAll && enemy !== focus) return 0;
    const { streak, streakId } = getState().combat;
    return markPct + (markGrowth && streakId === enemy.id ? Math.min(markGrowth.max, streak * markGrowth.pct) : 0);
  }

  // What makes a blow hit this enemy harder.
  function targetBonus(slot, enemy, blow) {
    const { streak, streakId } = getState().combat;
    const health = enemy.hp / enemy.maxHp;
    let bonus = markOn(enemy);
    if (enemy.frozenTimer > 0) bonus += (blow.vsFrozenPct ?? 0) + (blow.thaw?.pct ?? 0);
    if (blow.vsIsolatedPct && enemiesNear(enemy, ISOLATED_RADIUS, enemy).length === 0) bonus += blow.vsIsolatedPct;
    if (blow.vsHealthyPct) bonus += blow.vsHealthyPct * health;
    if (blow.vsFarPct) bonus += blow.vsFarPct * Math.min(1, distanceTo(enemy) / rangeFor(slot));
    if (blow.heat && streakId === enemy.id) bonus += blow.heat.pct * Math.min(blow.heat.max, streak);
    if (blow.execute && health < blow.execute.below) {
      bonus += blow.execute.pct;
      if (enemy.boss && health < (blow.execute.kills?.below ?? 0)) bonus += blow.execute.kills.bossPct;
    }
    return bonus;
  }

  function damageFor({ slot, power }, enemy, blow, extra) {
    const ward = getState().playerBuffTimer > 0 ? WARD_DAMAGE_MULT : 1;
    const gear = getGear().damage[slot] ?? 1;
    const bonus = extra + (blow.damagePct ?? 0) + heroBonus(slot) + targetBonus(slot, enemy, blow);
    return (enemy.boss ? blow.wardenDamage : blow.damage) * (1 + bonus) * ward * gear * power;
  }

  // One blow against one enemy. `blow` is the ability, or the part of it that hits,
  // and `tick` marks one of many small hits from something that lasts.
  function hit(cast, enemy, {
    blow = cast.ability, scale = 1, bonus = 0, statuses = true, tick = false,
  } = {}) {
    if (enemy.dead) return;
    const { slot, ability } = cast;
    const health = enemy.hp / enemy.maxHp;
    const wasFrozen = enemy.frozenTimer > 0;
    const dies = !enemy.boss && !(enemy.shield > 0) && health < (blow.execute?.kills?.below ?? 0);
    const amount = dies ? enemy.hp : Math.max(1, Math.round(damageFor(cast, enemy, blow, bonus) * scale));
    if (statuses) leaveStatuses(slot, enemy, blow);
    damageEnemy(enemy, amount, {
      source: 'hero',
      slot,
      ability,
      tick,
      burns: Boolean(blow.burn),
      shattered: wasFrozen && Boolean(blow.vsFrozenPct || blow.thaw),
      executed: dies,
    });
    if (enemy.dead) {
      if (blow.execute?.reward && health < blow.execute.below) empower(blow.execute.reward);
      return;
    }
    // Ice breaks under one blow, or holds a little longer under every one.
    if (wasFrozen && blow.thaw && !blow.freeze) enemy.frozenTimer = 0;
    const { freezing } = getKit().passives;
    if (freezing && !tick && !enemy.boss && enemy.frozenTimer > 0) enemy.frozenTimer += freezing.perHit;
    if (statuses) leaveWounds(enemy, blow);
  }

  function freeze(enemy, effect) {
    const longer = (getKit().passives.freezing?.longerPct ?? 0) * (enemy.boss ? 1 / 3 : 1);
    enemy.frozenTimer = Math.max(enemy.frozenTimer, secondsFor(effect, enemy) * (1 + longer));
    emit('enemy-status', { enemy, status: 'frozen' });
  }

  function stun(enemy, effect) {
    enemy.stunTimer = Math.max(enemy.stunTimer, secondsFor(effect, enemy));
    emit('enemy-status', { enemy, status: 'stunned' });
  }

  // What stops an enemy or gets in its way.
  function leaveStatuses(slot, enemy, blow) {
    if (blow.interrupts) interrupt(enemy, slot);
    if (blow.freeze) freeze(enemy, blow.freeze);
    if (blow.stun) stun(enemy, blow.stun);
    // Bosses never run. They cower for a moment.
    if (blow.fear && enemy.boss) stun(enemy, blow.fear);
    else if (blow.fear) {
      enemy.fearTimer = Math.max(enemy.fearTimer, blow.fear.seconds);
      emit('enemy-status', { enemy, status: 'afraid' });
    }
    if (blow.slowSeconds) enemy.slowTimer = Math.max(enemy.slowTimer, blow.slowSeconds);
    if (blow.pin && !(enemy.pinWait > 0)) {
      enemy.rootTimer = Math.max(enemy.rootTimer, secondsFor(blow.pin, enemy));
      enemy.pinWait = blow.pin.again;
      emit('enemy-status', { enemy, status: 'pinned' });
    }
  }

  // What goes on hurting it, or makes the next blows hurt more.
  function leaveWounds(enemy, blow) {
    if (blow.expose) {
      const { pct, max } = blow.expose;
      const before = exposureOf(enemy);
      enemy.exposePct = max ? Math.min(max, before + pct) : Math.max(before, pct);
      enemy.exposeTimer = Math.max(enemy.exposeTimer, secondsFor(blow.expose, enemy));
    }
    for (const kind of WOUNDS) {
      if (!blow[kind]) continue;
      const { damage, hurtPct = 0 } = blow[kind];
      wound(enemy, kind, { ...blow[kind], damage: damage * (1 + hurtPct * hurtShare()) });
    }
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
    const left = info.slot === 'interrupt' || info.ability?.breaksShields ? 0 : Math.max(0, enemy.shield - amount);
    const taken = enemy.shield - left;
    enemy.shield = left;
    emit(left > 0 ? 'shield-hit' : 'shield-broken', { enemy, amount: taken, ...info });
  }

  // Something other than the hero hurts an enemy: a trap, or one of their own.
  const hurtFoe = (enemy, amount, info) => damageEnemy(enemy, amount, info);

  function snare(seconds) {
    const { combat, playerBuffTimer } = getState();
    if (playerBuffTimer > 0 || combat.shell > 0 || ultimate.isSafe()) return;
    combat.snared = Math.max(combat.snared, seconds);
    emit('snared', { seconds });
  }

  function damageEnemy(enemy, raw, info) {
    // Two blows can land in the same moment; only the first one kills.
    if (enemy.dead) return;
    const amount = Math.max(1, Math.round(raw * (1 + exposureOf(enemy))));
    enemy.awake = true;
    if (ultimate.holdsBack(enemy, amount, info)) return;
    const { combat } = getState();
    const { abilities, passives } = getKit();
    if (info.source === 'hero' && combat.rampage > 0) combat.rampageTimer = passives.rampage?.seconds ?? 0;
    if (enemy.shield > 0) {
      hitShield(enemy, amount, info);
      return;
    }
    if (!['foe', 'trap'].includes(info.source)) ultimate.fillFrom(enemy, Math.min(enemy.hp, amount));
    enemy.hp = Math.max(0, enemy.hp - amount);
    const staggers = info.source === 'hero' && !info.tick && !enemy.boss && !enemy.champion;
    // Quick blows stagger briefly, so hammering key 1 cannot hold a foe still.
    if (staggers) enemy.attackLock = Math.max(enemy.attackLock ?? 0, info.slot === 'attack' ? cooldownFor('attack') * 0.3 : STAGGER_SECONDS);
    emit('enemy-hit', { enemy, amount, staggers, ...info });
    if (info.source === 'hero' && combat.lifesteal > 0) healHero(amount * abilities.guard.lifestealPct, abilities.guard.name);
    if (enemy.hp > 0) return;
    // The practice target in town never falls.
    if (enemy.isPracticeDummy) {
      enemy.hp = enemy.maxHp;
      return;
    }
    const was = { frozen: enemy.frozenTimer > 0, burning: enemy.burnTimer > 0 || Boolean(info.burns) };
    enemy.dead = true;
    enemy.pendingEnemyAttack = null;
    clearStatuses(enemy);
    if (focus === enemy) focus = null;
    emit('enemy-killed', { enemy, ...info });
    lasting.dropLodged(enemy);
    fallen.push(enemy);
    rewardKill(info);
    burstOpen(enemy, was);
    syncLevel();
    // One burst can set off the next, and the room is cleared once, after the last.
    if (bursting > 0) return;
    const guardian = fallen.splice(0).find(({ calledBy }) => !calledBy);
    if (guardian && !listEnemies().some((other) => !other.dead && !other.calledBy && other.roomId === guardian.roomId)) roomCleared(guardian);
  }

  // What the hero gets out of a kill. Whatever they set on fire or made bleed
  // counts as theirs.
  function rewardKill(info) {
    const { combat, playerMaxHp } = getState();
    const { passives } = getKit();
    combat.killCount += 1;
    const { killSurge, frenzyHaste, rampage, secondWind } = passives;
    if (killSurge) {
      combat.surge = killSurge.seconds;
      const wanted = Math.round(playerMaxHp * killSurge.healPct);
      const spare = wanted - healHero(wanted, 'Surge');
      if (killSurge.shieldPct) combat.barrier = Math.min(Math.round(playerMaxHp * killSurge.shieldPct), combat.barrier + spare);
      if (killSurge.trophyPct) combat.trophies = Math.min(killSurge.trophies, combat.trophies + 1);
      emit('surge', {});
    }
    if (combat.frenzy > 0) {
      combat.frenzy += passives.frenzyPerKill ?? 0;
      if (frenzyHaste) combat.frenzyKills = Math.min(frenzyHaste.max, combat.frenzyKills + 1);
      if (passives.frenzyHealPct) healHero(playerMaxHp * passives.frenzyHealPct, 'Blood Bath');
    }
    if (secondWind && combat.killCount % secondWind.every === 0) {
      const { actionCooldowns } = getState();
      const [longest] = Object.keys(actionCooldowns).filter((slot) => slot !== 'attack')
        .sort((first, second) => actionCooldowns[second] - actionCooldowns[first]);
      makeReady(longest);
    }
    if (info.source !== 'hero' && !WOUNDS.includes(info.source)) return;
    for (const slot of passives.readyOnKill ?? []) {
      makeReady(slot);
      if (passives.doubleTroublePct && abilityFor(slot) && !combat.primed.includes(slot)) combat.primed.push(slot);
    }
    if (passives.soonerOnKill) for (const slot of ['interrupt', 'skill1', 'skill2', 'skill3']) sooner(slot, passives.soonerOnKill);
    if (rampage) {
      combat.rampage = Math.min(rampage.max, combat.rampage + 1);
      combat.rampageTimer = rampage.seconds;
    }
  }

  // Some do not fall quietly: ice bursts, and fire jumps on.
  function burstOpen(enemy, was) {
    const { abilities, passives: { icyDeath, chainReaction }, passives } = getKit();
    const blowUp = (slot, { damage, radius, burns = false }, touch = () => {}) => {
      bursting += 1;
      for (const other of enemiesNear(enemy, radius, enemy)) {
        damageEnemy(other, damage, { source: 'hero', slot, ability: abilities[slot], burns });
        if (!other.dead) touch(other);
      }
      bursting -= 1;
    };
    if (icyDeath && was.frozen) {
      emit('icy-death', { enemy, radius: icyDeath.radius });
      if (icyDeath.healPct) healHero(getState().playerMaxHp * icyDeath.healPct, 'Cold Harvest');
      if (icyDeath.soonerSeconds) for (const slot of Object.keys(getState().actionCooldowns)) if (slot !== 'attack') sooner(slot, icyDeath.soonerSeconds);
      blowUp('interrupt', icyDeath, (other) => { if (icyDeath.freeze) freeze(other, icyDeath.freeze); });
    }
    if (chainReaction && was.burning) {
      emit('chain-reaction', { enemy, radius: passives.chainReaction.radius });
      blowUp('signature', { ...chainReaction, burns: true }, (other) => wound(other, 'burn', abilities.signature.burn));
    }
  }

  // `last` is whoever fell last. What the room holds lies where they stood.
  function roomCleared(last) {
    const state = getState();
    const earned = !state.signatureUnlocked;
    state.signatureUnlocked = true;
    Object.assign(state.combat, { fury: 0, trophies: 0 });
    revive('summon');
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
    healHero(state.playerMaxHp * LEVEL_HEAL_PCT, 'New level');
    emit('level-up', { level, gained });
  }

  // --- the hero's kit changes ----------------------------------------------------

  // Whatever a skill left on the floor, in the air, or on the hero goes with it.
  function endWhatNobodyKnows({ abilities, passives }) {
    const { combat } = getState();
    lasting.forget();
    if (abilities.skill2?.kind !== 'wall') combat.wall = 0;
    if (!abilities.signature.shell) combat.shell = 0;
    if (!abilities.skill1?.empower && !abilities.attack.execute?.reward) combat.empowered = 0;
    if (!passives.lastStand?.furyPct) combat.fury = 0;
    if (!passives.killSurge?.shieldPct) combat.barrier = 0;
    if (!passives.killSurge?.trophyPct) combat.trophies = 0;
    if (!passives.rampage) combat.rampage = 0;
    if (!passives.flow) combat.flow = 0;
    if (!passives.wildGrowth) combat.growth = 0;
    if (!passives.doubleTroublePct) combat.primed = [];
    if (!passives.double) combat.doubleWait = 0;
    for (const slot of Object.keys(combat.recharge)) if (!(abilities[slot]?.charges > 1)) delete combat.recharge[slot];
  }

  // After learning or taking back a skill, or growing a level: vitality, beasts, and
  // anything still under way follow the new kit.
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
  function trickle(amount) {
    const { combat } = getState();
    combat.trickle += amount;
    const whole = Math.floor(combat.trickle);
    if (whole <= 0) return;
    combat.trickle -= whole;
    healHero(whole, 'Regeneration', { quiet: true });
  }

  // What makes every blow against the hero or a companion weaker.
  function incomingDamage(raw, victim) {
    const state = getState();
    const { companions, passives } = getKit();
    const { enemyDamageMult } = difficultyMultipliers(state.difficulty, difficulties);
    const shelter = state.combat.shelter > 0 ? passives.sharedHealing?.damageTakenMult ?? 1 : 1;
    // A spirit nearby keeps harm away.
    const calm = state.companions.reduce((most, companion) => {
      const { shelter: area } = companions[companion.kind];
      return area && isActive(companion) && distanceTo(victim, companion) <= area.radius ? Math.max(most, area.pct) : most;
    }, 0);
    return raw * enemyDamageMult * shelter * (1 - calm) * (1 - giftOf('shelterPct'));
  }

  // The same, for what only protects the hero.
  function heroDefence() {
    const { combat } = getState();
    const { abilities, passives: { edge, stoneStance } } = getKit();
    let mult = (1 - lasting.shelter()) * (1 - getGear().shelterPct);
    if (combat.frenzy > 0) mult *= abilities.signature.damageTakenMult ?? 1;
    if (edge && 1 - hurtShare() < edge.below) mult *= edge.damageTakenMult;
    if (stoneStance) mult *= 1 - stoneStance.pct * Math.min(1, combat.still / stoneStance.after);
    return mult;
  }

  // Everyone an enemy may attack. Behind a Shield Wall, only the hero; next to a
  // beast that calls for attention, only the beasts.
  function victimsFor(enemy) {
    const state = getState();
    const { abilities, companions, passives } = getKit();
    if (state.combat.wall > 0 && distanceTo(enemy) <= abilities.skill2.radius) return ['hero'];
    const others = state.companions.filter((companion) => isActive(companion) && !companions[companion.kind].untouchable);
    if (passives.beastTaunt && others.some((companion) => distanceTo(enemy, companion) <= passives.beastTaunt)) return others;
    return ['hero', ...others];
  }

  // `victim` is 'hero' or a companion. `info.attacker` is the enemy who struck.
  function hurt(victim, raw, info = {}) {
    return victim === 'hero' ? hurtHero(raw, info) : hurtCompanion(victim, incomingDamage(raw, victim), info);
  }

  function hurtHero(raw, info) {
    const state = getState();
    const { combat } = state;
    // Several blows can land in the same moment, and nobody falls twice.
    if (state.playerHp <= 0 || ultimate.isSafe()) return;
    const { abilities, passives } = getKit();
    const full = incomingDamage(raw, 'hero') * heroDefence();
    const wall = combat.wall > 0 ? abilities.skill2 : null;
    const warded = state.playerBuffTimer > 0;
    const absorbed = warded || isShut();
    let amount = Math.max(1, Math.round(full * (wall?.damageTakenMult ?? 1)));
    if (warded) combat.wardBlows += 1;
    if (wall) combat.heldBack += absorbed ? full : Math.max(0, full - amount);
    if (!absorbed) {
      amount = shareWithGuardian(amount, info);
      const held = Math.min(combat.barrier, amount);
      combat.barrier -= held;
      amount -= held;
      state.playerHp = Math.max(0, state.playerHp - amount);
      ultimate.fillFromHurt(amount / state.playerMaxHp);
    }
    const saved = state.playerHp <= 0 && survives();
    emit('hero-hit', { amount, absorbed, ...info });
    if (saved) emit('last-stand', {});
    if (state.playerHp <= 0) {
      emit('hero-down', info);
      return;
    }
    if (saved && passives.lastStand?.burst && !ultimate.form()) {
      emit('light-burst', { radius: passives.lastStand.burst.radius });
      blastAround(positionOf('hero'), passives.lastStand.burst);
    }
    strikeBack(info.attacker, absorbed || Boolean(wall));
  }

  // The wolf carries part of every blow meant for its rider. Returns the rest.
  function shareWithGuardian(amount, info) {
    const { guardian } = getKit().passives;
    const beast = guardian && getState().companions.find((companion) => companion.kind === guardian.kind && !isGuest(companion) && isActive(companion));
    if (!beast) return amount;
    hurtCompanion(beast, amount * guardian.share, info);
    return Math.max(1, Math.round(amount * (1 - guardian.share)));
  }

  function strikeBack(attacker, onGuard) {
    const { riposte } = getKit().passives;
    if (!riposte || !attacker || attacker.dead || distanceTo(attacker) > (riposte.reach ?? RIPOSTE_REACH)) return;
    const strength = onGuard ? 1 : riposte.alwaysPct ?? 0;
    if (strength === 0) return;
    emit('riposte', { enemy: attacker });
    if (riposte.stun && onGuard) stun(attacker, riposte.stun);
    damageEnemy(attacker, riposte.damage * strength, { source: 'hero', slot: 'interrupt', ability: abilityFor('interrupt') });
  }

  // Whether something keeps the hero alive through a blow that should kill.
  function survives() {
    const state = getState();
    const { undyingFrenzy, lastStand } = getKit().passives;
    if (ultimate.form() || (undyingFrenzy && state.combat.frenzy > 0)) {
      state.playerHp = 1;
      return true;
    }
    if (!lastStand || state.combat.lastStandRoom === state.currentRoomId) return false;
    state.playerHp = Math.max(1, Math.round(state.playerMaxHp * lastStand.hpPct));
    state.combat.lastStandRoom = state.currentRoomId;
    state.combat.fury = lastStand.furyPct ?? 0;
    state.playerBuffTimer = Math.max(state.playerBuffTimer, lastStand.seconds);
    emit('warded', { seconds: lastStand.seconds });
    return true;
  }

  function hurtCompanion(companion, raw, info) {
    if (companion.down || getKit().companions[companion.kind].untouchable) return;
    const amount = Math.max(1, Math.round(raw));
    companion.hp = Math.max(0, companion.hp - amount);
    emit('companion-hit', { companion, amount, ...info });
    if (companion.hp > 0) return;
    companion.down = true;
    companion.windup = 0;
    companion.downFor = 0;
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
    const { combat, companions } = getState();
    for (const companion of companions.splice(0)) {
      companion.down = true;
      emit('companion-left', { companion });
    }
    focus = null;
    addStartingCompanions(summoned);
    // One of a kind belongs to the hero, and the others were called to stay.
    const extra = [...summoned];
    for (const { kind } of companions) if (extra.includes(kind)) extra.splice(extra.indexOf(kind), 1);
    for (const kind of extra) {
      combat.summonCount += 1;
      if (getKit().companions[kind]) addCompanion(kind, { uid: `${kind}-visitor-${combat.summonCount}` });
    }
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

  function callPack({ seconds, extraBeasts }) {
    const { companions, combat } = getState();
    revive('summon');
    for (const [kind, definition] of Object.entries(getKit().companions)) {
      if (definition.from === 'signature' && !companions.some((companion) => companion.uid === kind)) addCompanion(kind);
    }
    if (extraBeasts) {
      const { kind, count, most = count, seconds: stay = null } = extraBeasts;
      const here = companions.filter((companion) => isGuest(companion) && companion.kind === kind && isActive(companion));
      // Those who are still here stay on for as long as the new ones.
      for (const companion of here) companion.remaining = stay;
      for (let index = 0; index < Math.min(count, most - here.length); index += 1) {
        combat.summonCount += 1;
        addCompanion(kind, { uid: `${kind}-visitor-${combat.summonCount}`, seconds: stay });
      }
    }
    combat.packFrenzy = seconds;
  }

  // How much harder beasts hit right now, against this enemy.
  function beastBonus(target) {
    const { combat, companions } = getState();
    const { abilities, passives } = getKit();
    const { howlPct } = abilities.signature.extraBeasts ?? {};
    let bonus = markOn(target) + (passives.beastDamagePct ?? 0);
    if (howlPct && companions.some((companion) => isGuest(companion) && companion.remaining > 0)) bonus += howlPct;
    if (combat.growth > 0) bonus += passives.wildGrowth?.pct ?? 0;
    if (target.bleedTimer > 0) bonus += passives.bites?.vsBleedingPct ?? 0;
    return bonus;
  }

  function companionStrike(companion, target, label = 'companion', scale = 1) {
    const { companions, passives: { bites, lifeBondPct } } = getKit();
    const definition = companions[companion.kind];
    const before = target.hp;
    const damage = (target.boss ? definition.wardenDamage : definition.damage) * scale * (1 + beastBonus(target));
    damageEnemy(target, damage, {
      source: 'companion', companion, definition, label,
    });
    if (lifeBondPct) trickle((before - target.hp) * lifeBondPct);
    if (label === 'second-bite' && bites?.beastHealPct) {
      companion.hp = Math.min(companion.maxHp, companion.hp + Math.round(companion.maxHp * bites.beastHealPct));
      trickle(getState().playerMaxHp * bites.heroHealPct);
    }
    if (target.dead) return;
    if (label === 'second-bite' && bites?.bleed) wound(target, 'bleed', bites.bleed);
    if (definition.push && !target.boss) pushAway(target, companion, definition.push);
  }

  function pushAway(enemy, from, distance) {
    const start = positionOf(from);
    const { x, z } = positionOf(enemy);
    const length = Math.hypot(x - start.x, z - start.z) || 1;
    field.pushEnemy(enemy, ((x - start.x) / length) * distance, ((z - start.z) / length) * distance);
  }

  // Drags enemies toward the hero. Bosses are too heavy.
  function drawIn(distance, radius = Infinity) {
    const hero = positionOf('hero');
    for (const enemy of enemiesNear('hero', radius)) {
      if (enemy.boss) continue;
      const { x, z } = positionOf(enemy);
      const away = Math.hypot(hero.x - x, hero.z - z);
      if (away <= DRAW_STOPS) continue;
      const step = Math.min(away - DRAW_STOPS, distance) / away;
      field.pushEnemy(enemy, (hero.x - x) * step, (hero.z - z) * step);
    }
  }

  // A healer looks after the hero and every companion that is more than a picture.
  const isNursed = (companion) => isActive(companion) && !['decoy', 'double'].includes(getKit().companions[companion.kind].role);
  function someoneHurt() {
    const { companions, playerHp, playerMaxHp } = getState();
    return playerHp < playerMaxHp || companions.some((companion) => isNursed(companion) && companion.hp < companion.maxHp);
  }

  // Everyone who is hurt, the worst off first.
  function patients() {
    const { companions, playerHp, playerMaxHp } = getState();
    return [
      { who: 'hero', hp: playerHp, maxHp: playerMaxHp },
      ...companions.filter(isNursed).map((companion) => ({ who: companion, hp: companion.hp, maxHp: companion.maxHp })),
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

  // A mirror image may go off with a bang.
  function sendAway(companion) {
    const { image } = abilityFor('skill3') ?? {};
    if (image?.burst && image.kind === companion.kind) {
      const { x, z } = positionOf(companion);
      emit('image-burst', { x, z, radius: image.burst.radius });
      blastAround({ x, z }, image.burst, { slot: 'skill3' });
    }
    // An enemy may still be swinging at it.
    companion.down = true;
    emit('companion-left', { companion });
  }

  let host = null;
  function updateCompanions(delta, foes) {
    const { companions, combat } = getState();
    if (companions.length === 0) return;
    const { beastsReturn } = getKit().passives;
    for (const companion of [...companions]) {
      if (isGuest(companion)) {
        if (companion.remaining !== null) companion.remaining -= delta;
        if (!companion.down && !(companion.remaining !== null && companion.remaining <= 0)) continue;
        companions.splice(companions.indexOf(companion), 1);
        sendAway(companion);
      } else if (companion.down && beastsReturn) {
        companion.downFor += delta;
        if (companion.downFor < beastsReturn.seconds) continue;
        getUp(companion, beastsReturn.hpPct);
        placeCompanion(companion);
        emit('companion-up', { companion });
      }
    }
    host ??= {
      ...companionHost, positionOf, strike: companionStrike, mend, someoneHurt,
    };
    stepCompanions({
      companions,
      definitions: getKit().companions,
      delta,
      heroPosition: positionOf('hero'),
      focus,
      foes,
      frenzied: combat.packFrenzy > 0,
      host,
    });
  }

  // --- time ----------------------------------------------------------------

  const countDown = (value, delta) => (value - delta > 1e-9 ? value - delta : 0);

  function tick(delta) {
    const state = getState();
    const { actionCooldowns, combat } = state;
    const { wall, frenzy } = combat;
    const pace = delta * haste();
    // for...in, because this runs every frame and Object.keys() makes an array.
    for (const slot in actionCooldowns) actionCooldowns[slot] = countDown(actionCooldowns[slot], pace);
    for (const slot in combat.recharge) combat.recharge[slot] = countDown(combat.recharge[slot], pace);
    const warded = state.playerBuffTimer > 0;
    state.playerBuffTimer = countDown(state.playerBuffTimer, delta);
    for (const timer of TIMERS) combat[timer] = countDown(combat[timer], delta);
    if (combat.flowTimer === 0) combat.flow = 0;
    if (combat.rampageTimer === 0) combat.rampage = 0;
    standStill(delta);
    regenerate(delta);
    if (combat.wall > 0 && abilityFor('skill2').pull) drawIn(abilityFor('skill2').pull * delta, abilityFor('skill2').radius);
    if (warded && state.playerBuffTimer === 0) burstWard();
    if (wall > 0 && combat.wall === 0) payBack();
    if (frenzy > 0 && combat.frenzy === 0) calmDown();
    lasting.tickPending(delta);
    lasting.tickZones(delta);
    ultimate.tick(delta);
  }

  function standStill(delta) {
    const { combat } = getState();
    const here = positionOf('hero');
    const moved = !stoodAt || distanceBetween(here, stoodAt) > delta * 0.5;
    combat.still = moved ? 0 : combat.still + delta;
    // A copy, because the rendered game hands out the hero's own position.
    stoodAt ??= {};
    stoodAt.x = here.x;
    stoodAt.z = here.z;
  }

  function regenerate(delta) {
    const { regenPct } = getKit().passives;
    const { playerHp, playerMaxHp } = getState();
    if (regenPct && playerHp > 0 && playerHp < playerMaxHp) trickle(playerMaxHp * regenPct * (1 + REGEN_WHEN_HURT * hurtShare()) * delta);
  }

  // The frenzy is over.
  function calmDown() {
    const state = getState();
    const { secondHeartPct } = getKit().passives;
    state.combat.frenzyKills = 0;
    if (secondHeartPct) healHero(state.playerMaxHp * secondHeartPct - state.playerHp, 'Second Heart');
  }

  // Everything the wall held back goes out again at once.
  function payBack() {
    const { combat } = getState();
    const ability = abilityFor('skill2');
    const held = combat.heldBack;
    combat.heldBack = 0;
    if (!ability?.payback) return;
    const { damage, pct, radius } = ability.payback;
    emit('payback', { radius });
    blastAround(positionOf('hero'), { damage: damage + held * pct, radius }, { slot: 'skill2' });
  }

  function burstWard() {
    const { wardBurst } = getKit().passives;
    const { combat } = getState();
    const blows = combat.wardBlows;
    combat.wardBlows = 0;
    if (!wardBurst) return;
    const { damage, radius, push, perBlowPct = 0, mostBlows = 0 } = wardBurst;
    emit('ward-burst', { radius });
    for (const enemy of enemiesNear('hero', radius)) {
      damageEnemy(enemy, damage * (1 + perBlowPct * Math.min(mostBlows, blows)), { source: 'hero', slot: 'guard', ability: abilityFor('guard') });
      if (!enemy.dead && !enemy.boss) pushAway(enemy, 'hero', push);
    }
  }

  function tickWounds(delta) {
    // Nobody bleeds while time stands still.
    if (ultimate.isStopped()) return;
    for (const enemy of listEnemies()) {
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
    ultimate.end();
    focus = null;
  }

  function clearEffects() {
    const state = getState();
    // What the hero has gathered for an ultimate stays with them.
    state.combat = { ...createCombatState(), charge: state.combat.charge };
    state.playerBuffTimer = 0;
    for (const slot of Object.keys(state.actionCooldowns)) state.actionCooldowns[slot] = 0;
    focus = null;
  }

  // What a hero has just unlocked is ready at once.
  function fillCharge() {
    getState().combat.charge = 1;
  }

  return {
    abilityFor,
    begin,
    blockReason,
    chargesLeft,
    clearEffects,
    cooldownFor,
    drinkDraft,
    fillCharge,
    foePace: ultimate.foePace,
    form: ultimate.form,
    leaveBehind,
    hurt,
    hurtFoe,
    healHero,
    kitChanged,
    moveSpeedMult,
    pickTarget,
    reachFor,
    recoveryFor,
    // Lets the ultimate go off in an empty room, for show.
    rehearse: (turn) => ultimate.start(turn, { isRehearsal: true }),
    release,
    resetCompanions,
    revive,
    roomCleared,
    snare,
    tick,
    tickWounds,
    updateCompanions,
    victimsFor,
    windupFor,
  };
}
