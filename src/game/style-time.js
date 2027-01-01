// The Mage's way to fight with time: Rewind makes what has happened happen again, and the
// hero can jump ahead to what is still to come. styles.js says which move comes next, and
// combat.js owns the rules of a single blow. No THREE, no DOM.

import { getUp } from './companions.js';
import { distanceBetween } from './lines.js';

const EPSILON = 1e-9;
// How often the hero looks who is near.
const LOOK_SECONDS = 0.1;
// Blows are remembered in slices of time this long, and none for longer than this.
const SLICE_SECONDS = 0.25;
const LONGEST_MEMORY = 24;
// All that a jump ahead does lands within this, while everybody else stands still.
export const JUMP_SECONDS = 0.55;
// How long after the hero a past self throws, and how far to the side it stands.
const SELF_SECONDS = 0.2;
const SELF_ASIDE = 1.1;

export const createTimeState = () => ({
  // Seconds the run has taken.
  clock: 0,
  // When the hero looks around again, and how many enemies are close enough to lose some of
  // their time.
  stealIn: 0,
  thieved: 0,
  // Health the hero has lost, { at, amount }.
  losses: [],
  // How often time was turned back in this fight.
  rewinds: 0,
  // The jump ahead that is under way: { slot, targetId, x, z, blows, next, every, in }.
  ahead: null,
});

