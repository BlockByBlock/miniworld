// How a Pack Leader fights, the first of the Beastmaster's three ways: they howl until the
// animals go wild. The others are in style-sniper.js and style-aqua.js. styles.js says which
// move comes next, and combat.js owns the rules of a single blow. No THREE, no DOM.

import { isActive } from './companions.js';
import { turnToward } from './lines.js';

// Animals that have gone wild live this many times as fast.
const WILD_HASTE = 2;
const WOLVES = ['wolf', 'secondWolf', 'thirdWolf'];
const HERD_SPEED = 17;
const HERD_SECONDS = 0.18;
const NEXT_HERD_SECONDS = 0.75;
// Animals that guard the hero are heard by enemies this close to them, if no skill says more.
const GUARD_REACH = 3.5;

export const createBeastmasterState = () => ({
  // Seconds in which the animals are wild, and the wolf is as big as a house.
  wild: 0,
  alpha: 0,
  // Everyone who fell since the animals went wild.
  wildKills: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createBeastmasterStyles({
  getState, getKit, positionOf, emit, fight, now, heroSpot, byId, castOf,
}) {
  const styleNow = () => getKit().style;
  const passives = () => getKit().passives;

  // --- Pack Leader -------------------------------------------------------------------

  // Every howl, whichever key it comes from.
  function goWild(seconds) {
    const combat = now();
    const { upAgain } = passives();
    combat.wild = Math.max(combat.wild, seconds);
    if (upAgain) {
      fight.healBeasts(upAgain.healPct);
      fight.raiseBeasts(upAgain.hpPct);
      if (upAgain.heroPct) fight.healHero(getState().playerMaxHp * upAgain.heroPct, 'Up Again');
    }
    emit('howl', { seconds: combat.wild, heals: Boolean(upAgain) });
  }

  // A whole herd runs through the room, the way the hero looks. A second one comes back.
  function stampede(cast, target) {
    const { ability } = cast;
    const hero = heroSpot();
    const turn = turnToward(hero, positionOf(target));
    for (let herd = 0; herd < ability.count; herd += 1) {
      const way = turn + herd * Math.PI;
      const along = (enemy) => {
        const { x, z } = positionOf(enemy);
        return (x - hero.x) * Math.sin(way) + (z - hero.z) * Math.cos(way);
      };
      const enemies = fight.living();
      const first = Math.min(...enemies.map(along), 0);
      const wait = HERD_SECONDS + herd * NEXT_HERD_SECONDS;
      // They reach whoever is first after `seconds`, and that one is this far ahead.
      emit('stampede', { ability, turn: way, seconds: wait, from: first, pace: HERD_SPEED });
      for (const enemy of enemies) fight.later('trampled', cast, wait + (along(enemy) - first) / HERD_SPEED, { targetId: enemy.id });
    }
  }

  function growWolf({ ability }) {
    now().alpha = ability.seconds;
    fight.raiseBeasts(1, WOLVES);
    emit('alpha', { ability });
  }
  const isAlpha = ({ kind }) => now().alpha > 0 && (kind === 'wolf' || (getKit().abilities.skill1?.wholePack === true && WOLVES.includes(kind)));

  // What comes with a bite. An enormous one is for everyone around.
  function bitten(companion, target) {
    if (!isAlpha(companion)) return;
    const cast = castOf({ slot: 'skill1' });
    const { radius } = cast.ability;
    emit('alpha-bite', { companion, target, radius });
    for (const enemy of fight.enemiesNear(target, radius)) fight.hit(cast, enemy, { tick: true });
  }

  // How much harder a bite is for this one.
  function biteTimes(target) {
    const { bloodScent, neverEnough } = passives();
    let times = 1;
    if (bloodScent && target.hp < target.maxHp * bloodScent.below) times *= bloodScent.times;
    if (neverEnough && now().wild > 0) times *= 1 + neverEnough.wildPct + neverEnough.harderPct * now().wildKills;
    return times;
  }

  // --- time goes by --------------------------------------------------------------------

  function tick() {
    const combat = now();
    if (combat.wild === 0) combat.wildKills = 0;
  }

  // --- together ----------------------------------------------------------------------

  const MOVES = {
    howl: ({ ability }) => goWild(ability.seconds),
    stampede,
    alpha: growWolf,
  };

  const EVENTS = {
    trampled(cast, { targetId }) {
      const target = byId(targetId);
      if (!target) return;
      emit('trampled', { target });
      fight.hit(cast, target);
    },
  };

  function killed() {
    const combat = now();
    const { neverEnough } = passives();
    if (!neverEnough || combat.wild <= 0) return;
    combat.wildKills = Math.min(neverEnough.most, combat.wildKills + 1);
    combat.wild += neverEnough.seconds;
    if (neverEnough.healPct) {
      fight.healBeasts(neverEnough.healPct);
      fight.healHero(getState().playerMaxHp * neverEnough.healPct, 'Never Enough');
    }
  }

  function forget() {
    const combat = now();
    const { abilities } = getKit();
    if (abilities.skill1?.kind !== 'alpha') combat.alpha = 0;
  }

  return {
    EVENTS,
    MOVES,
    biteTimes,
    bitten,
    forget,
    goWild,
    // How fast the animals live.
    beastHaste: () => (now().wild > 0 ? WILD_HASTE : 1),
    // Within this distance of an animal, enemies care for nobody else.
    guardReach: () => Math.max(passives().wall?.reach ?? 0, styleNow().guarded ? styleNow().companion?.reach ?? GUARD_REACH : 0),
    // Together they also keep some harm away.
    armorPct: () => {
      const { wall } = passives();
      return wall?.shelterPct && getState().companions.some(isActive) ? wall.shelterPct : 0;
    },
    isAlpha,
    // One that cannot be brought down while it is as big as a house.
    isUnhurt: isAlpha,
    killed,
    tick,
  };
}
