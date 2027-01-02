// The ultimate: the one great ability a hero unlocks in a run, and the bar that
// fights fill for it. combat.js owns the rules of a blow; this module says who an
// ultimate hits, when, and how hard. No THREE, no DOM.
//
// It takes a share of what an enemy has at most, instead of a number, so it is as
// overwhelming in the last room as in the first. What is under way lives in
// state.combat.ultimate as plain data.

const EPSILON = 1e-9;
// The world all but stands still while the hero gathers strength.
export const POSE_SECONDS = 0.6;
const POSE_PACE = 0.1;
// Nothing gets through from the first moment until the first great blow.
export const SAFE_SECONDS = 1.5;
// Whoever goes around one enemy is somewhere else with every second blow, and five of these
// turns draw a star around them.
const BLOWS_A_STEP = 2;
const STAR_TURN = (Math.PI * 4) / 5;
const SLOW_SWING = 1.5;
// How long the hero can go on with it after the last blow.
const TAIL_SECONDS = 0.6;
// A storm that drags everyone along stays this close to the hero, or nobody would see it,
// and it can keep up with anybody.
const STORM_REACH = 6;
const STORM_SPEED = 9;

// The moment a hero unlocks it, it goes off once in the empty room, for show and
// without the long ones taking their time.
const REHEARSAL_SECONDS = 3;
const shortened = ({
  count, every, form, stop, ...ability
}) => ({
  ...ability,
  ...(count ? { count: Math.min(count, Math.ceil(REHEARSAL_SECONDS / (every ?? REHEARSAL_SECONDS))), every } : {}),
  ...(form ? { form: { ...form, seconds: REHEARSAL_SECONDS } } : {}),
  ...(stop ? { stop: { ...stop, seconds: REHEARSAL_SECONDS } } : {}),
});

// Every blow in turn: when it falls, and which part of the whole it is. The last act
// of an ultimate (`again`) and its greatest blow (`finale`) take their part first.
export function timelineOf({
  first, count = 0, every = 0, grows = false, finale = null, again = null, form = null, stop = null,
}) {
  const weights = Array.from({ length: count }, (_, index) => (grows ? index + 1 : 1));
  const whole = weights.reduce((sum, weight) => sum + weight, 0);
  const rest = 1 - (again?.pct ?? 0);
  const blows = weights.map((weight, index) => ({
    part: 'blow', index, at: first + index * every, pct: rest * (1 - (finale?.pct ?? 0)) * (weight / whole),
  }));
  const end = blows.at(-1)?.at ?? first + (form?.seconds ?? stop?.seconds ?? 0);
  if (stop) blows.push({ part: 'finale', index: 0, at: end, pct: 1 });
  if (finale) blows.push({ part: 'finale', index: 0, at: end + finale.after, pct: rest * finale.pct });
  if (again) blows.push({ part: 'again', index: 0, at: (blows.at(-1)?.at ?? end) + again.after, pct: again.pct });
  return blows;
}

const endOf = ({ first, form }, blows) => Math.max(blows.at(-1)?.at ?? 0, form ? first + form.seconds : 0) + TAIL_SECONDS;
export const secondsOf = (ability) => endOf(ability, timelineOf(ability));

