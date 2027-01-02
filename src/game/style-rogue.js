// What all three ways of a Rogue share: getting behind somebody at once, the Cheap Steal,
// Nightshade with its poison, and the smoke that a skill makes of it. Each way has a file of
// its own: style-dancer.js, style-shadow.js, and style-assassin.js. styles.js says which move
// comes next, and combat.js owns the rules of a single blow. No THREE, no DOM.

import { packDrafts } from './gear.js';
import { distanceBetween, isAhead, pointAlong, turnToward } from './lines.js';

// How close to somebody the hero comes out of a leap.
export const BESIDE = 1.3;
// A little further out, so that somebody who goes all around an enemy can be seen.
const AROUND = 1.7;
// Nightshade belongs to the Cheap Steal for this long.
export const CHEAP_SECONDS = 2;
// The third hit of each way. Many skills come with it, whichever it is.
const THIRD_HITS = new Set(['risingSpin', 'backstab', 'savage']);
export const isThirdHit = (ability) => THIRD_HITS.has(ability?.kind);

// "A share of the time" without rolling dice, like comesUp() in styles.js. There, something
// rarer than half the time never comes twice in a row. Here it can, as chains need it to.
export const byLuck = (count, chance) => (count * count * 0.6180339887 + count * 0.4142135624) % 1 < chance;

export const createRogueState = () => ({
  // Whoever the last Cheap Steal stunned, and for how long Nightshade bursts from them.
  cheapId: null,
  cheapTimer: 0,
  // Times there was a draft to steal.
  thefts: 0,
  // Smoke on the floor, { x, z, radius, left }.
  smokes: [],
  // Blows that came at the hero in the smoke.
  blindBlows: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createRogueStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId, comesUp,
}) {
  const passives = () => getKit().passives;

  // --- at once somewhere else --------------------------------------------------------

  // The free floor beside somebody, on the near side or on the far one.
  function spotBeside(target, { isBehind = false } = {}) {
    const turn = turnToward(heroSpot(), positionOf(target));
    const { x, z } = pointAlong(positionOf(target), isBehind ? turn : turn + Math.PI, BESIDE);
    return field.freeSpot(x, z);
  }

  // Not a step: whatever stands in between does not matter.
  function blinkTo({ x, z }, target = null) {
    const from = heroSpot();
    field.blinkHero(x, z);
    if (target) field.turnHero(turnToward({ x, z }, positionOf(target)));
    emit('blinked', { from, to: { x, z } });
  }

  // To another side of somebody, in the middle of an ultimate.
  function circle(target, turn) {
    const from = heroSpot();
    const aim = pointAlong(positionOf(target), turn, AROUND);
    const to = field.freeSpot(aim.x, aim.z);
    field.blinkHero(to.x, to.z);
    field.turnHero(turnToward(to, positionOf(target)));
    emit('circled', { from, to, target });
  }

  // --- who an ability picks ------------------------------------------------------------

  const weightOf = ({ boss, champion, tough }) => (boss ? 3 : champion ? 2 : tough ? 1 : 0);
  const heaviest = (enemies) => enemies.reduce((best, enemy) => (
    !best || weightOf(enemy) > weightOf(best) || (weightOf(enemy) === weightOf(best) && enemy.maxHp > best.maxHp) ? enemy : best), null);

  // Some look for somebody else than whoever is closest. `near` is everyone within reach.
  // Undefined leaves the choice to combat.js.
  function choose({ kind }, near) {
    const awake = near.filter((enemy) => enemy.awake);
    if (kind === 'cheapSteal') return heaviest(awake.length > 0 ? awake : near) ?? undefined;
    if (kind === 'nightshade' && now().cheapTimer > 0) return near.find(({ id }) => id === now().cheapId);
    // Nobody is woken up for this.
    if (kind === 'assassinate' && near.length > 0 && awake.length === 0) return null;
    return undefined;
  }

  // --- key 2 and key 3 -------------------------------------------------------------------

  function stealDraft(target, chance) {
    // There is nothing to take from straw.
    if (target.isPracticeDummy) return;
    now().thefts += 1;
    if (byLuck(now().thefts, chance) && packDrafts(getState(), 1) > 0) emit('draft-stolen', { target });
  }

  const MOVES = {
    cheapSteal(cast, target) {
      blinkTo(spotBeside(target, { isBehind: true }), target);
      Object.assign(now(), { cheapId: target.id, cheapTimer: CHEAP_SECONDS });
      emit('cheap-steal', { ability: cast.ability, target });
      stealDraft(target, cast.ability.draftChance);
      fight.hit(cast, target);
    },
    nightshade(cast, target) {
      const { ability } = cast;
      const combat = now();
      const stunned = combat.cheapTimer > 0 ? byId(combat.cheapId) : null;
      const center = { x: positionOf(stunned ?? target).x, z: positionOf(stunned ?? target).z };
      const turn = turnToward(heroSpot(), positionOf(target));
      const caught = stunned ? fight.enemiesNear(stunned, ability.burst.radius)
        : fight.enemiesNear('hero', ability.range).filter((enemy) => enemy === target || isAhead(heroSpot(), positionOf(enemy), turn, ability.arcDegrees));
      combat.cheapTimer = 0;
      emit('nightshade', { ability, turn, center, isBurst: stunned !== null, radius: stunned ? ability.burst.radius : ability.mist.radius });
      for (const enemy of caught) fight.hit(cast, enemy, stunned ? { blow: ability.burst } : {});
      fight.placeZone(cast, center, { part: stunned ? 'cloud' : 'mist', turn });
      laySmoke(center, stunned ? ability.cloud.radius : ability.mist.radius);
      // So the hero can always be in it as well.
      laySmoke(heroSpot());
    },
  };

  // --- smoke -----------------------------------------------------------------------------

  function laySmoke({ x, z }, radius = 0) {
    const { smoke } = passives();
    if (!smoke) return;
    const cloud = { x, z, radius: Math.max(radius, smoke.radius), left: smoke.seconds };
    now().smokes.push(cloud);
    emit('smoke', { ...cloud, seconds: smoke.seconds });
  }

  const isInSmoke = (entity) => now().smokes.some((smoke) => distanceBetween(positionOf(entity), smoke) <= smoke.radius);

  // Whoever stands in it can hardly see who they strike at. What is marked on the floor needs
  // no eyes.
  function meetBlow({ attacker, isMark }) {
    const { smoke } = passives();
    if (!smoke || isMark || !attacker || attacker.dead || !isInSmoke(attacker)) return false;
    now().blindBlows += 1;
    if (!comesUp(now().blindBlows, attacker.boss ? smoke.bossMiss : smoke.miss)) return false;
    emit('missed-in-smoke', { enemy: attacker });
    return true;
  }

  function tick(delta) {
    const combat = now();
    if (combat.smokes.length === 0) return;
    for (const smoke of combat.smokes) smoke.left -= delta;
    combat.smokes = combat.smokes.filter(({ left }) => left > 0);
  }

  function forget() {
    if (!passives().smoke) now().smokes = [];
  }

  return { MOVES, blinkTo, choose, circle, forget, isInSmoke, laySmoke, meetBlow, spotBeside, tick };
}
