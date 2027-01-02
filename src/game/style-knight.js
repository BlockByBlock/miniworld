// How a Knight fights as a Duelist, who looks for the one perfect blow, and for the moment
// to parry. A Bastion is in style-bastion.js, and a Paladin in style-paladin.js. styles.js
// says which move comes next, and combat.js owns the rules of a single blow. No THREE, no DOM.

import { isAhead, turnToward } from './lines.js';
import { isInterruptibleAttack } from './world-rules.js';

// Halfway between two blows, so that being dazzled and luck rarely coincide.
const DAZZLE_OFFSET = 0.5;
// How far around counts as near for a spring, and how many there it counts at most.
const SPRING_MOST = 5;
// How far around "in front of you" reaches.
const FRONT_DEGREES = 170;

// What one good parry can be used for, in the order in which they are picked.
export const PARRY_USES = ['perfect', 'spellBreaker', 'shieldSlam'];

export const createKnightState = () => ({
  // A perfect blow that comes before the next move of the chain: { harderPct }.
  extra: null,
  // How many in a row have killed.
  encores: 0,
  // Seconds in which every blow is perfect, or nothing hurts.
  moment: 0,
  safe: 0,
  // Blows against the hero so far.
  blows: 0,
  // Seconds in which the sword is up, and whether it has turned something aside yet.
  swordUp: 0,
  turned: false,
  // Seconds left to use what a good parry has earned, and what the player has picked for it.
  reward: 0,
  picked: PARRY_USES[0],
  // Good parries since the hero was last hurt.
  parries: 0,
  // Who cannot see well, and for how many more seconds: { [enemyId]: seconds }.
  dazzled: {},
  // Seconds left of a grand entrance, and whether the fight it was for still goes on.
  entrance: 0,
  inFight: false,
  // Stabs and slashes that could have brought a perfect blow.
  springs: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createKnightStyles({
  getState, getKit, positionOf, emit, fight, now, comesUp, heroSpot, mark, judgeAll,
}) {
  const passives = () => getKit().passives;
  const healShare = (share, source) => { if (share) fight.healHero(getState().playerMaxHp * share, source); };

  function keepSafe(seconds) {
    const combat = now();
    combat.safe = Math.max(combat.safe, seconds);
    emit('safe', { seconds });
  }

  // --- the perfect blow --------------------------------------------------------------

  const isExtra = () => Boolean(getKit().loaned.perfect) && (now().extra !== null || now().moment > 0);
  const harderPct = () => (rewardMove() ? 0 : now().extra?.harderPct ?? 0) + (now().moment > 0 ? getKit().abilities.skill1?.harderPct ?? 0 : 0);

  // Always the weak spot. It ends whoever is nearly beaten.
  // Now and then a stab or a slash brings a perfect blow right after it.
  function trySpring(chance) {
    const combat = now();
    combat.springs += 1;
    if (!comesUp(combat.springs, chance)) return;
    combat.extra ??= { harderPct: 0, isSprung: true };
    emit('sprung', {});
  }

  function springChance() {
    const { spring } = getKit().style;
    const near = spring.crowd ? fight.enemiesNear('hero', spring.radius).filter(({ awake }) => awake).length : 0;
    return spring.chance + (spring.crowd ?? 0) * Math.min(SPRING_MOST, near);
  }

  function strikePerfectly(cast, target) {
    const { encore, finisher, perfectDefense } = passives();
    const combat = now();
    const { harderPct: harder = 0, isExtra: wasExtra, isReward } = combat.taken ?? {};
    const wasSprung = wasExtra && !isReward && combat.extra?.isSprung;
    if (wasExtra && !isReward) combat.extra = null;
    const isBig = target.boss || target.tough;
    const isLast = Boolean(finisher) && target.hp < target.maxHp * finisher.below;
    emit('perfect', { ability: cast.ability, target, isLast });
    const dealt = judgeAll(cast, [target], () => fight.hit(cast, target, {
      scale: (1 + harder) * (isLast && isBig ? finisher.times : 1) * (isReward ? (passives().answer?.times ?? 1) * streakTimes() : 1), atLeast: isLast && !isBig ? target.hp : 0,
    }));
    const { faith, spring } = getKit().style;
    if (faith && cast.ability.id === 'perfect') {
      fight.healHero(dealt * faith.mendPct, 'Strong Faith');
      emit('faith', {});
    }
    if (perfectDefense) {
      keepSafe(perfectDefense.seconds);
      healShare(perfectDefense.healPct, 'Perfect Defense');
    }
    combat.encores = target.dead ? combat.encores + 1 : 0;
    if (wasSprung && spring?.again) trySpring(spring.again);
    if (!encore || !target.dead) return;
    combat.extra = { harderPct: encore.harderPct * (encore.grows ? combat.encores : 1) };
    healShare(encore.healPct, 'Encore');
    emit('encore', { count: combat.encores });
  }

  function startMoment({ ability }) {
    now().moment = ability.seconds;
    getState().actionCooldowns.attack = 0;
    emit('moment', { ability });
  }

  // --- the parry ---------------------------------------------------------------------

  // Nobody strikes with the sword up, so a blow that was on its way never comes.
  function raiseSword({ ability }) {
    Object.assign(now(), { swordUp: ability.seconds, turned: false, taken: null });
  }

  const isSwordUp = () => now().swordUp > 0;
  const isParrying = () => isSwordUp() && !now().turned;
  const lowerSword = () => { now().swordUp = 0; };

  // How much of the blow that was just met gets past the sword.
  let past = 1;

  // Whoever cannot parry in time has more luck with the skill instead.
  const luck = () => {
    const { loaned, passives: { parry }, style } = getKit();
    return Math.max((loaned.shieldSlam ? parry?.chance : parry?.bashChance) ?? 0, style.luck ?? 0);
  };

  // True when nothing is left of it: turned aside by the sword that is up, or now and then by
  // luck. What a boss has marked on the floor first is too much for that, and some gets past.
  function meetBlow({ attacker, isBossTelegraph }) {
    past = 1;
    const combat = now();
    const { abilities, loaned, passives: { parry }, style } = getKit();
    const isTimed = isSwordUp();
    if (!isTimed && !comesUp(combat.blows, luck())) return false;
    past = (isBossTelegraph && loaned.shieldSlam && abilities.interrupt.bossSpellPct) || 1;
    const foe = attacker && !attacker.dead ? attacker : null;
    if (isTimed) {
      // Several blows that meet the same raised sword are one good parry.
      if (!combat.turned) combat.parries += 1;
      if (!combat.turned && foe && style.judgement?.parry) mark(foe, style.judgement.parry);
      if (!combat.turned && style.dazzle) for (const enemy of fight.enemiesNear('hero', style.dazzle.radius)) dazzle(enemy);
      Object.assign(combat, { turned: true, reward: style.reward.seconds });
      getState().actionCooldowns.attack = 0;
      healShare(style.reward.healPct, 'Parry');
    }
    emit('parried', { enemy: foe, isTimed });
    if (foe && parry) {
      if (parry.stun) fight.stun(foe, parry.stun);
      fight.damageEnemy(foe, parry.damage, { source: 'hero', slot: 'attack', ability: fight.abilityFor('attack') });
    }
    return past === 1;
  }
  // --- dazzled ------------------------------------------------------------------------

  function dazzle(enemy) {
    const { dazzle: rules } = getKit().style;
    if (!rules) return;
    now().dazzled[enemy.id] = rules.seconds;
    emit('dazzled', { enemy });
  }

  // True when whoever it is cannot see well enough to hit.
  function missesDazzled({ attacker }) {
    const { dazzle: rules } = getKit().style;
    const combat = now();
    if (!rules || !attacker || attacker.dead || !combat.dazzled[attacker.id]) return false;
    if (!comesUp(combat.blows + DAZZLE_OFFSET, rules.chance)) return false;
    emit('blinded', { enemy: attacker });
    healShare(rules.healPct, 'Shine');
    return true;
  }

  function pastSword() {
    const share = past;
    past = 1;
    return share;
  }

  // --- what a good parry earns -------------------------------------------------------

  // How many times as hard the next one hits, after several good parries in a row.
  function streakTimes() {
    const { streak } = getKit().style.reward ?? {};
    return streak ? 1 + streak.pct * Math.min(streak.most, Math.max(0, now().parries - 1)) : 1;
  }

  // What gets past a sword that is up still counts as parried.
  function hurtBy() {
    if (!isSwordUp()) now().parries = 0;
  }

  const canBreak = ({ range }) => fight.enemiesNear('hero', range).some((enemy) => isInterruptibleAttack(enemy.pendingEnemyAttack));

  // What key 1 is for once instead of its next move, or null. The Spell Breaker waits for
  // somebody who casts, and nobody needs a Perfect Blow when the next one is perfect anyway.
  function rewardMove() {
    const { reward, picked } = now();
    const { spellBreaker } = getKit().loaned;
    if (reward === 0 || !spellBreaker) return null;
    if (picked === 'perfect') return isExtra() ? null : picked;
    return picked === 'shieldSlam' || canBreak(spellBreaker) ? picked : null;
  }

  // Picks one of them, or the next one. It stays until something else is picked.
  function pickUse(use = PARRY_USES[(PARRY_USES.indexOf(now().picked) + 1) % PARRY_USES.length]) {
    if (!getKit().loaned.spellBreaker || !PARRY_USES.includes(use)) return false;
    now().picked = use;
    return true;
  }

  // The Shield Bash is on key 2, but a Duelist has these two in its place.
  function isShieldBlow(ability) {
    const { abilities, loaned } = getKit();
    return ability === (loaned.shieldSlam ?? abilities.interrupt) || ability === loaned.spellBreaker;
  }

  function released({ ability, slot, echo }) {
    const { spring } = getKit().style;
    if (spring && slot === 'attack' && !echo && (ability.id === 'stab' || ability.id === 'slash')) trySpring(springChance());
    const isReward = slot === 'attack' && !echo && now().taken?.isReward === true;
    if (isReward) now().reward = 0;
    const { answer } = passives();
    if (answer && (isReward || isShieldBlow(ability))) healShare(answer.healPct, 'Riposte');
  }

  // The blow that a good parry earned can reach everyone else in front, too.
  function followUp(cast, target) {
    const { heavy, reward } = getKit().style;
    if (!reward || !heavy?.reach || !now().taken?.isReward) return;
    const spot = heroSpot();
    const turn = turnToward(spot, positionOf(target));
    const others = fight.enemiesNear('hero', heavy.reach).filter((enemy) => enemy !== target && isAhead(spot, positionOf(enemy), turn, FRONT_DEGREES));
    // A shield blow counts those in timesFor() already.
    const scale = cast.ability.kind === 'perfect' ? (passives().answer?.times ?? 1) * streakTimes() : 1;
    judgeAll(cast, others, () => others.forEach((enemy) => fight.hit(cast, enemy, { scale, statuses: false })));
    emit('wide-answer', { reach: heavy.reach });
  }

  // For the first seconds of every fight, and for the dazzled ones, time goes by.
  function tick(delta) {
    const combat = now();
    for (const id in combat.dazzled) {
      combat.dazzled[id] -= delta;
      if (combat.dazzled[id] <= 1e-9) delete combat.dazzled[id];
    }
    const { entrance } = getKit().style;
    if (!entrance) return;
    const wasFighting = combat.inFight;
    combat.inFight = fight.living().some(({ awake }) => awake);
    if (!combat.inFight || wasFighting) return;
    combat.entrance = entrance.seconds;
    emit('grand-entrance', {});
  }

  function forget() {
    const combat = now();
    const { abilities, loaned, style } = getKit();
    if (!style.dazzle) combat.dazzled = {};
    if (!style.entrance) Object.assign(combat, { entrance: 0, inFight: false });
    if (!style.spring && combat.extra?.isSprung) combat.extra = null;
    if (!loaned.perfect) combat.extra = null;
    if (abilities.skill1?.kind !== 'moment') combat.moment = 0;
    if (!loaned.shieldSlam) Object.assign(combat, { swordUp: 0, reward: 0, parries: 0 });
  }

  return {
    canBreak: () => Boolean(getKit().loaned.spellBreaker) && canBreak(getKit().loaned.spellBreaker),
    MOVES: { perfect: strikePerfectly, moment: startMoment, parry: raiseSword },
    dazzle,
    followUp,
    forget,
    harderPct,
    hurtBy,
    isExtra,
    isParrying,
    isSafe: () => now().safe > 0,
    isSwordUp,
    lowerSword,
    meetBlow,
    missesDazzled,
    pastSword,
    pickUse,
    // What a grand entrance adds to all damage while it lasts.
    power: () => (now().entrance > 0 ? getKit().style.entrance?.pct ?? 0 : 0),
    released,
    rewardMove,
    streakTimes,
    tick,
    // How many times as hard this blow hits.
    timesFor(ability) {
      const { faith, heavy, reward } = getKit().style;
      const { taken } = now();
      let times = isShieldBlow(ability) ? (passives().answer?.times ?? 1) * (taken?.isReward ? streakTimes() : 1) : 1;
      if (faith && (ability.id === 'perfect' || ability.id === 'slam')) times *= 1 + faith.pct;
      // What a good parry earns, and only that.
      if (reward && heavy && taken?.isReward && ability.id === taken.move) times *= 1 + heavy.pct;
      return times;
    },
  };
}
