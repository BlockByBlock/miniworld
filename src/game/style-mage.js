// One of the Mage's ways to fight. Fire sets flames on everyone and blows them all up at
// once. Frost is in style-frost.js, and Time in style-time.js.
// styles.js says which move comes next, and combat.js owns the rules of a single blow.
// No THREE, no DOM.

import { distanceBetween, turnToward } from './lines.js';

const EPSILON = 1e-9;
// How often the hero looks who is near.
const LOOK_SECONDS = 0.1;
const WHITE_HOT_SECONDS = 0.3;
const SPIRIT_SECONDS = 0.16;
const NEXT_SPIRIT_SECONDS = 0.12;
const METEOR_SECONDS = 0.55;
const NEXT_METEOR_SECONDS = 0.22;

export const createMageState = () => ({
  // When the hero looks around again, and when flames jump.
  lookIn: 0,
  jumpIn: 0,
  // The fire that comes out of the hero's mouth: { left, in, count, turn, targetId }.
  breath: null,
  // How many have come too close so far, which settles whether the next one flies.
  hotCount: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createMageStyles({
  getState, getKit, positionOf, emit, fight, now, heroSpot, byId, castOf, comesUp, prime, borrowTime, ignite,
}) {
  const styleNow = () => getKit().style;
  const passives = () => getKit().passives;
  const healShare = (share, source) => { if (share) fight.healHero(getState().playerMaxHp * share, source); };
  const keyOne = () => castOf({ slot: 'attack' });

  // Every flame burns a little, and waits for the fireball.
  function setAlight(enemy, count) {
    const { flame, whiteHot } = styleNow();
    if (!flame || enemy.dead) return;
    enemy.flames = Math.min(flame.max, enemy.flames + count);
    enemy.flameTimer = flame.seconds;
    fight.wound(enemy, 'burn', { ...flame.burn, damage: flame.burn.damage * enemy.flames });
    if (whiteHot && enemy.flames >= whiteHot.at) fight.later('white-hot', castOf({ slot: 'attack', move: 'fireball' }), WHITE_HOT_SECONDS, { targetId: enemy.id });
  }

  // All the flames on somebody go off at once. Returns how hard that was.
  function blowUp(enemy, times = 1) {
    const { flame } = styleNow();
    const count = enemy.flames;
    enemy.flames = 0;
    healShare((flame.healPct ?? 0) * count, 'Warm Heart');
    return fight.hit(castOf({ slot: 'attack', move: 'fireball' }), enemy, { blow: flame, scale: count * times, statuses: false });
  }

  function throwFireball(cast, target) {
    borrowTime();
    fight.fly(cast, target, () => {
      const spot = positionOf(target);
      explode(cast, spot, fight.enemiesNear(spot, cast.ability.radius));
      ignite(target);
    }, { isSure: true });
  }

  // It hits these enemies, and sets off the flames on everyone.
  function explode(cast, { x, z }, enemies, isRepeat = false) {
    const { ability } = cast;
    emit('fireball', { ability, x, z, radius: ability.radius, isRepeat });
    for (const enemy of enemies) fight.hit(cast, enemy);
    const burning = styleNow().flame ? fight.living().filter(({ flames }) => flames > 0) : [];
    if (burning.length > 0) emit('flames-blown', { enemies: burning, counts: burning.map(({ flames }) => flames) });
    for (const enemy of burning) blowUp(enemy);
    if (ability.scorch) fight.placeZone(cast, { x, z }, { part: 'scorch' });
  }

  // Flames that jump by themselves. Alone, a fire only grows.
  function spreadFire() {
    const { flame, wildfire } = styleNow();
    for (const enemy of fight.living().filter(({ flames }) => flames > 0)) {
      const near = fight.enemiesNear(enemy, wildfire.radius, enemy).filter(({ flames }) => flames < flame.max)
        .sort((first, second) => first.flames - second.flames).slice(0, wildfire.count);
      for (const other of near) {
        emit('fire-jumps', { from: enemy, to: other });
        setAlight(other, 1);
      }
      if (near.length === 0) setAlight(enemy, 1);
    }
  }

  // Most of them stay where they are, and go on burning.
  function scorch(enemy, blow) {
    enemy.hotTimer = blow.wait;
    emit('too-hot', { enemy });
    fight.hit(keyOne(), enemy, { blow, tick: true });
    if (enemy.boss) return;
    now().hotCount += 1;
    if (!enemy.dead && comesUp(now().hotCount, blow.throwPct)) fight.pushAway(enemy, 'hero', blow.push);
  }

  function spiritsThrow(cast, target) {
    for (let index = 0; index < passives().spirit.count; index += 1) {
      fight.later('spirit', cast, SPIRIT_SECONDS + index * NEXT_SPIRIT_SECONDS, { index, targetId: target?.id ?? null });
    }
  }

  function breathe({ ability }, target) {
    now().breath = {
      left: Math.round(ability.seconds / ability.every), in: 0, count: 0, turn: turnToward(heroSpot(), positionOf(target)), targetId: target.id,
    };
    emit('breath-begins', { ability });
  }

  function stepBreath(delta) {
    const ability = fight.abilityFor('skill1');
    now().breath.in -= delta;
    while (now().breath && now().breath.in <= EPSILON) {
      now().breath.in += ability.every;
      puff(ability);
    }
  }

  function puff(ability) {
    const { breath } = now();
    const hero = heroSpot();
    const target = byId(breath.targetId) ?? fight.enemiesNear('hero', ability.length)[0] ?? null;
    if (target) {
      breath.targetId = target.id;
      breath.turn = turnToward(hero, positionOf(target));
    }
    const half = (ability.arcDegrees / 2) * (Math.PI / 180);
    const inFront = (enemy) => {
      const turn = turnToward(hero, positionOf(enemy)) - breath.turn;
      return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) <= half + EPSILON;
    };
    const flames = breath.count % ability.flamesEvery === 0 ? ability.flames : 0;
    breath.count += 1;
    breath.left -= 1;
    emit('breath', { ability, turn: breath.turn, index: breath.count });
    const cast = castOf({ slot: 'skill1' });
    for (const enemy of fight.enemiesNear('hero', ability.length)) if (inFront(enemy)) fight.hit(cast, enemy, { blow: { ...ability, flames }, tick: true });
    if (breath.left > 0 && fight.living().length > 0) return;
    now().breath = null;
    // Everyone is covered in flames, so the fireball comes first.
    prime('fireball');
    emit('breath-over', {});
  }

  // Where the most of them stand together, one after another, each a little apart.
  function crowds(count, radius) {
    const found = [];
    const sizes = fight.living().map((enemy) => ({ enemy, size: fight.enemiesNear(enemy, radius).length }))
      .sort((first, second) => second.size - first.size);
    for (const { enemy } of sizes) {
      if (found.length < count && !found.some((other) => distanceBetween(positionOf(other), positionOf(enemy)) < radius)) found.push(enemy);
    }
    return Array.from({ length: count }, (_, index) => found[index % found.length]);
  }

  function callMeteors(cast, target) {
    const { count, radius } = cast.ability;
    if (fight.living().length === 0) return;
    crowds(count, radius).forEach((enemy, index) => {
      const { x, z } = positionOf(enemy ?? target);
      const seconds = METEOR_SECONDS + index * NEXT_METEOR_SECONDS;
      emit('meteor-falling', { ability: cast.ability, x, z, seconds });
      fight.later('meteor-lands', cast, seconds, { x, z });
    });
  }

  // --- time goes by --------------------------------------------------------------------

  // Whoever comes too close.
  function lookAround() {
    const { tooHot } = passives();
    if (!tooHot) return;
    for (const enemy of fight.enemiesNear('hero', tooHot.radius)) if (enemy.awake && !(enemy.hotTimer > 0)) scorch(enemy, tooHot);
  }

  function tick(delta) {
    const combat = now();
    if (combat.breath) stepBreath(delta);
    if (!fight.living().some(({ awake }) => awake)) return;
    for (const enemy of fight.living()) if (enemy.flameTimer <= 0) enemy.flames = 0;
    combat.lookIn -= delta;
    if (combat.lookIn <= EPSILON) {
      combat.lookIn = LOOK_SECONDS;
      lookAround();
    }
    const { wildfire } = styleNow();
    combat.jumpIn = wildfire ? combat.jumpIn - delta : 0;
    if (!wildfire || combat.jumpIn > EPSILON) return;
    combat.jumpIn = wildfire.every;
    spreadFire();
  }

  // --- together ----------------------------------------------------------------------

  const MOVES = {
    fireball: throwFireball, meteor: callMeteors, breath: breathe,
  };

  const EVENTS = {
    'white-hot'(cast, { targetId }) {
      const { whiteHot } = styleNow();
      const enemy = byId(targetId);
      // The fireball may have been first.
      if (!whiteHot || !enemy || enemy.flames < whiteHot.at) return;
      const near = fight.enemiesNear(enemy, whiteHot.radius, enemy);
      emit('white-hot', { enemy, radius: whiteHot.radius, count: enemy.flames });
      const dealt = blowUp(enemy, whiteHot.times);
      for (const other of near) {
        fight.damageEnemy(other, dealt * whiteHot.pct, { source: 'hero', slot: 'attack', ability: cast.ability, tick: true });
        if (whiteHot.flames) setAlight(other, whiteHot.flames);
      }
    },
    spirit(cast, { index, targetId }) {
      const { spirit } = passives();
      const target = byId(targetId) ?? fight.enemiesNear('hero', Infinity)[0];
      if (!spirit || !target) return;
      emit('spirit-throws', { target, index });
      fight.hit(cast, target, { blow: spirit, tick: true });
    },
    'meteor-lands'(cast, { x, z }) {
      const { ability } = cast;
      emit('meteor-landed', { ability, x, z, radius: ability.radius });
      fight.strikeAt(cast, { x, z }, ability);
    },
  };

  // Whatever joins in with every press of key 1.
  function followUp(cast, target) {
    if (passives().spirit) spiritsThrow(cast, target);
  }

  function forget() {
    if (getKit().abilities.skill1?.kind !== 'breath') now().breath = null;
    if (!styleNow().flame) for (const enemy of fight.living()) enemy.flames = 0;
  }

  return {
    EVENTS,
    MOVES,
    explode,
    followUp,
    forget,
    // Breathing fire leaves no breath for anything else on key 1.
    isBusy: () => now().breath !== null,
    setAlight,
    tick,
  };
}
