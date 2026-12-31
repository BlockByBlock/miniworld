// How a Knight fights as a Bastion: a wall that keeps every blow against it in its shield,
// and slams all of them into the floor. styles.js says which move comes next, and combat.js
// owns the rules of a single blow. No THREE, no DOM.

import { isAhead } from './lines.js';

const GIANT_SIZE = 1.45;

export const createBastionState = () => ({
  // The damage that is in the shield, and the blows that make the next hit heavier.
  stored: 0,
  weight: 0,
  // Seconds in which the hero is made of iron, and until more soldiers can come.
  giant: 0,
  soldierWait: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createBastionStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot,
}) {
  const styleNow = () => getKit().style;
  const passives = () => getKit().passives;
  const isGiant = () => now().giant > 0;

  // --- the shield --------------------------------------------------------------------

  const room = () => getState().playerMaxHp * (styleNow().shield?.holds ?? 0);
  const isFull = () => room() > 0 && now().stored >= room() - 0.5;
  // How full it is, from 0 to 1.
  const filled = () => (room() > 0 ? Math.min(1, now().stored / room()) : 0);
  const isAngry = (enemy) => enemy?.angryTimer > 0;
  const tauntOf = (enemy) => (isAngry(enemy) ? styleNow().taunt : null);

  // `whole` is what a blow would have done to somebody without any armor. The marks on the
  // floor can be left, so nothing of them goes into it.
  function fill(whole, { attacker, isMark = false }) {
    const { heavy, shield } = styleNow();
    if (!shield || !attacker || isMark) return;
    const combat = now();
    const wasFull = isFull();
    // Whoever is angry hits more weakly, and it still counts in full.
    const blow = whole / (1 - (tauntOf(attacker)?.weakPct ?? 0));
    combat.stored = Math.min(room(), combat.stored + blow * shield.pct);
    if (heavy) combat.weight = Math.min(heavy.most, combat.weight + 1);
    emit('shield-filled', { share: filled(), isFull: isFull() && !wasFull });
  }

  // Everything in it goes to everyone around. It stays inside when nobody is there.
  function letGo(cast, blow, { radius, isLast = false }) {
    const combat = now();
    const { shield, taunt, willOfIron } = styleNow();
    const near = fight.enemiesNear('hero', radius);
    const share = filled();
    const { stored } = combat;
    const back = stored * (shield?.back ?? 1);
    emit('slam', { ability: cast.ability, radius, share, isLast });
    if (near.length === 0) return;
    for (const enemy of near) {
      const isBig = enemy.boss || (enemy.champion && willOfIron?.champions);
      const times = isBig ? 1 + (willOfIron?.pct ?? 0) : 1;
      if (taunt) fight.anger(enemy, taunt);
      fight.hit(cast, enemy, { blow, scale: times, plus: back * times });
    }
    if (isGiant() && !isLast) return;
    combat.stored = stored * (shield?.keeps ?? 0);
  }

  const slam = (cast) => letGo(cast, cast.ability, cast.ability);

  // How much harder the next hit is for the blows since the last one.
  function takeWeight() {
    const combat = now();
    const { weight } = combat;
    combat.weight = 0;
    const { heavy } = styleNow();
    if (!heavy || weight === 0) return 1;
    emit('heavy-hit', { count: weight });
    return 1 + heavy.pct * weight;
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
    const isWide = Boolean(reflection.radius) && isFull();
    const others = isWide ? fight.enemiesNear('hero', reflection.radius).filter((enemy) => enemy !== attacker) : [];
    emit('reflected', { enemy: attacker, radius: isWide ? reflection.radius : 0 });
    for (const enemy of [attacker, ...others]) {
      fight.damageEnemy(enemy, back, { source: 'hero', slot: 'attack', ability: fight.abilityFor('attack'), tick: true });
    }
  }

  function forget() {
    const combat = now();
    const { abilities, style } = getKit();
    combat.stored = Math.min(combat.stored, room());
    if (!style.heavy) combat.weight = 0;
    if (abilities.skill2?.kind !== 'giant') combat.giant = 0;
  }

  return {
    EVENTS: {
      'giant-falls': (cast) => letGo(cast, cast.ability.crash, { ...cast.ability.crash, isLast: true }),
    },
    MOVES: { slam, giant: becomeGiant },
    answer,
    armorPct: () => passives().thickPlates?.pct ?? 0,
    behindShield,
    fill,
    filled,
    forget,
    hurtBy,
    isSafe: isGiant,
    // Whoever is angry gets ready for the next blow faster, and all of them are weaker.
    restPaceOf: (enemy) => 1 + (tauntOf(enemy)?.hastePct ?? 0),
    size: () => (isGiant() ? GIANT_SIZE : 1),
    takeWeight,
    weaknessOf: (attacker) => tauntOf(attacker)?.weakPct ?? 0,
  };
}
