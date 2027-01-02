// The Berserker's three ways to fight. Blood owes health until most of it is won back, and
// goes mad now and then. Thrower leaves axes where they fell until they are called home. Earthshaker
// shakes the ground harder and harder until a jump spends it. styles.js says which move comes next, and
// combat.js owns the rules of a single blow. No THREE, no DOM.

import { distanceBetween, lineToward, lineWithin, pointAlong, turnToward } from './lines.js';
import { zoneContains } from './world-rules.js';

const EPSILON = 1e-9;
export const MOST_TREMOR = 5;
export const MOST_AXES = 30;
export const MOST_STONES = 12;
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
// So soon after the second blow comes one that nobody has to press a key for.
const THIRD_BLOW_SECONDS = 0.16;
// How far from a landing its stones stand.
const STONES_FROM = 1.9;
// Nobody is left, so the axes come home by themselves.
const QUIET_SECONDS = 1.2;
const GOLDEN_ANGLE = 2.39996;

export const createBerserkerState = () => ({
  // Health that was spent and not won back yet.
  owed: 0,
  // Free cuts that follow by themselves: { left, safeLeft, done, next, waited, seen, hopped,
  // slot, move, power }. Nothing hurts the hero during those in `safeLeft`, and `seen` are
  // the enemies they have jumped at.
  mad: null,
  // Bloodfeasts since the last one that ended in madness.
  feasts: 0,
  // Axes on the floor, those that came home last, and all that were ever thrown.
  axes: [],
  flown: [],
  axeCount: 0,
  quiet: 0,
  // Axes thrown by themselves for a while: { left, next, slot, power }.
  storm: null,
  // How strong the Tremor is now, seconds until it fades, how strong it was at the last
  // jump, and bashes so far.
  tremor: 0,
  tremorFor: 0,
  landedWith: 0,
  // Seconds left in which a landing keeps some of every blow away.
  landedTimer: 0,
  bashCount: 0,
  // Stones that a jump left standing, { id, x, z, age, left }, and all there ever were.
  stones: [],
  stoneCount: 0,
  // No jump yet since the last fight.
  isFresh: true,
  // What some skills do while another way to fight leads: Bloodfeasts and Recalls so far,
  // seconds left as stone, until the next blow can be caught, and until the leap is back.
  thirds: 0,
  skinTimer: 0,
  catchWait: 0,
  leapWait: 0,
});

// The move that ends the chain. It and all that follow it count as the third press.
const isFinisher = ({ feastPct, kind }) => Boolean(feastPct) || kind === 'recall' || kind === 'jump';

