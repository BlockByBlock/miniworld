// How a Shadow fights: cut, cut, and a stab from behind. They steal the shadows of their enemies,
// take them in, and are stronger for each one until the fight is over, or spend them all at once.
// style-rogue.js has what every Rogue shares, and combat.js owns the rules of a single blow. No
// THREE, no DOM.

import { isActive } from './companions.js';
import { isThirdHit } from './style-rogue.js';

// How many shadows somebody can hold who has learned nothing about it.
export const MOST_SHADOWS = 10;
// The copies of an enemy, and of the hero.
const SHADOWS = new Set(['shade', 'clone']);
// One blow that hits several spreads only once.
const SPLASH_WAIT = 0.05;
// A third hit from hiding still counts as one for this long, for all of its stabs.
const AMBUSH_SECONDS = 0.6;
// What is no blow of the hero's own hands.
const NOT_BLOWS = new Set(['bomb', 'ultimate']);

export const createShadowState = () => ({
  // How many shadows the hero has taken in during this fight.
  shadows: 0,
  // What those last taken in still heal, and for how long.
  mending: 0,
  mendingLeft: 0,
  // Hits that could steal one, and third hits that could leave one of the hero.
  steals: 0,
  clones: 0,
  splashWait: 0,
  // Health lost lately, { ago, amount }, and seconds until the hero can vanish again.
  losses: [],
  vanished: 0,
  vanishWait: 0,
  // Whether the next third hit comes out of hiding, and how long one still does.
  ambush: false,
  ambushTimer: 0,
  tradeWait: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createShadowStyles({
  getState, getKit, positionOf, emit, fight, now, comesUp, blinkTo, spotBeside, afterThird,
}) {
  const passives = () => getKit().passives;
  const realm = () => Object.values(getKit().abilities).find(({ kind }) => kind === 'shadowRealm') ?? null;
  const mostShadows = () => realm()?.most ?? MOST_SHADOWS;

  function gather(count) {
    const combat = now();
    const before = combat.shadows;
    combat.shadows = Math.min(mostShadows(), before + count);
    if (combat.shadows > before) emit('shadows', { count: combat.shadows, gained: combat.shadows - before });
  }

  // --- the third hit ----------------------------------------------------------------------

  const MOVES = {
    backstab(cast, target) {
      blinkTo(spotBeside(target, { isBehind: true }), target);
      emit('backstab', { ability: cast.ability, target, isAmbush: now().ambushTimer > 0 });
      fight.hit(cast, target);
      afterThird(cast, target);
    },

    // One is torn out of the target, and it is absorbed with all the others.
    shadowRealm(cast, target) {
      const { ability } = cast;
      fight.hit(cast, target);
      const taken = getState().companions.filter((companion) => SHADOWS.has(companion.kind) && isActive(companion));
      const from = taken.map((companion) => ({ x: positionOf(companion).x, z: positionOf(companion).z }));
      for (const companion of taken) Object.assign(companion, { remaining: 0, down: true });
      emit('shadow-realm', { ability, target, from });
      for (const spot of from) burst(spot);
      gather(1 + taken.length);
      // Little by little, or most of it would be lost on somebody who is hardly hurt.
      now().mending += getState().playerMaxHp * ability.each.healPct * (1 + taken.length);
      now().mendingLeft = ability.each.seconds;
    },

    darkEnd(cast, target) {
      const { ability } = cast;
      const combat = now();
      const { shadows } = combat;
      const { perShadow, keeps = 0 } = ability;
      combat.shadows = Math.min(shadows, keeps);
      emit('dark-end', { ability, target, shadows });
      fight.hit(cast, target, {
        blow: {
          ...ability, damage: ability.damage + shadows * perShadow.damage, wardenDamage: ability.wardenDamage + shadows * perShadow.wardenDamage,
        },
      });
    },
  };

  // --- what comes with it --------------------------------------------------------------------

  // Whoever is scared takes more of everything, and dares less.
  const fear = () => passives().terror ?? passives().grudge?.scares ?? null;
  function scare(enemy, { seconds }) {
    if (enemy.dead) return;
    enemy.fearTimer = Math.max(enemy.fearTimer, seconds);
    emit('scared', { enemy, seconds });
  }

  // After any third hit, whoever leads. `isOwn` is for a Shadow.
  function follow(cast, target) {
    const { shadowClone, terror } = passives();
    if (terror) {
      scare(target, terror);
      if (terror.radius) for (const enemy of fight.enemiesNear(target, terror.radius, target)) scare(enemy, terror);
    }
    if (shadowClone) leaveClone(shadowClone);
  }

  function leaveClone({ kind, chance, seconds, most }) {
    const combat = now();
    combat.clones += 1;
    if (!comesUp(combat.clones, chance)) return;
    const here = getState().companions.filter((companion) => companion.kind === kind && isActive(companion));
    if (here.length >= most) return;
    fight.callBeast(kind, seconds);
  }

  // --- a hit -------------------------------------------------------------------------------------

  // `lost` is what it takes, just before it does.
  function struck(enemy, lost, info) {
    if (info.source !== 'hero' || info.tick && !info.isFollowUp || info.isSplash || NOT_BLOWS.has(info.slot)) return;
    steal(enemy, lost);
    splash(enemy, lost, info);
    const { terror } = passives();
    if (terror?.healPct && enemy.fearTimer > 0) fight.trickle(getState().playerMaxHp * terror.healPct, 'Feed on Fear');
  }

  // A weak copy of whoever is hit, as long as they live. A boss gives none, but the hero takes
  // one in.
  function steal(enemy, lost) {
    const { stolenShadow } = passives();
    if (!stolenShadow || enemy.hp <= lost || enemy.isPracticeDummy) return;
    const combat = now();
    combat.steals += 1;
    if (!comesUp(combat.steals, stolenShadow.chance)) return;
    if (enemy.boss) {
      gather(1);
      emit('shadow-stolen', { enemy });
      return;
    }
    const here = getState().companions.filter((companion) => companion.kind === stolenShadow.kind && isActive(companion));
    if (here.length >= stolenShadow.most || here.some(({ from }) => from === enemy.id)) return;
    const copy = fight.callBeast(stolenShadow.kind, stolenShadow.seconds);
    copy.from = enemy.id;
    emit('shadow-stolen', { enemy, companion: copy });
  }

  // With enough of them, every hit reaches whoever stands close.
  function splash(enemy, lost, info) {
    const { nightfall } = passives();
    const combat = now();
    if (!nightfall || combat.shadows < nightfall.from || combat.splashWait > 0) return;
    const near = fight.enemiesNear(enemy, nightfall.radius, enemy);
    if (near.length === 0) return;
    combat.splashWait = SPLASH_WAIT;
    emit('nightfall', { enemy, radius: nightfall.radius });
    for (const other of near) fight.damageEnemy(other, lost * nightfall.pct, { source: 'hero', slot: info.slot, ability: info.ability, tick: true, isSplash: true });
  }

  // --- what is left of a shadow ---------------------------------------------------------------------

  // `times` is how hard, next to a shadow that bursts.
  function burst({ x, z }, times = 1) {
    const { grudge } = passives();
    if (!grudge) return;
    emit('shadow-burst', { x, z, radius: grudge.radius * (times < 1 ? 0.8 : 1) });
    for (const enemy of fight.enemiesNear({ x, z }, grudge.radius)) {
      fight.damageEnemy(enemy, (enemy.boss ? grudge.wardenDamage : grudge.damage) * times, {
        source: 'hero', slot: 'attack', ability: fight.abilityFor('attack'), tick: true, isSplash: true,
      });
      if (grudge.scares) scare(enemy, grudge.scares);
    }
  }

  // One that only fades does not burst.
  function companionFell(companion) {
    if (SHADOWS.has(companion.kind)) burst(positionOf(companion));
  }

  function killed(victim) {
    const combat = now();
    if (combat.ambushTimer > 0 && passives().vanish) {
      combat.vanishWait = 0;
      emit('vanish-ready', {});
    }
    const { grudge } = passives();
    if (grudge && victim) burst({ x: positionOf(victim).x, z: positionOf(victim).z }, grudge.killTimes);
  }

  // --- gone -------------------------------------------------------------------------------------------

  const isGone = () => now().vanished > 0;

  // Nobody finds them. What is marked on the floor already still goes off.
  function meetBlow({ attacker, isMark }) {
    if (!isGone() || isMark) return false;
    emit('struck-at-nothing', { enemy: attacker });
    return true;
  }

  function hurtBy(amount, { attacker = null } = {}) {
    const state = getState();
    const { tradingPlaces, vanish } = passives();
    const combat = now();
    if (state.playerHp <= 0 && tradingPlaces && combat.tradeWait <= 0 && combat.shadows >= tradingPlaces.costs) {
      combat.shadows -= tradingPlaces.costs;
      combat.tradeWait = tradingPlaces.wait;
      state.playerHp = Math.max(1, Math.round(state.playerMaxHp * tradingPlaces.healPct));
      emit('traded-places', { attacker });
      if (attacker && !attacker.dead) {
        blinkTo(spotBeside(attacker, { isBehind: true }), attacker);
        if (tradingPlaces.stun) fight.stun(attacker, tradingPlaces.stun);
      }
    }
    if (!vanish || state.playerHp <= 0 || combat.vanishWait > 0) return;
    combat.losses.push({ ago: 0, amount });
    if (combat.losses.reduce((sum, loss) => sum + loss.amount, 0) < state.playerMaxHp * vanish.share) return;
    Object.assign(combat, { losses: [], vanished: vanish.seconds, vanishWait: vanish.wait, ambush: true });
    emit('vanished', { seconds: vanish.seconds });
  }

  // How many times as hard the blow under way is: the next third hit comes from out of hiding.
  function takeAmbush(ability) {
    const combat = now();
    const { vanish } = passives();
    if (!vanish || !combat.ambush || !isThirdHit(ability)) return 1;
    Object.assign(combat, { ambush: false, ambushTimer: AMBUSH_SECONDS });
    return vanish.times;
  }

  // --- together ------------------------------------------------------------------------------------------

  const power = () => now().shadows * (realm()?.each.pct ?? 0);
  const armorPct = () => now().shadows * (realm()?.each.armorPct ?? 0);
  // How much more somebody scared takes, and how much longer they take from one attack to the next.
  const moreOn = (enemy) => (enemy.fearTimer > 0 ? fear()?.pct ?? 0 : 0);
  const restPaceOf = (enemy) => (enemy.fearTimer > 0 ? 1 - (fear()?.slowPct ?? 0) : 1);

  function mend(delta) {
    const combat = now();
    if (combat.mending <= 0) return;
    const amount = combat.mending * Math.min(1, delta / combat.mendingLeft);
    combat.mending -= amount;
    combat.mendingLeft -= delta;
    fight.trickle(amount, 'Shadow Realm');
  }

  function tick(delta) {
    mend(delta);
    const combat = now();
    const { vanish } = passives();
    if (combat.losses.length === 0) return;
    for (const loss of combat.losses) loss.ago += delta;
    combat.losses = vanish ? combat.losses.filter(({ ago }) => ago <= vanish.within) : [];
  }

  // The fight is over, and they all go home.
  function rest() {
    Object.assign(now(), { shadows: 0, losses: [], ambush: false, vanished: 0 });
  }

  function forget() {
    const combat = now();
    combat.shadows = Math.min(combat.shadows, mostShadows());
    if (!passives().vanish) Object.assign(combat, { losses: [], ambush: false, vanished: 0 });
  }

  return {
    MOVES,
    armorPct,
    companionFell,
    fillShadows: () => gather(Infinity),
    follow,
    forget,
    hurtBy,
    isGone,
    killed,
    meetBlow,
    moreOn,
    power,
    rest,
    restPaceOf,
    struck,
    takeAmbush,
    tick,
  };
}
