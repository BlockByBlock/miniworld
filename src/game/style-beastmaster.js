// The Beastmaster's three ways to fight. Pack Leader howls until the animals go wild,
// Trapper holds enemies in iron jaws and shoots whoever cannot get away, and Sniper sends
// one huge bolt through everyone in the room. styles.js says which move comes next, and
// combat.js owns the rules of a single blow. No THREE, no DOM.

import { isActive } from './companions.js';
import {
  distanceBetween, lineToward, pointAlong, turnToward,
} from './lines.js';

const EPSILON = 1e-9;
// How often the hero looks who is near.
const LOOK_SECONDS = 0.1;
// Animals that have gone wild live this many times as fast.
const WILD_HASTE = 2;
const WOLVES = ['wolf', 'secondWolf', 'thirdWolf'];
const TRAP_SECONDS = 0.12;
const LOG_SECONDS = 0.3;
const NEXT_LOG_SECONDS = 0.38;
const BURST_SECONDS = 0.12;
const HERD_SPEED = 17;
const HERD_SECONDS = 0.18;
const NEXT_HERD_SECONDS = 0.75;
const BOLT_SPEED = 55;
const TIP_SECONDS = 0.12;
const RAIN_SECONDS = 0.35;
// Whoever has moved this far has not stood still.
const STILL_METERS = 0.15;
// A scarecrow stands this far in front of the hero, and two of them this far apart.
const SCARECROW_AHEAD = 2.8;
const SCARECROW_GAP = 1.9;
// Animals that guard the hero are heard by enemies this close to them.
const GUARD_REACH = 3.5;

