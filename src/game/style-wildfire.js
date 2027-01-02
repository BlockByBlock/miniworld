// A Wildfire in the hands of a Mage who does not fight with fire: the third press of key 1
// lights one enemy, and from there it runs through the crowd by itself, ring by ring.
// combat.js owns the rules of a single blow. No THREE, no DOM.

const EPSILON = 1e-9;

export const createWildfireState = () => ({
  // The fires that still burn somebody: { id, in, burnt }, with the seconds until the next beat
  // and the ids of everyone it has lit. Who burns, and in which of them, is on the enemies.
  fires: [],
  fireCount: 0,
  // How often a fire has hurt somebody, which settles how hard it does the next time.
  burnCount: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createWildfireStyles({ getKit, emit, fight, now, castOf, spread }) {
  const rules = () => getKit().passives.wildfire;
  const burnsIn = ({ ablaze, fireId }, fire) => ablaze > 0 && fireId === fire.id;

  function light(enemy, fire) {
    Object.assign(enemy, { ablaze: rules().beats, fireId: fire.id });
    fire.burnt.push(enemy.id);
  }

  // When the blow that lights them has killed them, it is whoever stood closest. Whoever burns
  // already has enough of it.
  function ignite(target) {
    if (!rules() || !target) return;
    const enemy = target.dead ? fight.enemiesNear(target, rules().radius)[0] : target;
    if (!enemy || enemy.ablaze > 0) return;
    const combat = now();
    combat.fireCount += 1;
    const fire = { id: combat.fireCount, in: rules().every, burnt: [] };
    combat.fires.push(fire);
    light(enemy, fire);
    emit('set-ablaze', { enemy });
  }

  // Everyone in it is hurt, and everyone near them catches it. They pass it on with the next
  // beat, and nobody burns twice in the same fire.
  function beat(fire) {
    const { radius, least, most } = rules();
    const burning = fight.living().filter((enemy) => burnsIn(enemy, fire));
    const caught = new Map();
    // It counts as the first move of key 1. A Rewind would not remember what it did itself.
    const cast = castOf({ slot: 'attack', move: getKit().chain[0].id });
    for (const from of burning) {
      for (const enemy of fight.enemiesNear(from, radius, from)) {
        if (!(enemy.ablaze > 0) && !fire.burnt.includes(enemy.id) && !caught.has(enemy)) caught.set(enemy, from);
      }
    }
    for (const enemy of burning) {
      now().burnCount += 1;
      const share = spread(now().burnCount);
      const between = (field) => least[field] + (most[field] - least[field]) * share;
      enemy.ablaze -= 1;
      fight.hit(cast, enemy, { blow: { damage: between('damage'), wardenDamage: between('wardenDamage') }, tick: true, statuses: false });
    }
    if (burning.length > 0) emit('wildfire', { enemies: burning });
    for (const [enemy, from] of caught) {
      if (enemy.dead) continue;
      emit('fire-jumps', { from, to: enemy });
      light(enemy, fire);
    }
  }

  function tick(delta) {
    const combat = now();
    if (combat.fires.length === 0 || !rules()) return;
    for (const fire of combat.fires) {
      fire.in -= delta;
      if (fire.in > EPSILON) continue;
      fire.in += rules().every;
      beat(fire);
    }
    combat.fires = combat.fires.filter((fire) => fight.living().some((enemy) => burnsIn(enemy, fire)));
  }

  function forget() {
    if (rules()) return;
    now().fires = [];
    for (const enemy of fight.living()) enemy.ablaze = 0;
  }

  return { forget, ignite, tick };
}
