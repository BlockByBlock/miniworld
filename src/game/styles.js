// How a hero fights with key 1 once a branch has given them a style: a chain of
// different moves, and what those leave behind. Axes that lie where they fell until
// they are called home, stones that pile up until a jump spends them, health that is
// owed until it is won back, and the madness that cuts by itself. combat.js owns the
// rules of a single blow. No THREE, no DOM.
//
// All of it lives in state.combat as plain data, so a run can be saved in the middle.

import { distanceBetween, lineToward, pointAlong, turnToward } from './lines.js';

const EPSILON = 1e-9;
// The chain starts over when the hero does nothing for this long.
export const CHAIN_SECONDS = 5;
export const MOST_STONES = 5;
export const MOST_AXES = 30;
const AXE_SPEED = 30;
const FIRST_AXE_SECONDS = 0.06;
// Two hands do not let go at quite the same time.
const NEXT_AXE_SECONDS = 0.07;
export const AXE_HOME_SECONDS = 0.26;
// The last axes of a storm are still in the air when it is over.
const STORM_ENDS_SECONDS = 0.45;
// Whoever is mad goes for the next enemy, and calms down when there is none.
const LUNGE_SECONDS = 0.2;
const LUNGE_STOPS = 1.3;
const CALM_SECONDS = 1.2;
const NEXT_BOULDER_SECONDS = 0.32;
// Nobody is left, so the axes come home by themselves.
const QUIET_SECONDS = 1.2;
const GOLDEN_ANGLE = 2.39996;
// "A share of the time" without rolling dice: an even spread that never repeats.
export const comesUp = (count, chance) => (count * 0.6180339887) % 1 < chance;

export function createStyleState() {
  return {
    // Which move of the chain comes next, and how long it waits for it.
    step: 0,
    chainTimer: 0,
    // Every hit in a row makes the next one quicker.
    tempo: 0,
    tempoTimer: 0,
    // Health that was spent and not won back yet.
    owed: 0,
    // Free cuts that follow by themselves: { left, done, next, waited, slot, move, power }.
    mad: null,
    // Axes on the floor, those that came home last, and all that were ever thrown.
    axes: [],
    flown: [],
    axeCount: 0,
    quiet: 0,
    // Axes thrown by themselves for a while: { left, next, slot, power }.
    storm: null,
    // Stones on the hero now, how many the last jump had, and bashes so far.
    stones: 0,
    landedWith: 0,
    bashCount: 0,
    // No jump yet since the last fight.
    isFresh: true,
  };
}