// fight  what combat.js offers: { abilityFor, living, enemiesNear, damageEnemy,
//        hitShield, leaveStatuses, leaveWounds, healEveryone, drawIn, getReady,
//        growGreat, shrinkBack, bonusAgainst, fillShadows, stepUp, stepAround, stepBack }
export function createUltimate({ getState, getKit, positionOf, emit, fight }) {
  const now = () => getState().combat.ultimate;
  function abilityNow() {
    const ability = now() && fight.abilityFor('ultimate');
    if (!ability) return null;
    if (now().isRehearsal) return shortened(ability);
    // Some of what the hero does in another body lets them keep it for longer.
    const { extra } = now();
    return extra ? { ...ability, form: { ...ability.form, seconds: ability.form.seconds + extra } } : ability;
  }

  // --- the bar --------------------------------------------------------------------

  // Fills up even before the hero has anything to spend it on, but not from what
  // an ultimate does itself.
  // Some of them are worth a longer wait.
  function fill(amount) {
    const { combat } = getState();
    if (combat.ultimate || combat.charge >= 1) return;
    combat.charge = Math.min(1, combat.charge + amount * (fight.abilityFor('ultimate')?.fillPace ?? 1));
    if (combat.charge > 1 - EPSILON) {
      combat.charge = 1;
      if (fight.abilityFor('ultimate')) emit('ultimate-ready', {});
    }
  }

  const sizeOf = (enemy) => (enemy.boss ? 'boss' : enemy.tough ? 'tough' : 'foe');
  // Whoever is called again and again in a fight is not worth anything.
  const fillFrom = (enemy, lost) => { if (!enemy.calledBy && !enemy.isPracticeDummy) fill((lost / enemy.maxHp) * getKit().charge[sizeOf(enemy)]); };
  const fillFromHurt = (share) => fill(share * getKit().charge.hurt);

  function blockReason() {
    const { combat } = getState();
    if (combat.ultimate) return 'under-way';
    if (combat.charge < 1) return 'not-charged';
    return fight.living().length === 0 ? 'nobody-here' : null;
  }

  // --- what it does ---------------------------------------------------------------

  // Where a storm drags everyone: to whoever is too heavy to be moved, or else into the
  // middle between all of them, as far as the hero can see.
  function middleOf(enemies, hero) {
    const heavy = enemies.find(({ boss }) => boss);
    const spots = (heavy ? [heavy] : enemies).map(positionOf);
    if (spots.length === 0) return hero;
    const middle = (axis) => spots.reduce((sum, spot) => sum + spot[axis], 0) / spots.length;
    return inSight({ x: middle('x'), z: middle('z') }, hero);
  }

  function inSight({ x, z }, hero) {
    const far = Math.hypot(x - hero.x, z - hero.z);
    const share = Math.min(1, STORM_REACH / Math.max(far, EPSILON));
    return { x: hero.x + (x - hero.x) * share, z: hero.z + (z - hero.z) * share };
  }

  // It goes after a boss who walks away, and comes along with the hero.
  function moveStorm(delta) {
    const { middle } = now();
    const hero = positionOf('hero');
    const boss = fight.living().find((enemy) => enemy.boss);
    const goal = boss ? middleOf([boss], hero) : inSight(middle, hero);
    const [dx, dz] = [goal.x - middle.x, goal.z - middle.z];
    const share = Math.min(1, (STORM_SPEED * delta) / Math.max(Math.hypot(dx, dz), EPSILON));
    now().middle = { x: middle.x + dx * share, z: middle.z + dz * share };
  }

  const SIZES = { foe: 0, tough: 1, boss: 2 };
  // Whoever is hardest to bring down: the one that all but the last blow of some are for.
  function strongest() {
    return fight.living().reduce((best, enemy) => {
      const more = best ? SIZES[sizeOf(enemy)] - SIZES[sizeOf(best)] || enemy.maxHp - best.maxHp : 1;
      return more > 0 ? enemy : best;
    }, null);
  }

  // A rehearsal costs nothing and hits nobody.
  function start(turn, { isRehearsal = false } = {}) {
    const { combat } = getState();
    const { x, z } = positionOf('hero');
    if (!isRehearsal) combat.charge = 0;
    combat.ultimate = {
      time: 0, next: 0, sweptAt: -Infinity, extra: 0, turn, x, z, isRehearsal, middle: middleOf(fight.living(), { x, z }),
    };
    const ability = abilityNow();
    if (!isRehearsal) fight.growGreat();
    const main = ability.duel && !isRehearsal ? strongest() : null;
    if (main) {
      combat.ultimate.mainId = main.id;
      fight.stepUp(main);
    }
    emit('ultimate', {
      ability, x, z, turn, seconds: secondsOf(ability), isRehearsal, middle: ability.drag ? combat.ultimate.middle : null, main,
    });
  }

  // Everyone in the room, or only those in front of the hero.
  function caught(part) {
    const { turn, x, z, mainId } = now();
    const { duel, front } = abilityNow();
    if (duel && part === 'blow') return fight.living().filter(({ id }) => id === mainId);
    if (!front || part === 'again') return fight.living();
    return fight.living().filter((enemy) => {
      const point = positionOf(enemy);
      return (point.x - x) * Math.sin(turn) + (point.z - z) * Math.cos(turn) > -1;
    });
  }

  function blow({ part, index, pct }) {
    const ability = abilityNow();
    const enemies = caught(part);
    if (now().mainId !== undefined && part === 'blow' && index % BLOWS_A_STEP === 0 && enemies.length > 0) {
      fight.stepAround(enemies[0], now().turn + (1 + index / BLOWS_A_STEP) * STAR_TURN);
    }
    emit('ultimate-blow', { ability, part, index, enemies });
    if (now().isRehearsal) return;
    if (ability.healPct) fight.healEveryone(ability.healPct, ability.name);
    let lost = 0;
    // Whoever it was not for until now gets all of it at once.
    const shareFor = ({ id }) => (ability.duel && id !== now()?.mainId ? 1 : pct);
    for (const enemy of enemies) lost += strike(enemy, ability, shareFor(enemy), { tick: part === 'blow' && (ability.count ?? 1) > 1 });
    if (ability.lifestealPct) fight.healEveryone((lost * ability.lifestealPct) / getState().playerMaxHp, ability.name);
  }

  // Returns how much it took. A shield is no help at all.
  function strike(enemy, ability, pct, { tick }) {
    const held = (enemy.held ?? 0) * (1 + (ability.stop?.pct ?? 0));
    enemy.held = 0;
    const info = { source: 'hero', slot: 'ultimate', ability, tick, held };
    if (enemy.shield > 0) fight.hitShield(enemy, Infinity, info);
    const before = enemy.hp;
    fight.leaveStatuses('ultimate', enemy, ability);
    fight.damageEnemy(enemy, enemy.maxHp * ability.share[sizeOf(enemy)] * pct, info);
    if (!enemy.dead) fight.leaveWounds(enemy, ability);
    return before - (enemy.dead ? 0 : enemy.hp);
  }

  // --- while it lasts ---------------------------------------------------------------

  // The hero is something else for a while: every swing goes through the room, or all of it
  // into the one it was meant for.
  function form() {
    const ability = abilityNow();
    if (!ability?.form || now().time > ability.first + ability.form.seconds) return null;
    return ability.form;
  }

  function sweep(turn, target = null, { isSingle = false } = {}) {
    const shape = form();
    const { ultimate } = getState().combat;
    if (!shape || ultimate.time < ultimate.sweptAt + shape.every - EPSILON) return;
    // A slow swing makes up for it, or the slowest hero would do the least.
    const ability = abilityNow();
    const share = Math.min(ultimate.time - ultimate.sweptAt, shape.every * SLOW_SWING) / (shape.seconds - ultimate.extra);
    const pct = share * (1 - (ability.again?.pct ?? 0));
    ultimate.sweptAt = ultimate.time;
    const enemies = shape.single || isSingle ? [target].filter(Boolean) : fight.living();
    emit('ultimate-sweep', { ability, turn, enemies, isSingle });
    if (now().isRehearsal) return;
    for (const enemy of enemies) strike(enemy, ability, pct * (1 + fight.bonusAgainst(enemy, 'attack')), { tick: true });
    if (shape.healPct) fight.healEveryone(shape.healPct, ability.name, { onlyHero: true });
  }

  // By how many seconds the hero can stay in another body for longer, all in all.
  function mostExtra() {
    const { seconds, longest = Infinity } = fight.abilityFor('ultimate')?.form ?? {};
    return Math.max(0, longest - seconds);
  }

  // Time stands still for everyone but the hero.
  function isStopped() {
    const ability = abilityNow();
    return Boolean(ability?.stop) && now().time < ability.first + ability.stop.seconds;
  }

  // Whether a blow is kept for later. All of them land at once, when time goes on.
  function holdsBack(enemy, amount, { slot }) {
    if (slot === 'ultimate' || !isStopped()) return false;
    enemy.held = (enemy.held ?? 0) + amount;
    emit('enemy-held', { enemy, amount });
    return true;
  }

  // Whether the last blow is still to come, and is to be what fells them.
  function isSparing() {
    const ability = abilityNow();
    return Boolean(ability?.spares) && now().next < timelineOf(ability).length;
  }

  const isPosing = () => Boolean(now()) && now().time < POSE_SECONDS;
  // Nobody can strike at somebody who is on every side of an enemy at once.
  const isSafe = () => Boolean(now()) && (now().time < SAFE_SECONDS || now().mainId !== undefined);
  // How fast time passes for the enemies.
  const foePace = () => (isStopped() ? 0 : isPosing() ? POSE_PACE : 1);

  function tick(delta) {
    if (!now()) return;
    const ability = abilityNow();
    if (!ability) {
      end();
      return;
    }
    // Somebody to fight is no time for a show.
    if (now().isRehearsal && fight.living().length > 0) {
      end();
      return;
    }
    now().time += delta;
    const { time } = now();
    if (now().isRehearsal && form()) sweep(now().turn + time);
    if (ability.pull && time > POSE_SECONDS) fight.drawIn(ability.pull * delta);
    if (ability.drag) moveStorm(delta);
    if (ability.drag && time > POSE_SECONDS) fight.drawIn(ability.drag * delta, now().middle);
    if (isStopped()) fight.getReady();
    if (ability.form && !form()) fight.shrinkBack();
    const blows = timelineOf(ability);
    // The last blow may clear the room, and that may end the ultimate.
    while (now() && blows[now().next]?.at <= time + EPSILON) {
      now().next += 1;
      blow(blows[now().next - 1]);
    }
    if (now() && time >= endOf(ability, blows)) end();
  }

  function end({ isLeaving = false } = {}) {
    if (!now()) return;
    fight.shrinkBack();
    const { mainId, x, z } = now();
    const isFilling = abilityNow()?.fills && !now().isRehearsal && fight.living().length > 0;
    getState().combat.ultimate = null;
    if (isFilling) fight.fillShadows();
    // Back to where it began.
    if (mainId !== undefined && !isLeaving) fight.stepBack({ x, z });
    for (const enemy of fight.living()) enemy.held = 0;
    emit('ultimate-over', {});
  }

  return {
    blockReason, end, fillFrom, fillFromHurt, foePace, form, holdsBack, isPosing, isSafe, isSparing, isStopped, mostExtra, start, sweep, tick,
  };
}