// `core` is what styles.js shares with every hero's styles.
export function createTimeStyles({ getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId }) {
  const passives = () => getKit().passives;
  const healShare = (share, source) => { if (share) fight.healHero(getState().playerMaxHp * share, source); };

  // --- back in time ------------------------------------------------------------------

  const knowsRewind = () => Boolean(getKit().style.moves?.rewind);

  function note(list, amount) {
    const { clock } = now();
    const at = Math.floor(clock / SLICE_SECONDS) * SLICE_SECONDS;
    if (list.at(-1)?.at === at) list.at(-1).amount += amount;
    else list.push({ at, amount });
    while (list[0].at < clock - LONGEST_MEMORY) list.shift();
  }
  const sumSince = (list, since) => list.reduce((sum, { at, amount }) => (at > since - SLICE_SECONDS ? sum + amount : sum), 0);

  // Since when a Rewind repeats what has happened. It remembers more each time, as long as the
  // fight goes on.
  function memoryFrom({ seconds, learns: { seconds: gained = 0, most = 0 } = {} }) {
    const { clock, rewinds } = now();
    return clock - seconds - (passives().rewind?.moreSeconds ?? 0) - Math.min(most, gained * rewinds);
  }
  const repeatOn = ({ past }, from) => sumSince(past, from) * (1 + (passives().rewind?.harderPct ?? 0));

  // All of it once more: what the hero did to them, and what they did to the hero.
  function rewind(cast) {
    const { ability } = cast;
    const { undoPct = 0, healPct = 0, paybackPct = 0, still, expose } = passives().rewind ?? {};
    const combat = now();
    const from = memoryFrom(ability);
    combat.rewinds += 1;
    const lost = sumSince(combat.losses, from);
    const enemies = fight.living();
    // Worked out before anybody falls.
    const again = enemies.map((enemy) => (repeatOn(enemy, from) + lost * paybackPct) * cast.power);
    emit('rewind', { ability, enemies, again });
    healShare(healPct, 'Undo');
    if (undoPct) {
      fight.healHero(lost * undoPct, 'Undo');
      combat.losses = [];
    }
    borrowTime();
    leaveSelf();
    const { warmRewind } = passives();
    if (warmRewind) warmBy(enemies, warmRewind);
    enemies.forEach((enemy, index) => {
      if (still && !enemy.dead) fight.stun(enemy, still);
      const burnt = (enemy.boss ? warmRewind?.wardenDamage : warmRewind?.damage) ?? 0;
      fight.hit(cast, enemy, { plus: again[index] + burnt * cast.power, blow: { ...ability, expose } });
    });
  }

  // A Warm Heart gets a spark back from everybody a Rewind hits.
  function warmBy(enemies, { healPct }) {
    for (const enemy of enemies) emit('warm-spark', { enemy });
    // Less than a point each, so they are counted together and what is left over is kept.
    fight.trickle(getState().playerMaxHp * healPct * enemies.length, 'Warm Heart');
  }

  // Undo without a Rewind: part of a heavy blow comes back at once, now and then.
  function undoHeavy(amount, attacker) {
    const { undoBlow } = passives();
    const { playerHp, playerMaxHp } = getState();
    if (!undoBlow || now().undoWait > 0 || playerHp <= 0 || amount <= playerMaxHp * undoBlow.above) return;
    const { share, wait, healPct = 0, paybackPct = 0 } = undoBlow;
    now().undoWait = wait;
    emit('undone', {});
    fight.healHero(amount * share + playerMaxHp * healPct, 'Undo');
    if (!paybackPct || !attacker || attacker.dead) return;
    emit('paid-back', { enemy: attacker });
    fight.damageEnemy(attacker, amount * paybackPct, { source: 'hero', slot: 'attack', ability: fight.abilityFor('attack'), tick: true });
  }

  // Everything but key 1 has waited for a while already.
  function borrowTime() {
    const { borrowed } = passives();
    if (!borrowed) return;
    for (const slot of Object.keys(getState().actionCooldowns)) if (slot !== 'attack') fight.sooner(slot, borrowed.seconds);
    healShare(borrowed.healPct, 'Borrowed Time');
  }

  // --- the past self -----------------------------------------------------------------

  // There is only ever one. The next Rewind brings it to where the hero is by then.
  function leaveSelf() {
    const { secondSelf } = passives();
    if (!secondSelf || getState().playerHp <= 0) return;
    let self = getState().companions.find(({ kind }) => kind === secondSelf.kind);
    if (self) {
      getUp(self);
      self.remaining = secondSelf.seconds;
      fight.standUp(self);
    } else {
      self = fight.callBeast(secondSelf.kind, secondSelf.seconds);
    }
    // Beside the hero, seen from whoever is closest, unless there is a wall.
    const hero = heroSpot();
    const [enemy] = fight.enemiesNear('hero', Infinity);
    const { x, z } = enemy ? positionOf(enemy) : { x: hero.x, z: hero.z + 1 };
    const distance = Math.hypot(x - hero.x, z - hero.z) || 1;
    field.putCompanion(self, hero.x, hero.z);
    field.runCompanion(self, ((z - hero.z) / distance) * SELF_ASIDE, (-(x - hero.x) / distance) * SELF_ASIDE);
    emit('self-stands', { companion: self });
  }

  // After every press of key 1.
  function followUp(cast, target) {
    if (passives().secondSelf && cast.ability.kind === 'bolt') fight.later('self-throws', cast, SELF_SECONDS, { targetId: target?.id ?? null });
  }

  // --- ahead of time -----------------------------------------------------------------

  // Every blow of key 1 that fits into so many seconds, beginning with the one that comes next.
  function blowsWithin(seconds) {
    const { chain } = getKit();
    const blows = [];
    for (let left = seconds, step = now().step; left > EPSILON; step += 1) {
      const move = chain[step % chain.length];
      blows.push(move.id);
      left -= fight.cooldownFor('attack', move);
    }
    return blows;
  }

  function jumpAhead({ slot, ability }, target) {
    const { x, z } = positionOf(target);
    const blows = blowsWithin(ability.seconds);
    // Whatever anybody was about to do is long over.
    for (const enemy of fight.living()) fight.breakAttack(enemy);
    now().ahead = { slot, targetId: target.id, x, z, blows, next: 0, every: JUMP_SECONDS / blows.length, in: 0 };
    emit('jumps-ahead', { ability, target, seconds: JUMP_SECONDS });
  }

  // One blow after the other, so fast that they are one.
  function stepAhead(delta) {
    const { ahead } = now();
    const ability = fight.abilityFor(ahead.slot);
    ahead.in -= delta;
    while (now().ahead && ahead.in <= EPSILON) {
      if (ahead.next >= ahead.blows.length) {
        arrive(ahead, ability);
        return;
      }
      ahead.in += ahead.every;
      land(ahead, ability);
    }
  }

  function land(ahead, ability) {
    const target = byId(ahead.targetId);
    if (target) Object.assign(ahead, { x: positionOf(target).x, z: positionOf(target).z });
    const move = fight.abilityFor('attack', ahead.blows[ahead.next]);
    ahead.next += 1;
    if (!move) return;
    const struck = fight.enemiesNear({ x: ahead.x, z: ahead.z }, ability.radius);
    emit('from-ahead', { enemies: struck, index: ahead.next - 1 });
    const { damage, wardenDamage, splits = 1 } = move;
    // A Rewind among them repeats what it always would, and that is never repeated again.
    const isRewind = move.kind === 'rewind';
    const cast = { slot: 'attack', move: move.id, ability: isRewind ? move : ability, power: 1, echo: false };
    for (const enemy of struck) fight.hit(cast, enemy, { blow: { damage, wardenDamage }, scale: splits, plus: isRewind ? repeatOn(enemy, memoryFrom(move)) : 0, tick: true });
  }

  function arrive({ slot }, ability) {
    now().ahead = null;
    fight.skipAhead(ability.seconds, slot);
    emit('is-ahead', { ability });
  }

  // --- the hero and the others ---------------------------------------------------------

  // Called with every blow the hero has just taken.
  function hurtBy(amount, { attacker } = {}) {
    if (knowsRewind()) note(now().losses, amount);
    undoHeavy(amount, attacker);
  }

  // An enemy has just lost some of its health.
  function struck(enemy, lost, { ability, source }) {
    if (ability?.kind !== 'rewind' && !['foe', 'trap'].includes(source) && knowsRewind()) note(enemy.past, lost);
  }

  // How fast time passes for an enemy.
  function paceOf(foe) {
    const { slowWorld } = passives();
    return slowWorld && distanceBetween(positionOf('hero'), positionOf(foe)) <= slowWorld.radius ? 1 - slowWorld.pct : 1;
  }

  function lookAround() {
    const { stolen } = passives();
    now().thieved = stolen
      ? Math.min(stolen.most, fight.enemiesNear('hero', stolen.radius).reduce((sum, { boss }) => sum + (boss ? stolen.boss ?? 1 : 1), 0)) : 0;
  }

  function tick(delta) {
    const combat = now();
    combat.clock += delta;
    if (combat.ahead) stepAhead(delta);
    if (!fight.living().some(({ awake }) => awake)) return;
    combat.stealIn -= delta;
    if (combat.stealIn > EPSILON) return;
    combat.stealIn = LOOK_SECONDS;
    lookAround();
  }

  // --- together ----------------------------------------------------------------------

  const MOVES = { rewind, tomorrow: jumpAhead };

  const EVENTS = {
    'self-throws'(cast, { targetId }) {
      const { secondSelf } = passives();
      const self = secondSelf && getState().companions.find(({ kind, down }) => kind === secondSelf.kind && !down);
      const target = byId(targetId) ?? fight.enemiesNear('hero', Infinity)[0];
      if (!self || !target) return;
      emit('self-throws', { companion: self, target });
      // All of a pulse that has split, not one piece of it.
      fight.hit(cast, target, { scale: secondSelf.pct * (cast.ability.splits ?? 1), tick: true });
    },
  };

  function forget() {
    const combat = now();
    if (combat.ahead && getKit().abilities[combat.ahead.slot]?.kind !== 'tomorrow') combat.ahead = null;
    if (!passives().stolen) combat.thieved = 0;
    if (!passives().undoBlow) combat.undoWait = 0;
  }

  const isAhead = () => now().ahead !== null;
  return {
    EVENTS,
    MOVES,
    followUp,
    forget,
    hastePct: () => now().thieved * (passives().stolen?.pct ?? 0),
    hurtBy,
    // Between now and then the hero does nothing else, and nothing happens to them.
    isAhead,
    paceOf,
    power: () => now().thieved * (passives().stolen?.powerPct ?? 0),
    rest: () => { now().rewinds = 0; },
    struck,
    tick,
  };
}