// fight  what combat.js offers: { living, enemiesNear, enemiesAlong, abilityFor, hit,
//        root, healHero, pushAway, later, placeZone, killCount }
export function createStyles({ getState, getKit, positionOf, field, emit, fight }) {
  const now = () => getState().combat;
  const heroSpot = () => {
    const { x, z } = positionOf('hero');
    return { x, z };
  };
  const byId = (id) => fight.living().find((enemy) => enemy.id === id) ?? null;
  const castOf = ({ slot, move, power }) => ({
    slot, move, power, from: 'hero', echo: false, ability: fight.abilityFor(slot, move),
  });

  // --- the chain -------------------------------------------------------------------

  // The hero sets out on a move, and may take their time for it.
  function holdChain() {
    now().chainTimer = CHAIN_SECONDS;
  }

  function nextMove() {
    const { chain } = getKit();
    if (!chain) return;
    const combat = now();
    combat.step = (combat.step + 1) % chain.length;
    combat.chainTimer = CHAIN_SECONDS;
  }

  function openingStep() {
    const { chain, style } = getKit();
    return style?.start && now().isFresh ? chain.findIndex(({ kind }) => kind === 'jump') : 0;
  }

  // Each swing in a row is quicker than the last.
  function quicken() {
    const { faster } = getKit().passives;
    if (!faster) return;
    const combat = now();
    combat.tempo = Math.min(faster.max, combat.tempo + 1);
    combat.tempoTimer = faster.seconds;
  }
  const hastePct = () => now().tempo * (getKit().passives.faster?.pct ?? 0) + (getKit().style?.hastePct ?? 0);

  // While the hero is out of their mind, or throws without a break, key 1 has to wait.
  const isBusy = () => Boolean(now().mad || now().storm);
  // Some kinds of madness feel no pain.
  const isSafe = () => Boolean(now().mad) && fight.abilityFor(now().mad.slot, now().mad.move)?.untouchable === true;

  // What makes this kind of blow harder, whoever it hits.
  function bonusFor({ family, kind }) {
    const { axes, cuts } = getKit().passives;
    if (family === 'cut') return cuts?.damagePct ?? 0;
    if (family !== 'axe') return 0;
    const caught = axes?.grip && kind !== 'recall' ? axes.grip.pct * Math.min(axes.grip.max, now().flown.length) : 0;
    return (axes?.damagePct ?? 0) + caught;
  }

  const reachOf = ({ family }) => (family === 'axe' ? getKit().passives.axes?.reach ?? 0 : 0);

  // One that eats grows for the rest of the run.
  function fedTimes() {
    const { fed } = getKit().passives;
    return fed ? Math.min(fed.most ?? Infinity, Math.floor(fight.killCount() / fed.every)) : 0;
  }
  const size = () => 1 + Math.min(getKit().passives.fed?.biggest ?? 0, fedTimes() * (getKit().passives.fed?.size ?? 0));
  const power = () => fedTimes() * (getKit().passives.fed?.pct ?? 0);

  // --- Blood -----------------------------------------------------------------------

  // Cuts cost health, but never the last of it.
  function pay({ costPct }) {
    const state = getState();
    const price = Math.min(state.playerHp - 1, Math.round(state.playerMaxHp * costPct));
    if (price <= 0) return;
    state.playerHp -= price;
    now().owed += price;
    emit('blood-paid', { amount: price });
  }

  function winBack(pct, source) {
    const combat = now();
    if (combat.owed <= 0) return;
    const { owed } = combat;
    combat.owed = 0;
    fight.healHero(owed * pct, source);
  }

  // Two kinds of madness at once only last longer.
  function goMad(cast) {
    const combat = now();
    const { left = 0, done = 0 } = combat.mad ?? {};
    combat.mad = {
      left: left + cast.ability.count, done, next: 0, waited: 0, slot: cast.slot, move: cast.move, power: cast.power,
    };
    emit('madness', { ability: cast.ability });
  }

  function calmDown() {
    now().mad = null;
    emit('madness-over', {});
  }

  function lunge(ability) {
    const { mad } = now();
    mad.waited += LUNGE_SECONDS;
    mad.next += LUNGE_SECONDS;
    const [closest] = fight.enemiesNear('hero', ability.lunge);
    if (mad.waited > CALM_SECONDS) calmDown();
    if (!closest || !now().mad) return;
    const from = heroSpot();
    const { x1, z1 } = lineToward(from, turnToward(from, positionOf(closest)), distanceBetween(from, positionOf(closest)) - LUNGE_STOPS);
    emit('lunge', { target: closest });
    field.moveHero(x1, z1, { how: 'dash' });
  }

  function cutAround(cast) {
    const { mad } = now();
    const { ability } = cast;
    const near = fight.enemiesNear('hero', ability.radius);
    if (near.length === 0) {
      lunge(ability);
      return;
    }
    mad.next += ability.every;
    mad.waited = 0;
    mad.left -= 1;
    mad.done += 1;
    const bonus = (getKit().passives.bloodlust?.hotterPct ?? 0) * (mad.done - 1);
    emit('mad-cut', { ability, target: near[0], index: mad.done });
    for (const enemy of near) fight.hit(cast, enemy, { tick: true, bonus });
    if (ability.healPct) fight.healHero(getState().playerMaxHp * ability.healPct, ability.name, { quiet: true });
    if (now().mad?.left <= 0) calmDown();
  }

  function tickMadness(delta) {
    const { mad } = now();
    if (!mad) return;
    mad.next -= delta;
    while (now().mad?.next <= EPSILON) cutAround(castOf(mad));
  }

  // A kill, by whatever the hero does.
  function killed() {
    const { mad } = now();
    const { bloodlust, fed } = getKit().passives;
    if (mad && bloodlust) {
      mad.left += bloodlust.cuts;
      emit('bloodlust', { cuts: bloodlust.cuts });
    }
    if (fed && fight.killCount() % fed.every === 0 && fight.killCount() / fed.every <= (fed.most ?? Infinity)) emit('fed', { times: fedTimes() });
  }

  // --- Thrower ---------------------------------------------------------------------

  function throwAxe(cast, target, { scale = 1, delay = 0 } = {}) {
    const combat = now();
    const { splitter } = getKit().passives.axes ?? {};
    combat.axeCount += 1;
    const id = combat.axeCount;
    const { x, z } = positionOf(target);
    const isLucky = Boolean(splitter) && comesUp(id, splitter.chance);
    const seconds = FIRST_AXE_SECONDS + delay + distanceBetween(heroSpot(), { x, z }) / AXE_SPEED;
    emit('axe-thrown', { id, ability: cast.ability, target, delay, seconds, isLucky });
    fight.later('axe', cast, seconds, { id, targetId: target.id, x, z, scale, isLucky });
  }

  // One hand or two, at one enemy or at several.
  function throwAxes(cast, target) {
    const { splits = 1 } = cast.ability;
    const { hands } = getKit().passives.axes ?? {};
    const near = splits > 1 ? fight.enemiesNear(target, cast.ability.splitRadius) : [target];
    for (let index = 0; index < splits; index += 1) {
      const aim = near[index % near.length];
      throwAxe(cast, aim);
      for (let hand = 1; hand <= (hands?.more ?? 0); hand += 1) throwAxe(cast, aim, { scale: hands.pct, delay: hand * NEXT_AXE_SECONDS });
    }
  }

  function axeArrives(cast, event) {
    const { ability } = cast;
    const { splitter } = getKit().passives.axes ?? {};
    const target = byId(event.targetId);
    const { x, z } = target ? positionOf(target) : event;
    const hero = heroSpot();
    const isLucky = event.isLucky && Boolean(splitter);
    const scale = event.scale * (isLucky ? splitter.times : 1);
    // Work out who else is hit before anyone moves.
    const turn = turnToward(hero, { x, z });
    const behind = ability.through ? fight.enemiesAlong(lineToward(hero, turn, ability.through.length), ability.through.width) : [];
    const [next] = ability.jumpsPct && target ? fight.enemiesNear(target, ability.jumpRadius, target) : [];
    if (target) {
      emit('axe-hit', { ability, target, isLucky });
      fight.hit(cast, target, { scale });
      if (isLucky && !target.dead && !target.boss) fight.pushAway(target, 'hero', splitter.push);
    }
    for (const enemy of behind) if (enemy !== target) fight.hit(cast, enemy, { scale });
    if (next) {
      emit('bounced', { slot: cast.slot, ability, path: [target, next] });
      fight.hit(cast, next, { scale: scale * ability.jumpsPct });
    }
    lieDown(event.id, x, z);
  }

  // Around the feet of whoever it hit, never two on the same spot.
  function lieDown(id, x, z) {
    const { axes } = now();
    const spot = pointAlong({ x, z }, id * GOLDEN_ANGLE, 0.45 + (id % 4) * 0.22);
    axes.push({ id, ...spot });
    emit('axe-landed', { id, ...spot });
    if (axes.length > MOST_AXES) emit('axe-gone', { id: axes.shift().id });
  }

  // How many of these axes pass each enemy between their spot and the hero.
  function strikeAlong(cast, spots, blow) {
    const hero = heroSpot();
    const passes = new Map();
    for (const { x, z } of spots) {
      const line = { x0: x, z0: z, x1: hero.x, z1: hero.z };
      for (const enemy of fight.enemiesAlong(line, blow.width)) passes.set(enemy, (passes.get(enemy) ?? 0) + 1);
    }
    for (const [enemy, count] of passes) fight.hit(cast, enemy, { blow, scale: count });
  }

  // Everything on the floor comes home, through whoever is in its way.
  function recall(cast) {
    const combat = now();
    const spots = combat.axes;
    combat.axes = [];
    if (spots.length === 0) return;
    emit('axes-home', { ability: cast.ability, axes: spots, seconds: AXE_HOME_SECONDS });
    fight.later('axes-home', cast, AXE_HOME_SECONDS * 0.7, { spots });
  }

  function axesAreHome(cast, { spots }) {
    const { ability } = cast;
    strikeAlong(cast, spots, ability.home ?? ability);
    now().flown = spots;
    const { grip } = getKit().passives.axes ?? {};
    if (grip?.healPct) fight.healHero(getState().playerMaxHp * grip.healPct * spots.length, 'Strong Catch');
    emit('axes-caught', { count: spots.length });
  }

  // Out to where they lay, and home once more.
  function rethrow(cast, left = cast.ability.times) {
    const spots = now().flown;
    if (spots.length === 0) return;
    emit('axes-out', { ability: cast.ability, axes: spots, seconds: AXE_HOME_SECONDS });
    fight.later('axes-out', cast, AXE_HOME_SECONDS * 0.7, { spots, left });
  }

  function axesAreOut(cast, { spots, left }) {
    strikeAlong(cast, spots, cast.ability);
    emit('axes-home', { ability: cast.ability, axes: spots, seconds: AXE_HOME_SECONDS });
    fight.later('axes-back', cast, AXE_HOME_SECONDS, { spots, left });
  }

  function axesAreBack(cast, { spots, left }) {
    strikeAlong(cast, spots, cast.ability);
    emit('axes-caught', { count: spots.length });
    if (left > 1) rethrow(cast, left - 1);
  }

  function startStorm(cast) {
    now().storm = { left: cast.ability.seconds, next: 0, slot: cast.slot, power: cast.power };
    emit('axe-storm', { ability: cast.ability });
  }

  function tickStorm(delta) {
    const { storm } = now();
    if (!storm) return;
    const cast = castOf(storm);
    storm.left -= delta;
    storm.next -= delta;
    while (storm.next <= EPSILON && storm.left > EPSILON) {
      storm.next += cast.ability.every;
      const near = fight.enemiesNear('hero', cast.ability.range);
      if (near.length > 0) throwAxes(cast, near[now().axeCount % Math.min(near.length, 6)]);
    }
    if (storm.left > EPSILON) return;
    now().storm = null;
    fight.later('storm-over', cast, STORM_ENDS_SECONDS);
    emit('axe-storm-over', {});
  }

  // The fight is over, and the hero wants them back.
  function tidyUp(delta) {
    const combat = now();
    if (combat.axes.length === 0 || combat.storm || fight.living().length > 0) {
      combat.quiet = 0;
      return;
    }
    combat.quiet += delta;
    if (combat.quiet >= QUIET_SECONDS) dropAxes();
  }

  function dropAxes() {
    const combat = now();
    if (combat.axes.length > 0) emit('axes-home', { ability: null, axes: combat.axes, seconds: AXE_HOME_SECONDS });
    Object.assign(combat, { axes: [], flown: [], quiet: 0 });
  }

  // --- Earthshaker -------------------------------------------------------------------

  // One bash in a few is something special. Returns what, or null.
  function luckyBash({ family }) {
    const { skull } = getKit().style ?? {};
    if (family !== 'bash') return null;
    const combat = now();
    combat.bashCount += 1;
    return skull && comesUp(combat.bashCount, skull.chance) ? skull : null;
  }

  function gatherStones(count) {
    const combat = now();
    const before = combat.stones;
    combat.stones = Math.min(MOST_STONES, before + count);
    if (combat.stones > before) emit('stones', { count: combat.stones, isFull: combat.stones === MOST_STONES });
  }

  const armorPct = () => (getKit().style?.rock?.pct ?? 0) * now().stones;

  // Whoever hits a hero covered in stones hurts themselves.
  const thorns = () => (getKit().style?.rock?.thorns?.damage ?? 0) * now().stones;

  function land(cast) {
    const { ability } = cast;
    const { style } = getKit();
    const combat = now();
    // A jump after a jump takes along what the first one had.
    const stones = ability.follows ? combat.landedWith : combat.stones;
    if (!ability.follows) combat.stones = Math.min(stones, style.keepsStones ?? 0);
    combat.landedWith = stones;
    const full = stones >= MOST_STONES ? style.full : null;
    const first = combat.isFresh ? style.start?.firstTimes ?? 1 : 1;
    combat.isFresh = false;
    const radius = (ability.radius + stones * ability.perStone.radius) * (1 + (style.wider ?? 0));
    const scale = (1 + stones * ability.perStone.pct) * (full?.times ?? 1) * first;
    const spot = heroSpot();
    emit('jump-landed', { ...spot, ability, radius, stones, isFull: Boolean(full), isHigh: Boolean(ability.follows) });
    for (const enemy of fight.enemiesNear('hero', radius)) {
      fight.hit(cast, enemy, { scale });
      if (full?.holds && !enemy.dead) fight.root(enemy, full.holds);
    }
    if (ability.quake) fight.placeZone(cast, spot, { part: 'quake' });
  }

  // Before a fight begins. Whoever has a head start opens it with the jump.
  function getReady() {
    const { start } = getKit().style ?? {};
    const combat = now();
    combat.isFresh = true;
    if (!start) return;
    combat.step = openingStep();
    if (combat.stones < start.stones) gatherStones(start.stones - combat.stones);
  }

  // A rock as big as the hero. It takes a moment to reach the last one.
  function hurl(cast, target, index = 0) {
    const { ability } = cast;
    const hero = heroSpot();
    const line = lineToward(hero, turnToward(hero, positionOf(target)), ability.length);
    emit('boulder', { ability, line, seconds: ability.length / ability.speed, index });
    for (const enemy of fight.enemiesAlong(line, ability.width)) {
      fight.later('rolled-over', cast, distanceBetween(hero, positionOf(enemy)) / ability.speed, { targetId: enemy.id });
    }
    if (index + 1 < ability.count) fight.later('next-boulder', cast, NEXT_BOULDER_SECONDS, { index: index + 1 });
  }

  // --- together ----------------------------------------------------------------------

  const MOVES = {
    throw: throwAxes, recall, rethrow: (cast) => rethrow(cast), jump: land, madness: goMad, axeStorm: startStorm, boulder: (cast, target) => hurl(cast, target),
  };
  const isMove = ({ kind }) => Object.hasOwn(MOVES, kind);
  const use = (cast, target) => MOVES[cast.ability.kind](cast, target);

  // What was still on its way.
  const EVENTS = {
    axe: axeArrives,
    'axes-home': axesAreHome,
    'axes-out': axesAreOut,
    'axes-back': axesAreBack,
    'storm-over': (cast) => recall(cast),
    'rolled-over'(cast, { targetId }) {
      const target = byId(targetId);
      if (!target) return;
      emit('rolled-over', { target });
      fight.hit(cast, target);
    },
    // The next one goes for somebody else, if there is anybody.
    'next-boulder'(cast, { index }) {
      const near = fight.enemiesNear('hero', cast.ability.length);
      if (near.length > 0) hurl(cast, near[index % near.length], index);
    },
  };
  const handles = (type) => Object.hasOwn(EVENTS, type);
  const happen = (cast, event) => EVENTS[event.type](cast, event);

  function tick(delta) {
    const combat = now();
    if (combat.chainTimer === 0) combat.step = openingStep();
    if (combat.tempoTimer === 0 && !(getKit().passives.faster?.holds && fight.living().some(({ awake }) => awake))) combat.tempo = 0;
    tickMadness(delta);
    tickStorm(delta);
    tidyUp(delta);
  }

  // The room is clear: all debts are paid, and the next fight may come.
  function rest() {
    winBack(1, 'Devour');
    getReady();
  }

  // Whatever the hero no longer knows goes, and another way to fight starts afresh.
  function forget() {
    const combat = now();
    const { abilities, chain, style } = getKit();
    if (combat.step >= (chain?.length ?? 1)) combat.step = 0;
    if (combat.mad && !fight.abilityFor(combat.mad.slot, combat.mad.move)?.count) combat.mad = null;
    if (combat.storm && abilities.skill2?.kind !== 'axeStorm') combat.storm = null;
    if (abilities.skill2?.kind !== 'axeStorm' && !chain?.some(({ kind }) => kind === 'throw')) dropAxes();
    if (!chain?.some(({ kind }) => kind === 'jump')) combat.stones = 0;
    if (!chain?.some(({ costPct }) => costPct)) winBack(1, 'Devour');
    if (!getKit().passives.faster) combat.tempo = 0;
    if (style?.start) getReady();
  }

  return {
    armorPct,
    bonusFor,
    forget,
    gatherStones,
    getReady,
    handles,
    happen,
    hastePct,
    holdChain,
    isBusy,
    isMove,
    isSafe,
    killed,
    luckyBash,
    nextMove,
    pay,
    power,
    quicken,
    reachOf,
    rest,
    size,
    thorns,
    tick,
    use,
    winBack,
  };
}