// `core` is what styles.js shares with every hero's styles.
export function createBerserkerStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId, castOf, comesUp, prime,
}) {
  // While the hero is out of their mind, or throws without a break, key 1 has to wait.
  const isBusy = () => Boolean(now().mad || now().storm);
  // Some kinds of madness feel no pain.
  const isSafe = () => (now().mad?.safeLeft ?? 0) > 0;

  // Whether a move of key 1 comes before the third press or belongs to it. Null when it is none.
  function pressOf({ id }) {
    const { chain } = getKit();
    const at = chain.findIndex((move) => move.id === id);
    if (at < 0) return null;
    return at < chain.findIndex(isFinisher) ? 'opening' : 'finish';
  }

  // What makes this kind of blow harder, whoever it hits.
  function bonusFor(ability) {
    const { axes, opening, finish } = getKit().passives;
    const { family, kind } = ability;
    const press = pressOf(ability);
    let bonus = 0;
    if (opening && (press === 'opening' || kind === 'axeStorm')) bonus += opening.damagePct;
    // The free cuts of madness go with it.
    if (finish && (press === 'finish' || kind === 'madness')) bonus += finish.damagePct;
    if (family === 'axe' && axes?.grip && kind !== 'recall') bonus += axes.grip.pct * Math.min(axes.grip.max, now().flown.length);
    return bonus;
  }

  function finishingBleed(ability) {
    const bleed = getKit().passives.finish?.bleed;
    return bleed && (pressOf(ability) === 'finish' || ability.kind === 'madness') ? bleed : null;
  }

  // Axes fly farther, and the blows of the other ways reach a little farther before the third press.
  function reachOf(ability) {
    const { opening } = getKit().passives;
    if (!opening?.reach) return 0;
    if (ability.family === 'axe') return opening.reach;
    return pressOf(ability) === 'opening' ? opening.meleeReach ?? 0 : 0;
  }

  // One that eats grows for the rest of the run.
  function fedTimes() {
    const { fed } = getKit().passives;
    return fed ? Math.min(fed.most ?? Infinity, Math.floor(fight.killCount() / fed.every)) : 0;
  }
  const size = () => 1 + Math.min(getKit().passives.fed?.biggest ?? 0, fedTimes() * (getKit().passives.fed?.size ?? 0));
  // Whoever fights with their own blood hits harder the less of it is left.
  function rage() {
    const { rage: anger } = getKit().style;
    const { playerHp, playerMaxHp } = getState();
    return anger ? anger.pct * Math.min(1, (1 - playerHp / playerMaxHp) / anger.fullAt) : 0;
  }
  const power = () => fedTimes() * (getKit().passives.fed?.pct ?? 0) + rage();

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

  // Wins back some of what the cuts have cost. Once in a few times it goes to the head,
  // and if nobody is there to see it, the next time.
  function feast({ ability, echo }) {
    winBack(ability.feastPct, ability.name);
    const { madness } = getKit().loaned;
    const combat = now();
    if (!madness || echo) return;
    combat.feasts = Math.min(madness.feasts, combat.feasts + 1);
    if (combat.feasts < madness.feasts || fight.enemiesNear('hero', madness.lunge).length === 0) return;
    combat.feasts = 0;
    goMad({ slot: 'attack', move: madness.id, ability: madness, power: 1 });
  }

  // Two kinds of madness at once only last longer.
  function goMad(cast) {
    const combat = now();
    const { left = 0, safeLeft = 0, armorPct = 0, done = 0, seen = [], hopped = 0 } = combat.mad ?? {};
    const { count, untouchable } = cast.ability;
    combat.mad = {
      left: left + count, safeLeft: safeLeft + (untouchable ? count : 0), armorPct: Math.max(armorPct, cast.ability.armorPct ?? 0), done, next: 0, waited: 0, seen, hopped, slot: cast.slot, move: cast.move, power: cast.power,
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
    if (closest && now().mad) jumpAt(closest);
  }

  function jumpAt(target) {
    const from = heroSpot();
    const { x1, z1 } = lineToward(from, turnToward(from, positionOf(target)), Math.max(0, distanceBetween(from, positionOf(target)) - LUNGE_STOPS));
    emit('lunge', { target });
    field.moveHero(x1, z1);
  }

  // After every few cuts the hero is somewhere else, with whoever they have not been to yet.
  // Returns whether they have jumped.
  function hop({ hops, lunge: reach }) {
    const { mad } = now();
    if (!hops || mad.done === mad.hopped || mad.done % hops !== 0) return false;
    mad.hopped = mad.done;
    // Nobody is woken up for this.
    const [here, ...others] = fight.enemiesNear('hero', reach).filter(({ awake }) => awake);
    if (others.length === 0) return false;
    if (!mad.seen.includes(here.id)) mad.seen.push(here.id);
    const next = others.find(({ id }) => !mad.seen.includes(id)) ?? others.at(-1);
    mad.seen.push(next.id);
    mad.next += LUNGE_SECONDS;
    jumpAt(next);
    return true;
  }

  function cutAround(cast) {
    const { mad } = now();
    const { ability } = cast;
    const near = fight.enemiesNear('hero', ability.radius);
    if (near.length === 0) {
      lunge(ability);
      return;
    }
    if (hop(ability)) return;
    mad.next += ability.every;
    mad.waited = 0;
    mad.left -= 1;
    mad.safeLeft = Math.max(0, mad.safeLeft - 1);
    mad.done += 1;
    const bonus = (getKit().passives.bloodlust?.hotterPct ?? 0) * (mad.done - 1);
    // Whoever is mad has not stopped.
    const { faster } = getKit().passives;
    if (faster && now().tempo > 0) now().tempoTimer = faster.seconds;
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
  function killed({ calledBy }, { ability } = {}) {
    const { mad } = now();
    const { bloodlust, fed } = getKit().passives;
    if (mad && bloodlust) {
      mad.left += bloodlust.cuts;
      if (isSafe()) mad.safeLeft += bloodlust.cuts;
      emit('bloodlust', { cuts: bloodlust.cuts });
      fight.healHero(getState().playerMaxHp * bloodlust.healPct, 'Bloodlust');
      const { madness } = getKit().loaned;
      if (madness && bloodlust.again) now().feasts = madness.feasts - 1;
    }
    if (ability?.mealPct) fight.healHero(getState().playerMaxHp * ability.mealPct, ability.name);
    // Whoever was called into the fight does not count.
    if (fed && !calledBy && fight.killCount() > 0 && fight.killCount() % fed.every === 0 && fight.killCount() / fed.every <= (fed.most ?? Infinity)) emit('fed', { times: fedTimes() });
  }

  // --- Thrower ---------------------------------------------------------------------

  function throwAxe(cast, target, { scale = 1, delay = 0, stun = null } = {}) {
    const combat = now();
    const { splitter } = getKit().passives.axes ?? {};
    combat.axeCount += 1;
    const id = combat.axeCount;
    const { x, z } = positionOf(target);
    const isLucky = Boolean(splitter) && comesUp(id, splitter.chance);
    const seconds = FIRST_AXE_SECONDS + delay + distanceBetween(heroSpot(), { x, z }) / AXE_SPEED;
    emit('axe-thrown', { id, ability: cast.ability, target, delay, seconds, isLucky });
    fight.later('axe', cast, seconds, { id, targetId: target.id, x, z, scale, isLucky, stun });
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
      if (event.stun && !target.dead) fight.stun(target, event.stun);
      if (isLucky && !target.dead && !target.boss) fight.pushAway(target, 'hero', splitter.push);
    }
    for (const enemy of behind) if (enemy !== target) fight.hit(cast, enemy, { scale });
    if (next) {
      emit('bounced', { slot: cast.slot, ability, path: [target, next] });
      fight.hit(cast, next, { scale: scale * ability.jumpsPct });
    }
    // Without a Recall, nobody would pick it up again.
    if (getKit().style.comesAlong?.[ability.id]) emit('axe-gone', { id: event.id });
    else lieDown(event.id, x, z);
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
  function strikeAlong(cast, spots, blow, heavy = null) {
    const hero = heroSpot();
    const passes = new Map();
    for (const { x, z } of spots) {
      const line = { x0: x, z0: z, x1: hero.x, z1: hero.z };
      for (const enemy of fight.enemiesAlong(line, blow.width)) passes.set(enemy, (passes.get(enemy) ?? 0) + 1);
    }
    for (const [enemy, count] of passes) fight.hit(cast, enemy, { blow, scale: count * (heavy?.times ?? 1) });
    if (!heavy || passes.size === 0) return;
    // Once for each, however many axes went through them.
    const [first] = passes.keys();
    emit('skull-bash', { target: first, radius: heavy.radius ?? 0 });
    const dazed = new Set([...passes.keys(), ...heavy.radius ? fight.enemiesNear('hero', heavy.radius) : []]);
    for (const enemy of dazed) if (!enemy.dead) fight.stun(enemy, heavy.stun);
  }

  // Everything on the floor comes home, through whoever is in its way.
  function recall(cast) {
    const combat = now();
    const spots = combat.axes;
    combat.axes = [];
    if (spots.length === 0) return;
    emit('axes-home', { ability: cast.ability, axes: spots, seconds: AXE_HOME_SECONDS });
    fight.later('axes-home', cast, AXE_HOME_SECONDS * 0.7, { spots, heavy: cast.heavy ?? null });
  }

  function axesAreHome(cast, { spots, heavy }) {
    const { ability } = cast;
    strikeAlong(cast, spots, ability.home ?? ability, heavy);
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

  const stormReach = ({ ability }) => ability.range + reachOf(ability);

  function tickStorm(delta) {
    const { storm } = now();
    if (!storm) return;
    const cast = castOf(storm);
    storm.left -= delta;
    storm.next -= delta;
    while (storm.next <= EPSILON && storm.left > EPSILON) {
      storm.next += cast.ability.every;
      const near = fight.enemiesNear('hero', stormReach(cast));
      if (near.length > 0) throwAxes(cast, near[now().axeCount % Math.min(near.length, 6)]);
    }
    if (storm.left > EPSILON) return;
    now().storm = null;
    // The very last axe may have the whole way to go, and left the other hand later.
    const { hands } = getKit().passives.axes ?? {};
    const flight = FIRST_AXE_SECONDS + (hands?.more ?? 0) * NEXT_AXE_SECONDS + stormReach(cast) / AXE_SPEED;
    fight.later('storm-over', cast, Math.max(STORM_ENDS_SECONDS, flight + 0.05));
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

  // --- a third blow by itself ----------------------------------------------------------

  // A cut and a throw come with one more, and the third press does not have to wait for it.
  function followUp(cast, target) {
    if (getKit().passives.thrice && target && cast.ability.id === getKit().chain[1].id) fight.later('third-blow', cast, THIRD_BLOW_SECONDS, { targetId: target.id });
  }

  // It costs no health, and its axe lies down with the others.
  function strikeAThirdTime(cast, { targetId }) {
    const { thrice } = getKit().passives;
    const { ability } = cast;
    const target = byId(targetId) ?? fight.enemiesNear('hero', ability.range + reachOf(ability)).find(({ awake }) => awake);
    if (!thrice || !target) return;
    emit('third-blow', { ability, target });
    const strong = { ...cast, power: cast.power * thrice.times, isFollowUp: true };
    if (ability.kind === 'throw') throwAxe(strong, target, { stun: thrice.stun });
    else fight.strikeAgain({ ...strong, ability: { ...ability, stun: thrice.stun } }, target);
  }

  // --- Earthshaker -------------------------------------------------------------------

  // One bash in a few is something special. Returns what, or null.
  function luckyBash({ ability, heavy }) {
    // A Bloodfeast can crack skulls, too, see released().
    if (heavy) return heavy;
    const { skull } = getKit().style;
    if (ability.family !== 'bash') return null;
    const combat = now();
    combat.bashCount += 1;
    return skull && comesUp(combat.bashCount, skull.chance) ? skull : null;
  }

  function shakeGround(count) {
    const combat = now();
    // Others can throw a boulder, too.
    if (!getKit().style.tremor) return;
    const before = combat.tremor;
    combat.tremor = Math.min(MOST_TREMOR, before + count);
    combat.tremorFor = getKit().style.tremor.holds;
    if (combat.tremor > before) emit('tremor', { count: combat.tremor, isFull: combat.tremor === MOST_TREMOR });
  }

  // A bash shakes the ground for everyone it hits, and smashes the stones around the hero.
  function bashed(cast, count) {
    shakeGround(cast.ability.tremor * count);
    smashStones(cast);
  }

  // In a ring around the spot, and never on top of those that still stand there.
  function leaveStones(spot) {
    const { rubble } = getKit().style;
    if (!rubble) return;
    const combat = now();
    const room = roomAround(spot);
    for (let index = 0; index < rubble.stones; index += 1) {
      combat.stoneCount += 1;
      const turn = combat.stoneCount * GOLDEN_ANGLE;
      const { x1: x, z1: z } = within(room, lineToward(spot, turn, STONES_FROM));
      combat.stones.push({ id: combat.stoneCount, x, z, age: 0, left: rubble.seconds });
    }
    combat.stones = combat.stones.slice(-rubble.most);
  }

  // The splinters of several stones can hit the same enemy.
  function smashStones(cast) {
    const combat = now();
    const { rubble } = getKit().style;
    if (!rubble) return;
    const hero = heroSpot();
    const near = combat.stones.filter((stone) => distanceBetween(hero, stone) <= rubble.reach);
    if (near.length === 0) return;
    combat.stones = combat.stones.filter((stone) => !near.includes(stone));
    const hits = new Map();
    for (const stone of near) for (const enemy of fight.enemiesNear(stone, rubble.radius)) hits.set(enemy, (hits.get(enemy) ?? 0) + 1);
    emit('stones-smashed', { stones: near, radius: rubble.radius });
    if (rubble.tremor) shakeGround(rubble.tremor * near.length);
    for (const [enemy, scale] of hits) fight.hit(cast, enemy, { blow: rubble, scale, tick: true });
  }

  function tickStones(delta) {
    const combat = now();
    if (combat.stones.length === 0) return;
    for (const stone of combat.stones) {
      stone.age += delta;
      stone.left -= delta;
    }
    combat.stones = combat.stones.filter(({ left }) => left > EPSILON);
  }

  // A stomping rock takes less of every blow, and so do some who are out of their mind.
  // What a landing keeps away comes on top, because the jump has just spent the Tremor.
  function armorPct() {
    const { rock, landed } = getKit().style;
    const shaking = Math.max((rock?.pct ?? 0) * now().tremor, now().mad?.armorPct ?? 0);
    const stone = now().skinTimer > 0 ? getKit().passives.stoneSkin?.armorPct ?? 0 : 0;
    return 1 - (1 - shaking) * (1 - (now().landedTimer > 0 ? landed?.armorPct ?? 0 : 0)) * (1 - stone);
  }

  // Whoever hits a hero while the ground shakes hurts themselves.
  const thorns = () => (getKit().style.rock?.thorns?.damage ?? 0) * now().tremor
    + (now().skinTimer > 0 ? getKit().passives.stoneSkin?.thorns?.damage ?? 0 : 0);

  function land(cast) {
    const { ability } = cast;
    const { style } = getKit();
    const combat = now();
    // A jump after a jump takes along what the first one had.
    const tremor = ability.follows ? combat.landedWith : combat.tremor;
    if (!ability.follows) combat.tremor = Math.min(tremor, style.keepsTremor ?? 0);
    combat.landedWith = tremor;
    const full = tremor >= MOST_TREMOR ? style.full : null;
    const first = combat.isFresh ? style.start?.firstTimes ?? 1 : 1;
    combat.isFresh = false;
    combat.landedTimer = style.landed?.seconds ?? 0;
    const radius = (ability.radius + tremor * ability.perStep.radius) * (1 + (style.wider ?? 0));
    const scale = (1 + tremor * ability.perStep.pct) * (full?.times ?? 1) * first;
    const spot = heroSpot();
    emit('jump-landed', { ...spot, ability, radius, tremor, isFull: Boolean(full), isHigh: Boolean(ability.follows) });
    for (const enemy of fight.enemiesNear('hero', radius)) {
      fight.hit(cast, enemy, { scale });
      if (full?.holds && !enemy.dead) fight.root(enemy, full.holds);
    }
    const { aftershock } = ability;
    for (let count = 1; count <= (aftershock?.count ?? 0); count += 1) {
      fight.later('aftershock', cast, count * aftershock.every, { ...spot, radius, scale: scale * aftershock.pct });
    }
    if (ability.quake) fight.placeZone(cast, spot, { part: 'quake' });
    leaveStones(spot);
  }

  // The ground calms down when nobody is hit for a while, one step at a time. What a hero
  // brings into a fight stays until the first jump.
  function letTremorFade(delta) {
    const combat = now();
    const { start, tremor } = getKit().style;
    if (!tremor || combat.tremor <= (combat.isFresh ? start?.tremor ?? 0 : 0)) return;
    combat.tremorFor -= delta;
    if (combat.tremorFor > 0) return;
    combat.tremor -= 1;
    combat.tremorFor = tremor.fades;
  }

  // Whoever has a head start opens a fight with the jump.
  function openingStep() {
    const { chain, style } = getKit();
    return style.start && now().isFresh ? chain.findIndex(({ kind }) => kind === 'jump') : 0;
  }

  // Before a fight begins.
  function getReady() {
    const { start } = getKit().style;
    const combat = now();
    combat.isFresh = true;
    combat.leapWait = 0;
    if (!start) return;
    combat.step = openingStep();
    if (combat.tremor < start.tremor) shakeGround(start.tremor - combat.tremor);
  }

  // The room somebody stands in, or null on the way between two.
  function roomAround({ x, z }) {
    const room = field.room();
    return room && zoneContains(room, x, z) ? room : null;
  }
  const within = (room, line) => (room ? lineWithin(line, room) : line);

  // A rock as big as the hero rolls up to the wall, or to the first boss, and shatters
  // there. It takes a moment to reach the last one. `aimed` is who the ones before it went for.
  function hurl(cast, target, aimed = []) {
    const { ability } = cast;
    const hero = heroSpot();
    const turn = turnToward(hero, positionOf(target));
    const farness = (enemy) => distanceBetween(hero, positionOf(enemy));
    let line = within(roomAround(hero), lineToward(hero, turn, ability.length));
    const inWay = fight.enemiesAlong(line, ability.width);
    const length = Math.min(distanceBetween(hero, { x: line.x1, z: line.z1 }), ...inWay.filter(({ boss }) => boss).map(farness));
    line = lineToward(hero, turn, length);
    const seconds = length / ability.speed;
    emit('boulder', { ability, line, seconds });
    for (const enemy of inWay) {
      if (farness(enemy) <= length + EPSILON) fight.later('rolled-over', cast, farness(enemy) / ability.speed, { targetId: enemy.id });
    }
    fight.later('boulder-shatters', cast, seconds, { x: line.x1, z: line.z1 });
    const all = [...aimed, target.id];
    if (all.length < ability.count) fight.later('next-boulder', cast, NEXT_BOULDER_SECONDS, { aimed: all });
  }

  // Whoever has thrown a rock jumps after it, unless they are between two jumps.
  function throwBoulder(cast, target) {
    const { chain } = getKit();
    hurl(cast, target);
    const jump = chain.find(({ kind }) => kind === 'jump');
    if (jump && !chain[now().step % chain.length].follows) prime(jump.id);
  }

  // --- what some skills do while another way to fight leads ------------------------

  // The first press of a fight, and later whenever it is back.
  const isLeapReady = () => Boolean(getKit().passives.leap) && now().isFresh;

  function leapIn(cast) {
    const { ability } = cast;
    const combat = now();
    combat.isFresh = false;
    combat.leapWait = ability.readyAgain ?? 0;
    const spot = heroSpot();
    emit('leap-landed', { ...spot, ability, radius: ability.radius });
    for (const enemy of fight.enemiesNear('hero', ability.radius)) fight.hit(cast, enemy);
  }

  // An axe that is thrown on top of everything else, and does not stay on the floor.
  // `what` names the passive that has its numbers.
  function hurlAxe(what, target) {
    const combat = now();
    combat.axeCount += 1;
    const id = combat.axeCount;
    const seconds = FIRST_AXE_SECONDS + distanceBetween(heroSpot(), positionOf(target)) / AXE_SPEED;
    emit('axe-thrown', { id, ability: null, target, delay: 0, seconds, isLucky: what === 'hurl' });
    fight.later('hurled', castOf({ slot: 'attack' }), seconds, { id, what, targetId: target.id });
  }

  function hurledArrives(cast, { id, what, targetId }) {
    emit('axe-gone', { id });
    const numbers = getKit().passives[what];
    const target = byId(targetId);
    if (!numbers || !target) return;
    const ability = { ...numbers, name: 'Hurled Axe', kind: 'hurl', family: 'axe', icon: 'throwAxe', color: '#ffb46a' };
    emit('axe-hit', { ability, target, isLucky: what === 'hurl' });
    fight.hit({ ...cast, ability }, target);
    if (numbers.push && !target.dead && !target.boss) fight.pushAway(target, 'hero', numbers.push);
  }

  // What a press of key 1 brings on top. It may leave its mark on the cast.
  function released(cast) {
    const { ability, slot, echo } = cast;
    if (slot !== 'attack' || echo) return;
    const { secondSkull, stoneSkin, hurl } = getKit().passives;
    const combat = now();
    const isFeast = Boolean(ability.feastPct);
    const isRecall = ability.kind === 'recall';
    // A Recall with nothing on the floor hits nobody.
    if (secondSkull && (isFeast || (isRecall && combat.axes.length > 0))) {
      combat.thirds += 1;
      if (combat.thirds % secondSkull.every === 0) cast.heavy = secondSkull;
    }
    if (stoneSkin && (isFeast || isRecall)) {
      combat.skinTimer = stoneSkin.seconds;
      emit('stone-skin', { seconds: stoneSkin.seconds });
    }
    if (hurl && (isFeast || ability.id === 'jump')) {
      const targets = fight.enemiesNear('hero', hurl.range).filter(({ awake }) => awake).reverse().slice(0, hurl.axes);
      for (const target of targets) hurlAxe('hurl', target);
    }
  }

  // Now and then a blow is caught in the air, and answered.
  function meetBlow({ attacker }) {
    const { catching } = getKit().passives;
    const combat = now();
    if (!catching || combat.catchWait > 0 || !attacker || attacker.dead) return false;
    combat.catchWait = catching.every;
    emit('blow-caught', { attacker });
    if (catching.healPct) fight.healHero(getState().playerMaxHp * catching.healPct, 'Strong Catch');
    hurlAxe('catching', attacker);
    return true;
  }

  function tickTimers(delta) {
    const combat = now();
    combat.catchWait = Math.max(0, combat.catchWait - delta - EPSILON);
    if (combat.skinTimer > 0) {
      combat.skinTimer = Math.max(0, combat.skinTimer - delta - EPSILON);
      if (combat.skinTimer === 0) emit('stone-crumbled', {});
    }
    if (combat.leapWait > 0) {
      combat.leapWait = Math.max(0, combat.leapWait - delta - EPSILON);
      if (combat.leapWait === 0) combat.isFresh = true;
    }
  }

  // --- together ----------------------------------------------------------------------

  const MOVES = {
    leap: leapIn,
    throw: throwAxes, recall, rethrow: (cast) => rethrow(cast), jump: land, madness: goMad, axeStorm: startStorm, boulder: throwBoulder,
  };

  // What was still on its way.
  const EVENTS = {
    axe: axeArrives,
    hurled: hurledArrives,
    'third-blow': strikeAThirdTime,
    'axes-home': axesAreHome,
    'axes-out': axesAreOut,
    'axes-back': axesAreBack,
    'storm-over': (cast) => recall(cast),
    // The cracks go off once more, under whoever stands on them by then.
    aftershock(cast, { x, z, radius, scale }) {
      emit('aftershock', { x, z, radius });
      for (const enemy of fight.enemiesNear({ x, z }, radius)) fight.hit(cast, enemy, { scale, statuses: false, tick: true });
    },
    'rolled-over'(cast, { targetId }) {
      const target = byId(targetId);
      if (!target) return;
      emit('rolled-over', { target });
      shakeGround(target.boss ? cast.ability.bossTremor : cast.ability.tremor);
      fight.hit(cast, target);
    },
    'boulder-shatters'(cast, { x, z }) {
      const { radius, pct } = cast.ability.shatter;
      emit('boulder-shattered', { x, z, radius });
      for (const enemy of fight.enemiesNear({ x, z }, radius)) fight.hit(cast, enemy, { scale: pct, statuses: false, tick: true });
    },
    // The next one goes for somebody else, if there is anybody.
    'next-boulder'(cast, { aimed }) {
      const near = fight.enemiesNear('hero', cast.ability.length);
      if (near.length > 0) hurl(cast, near.find(({ id }) => !aimed.includes(id)) ?? near[0], aimed);
    },
  };

  function tick(delta) {
    now().landedTimer = Math.max(0, now().landedTimer - delta);
    tickTimers(delta);
    tickMadness(delta);
    tickStorm(delta);
    tidyUp(delta);
    letTremorFade(delta);
    tickStones(delta);
  }

  // The room is clear: all debts are paid, and the next fight may come.
  function rest() {
    winBack(1, 'Bloodfeast');
    getReady();
  }

  function forget() {
    const combat = now();
    const { abilities, chain, style } = getKit();
    if (combat.mad && !fight.abilityFor(combat.mad.slot, combat.mad.move)?.count) combat.mad = null;
    if (combat.storm && abilities.skill2?.kind !== 'axeStorm') combat.storm = null;
    if (abilities.skill2?.kind !== 'axeStorm' && !chain.some(({ kind }) => kind === 'throw')) dropAxes();
    if (!chain.some(({ kind }) => kind === 'jump')) combat.tremor = 0;
    if (!style.landed) combat.landedTimer = 0;
    if (!style.rubble) combat.stones = [];
    if (!chain.some(({ costPct }) => costPct)) winBack(1, 'Bloodfeast');
    if (!getKit().loaned.madness) combat.feasts = 0;
    const { secondSkull, stoneSkin, catching, leap } = getKit().passives;
    if (!secondSkull) combat.thirds = 0;
    if (!stoneSkin) combat.skinTimer = 0;
    if (!catching) combat.catchWait = 0;
    if (!leap) combat.leapWait = 0;
    // In the middle of a fight nobody gets a second head start.
    if ((style.start || leap) && !fight.living().some(({ awake }) => awake)) getReady();
  }

  return {
    EVENTS, MOVES, armorPct, bashed, bonusFor, feast, finishingBleed, followUp, forget, getReady, isBusy, isLeapReady, isSafe, killed, luckyBash, meetBlow, openingStep, pay, power, reachOf, released, rest, size, thorns, tick,
  };
}
