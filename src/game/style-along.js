// What some skills of the third row do for a Berserker who fights in another way: a move that
// comes along by itself after the third press of key 1. style-berserker.js has the moves, and
// combat.js owns the rules of a single blow. No THREE, no DOM.

// So soon after the third press, when its own blow can be seen to have landed.
const ALONG_SECONDS = 0.2;
// The third press of each way to fight. What follows after a jump or a Recall is none.
const THIRD_PRESS = new Set(['bloodfeast', 'recall', 'jump']);

// `core` is what styles.js shares with every hero's styles, and `use` does one of their moves.
export function createAlongStyles({
  getKit, positionOf, emit, fight, heroSpot, use,
}) {
  function followUp(cast, target) {
    const { comesAlong } = getKit().style;
    if (!comesAlong || !target || !THIRD_PRESS.has(cast.ability.id)) return;
    const { x, z } = positionOf(target);
    for (const move of Object.keys(comesAlong)) fight.later('comes-along', { ...cast, move }, ALONG_SECONDS, { x, z });
  }

  // Whoever has the smallest share of their health left, and the closest of those.
  function hurtWorst(range) {
    const leftOf = ({ hp, maxHp }) => hp / maxHp;
    return fight.enemiesNear('hero', range).filter(({ awake }) => awake)
      .reduce((worst, enemy) => (worst && leftOf(worst) <= leftOf(enemy) ? worst : enemy), null);
  }

  function comeAlong(cast, { x, z }) {
    const { ability } = cast;
    if (ability.kind === 'zone') {
      // The floor shakes where the enemy was, even if they have fallen, or around the hero.
      emit('comes-along', { ability });
      fight.placeZone(cast, ability.at === 'target' ? { x, z } : heroSpot());
      return;
    }
    const target = hurtWorst(ability.range);
    if (!target) return;
    emit('comes-along', { ability });
    use(cast, target);
  }

  return {
    EVENTS: { 'comes-along': comeAlong },
    followUp,
    // Whatever is still to come goes with the skill, see lasting.js.
    forget() {},
  };
}