export const createBeastmasterState = () => ({
  // Seconds in which the animals are wild, the wolf is as big as a house, the great
  // crossbow stands, and nobody can find the hero.
  wild: 0,
  alpha: 0,
  bow: 0,
  smoke: 0,
  // Until the next smoke, the next trap underfoot, and the next scarecrow.
  smokeWait: 0,
  mineWait: 0,
  scarecrowWait: 0,
  // Everyone who fell since the animals went wild.
  wildKills: 0,
  // Shots in a row without a step, and where the hero stood for them.
  steady: 0,
  stood: null,
  // Quick shots so far.
  shots: 0,
  peekIn: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createBeastmasterStyles({
  getState, getKit, positionOf, emit, fight, now, heroSpot, byId, castOf, comesUp,
}) {
  const styleNow = () => getKit().style;
  const passives = () => getKit().passives;
  const isBig = ({ boss, tough }) => Boolean(boss || tough);
  const isShot = ({ family }) => family === 'shot';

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
  function biteTimes({ kind }, target) {
    const { bloodScent, goodDog, neverEnough } = passives();
    let times = 1;
    if (bloodScent && target.hp < target.maxHp * bloodScent.below) times *= bloodScent.times;
    if (goodDog && isHeld(target) && WOLVES.includes(kind)) times *= goodDog.times;
    if (neverEnough && now().wild > 0) times *= 1 + neverEnough.harderPct * now().wildKills;
    return times;
  }

  // --- Trapper -----------------------------------------------------------------------

  const isHeld = ({ trapTimer }) => trapTimer > 0;

  // Iron jaws close on somebody, and every shot hits that much harder until they open.
  function catchIn(enemy, { seconds, warden = seconds / 2, times }) {
    if (enemy.dead) return;
    const { bigGame, goodDog } = passives();
    const longer = isBig(enemy) ? bigGame?.longer ?? 1 : 1;
    enemy.trapTimer = Math.max(enemy.trapTimer, seconds * longer);
    enemy.trapTimes = Math.max(times, isBig(enemy) ? bigGame?.times ?? 0 : 0);
    fight.root(enemy, { seconds: seconds * longer, warden: warden * longer }, 'caught');
    if (goodDog) fight.sendBeasts(enemy, WOLVES, 'good-dog');
  }

  function setTrap(cast, target) {
    emit('trap-set', { ability: cast.ability, target, seconds: TRAP_SECONDS });
    fight.later('trap-snaps', cast, TRAP_SECONDS, { targetId: target.id });
  }

  function throwNet(cast) {
    const { ability } = cast;
    const enemies = fight.living();
    emit('net', { ability, enemies });
    for (const enemy of enemies) {
      fight.hit(cast, enemy);
      catchIn(enemy, ability);
    }
  }

  // Into whoever is held, or else into the enemy it was meant for.
  function swingLog(cast, target) {
    for (let index = 0; index < cast.ability.count; index += 1) {
      const seconds = LOG_SECONDS + index * NEXT_LOG_SECONDS;
      emit('log-swings', { ability: cast.ability, target: heldFirst(target), index, seconds });
      fight.later('log-hits', cast, seconds, { targetId: target.id, index });
    }
  }
  const heldFirst = (target) => (target && isHeld(target) ? target : fight.enemiesNear('hero', Infinity).find(isHeld) ?? target);

  function stepInto(enemy, mines) {
    emit('stepped-in', { enemy });
    fight.hit(castOf({ slot: 'attack' }), enemy, { blow: mines, tick: true });
    catchIn(enemy, mines);
  }

  // Somebody has fallen, who may have been held or poisoned a moment ago.
  function fell(enemy, { wasHeld, poisonDps }) {
    const { loaded, venom } = passives();
    const { x, z } = positionOf(enemy);
    const cast = castOf({ slot: 'attack' });
    if (loaded && wasHeld) fight.later('trap-bursts', cast, BURST_SECONDS, { x, z });
    if (!venom?.spreads || !(poisonDps > 0)) return;
    const near = fight.enemiesNear({ x, z }, venom.spreads);
    if (near.length > 0) emit('poison-spreads', { x, z, enemies: near });
    for (const other of near) fight.wound(other, 'poison', venom);
  }

  // Poison works faster on whoever is held.
  const poisonPace = (enemy) => (isHeld(enemy) ? passives().venom?.heldTimes ?? 1 : 1);

  // Smoke bursts out, and nobody can find the hero.
  function vanish() {
    const combat = now();
    const { smoke } = passives();
    if (!smoke || combat.smokeWait > 0 || getState().playerHp <= 0) return;
    Object.assign(combat, { smoke: smoke.seconds, smokeWait: smoke.wait });
    emit('smoke', { seconds: smoke.seconds });
  }

  const scarecrows = () => getState().companions.filter((companion) => isActive(companion) && companion.kind === 'scarecrow');

  // Between the hero and whoever is closest.
  function standScarecrows() {
    const { standIn } = passives();
    const [enemy] = fight.enemiesNear('hero', Infinity).filter(({ awake }) => awake);
    if (!standIn || !enemy || now().scarecrowWait > 0) return;
    const missing = standIn.count - scarecrows().length;
    if (missing <= 0) return;
    const hero = heroSpot();
    const turn = turnToward(hero, positionOf(enemy));
    const front = pointAlong(hero, turn, Math.min(SCARECROW_AHEAD, distanceBetween(hero, positionOf(enemy)) * 0.6));
    for (let index = 0; index < missing; index += 1) {
      const side = standIn.count > 1 ? (index - (missing - 1) / 2) * SCARECROW_GAP : 0;
      fight.callBeast('scarecrow', pointAlong(front, turn + Math.PI / 2, side));
    }
    now().scarecrowWait = standIn.wait;
  }

  function companionFell(companion) {
    if (companion.kind !== 'scarecrow') return;
    const { blast, wait } = passives().standIn ?? {};
    now().scarecrowWait = wait ?? 0;
    if (!blast) return;
    const { x, z } = positionOf(companion);
    emit('scarecrow-bursts', { x, z, radius: blast.radius });
    fight.strikeAt(castOf({ slot: 'attack' }), { x, z }, blast);
  }

  // --- Sniper ------------------------------------------------------------------------

  // Straight through the room, and harder with every body on its way.
  function shootThrough(cast, turn) {
    const { ability } = cast;
    const hero = heroSpot();
    const line = lineToward(hero, turn, ability.length);
    const struck = fight.enemiesAlong(line, ability.width)
      .map((enemy) => ({ enemy, distance: distanceBetween(hero, positionOf(enemy)) }))
      .sort((first, second) => first.distance - second.distance);
    emit('big-bolt', { ability, line, seconds: ability.length / BOLT_SPEED, count: struck.length });
    struck.forEach(({ enemy, distance }, index) => {
      fight.later('bolt-through', cast, distance / BOLT_SPEED, { targetId: enemy.id, index });
    });
    const last = struck.at(-1);
    if (!styleNow().tip || !last) return;
    const { x, z } = positionOf(last.enemy);
    fight.later('tip-bursts', cast, last.distance / BOLT_SPEED + TIP_SECONDS, { x, z });
  }

  function shootBig(cast, target) {
    const turn = turnToward(heroSpot(), positionOf(target));
    const { bolts = 1, spreadDegrees = 0 } = now().bow > 0 ? getKit().abilities.skill3 : {};
    for (let index = 0; index < bolts; index += 1) {
      shootThrough(cast, turn + (index - (bolts - 1) / 2) * spreadDegrees * (Math.PI / 180));
    }
  }

  function setUpBow({ ability }) {
    now().bow = ability.seconds;
    getState().actionCooldowns.attack = 0;
    emit('bow', { ability, ...heroSpot() });
  }
  const isBowUp = () => now().bow > 0 && Boolean(getKit().loaned.pierce);

  function callRain(cast) {
    const { ability } = cast;
    emit('rain', { ability, seconds: RAIN_SECONDS + ability.count * ability.every });
    for (let index = 0; index < ability.count; index += 1) fight.later('rain-falls', cast, RAIN_SECONDS + index * ability.every, { index });
  }

  // One quick shot in a few goes right through the head. Returns what makes it so.
  function luckyShot(ability) {
    const { headshot } = passives();
    if (!headshot || !isShot(ability) || ability.kind !== 'bolt') return null;
    now().shots += 1;
    return comesUp(now().shots, headshot.chance) ? headshot : null;
  }

  // A quick shot has reached somebody.
  function landed({ slot, ability }, target) {
    const { keepAway } = passives();
    if (!keepAway || slot !== 'attack' || !isShot(ability) || target.dead) return;
    if (!target.boss && !isHeld(target)) fight.pushAway(target, 'hero', keepAway.push);
    if (keepAway.slowSeconds) target.slowTimer = Math.max(target.slowTimer, keepAway.slowSeconds);
  }

  // Everything that makes a shot harder: the way it has come, how still the hero stood,
  // and iron jaws around whoever it is for.
  function timesFor(ability, enemy) {
    if (!isShot(ability)) return 1;
    const { farAway, keepAway, steady, smoke } = passives();
    let bonus = keepAway && ability.kind === 'bolt' ? keepAway.harderPct : 0;
    if (farAway) bonus += farAway.pct * Math.min(1, distanceBetween(heroSpot(), positionOf(enemy)) / farAway.at);
    if (steady) bonus += steady.pct * now().steady;
    if (now().smoke > 0) bonus += smoke?.harderPct ?? 0;
    return (1 + bonus) * (isHeld(enemy) ? enemy.trapTimes : 1);
  }

  // --- time goes by --------------------------------------------------------------------

  function lookAround() {
    const { mines } = passives();
    if (mines && now().mineWait === 0) {
      const enemy = fight.enemiesNear('hero', mines.reach).find((other) => other.awake && !isHeld(other));
      if (enemy) {
        now().mineWait = mines.wait;
        stepInto(enemy, mines);
      }
    }
    standScarecrows();
  }

  function tick(delta) {
    const combat = now();
    const { mines, standIn, steady } = passives();
    if (combat.wild === 0) combat.wildKills = 0;
    if (!mines && !standIn && !steady) return;
    const { x, z } = heroSpot();
    if (!combat.stood || Math.hypot(x - combat.stood.x, z - combat.stood.z) > STILL_METERS) Object.assign(combat, { stood: { x, z }, steady: 0 });
    const isFight = fight.living().some(({ awake }) => awake);
    if (!isFight) {
      combat.steady = 0;
      for (const companion of scarecrows()) companion.down = true;
      return;
    }
    combat.peekIn -= delta;
    if (combat.peekIn > EPSILON) return;
    combat.peekIn = LOOK_SECONDS;
    lookAround();
  }

  // --- together ----------------------------------------------------------------------

  const MOVES = {
    howl: ({ ability }) => goWild(ability.seconds),
    stampede,
    alpha: growWolf,
    trap: setTrap,
    log: swingLog,
    net: throwNet,
    bigBolt: shootBig,
    bigBow: setUpBow,
    rain: callRain,
  };

  const EVENTS = {
    trampled(cast, { targetId }) {
      const target = byId(targetId);
      if (!target) return;
      emit('trampled', { target });
      fight.hit(cast, target);
    },
    'trap-snaps'(cast, { targetId }) {
      const target = byId(targetId);
      if (!target) return;
      emit('trap-snaps', { target });
      fight.hit(cast, target);
      catchIn(target, cast.ability);
    },
    'trap-bursts'(cast, { x, z }) {
      const { loaded } = passives();
      if (!loaded) return;
      emit('trap-bursts', { x, z, radius: loaded.radius, catches: Boolean(loaded.catches) });
      const near = fight.enemiesNear({ x, z }, loaded.radius);
      for (const enemy of near) fight.hit(cast, enemy, { blow: loaded, tick: true });
      if (loaded.catches) for (const enemy of near) catchIn(enemy, loaded.catches);
    },
    'log-hits'(cast, { targetId, index }) {
      const { ability } = cast;
      const target = heldFirst(byId(targetId) ?? fight.enemiesNear('hero', ability.range)[0]);
      if (!target) return;
      const near = ability.radius ? fight.enemiesNear(target, ability.radius, target) : [];
      emit('log-hits', { ability, target, index });
      for (const enemy of [target, ...near]) fight.hit(cast, enemy);
    },
    'bolt-through'(cast, { targetId, index }) {
      const target = byId(targetId);
      if (!target) return;
      emit('bolt-through', { target, index });
      fight.hit(cast, target, { scale: 1 + cast.ability.perBodyPct * index });
    },
    'tip-bursts'(cast, { x, z }) {
      const { tip } = styleNow();
      if (!tip) return;
      emit('tip-bursts', { x, z, radius: tip.radius });
      for (const enemy of fight.enemiesNear({ x, z }, tip.radius)) fight.hit(castOf({ slot: 'attack' }), enemy, { blow: tip, tick: true });
    },
    'rain-falls'(cast, { index }) {
      const enemies = fight.living();
      emit('rain-falls', { enemies, index });
      for (const enemy of enemies) fight.hit(cast, enemy, { tick: index > 0 });
    },
  };

  function killed() {
    const combat = now();
    const { neverEnough } = passives();
    if (!neverEnough || combat.wild <= 0) return;
    combat.wildKills = Math.min(neverEnough.most, combat.wildKills + 1);
    combat.wild += neverEnough.seconds;
  }

  function forget() {
    const combat = now();
    const { abilities } = getKit();
    if (abilities.skill1?.kind !== 'alpha') combat.alpha = 0;
    if (abilities.skill3?.kind !== 'bigBow') combat.bow = 0;
    if (!passives().smoke) combat.smoke = 0;
    if (!passives().steady) combat.steady = 0;
  }

  return {
    EVENTS,
    MOVES,
    biteTimes,
    bitten,
    companionFell,
    fell,
    forget,
    goWild,
    // How fast the animals live.
    beastHaste: () => (now().wild > 0 ? WILD_HASTE : 1),
    // Within this distance of an animal, enemies care for nobody else.
    guardReach: () => passives().wall?.reach ?? (styleNow().guarded ? GUARD_REACH : 0),
    // Together they also keep some harm away.
    armorPct: () => {
      const { wall, steady } = passives();
      const isWalled = Boolean(wall?.shelterPct) && getState().companions.some((companion) => isActive(companion) && companion.kind !== 'scarecrow');
      return 1 - (1 - (isWalled ? wall.shelterPct : 0)) * (1 - (steady?.armorPct && now().steady > 0 ? steady.armorPct : 0));
    },
    hastePct: () => (isBowUp() ? getKit().abilities.skill3.hastePct ?? 0 : 0),
    hurtBy: vanish,
    isAlpha,
    isBowUp,
    isHidden: () => now().smoke > 0,
    // One that cannot be brought down while it is as big as a house.
    isUnhurt: isAlpha,
    killed,
    landed,
    luckyShot,
    poisonPace,
    power() {
      const { trophyPct, mostTrophies } = passives().bigGame ?? {};
      return trophyPct ? trophyPct * Math.min(mostTrophies, fight.trophies()) : 0;
    },
    reachOf: (ability) => (isShot(ability) ? passives().farAway?.reach ?? 0 : 0),
    // After every shot.
    followUp({ ability }) {
      const { steady } = passives();
      if (steady && isShot(ability)) now().steady = Math.min(steady.most, now().steady + 1);
    },
    tick,
    timesFor,
    // What every shot leaves in whoever it hits.
    wounding: ({ ability }, enemy) => { if (passives().venom && isShot(ability)) fight.wound(enemy, 'poison', passives().venom); },
  };
}
