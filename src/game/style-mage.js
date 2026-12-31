// The Mage's three ways to fight. Fire sets flames on everyone and blows them all up at
// once, Frost freezes and shatters, and Time makes what has happened happen again.
// styles.js says which move comes next, and combat.js owns the rules of a single blow.
// No THREE, no DOM.

import { distanceBetween, turnToward } from './lines.js';

const EPSILON = 1e-9;
// How often the hero looks who is near.
const LOOK_SECONDS = 0.1;
const WHITE_HOT_SECONDS = 0.3;
const SPIRIT_SECONDS = 0.16;
const NEXT_SPIRIT_SECONDS = 0.12;
const SPLINTER_SECONDS = 0.07;
const METEOR_SECONDS = 0.55;
const NEXT_METEOR_SECONDS = 0.22;
// Blows are remembered in slices of time this long, and none for longer than this.
const SLICE_SECONDS = 0.25;
const LONGEST_MEMORY = 24;
// How far back time jumps for somebody who would have died.
const JUMP_BACK_SECONDS = 5;
const NEXT_SAMPLE_SECONDS = 0.5;
// Whatever slows them down, everyone still moves a little.
const SLOWEST_PACE = 0.2;

export const createMageState = () => ({
  // Seconds the run has taken, and those since the fight in this room began.
  clock: 0,
  fightTime: 0,
  // When the hero looks around again, flames jump, and everyone freezes.
  lookIn: 0,
  jumpIn: 0,
  coldIn: 0,
  // How many enemies are close enough to lose some of their time.
  thieved: 0,
  // The fire that comes out of the hero's mouth: { left, in, count, turn, targetId }.
  breath: null,
  // When casting began to be faster, or null.
  forwardSince: null,
  // Health the hero has lost, { at, amount }, and what they had now and then, { at, hp }.
  losses: [],
  samples: [],
  // What helps only once in a fight, and how often it has.
  iceUsed: false,
  jumpsBack: 0,
  // How often time was turned back in this fight.
  rewinds: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createMageStyles({
  getState, getKit, positionOf, emit, fight, now, heroSpot, byId, castOf, prime,
}) {
  const styleNow = () => getKit().style;
  const passives = () => getKit().passives;
  const healShare = (share, source) => { if (share) fight.healHero(getState().playerMaxHp * share, source); };
  const isBig = ({ boss, tough }) => boss || tough;
  const keyOne = () => castOf({ slot: 'attack' });

  // --- Fire --------------------------------------------------------------------------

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
    fight.fly(cast, target, () => {
      const { ability } = cast;
      const { x, z } = positionOf(target);
      emit('fireball', { ability, x, z, radius: ability.radius });
      for (const enemy of fight.enemiesNear({ x, z }, ability.radius)) fight.hit(cast, enemy);
      const burning = styleNow().flame ? fight.living().filter(({ flames }) => flames > 0) : [];
      if (burning.length > 0) emit('flames-blown', { enemies: burning, counts: burning.map(({ flames }) => flames) });
      for (const enemy of burning) blowUp(enemy);
      if (ability.scorch) fight.placeZone(cast, { x, z }, { part: 'scorch' });
    }, { isSure: true });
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

  function throwBack(enemy, blow) {
    enemy.hotTimer = blow.wait;
    emit('too-hot', { enemy });
    fight.hit(keyOne(), enemy, { blow, tick: true });
    if (!enemy.dead && !enemy.boss) fight.pushAway(enemy, 'hero', blow.push);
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

  // --- Frost -------------------------------------------------------------------------

  const isIced = ({ iceTimer }) => iceTimer > 0;

  // One shard after another, until nothing moves any more.
  function addCold(enemy, count) {
    const { frost } = styleNow();
    if (!frost || enemy.dead || isIced(enemy)) return;
    enemy.cold += count;
    if (enemy.cold < frost.after) return;
    enemy.cold = 0;
    fight.freeze(enemy, frost.freeze);
  }

  function thaw(enemy) {
    Object.assign(enemy, { frozenTimer: 0, iceTimer: 0, cracks: 0 });
  }

  function throwSpear(cast, target) {
    fight.fly(cast, target, () => {
      const { vsIce, pieces } = cast.ability;
      const { cleanBreak, cracks } = styleNow();
      const wasIced = isIced(target);
      const isClean = wasIced && Boolean(cleanBreak) && (isBig(target) || target.hp < target.maxHp * cleanBreak.below);
      const scale = !wasIced ? 1 : vsIce * (1 + (cracks?.pct ?? 0) * target.cracks) * (isClean && isBig(target) ? cleanBreak.times : 1);
      const atLeast = isClean && !isBig(target) ? target.hp : 0;
      const near = wasIced ? fight.enemiesNear(target, pieces.radius, target) : [];
      if (wasIced) emit('shattered', { target, cracks: target.cracks, isClean: atLeast > 0, radius: pieces.radius });
      thaw(target);
      fight.hit(cast, target, { scale, atLeast });
      for (const enemy of near) fight.hit(cast, enemy, { blow: pieces });
    });
  }

  function shootSplinters(cast, target) {
    for (let index = 0; index < styleNow().cracks.splinters; index += 1) {
      fight.later('splinter', cast, (index + 1) * SPLINTER_SECONDS, { targetId: target.id, index });
    }
  }

  function raiseRing() {
    const { iceRing } = passives();
    now().ringWait = iceRing.wait;
    emit('ice-ring', { radius: iceRing.radius });
    for (const enemy of fight.enemiesNear('hero', iceRing.radius)) fight.hit(keyOne(), enemy, { blow: iceRing, tick: true });
  }

  function freezeRoom(effect) {
    for (const enemy of fight.living()) fight.freeze(enemy, effect);
  }

  // --- Time --------------------------------------------------------------------------

  const knowsRewind = () => Boolean(getKit().loaned.rewind) && (Boolean(styleNow().moves?.rewind) || getKit().abilities.skill3?.kind === 'forward');

  function note(list, field, amount) {
    const { clock } = now();
    const at = Math.floor(clock / SLICE_SECONDS) * SLICE_SECONDS;
    if (list.at(-1)?.at === at) list.at(-1)[field] += amount;
    else list.push({ at, [field]: amount });
    while (list[0].at < clock - LONGEST_MEMORY) list.shift();
  }
  const sumSince = (list, since) => list.reduce((sum, { at, amount }) => (at > since - SLICE_SECONDS ? sum + amount : sum), 0);

  // All of it once more: what the hero did to them, and what they did to the hero.
  function rewind(cast, { since = null, times = 1 } = {}) {
    const { ability } = cast;
    const {
      moreSeconds = 0, harderPct = 0, undoPct = 0, healPct = 0, paybackPct = 0, still, expose,
    } = passives().rewind ?? {};
    const combat = now();
    // It remembers more each time, as long as the fight goes on.
    const { seconds: gained = 0, most = 0 } = ability.learns ?? {};
    const from = since ?? combat.clock - ability.seconds - moreSeconds - Math.min(most, gained * combat.rewinds);
    combat.rewinds += 1;
    const lost = sumSince(combat.losses, from);
    const enemies = fight.living();
    // Worked out before anybody falls.
    const again = enemies.map(({ past }) => (sumSince(past, from) * (1 + harderPct) + lost * paybackPct) * times * cast.power);
    emit('rewind', { ability, enemies, again });
    healShare(healPct, 'Undo');
    if (undoPct) {
      fight.healHero(lost * undoPct, 'Undo');
      combat.losses = [];
    }
    enemies.forEach((enemy, index) => {
      if (still && !enemy.dead) fight.stun(enemy, still);
      fight.hit(cast, enemy, { scale: times, plus: again[index], blow: { ...ability, expose } });
    });
  }

  function speedUp({ ability }) {
    const combat = now();
    combat.forward = ability.seconds;
    combat.forwardSince = combat.clock;
    getState().actionCooldowns.attack = 0;
    emit('forward', { ability });
  }

  function endSpeedUp() {
    const combat = now();
    const since = combat.forwardSince;
    combat.forwardSince = null;
    if (fight.living().length === 0) return;
    rewind(castOf({ slot: 'attack', move: 'rewind' }), { since, times: fight.abilityFor('skill3').repeats });
  }

  // --- saved at the last moment --------------------------------------------------------

  // Called with every blow the hero has just taken. Ice comes first, then time.
  function hurtBy(amount) {
    const state = getState();
    const combat = now();
    const { block, tryAgain } = passives();
    if (knowsRewind()) note(combat.losses, 'amount', amount);
    if (block && !combat.iceUsed && state.playerHp < state.playerMaxHp * block.below) {
      combat.iceUsed = true;
      combat.shell = block.seconds;
      state.playerHp = Math.max(1, state.playerHp);
      emit('shell', { seconds: block.seconds });
      healShare(block.healPct, 'Block of Ice');
      if (block.freeze) freezeRoom(block.freeze);
    }
    if (!tryAgain || state.playerHp > 0 || combat.jumpsBack >= tryAgain.times) return;
    combat.jumpsBack += 1;
    state.playerHp = Math.min(state.playerMaxHp, Math.round(Math.max(combat.samples[0]?.hp ?? 0, state.playerMaxHp * tryAgain.least)));
    combat.samples = [];
    emit('time-jumped', { hp: state.playerHp });
    if (tryAgain.still) for (const enemy of fight.living()) fight.stun(enemy, tryAgain.still);
  }

  // Whoever hit the hero is sorry for it.
  function answer(attacker) {
    const { iceArmor } = passives();
    if (!iceArmor || attacker.dead) return;
    const near = iceArmor.radius ? fight.enemiesNear(attacker, iceArmor.radius, attacker) : [];
    emit('ice-armor', { enemy: attacker, radius: iceArmor.radius ?? 0 });
    for (const enemy of [attacker, ...near]) fight.freeze(enemy, iceArmor.freeze);
  }

  // What an enemy who has been frozen is still worth.
  const weaknessOf = (attacker) => (attacker?.frostbitten ? passives().frostbite?.pct ?? 0 : 0);

  // How fast time passes for an enemy.
  function paceOf(foe) {
    const { colder, frostbite, slowWorld } = passives();
    let pace = 1;
    if (colder) pace *= 1 - colder.pct * Math.min(1, now().fightTime / colder.seconds);
    if (slowWorld && distanceBetween(positionOf('hero'), positionOf(foe)) <= slowWorld.radius) pace *= 1 - slowWorld.pct;
    if (frostbite?.slowerPct && foe.frostbitten) pace *= 1 - frostbite.slowerPct;
    return Math.max(SLOWEST_PACE, pace);
  }

  // An enemy has just lost some of its health.
  function struck(enemy, lost, { ability, source }) {
    const { cracks } = styleNow();
    if (cracks && isIced(enemy) && source === 'hero') enemy.cracks = Math.min(cracks.most, enemy.cracks + 1);
    if (ability?.kind !== 'rewind' && !['foe', 'trap'].includes(source) && knowsRewind()) note(enemy.past, 'amount', lost);
  }

  // --- time goes by --------------------------------------------------------------------

  // Whoever comes too close.
  function lookAround() {
    const combat = now();
    const { iceRing, stolen, tooHot } = passives();
    combat.thieved = stolen
      ? Math.min(stolen.most, fight.enemiesNear('hero', stolen.radius).reduce((sum, { boss }) => sum + (boss ? stolen.boss ?? 1 : 1), 0)) : 0;
    if (tooHot) {
      for (const enemy of fight.enemiesNear('hero', tooHot.radius)) if (enemy.awake && !(enemy.hotTimer > 0)) throwBack(enemy, tooHot);
    }
    if (iceRing && combat.ringWait === 0 && fight.enemiesNear('hero', iceRing.reach).some(({ awake }) => awake)) raiseRing();
  }

  function tick(delta) {
    const combat = now();
    const { colder, tryAgain } = passives();
    combat.clock += delta;
    if (combat.breath) stepBreath(delta);
    if (combat.forwardSince !== null && combat.forward === 0) endSpeedUp();
    if (tryAgain) {
      const { samples, clock } = combat;
      if (samples.length === 0 || clock - samples.at(-1).at >= NEXT_SAMPLE_SECONDS) samples.push({ at: clock, hp: getState().playerHp });
      while (samples[0].at < clock - JUMP_BACK_SECONDS) samples.shift();
    }
    const isFight = fight.living().some(({ awake }) => awake);
    combat.fightTime = isFight ? combat.fightTime + delta : 0;
    if (!isFight) return;
    for (const enemy of fight.living()) {
      if (enemy.flameTimer <= 0) enemy.flames = 0;
      if (enemy.iceTimer <= 0) enemy.cracks = 0;
    }
    combat.lookIn -= delta;
    if (combat.lookIn <= EPSILON) {
      combat.lookIn = LOOK_SECONDS;
      lookAround();
    }
    const { wildfire } = styleNow();
    combat.jumpIn = wildfire ? combat.jumpIn - delta : 0;
    if (wildfire && combat.jumpIn <= EPSILON) {
      combat.jumpIn = wildfire.every;
      spreadFire();
    }
    if (!colder || combat.fightTime < colder.seconds) {
      combat.coldIn = 0;
      return;
    }
    combat.coldIn -= delta;
    if (combat.coldIn > EPSILON) return;
    combat.coldIn = colder.every;
    emit('all-frozen', { enemies: fight.living() });
    freezeRoom(colder.freeze);
  }

  // --- together ----------------------------------------------------------------------

  const MOVES = {
    fireball: throwFireball, meteor: callMeteors, breath: breathe, spear: throwSpear, rewind: (cast) => rewind(cast), forward: speedUp,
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
    splinter(cast, { targetId, index }) {
      const { cracks } = styleNow();
      const target = byId(targetId);
      if (!cracks || !target) return;
      emit('splinter', { target, index });
      fight.hit(cast, target, { blow: cracks, tick: true });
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
    const combat = now();
    const { abilities } = getKit();
    if (abilities.skill1?.kind !== 'breath') combat.breath = null;
    if (abilities.skill3?.kind !== 'forward') Object.assign(combat, { forward: 0, forwardSince: null });
    if (!passives().block) combat.shell = 0;
    if (!passives().stolen) combat.thieved = 0;
    if (!styleNow().flame) for (const enemy of fight.living()) enemy.flames = 0;
  }

  return {
    EVENTS,
    MOVES,
    addCold,
    answer,
    armorPct: () => passives().iceArmor?.pct ?? 0,
    followUp,
    forget,
    hastePct: () => now().thieved * (passives().stolen?.pct ?? 0) + (now().forward > 0 ? getKit().abilities.skill3?.hastePct ?? 0 : 0),
    hurtBy,
    // Turning back time waits until the hero has stopped racing ahead.
    isPutOff: (move) => move === 'rewind' && now().forward > 0,
    isRacing: () => now().forward > 0,
    // Breathing fire leaves no breath for anything else on key 1.
    isBusy: () => now().breath !== null,
    // A bolt of key 1 has reached its target.
    landed: (cast, target) => { if (cast.ability.cold && styleNow().cracks && !target.dead) shootSplinters(cast, target); },
    paceOf,
    power: () => now().thieved * (passives().stolen?.powerPct ?? 0),
    rest: () => { Object.assign(now(), { fightTime: 0, iceUsed: false, jumpsBack: 0, rewinds: 0 }); },
    setAlight,
    struck,
    tick,
    weaknessOf,
  };
}
