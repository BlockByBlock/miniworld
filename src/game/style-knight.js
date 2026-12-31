// How a Knight fights as a Duelist, who looks for the one perfect blow. A Bastion is in
// style-bastion.js, and a Paladin in style-paladin.js. styles.js says which move comes
// next, and combat.js owns the rules of a single blow. No THREE, no DOM.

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
});

// `core` is what styles.js shares with every hero's styles.
export function createKnightStyles({
  getState, getKit, emit, fight, now, comesUp,
}) {
  const passives = () => getKit().passives;
  const healShare = (share, source) => { if (share) fight.healHero(getState().playerMaxHp * share, source); };

  function keepSafe(seconds) {
    const combat = now();
    combat.safe = Math.max(combat.safe, seconds);
    emit('safe', { seconds });
  }

  const isExtra = () => Boolean(getKit().loaned.perfect) && (now().extra !== null || now().moment > 0);
  const harderPct = () => (now().extra?.harderPct ?? 0) + (now().moment > 0 ? getKit().abilities.skill1?.harderPct ?? 0 : 0);

  // Always the weak spot. It ends whoever is nearly beaten.
  function strikePerfectly(cast, target) {
    const { encore, finisher, perfectDefense } = passives();
    const combat = now();
    const { harderPct: harder = 0, isExtra: wasExtra } = combat.taken ?? {};
    if (wasExtra) combat.extra = null;
    const isBig = target.boss || target.tough;
    const isLast = Boolean(finisher) && target.hp < target.maxHp * finisher.below;
    emit('perfect', { ability: cast.ability, target, isLast });
    fight.hit(cast, target, {
      scale: (1 + harder) * (isLast && isBig ? finisher.times : 1), atLeast: isLast && !isBig ? target.hp : 0,
    });
    if (perfectDefense) {
      keepSafe(perfectDefense.seconds);
      healShare(perfectDefense.healPct, 'Perfect Defense');
    }
    combat.encores = target.dead ? combat.encores + 1 : 0;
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

  // True when it is turned aside.
  function meetBlow({ attacker }) {
    const combat = now();
    const { answer, parry } = passives();
    if (!parry || !comesUp(combat.blows, parry.chance)) return false;
    const foe = attacker && !attacker.dead ? attacker : null;
    emit('parried', { enemy: foe });
    if (parry.stun && foe) fight.stun(foe, parry.stun);
    if (foe) fight.damageEnemy(foe, parry.damage, { source: 'hero', slot: 'attack', ability: fight.abilityFor('attack') });
    if (answer) {
      combat.extra = { harderPct: answer.harderPct };
      healShare(answer.healPct, 'Riposte');
    }
    return true;
  }

  function forget() {
    const combat = now();
    const { abilities, loaned } = getKit();
    if (!loaned.perfect) combat.extra = null;
    if (abilities.skill1?.kind !== 'moment') combat.moment = 0;
  }

  return {
    MOVES: { perfect: strikePerfectly, moment: startMoment },
    forget,
    harderPct,
    isExtra,
    isSafe: () => now().safe > 0,
    meetBlow,
  };
}
