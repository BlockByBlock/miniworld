// How a Knight fights as a Bastion: a wall that builds up Counterforce in a fight, faster in
// the middle of a crowd, and slams all of it into the floor. styles.js says which move comes
// next, and combat.js owns the rules of a single blow. No THREE, no DOM.

import { distanceBetween, isAhead } from './lines.js';

const GIANT_SIZE = 1.45;
// The echo of a bash comes this long after it.
const ECHO_SECONDS = 0.16;
const LEAST_ECHO = 0.05;

export const createBastionState = () => ({
  // How much Counterforce is in the shield, from 0 to 1.
  force: 0,
  // Seconds in which the hero is made of iron, and until more soldiers can come.
  giant: 0,
  soldierWait: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createBastionStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, dazzle, judgeAll,
}) {
  const styleNow = () => getKit().style;
  const passives = () => getKit().passives;
  const isGiant = () => now().giant > 0;

  // --- the shield --------------------------------------------------------------------

  // How full it is, from 0 to 1.
  const filled = () => (styleNow().shield ? now().force : 0);
  const isFull = () => filled() >= 1;
  const tauntOf = (enemy) => (enemy?.angryTimer > 0 ? styleNow().taunt : null);

  // It fills by itself for as long as somebody fights, and never from a blow.
  function tick(delta) {
    const { shield } = styleNow();
    if (!shield || isFull() || !fight.living().some(({ awake }) => awake)) return;
    const crowd = fight.enemiesNear('hero', shield.radius).filter(({ awake }) => awake)
      .reduce((sum, enemy) => sum + (tauntOf(enemy)?.counts ?? 1), 0);
    const combat = now();
    combat.force = Math.min(1, combat.force + delta * (shield.fills + shield.crowd * Math.min(shield.most, crowd)) * (1 + (shield.faster ?? 0)));
    if (combat.force === 1) emit('shield-full');
  }

  // The move that comes next, or null when the shield has no say in it: bashes until it is
  // full, and nothing but slams for a giant.
  function comingMove(step) {
    if (isGiant()) return 'giantSlam';
    if (!styleNow().shield) return null;
    if (isFull()) return 'slam';
    return step === 1 ? 'bash2' : 'bash1';
  }

  // Nothing is spent when nobody is there.
  function slam(cast) {
    const { ability } = cast;
    const isLast = ability.kind === 'giant';
    const isOwn = ability.id === 'slam';
    const blow = isLast ? ability.crash : ability;
    const { faith, shield, taunt, willOfIron } = styleNow();
    const near = fight.enemiesNear('hero', blow.radius);
    emit('slam', { ability, radius: blow.radius, share: isOwn || isLast ? 1 : 0.4, isOwn, isLast });
    if (near.length === 0) return;
    let dealt = 0;
    judgeAll(cast, near, () => {
      for (const enemy of near) {
        const isBig = enemy.boss || (enemy.champion && willOfIron?.champions);
        if (taunt) fight.anger(enemy, taunt);
        dazzle(enemy);
        dealt += fight.hit(cast, enemy, { blow, scale: isBig ? 1 + (willOfIron?.pct ?? 0) : 1 });
      }
    });
    if (isOwn && faith) {
      fight.healHero(Math.min(dealt * faith.mendPct, getState().playerMaxHp * faith.most), 'Strong Faith');
      emit('faith', {});
    }
    if (isOwn) now().force = shield.keeps ?? 0;
  }

  const isBash = ({ id }) => id === 'bash1' || id === 'bash2';

  // Every bash is followed by a push from the shield.
  function struck(enemy, lost, { source, ability, tick: isSmall }) {
    const share = filled();
    if (source !== 'hero' || isSmall || share < LEAST_ECHO || !isBash(ability)) return;
    fight.later('echo-blow', { slot: 'attack', move: ability.id, power: 1 }, ECHO_SECONDS, { targetId: enemy.id, scale: share * styleNow().shield.echoPct });
  }

  function echo(cast, { targetId, scale }) {
    const enemy = fight.living().find(({ id }) => id === targetId);
    if (!enemy) return;
    emit('echo-blow', { enemy });
    fight.hit(cast, enemy, { scale, statuses: false, tick: true });
  }

  // How much of its pace is left to an enemy that stands against the force.
  function paceOf(enemy) {
    const { shield } = styleNow();
    if (!shield || distanceBetween(heroSpot(), positionOf(enemy)) > shield.radius) return 1;
    return 1 - shield.slowPct * filled();
  }

  // --- a giant of iron ---------------------------------------------------------------

  function becomeGiant(cast) {
    const { ability } = cast;
    now().giant = ability.seconds;
    emit('giant', { ability });
    fight.later('giant-falls', cast, ability.seconds);
  }

  // --- a blow against the hero -------------------------------------------------------

  // The shield is in front, or all around but for the back.
  function behindShield({ attacker, origin = attacker && positionOf(attacker) }) {
    const { shieldUp } = passives();
    return shieldUp && origin && isAhead(heroSpot(), origin, field.heroTurn(), shieldUp.degrees) ? 1 - shieldUp.pct : 1;
  }

  function hurtBy() {
    const { playerHp, playerMaxHp } = getState();
    const { reinforcement } = passives();
    const combat = now();
    if (!reinforcement || combat.soldierWait > 0 || playerHp <= 0 || playerHp >= playerMaxHp * reinforcement.below) return;
    combat.soldierWait = reinforcement.wait;
    for (let index = 0; index < reinforcement.count; index += 1) fight.callBeast(reinforcement.kind, reinforcement.seconds);
    emit('soldiers', { count: reinforcement.count });
  }

  // Some of a blow goes back to whoever struck it.
  function answer(attacker, { whole, isMark = false }) {
    const { reflection } = styleNow();
    if (!reflection || isMark) return;
    const back = whole * reflection.pct;
    const isWide = Boolean(reflection.radius) && filled() >= reflection.from;
    const others = isWide ? fight.enemiesNear('hero', reflection.radius).filter((enemy) => enemy !== attacker) : [];
    if (reflection.healPct) fight.healHero(getState().playerMaxHp * reflection.healPct, 'Reflection');
    emit('reflected', { enemy: attacker, radius: isWide ? reflection.radius : 0 });
    for (const enemy of [attacker, ...others]) {
      fight.damageEnemy(enemy, back, { source: 'hero', slot: 'attack', ability: fight.abilityFor('attack'), tick: true });
    }
  }

  function forget() {
    const combat = now();
    const { abilities, style } = getKit();
    if (!style.shield) combat.force = 0;
    if (abilities.skill2?.kind !== 'giant') combat.giant = 0;
  }

  return {
    EVENTS: { 'giant-falls': slam, 'echo-blow': echo },
    MOVES: { slam, giant: becomeGiant },
    answer,
    armorPct: () => 1 - (1 - (passives().thickPlates?.pct ?? 0)) * (1 - (styleNow().shield?.armorPct ?? 0) * filled()),
    behindShield,
    // The fuller the shield, the harder a bash.
    bonusFor: (ability) => (isBash(ability) ? (styleNow().heavy?.pct ?? 0) * filled() : 0),
    comingMove,
    filled,
    forget,
    hurtBy,
    isSafe: isGiant,
    paceOf,
    size: () => (isGiant() ? GIANT_SIZE : 1),
    struck,
    tick,
    weaknessOf: (attacker) => tauntOf(attacker)?.weakPct ?? 0,
  };
}
