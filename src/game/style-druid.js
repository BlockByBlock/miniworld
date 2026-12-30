// The Druid's ways to fight: with thorns and roots, or as an animal. The wolf bites until
// it raves, and fights best alone. The raptor brings its enemies down, and hits those
// hardest. The bull runs through everyone with its horns, which is the charge of a Knight
// without the shield, see style-knight.js. The Triceratops turns its crest of bone to
// whoever comes. styles.js says which move comes next, and combat.js owns the rules of a
// single blow, and those of changing shape. No THREE, no DOM.

import { isActive } from './companions.js';
import { distanceBetween, lineToward, turnToward } from './lines.js';

const EPSILON = 1e-9;
// How fast somebody goes on the horns, and how far in front of the hero they are.
const RAM_SPEED = 24;
const ON_THE_HORNS = 2.2;
// In short steps, because collisions only look at where a step ends. Whoever gets less
// far than this share of a step has met a wall.
const RAM_STEP = 0.3;
const MET_WALL = 0.5;
// Somebody thrown off the tail: how long they are in the air, how far they go with nobody
// else around, and how far away the others may be.
export const THROW_SECONDS = 0.35;
const THROWN_ALONE = 7;
const THROW_REACH = 14;
// A stampede that gets less far than this share of a step turns away from the wall, and
// how often it leaves a mark on the floor.
const AGAINST_A_WALL = 0.5;
const HOOFBEATS = 0.14;
// However much of an animal's toughness is left on two feet, some of every blow gets through.
const MOST_LEFT_OVER = 0.6;
// How far away the prey can be before the claws come out of it, and how much longer it is
// dazed once somebody has thrown the hero off.
const HOLDS_ON = 4.6;
const DAZED_AFTER = 0.3;
// A flower is picked by whoever walks over it.
const FLOWER_REACH = 1.6;
const MOST_FLOWERS = 12;
const GLOWS_EVERY = 0.4;

export const createDruidState = () => ({
  // How long the wolf still raves, and how many blows it has landed toward the next time.
  rage: 0,
  rageHits: 0,
  // How often the bull was hit lately.
  red: 0,
  redTimer: 0,
  // Somebody on the horns: { id, turn, left, slot }, and how used the hide is to blows.
  ram: null,
  hide: 0,
  hideTimer: 0,
  // Running by itself: { left, turn, beat, slot, hits }. `hits` says how long nobody is hit
  // again, by id.
  rampage: null,
  // How many times as hard the next bite is, or 0 for no harder than usual.
  crit: 0,
  // Whoever lies under the hero: { id, shreds, left }. `shreds` counts the blows since then,
  // and `left` is how long the hero still holds on without another one.
  prey: null,
  // How long hard plates still throw every blow back.
  plates: 0,
  // What the hero keeps after being an animal: how full the reserves are, from 0 to 1, and
  // how long the thick skin, the head start, and the wait for the next roots still are.
  reserve: 0,
  thickTimer: 0,
  openerTimer: 0,
  partingWait: 0,
  // Seconds left as a sprout, and whether that has happened in this fight.
  sprout: null,
  regrown: false,
  // Where somebody fell: { id, x, z, left, glows }.
  flowers: [],
  flowerCount: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createDruidStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId, castOf,
}) {
  // Key 1 has to wait until nobody is on the horns anymore.
  const isBusy = () => Boolean(now().ram || now().rampage || isSprout());

  function tick(delta) {
    if (now().redTimer === 0) now().red = 0;
    if (now().hideTimer === 0) now().hide = 0;
    tickRam(delta);
    tickRampage(delta);
    tickPrey(delta);
    tickReserve(delta);
    tickSprout(delta);
    tickFlowers(delta);
    if (now().chainTimer === 0) now().rageHits = 0;
  }

  // --- what the wolf knows ---------------------------------------------------------

  const passives = () => getKit().passives;

  // A few blows in a row bring on the frenzy, and every kill, but it never lasts longer
  // than so many seconds from now.
  function rave() {
    const { rage } = passives();
    const combat = now();
    combat.rageHits = 0;
    if (combat.rage === 0) emit('raving', {});
    combat.rage = Math.min(rage.most, combat.rage + rage.seconds);
  }

  // The hero has hurt somebody with teeth or claws.
  function bit(enemy, { source, slot, tick: isSmall }) {
    if (source !== 'hero' || slot === 'ultimate' || isSmall) return;
    const { ancientHunter, bloodThirst, rage } = passives();
    if (ancientHunter && enemy.boss && ['interrupt', 'signature'].includes(slot)) enemy.preyTimer = ancientHunter.bossSeconds;
    if (bloodThirst && getState().playerHp > 0) fight.trickle(getState().playerMaxHp * bloodThirst.healPct, 'Blood Thirst');
    const combat = now();
    if (!rage || slot !== 'attack' || combat.rage > 0) return;
    combat.rageHits += 1;
    if (combat.rageHits >= rage.hits) rave();
  }
  function killed(victim) {
    if (passives().rage) rave();
    if (passives().seedlings && !victim.calledBy) plant(victim);
  }

  // Nobody at the hero's side.
  const isAlone = () => !getState().companions.some(isActive);
  const lone = (what) => (passives().loneWolf && isAlone() ? passives().loneWolf[what] : 0);
  const isRaving = () => now().rage > 0 && Boolean(passives().rage);

  // --- what the raptor knows -------------------------------------------------------

  const isDown = (enemy) => enemy.stunTimer > 0 || enemy.rootTimer > 0 || enemy.preyTimer > 0;

  // How much harder this enemy is hit, which a T. rex does to bosses with key 1.
  const bonusAgainst = (enemy, slot) => (enemy.heldTimer > 0 ? passives().heldTight?.pct ?? 0 : 0) + preyBonus(enemy, slot);

  function preyBonus(enemy, slot) {
    const { ancientHunter, kingSlayer } = passives();
    if (kingSlayer && enemy.boss && slot === 'attack') return kingSlayer.pct;
    if (!ancientHunter) return 0;
    const { pct, below, lowPct, downPct, most } = ancientHunter;
    const { playerHp, playerMaxHp } = getState();
    return Math.min(most, pct + (playerHp < playerMaxHp * below ? lowPct : 0) + (isDown(enemy) ? downPct : 0));
  }

  // Nobody is swallowed from across the room. That waits, and until then it bites.
  const isPutOff = ({ kind, range }) => kind === 'devour' && fight.enemiesNear('hero', range).length === 0;

  function promiseCrit(times) {
    now().crit = times;
    emit('crit-waits', { times });
  }

  // How many times as hard this one is. It is gone with the first bite, whoever that hits.
  function takeCrit(target) {
    const { crit } = now();
    if (!(crit > 0)) return 1;
    now().crit = 0;
    if (target) emit('critical', { target });
    return crit;
  }

  function weaknessOf(attacker) {
    const { primalFear } = passives();
    if (!primalFear || !attacker) return 0;
    return distanceBetween(positionOf('hero'), positionOf(attacker)) <= primalFear.radius ? primalFear.pct : 0;
  }

  // --- somebody lies under the raptor ------------------------------------------------

  // Whoever that is, or null.
  const prey = () => (now().prey && getKit().loaned.shred ? byId(now().prey.id) : null);

  function cling({ ability }, target) {
    if (target.dead) return;
    const { id } = target;
    now().prey = { id, shreds: now().prey?.id === id ? now().prey.shreds : 0, left: ability.stun.seconds };
    getState().actionCooldowns.attack = 0;
    emit('clings', { target });
  }

  // Every blow is harder and quicker than the last. Nobody gets up in between, only a boss
  // is too strong to be held.
  function shred(cast) {
    const enemy = prey();
    if (!enemy) return;
    const { harderPct, most, grip } = cast.ability;
    const { shreds } = now().prey;
    Object.assign(now().prey, { shreds: Math.min(most, shreds + 1), left: Math.max(now().prey.left, grip) });
    if (!enemy.boss) enemy.stunTimer = Math.max(enemy.stunTimer, now().prey.left);
    else if (passives().ancientHunter) enemy.preyTimer = Math.max(enemy.preyTimer, grip);
    emit('shreds', { target: enemy, share: shreds / most });
    fight.hit(cast, enemy, { scale: 1 + harderPct * shreds });
  }

  // `isThrown` when somebody made the hero do it.
  function letGo({ isThrown = false } = {}) {
    const enemy = prey();
    now().prey = null;
    if (!enemy || !isThrown) return;
    if (!enemy.boss) enemy.stunTimer = Math.min(enemy.stunTimer, DAZED_AFTER);
    emit('thrown-off', { target: enemy });
  }

  function tickPrey(delta) {
    if (!now().prey) return;
    now().prey.left -= delta;
    const enemy = prey();
    if (!enemy || now().prey.left <= EPSILON || distanceBetween(heroSpot(), positionOf(enemy)) > HOLDS_ON) letGo();
  }
  const shredHaste = () => (prey() ? getKit().loaned.shred.hastePct * now().prey.shreds : 0);

  // --- what the bull knows ---------------------------------------------------------

  // Running with somebody on the horns, or by itself, or still a sprout.
  const isPlanted = () => now().ram !== null || now().rampage !== null || isSprout();

  function hurtBy({ attacker, isSpell, whole, isBossTelegraph }) {
    const { oldHide, seeingRed } = passives();
    const combat = now();
    if (oldHide) Object.assign(combat, { hide: Math.min(oldHide.most, combat.hide + 1), hideTimer: oldHide.seconds });
    if (seeingRed) Object.assign(combat, { red: Math.min(seeingRed.most, combat.red + 1), redTimer: seeingRed.seconds });
    stayOn();
    if (isSpell || isBossTelegraph) letGo({ isThrown: true });
    if (attacker && !attacker.dead) throwBack(attacker, whole, isSpell);
  }

  // The closer to its end, the harder to hurt.
  const stubborn = () => (passives().stubborn?.armorPct ?? 0) * (1 - getState().playerHp / getState().playerMaxHp);
  const seesRed = () => ((passives().seeingRed ?? passives().stillAngry)?.pct ?? 0) * now().red;

  // In another body. Whoever stays angry takes all of it along, for a while.
  function calmDown() {
    const combat = now();
    const { stillAngry } = passives();
    if (stillAngry && combat.red > 0) combat.redTimer = stillAngry.seconds;
    else Object.assign(combat, { red: 0, redTimer: 0 });
  }

  // --- what the Triceratops knows --------------------------------------------------

  const isAhead = (point, turn, degrees) => {
    const off = turnToward(heroSpot(), point) - turn;
    return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= (degrees / 2) * (Math.PI / 180);
  };

  // A crest of bone stands between the hero and whoever is in front.
  function isInFront({ attacker, origin = attacker && positionOf(attacker) }) {
    const { crestShield } = passives();
    return Boolean(crestShield && origin) && isAhead(origin, field.heroTurn(), crestShield.degrees);
  }

  // How much of a blow gets past it. A spell breaks, unless it is a boss's.
  function pastCrest(info) {
    if (!isInFront(info)) return 1;
    const { armorPct, bossPct } = passives().crestShield;
    if (!info.isSpell) return 1 - armorPct;
    return info.attacker?.boss ? 1 - bossPct : 0;
  }
  const hardened = () => (passives().oldHide?.pct ?? 0) * now().hide;

  // It runs by itself, and the player only turns it.
  function rampage({ slot, ability }) {
    now().rampage = { left: ability.seconds, turn: field.heroTurn(), beat: 0, slot, hits: {} };
    emit('rampages', { ability });
  }

  // Returns whether it was running.
  function stopRunning() {
    const wasRunning = now().rampage !== null;
    now().rampage = null;
    return wasRunning;
  }

  const aroundTheCircle = (turn) => Math.atan2(Math.sin(turn), Math.cos(turn));

  function tickRampage(delta) {
    const { rampage: run } = now();
    if (!run) return;
    const cast = castOf(run);
    run.left -= delta;
    if (!cast.ability || run.left <= EPSILON || getState().playerHp <= 0) {
      stopRunning();
      return;
    }
    const { speed, turnDegrees, radius, every } = cast.ability;
    const most = turnDegrees * (Math.PI / 180) * delta;
    const wish = field.steering();
    if (wish !== null) run.turn += Math.max(-most, Math.min(most, aroundTheCircle(wish - run.turn)));
    const { x, z } = heroSpot();
    const step = speed * delta;
    field.pushHero(Math.sin(run.turn) * step, Math.cos(run.turn) * step);
    // At a wall it turns the way it slides, or to the left when it is stuck. Twice as hard
    // as the player could steer into the wall.
    const after = heroSpot();
    if (distanceBetween({ x, z }, after) < step * AGAINST_A_WALL) {
      const slides = aroundTheCircle(Math.atan2(after.x - x, after.z - z) - run.turn);
      const isStuck = distanceBetween({ x, z }, after) < EPSILON;
      run.turn += most * (isStuck ? 1 : Math.sign(slides)) * (wish === null ? 1 : 2);
    }
    field.turnHero(run.turn);
    for (const id in run.hits) run.hits[id] -= delta;
    for (const enemy of fight.enemiesNear('hero', radius)) {
      if (run.hits[enemy.id] > 0) continue;
      run.hits[enemy.id] = every;
      fight.hit(cast, enemy);
      if (!enemy.boss && !enemy.dead) emit('tossed', { enemy });
      emit('run-over', { target: enemy });
    }
    run.beat -= delta;
    if (run.beat > 0) return;
    run.beat += HOOFBEATS;
    emit('hoofbeat', { turn: run.turn });
  }

  // The floor breaks open in a long line, right through the one it was meant for.
  function crack(cast, target) {
    const { ability } = cast;
    const hero = heroSpot();
    const line = lineToward(hero, turnToward(hero, positionOf(target)), ability.length);
    emit('floor-cracks', { ability, line });
    for (const enemy of fight.enemiesAlong(line, ability.width)) fight.hit(cast, enemy);
  }

  // Onto the horns, and all the way to the wall. A boss is too heavy, and gets it all where
  // it stands.
  function ram(cast, target) {
    const { slot, ability } = cast;
    fight.hit(cast, target);
    if (target.dead) return;
    if (target.boss) {
      emit('rammed', { ability, target, wall: false });
      fight.hit(cast, target, { blow: ability.wall });
      return;
    }
    const turn = turnToward(heroSpot(), positionOf(target));
    now().ram = { id: target.id, turn, left: ability.length, slot };
    emit('on-the-horns', { ability, target });
  }

  function tickRam(delta) {
    const { ram: run } = now();
    if (!run) return;
    const enemy = byId(run.id);
    const cast = castOf(run);
    let hasMetWall = false;
    for (let way = Math.min(run.left, RAM_SPEED * delta); enemy && way > EPSILON && !hasMetWall; way -= RAM_STEP) {
      const { x, z } = positionOf(enemy);
      const before = { x, z };
      const step = Math.min(way, RAM_STEP);
      const { x1, z1 } = lineToward(before, run.turn, step);
      field.pushEnemy(enemy, x1 - before.x, z1 - before.z);
      run.left -= step;
      hasMetWall = distanceBetween(before, positionOf(enemy)) < step * MET_WALL;
    }
    if (enemy) {
      // The hero stays right behind.
      const hero = heroSpot();
      const gap = distanceBetween(hero, positionOf(enemy)) - ON_THE_HORNS;
      const { x1, z1 } = lineToward(hero, turnToward(hero, positionOf(enemy)), Math.max(0, gap));
      if (gap > 0) field.pushHero(x1 - hero.x, z1 - hero.z);
    }
    if (enemy && !hasMetWall && run.left > EPSILON) return;
    now().ram = null;
    if (!enemy || !cast.ability) return;
    emit('rammed', { ability: cast.ability, target: enemy, wall: hasMetWall });
    fight.hit(cast, enemy, { blow: cast.ability.wall });
  }

  // --- what the Stegosaurus knows --------------------------------------------------

  // Every blow keeps the hero in this body for longer.
  function stayOn() {
    const { longDay } = passives();
    const { ultimate } = now();
    if (longDay && ultimate) ultimate.extra = Math.min(fight.mostExtra(), ultimate.extra + longDay.seconds);
  }

  const plates = () => (now().plates > 0 ? fight.abilityFor('guard') : null);

  // Out of the plates comes whatever went in, from as far away as it likes. The spikes only
  // reach whoever is close.
  function throwBack(attacker, whole, isSpell) {
    const { spikedBack } = passives();
    const cast = castOf({ slot: 'guard' });
    if (plates()?.reflect) {
      emit('thrown-back', { attacker });
      fight.damageEnemy(attacker, whole * plates().reflect, { source: 'hero', slot: 'guard', ability: cast.ability, tick: true });
    }
    if (!spikedBack || isSpell || attacker.dead || distanceBetween(heroSpot(), positionOf(attacker)) > spikedBack.radius) return;
    emit('spiked', { attacker });
    fight.hit(cast, attacker, { blow: spikedBack, statuses: false, tick: true });
  }

  function harden({ ability }) {
    now().plates = ability.seconds;
    emit('hard-plates', { ability });
  }

  const mostFromOneBlow = () => (passives().thickAsStone ? getState().playerMaxHp * passives().thickAsStone.pct : Infinity);

  // Onto the tail, and off again into whoever is closest to it. That makes everyone mad. A
  // boss stays where it is.
  function skewer(cast, target) {
    const { ability } = cast;
    const hero = heroSpot();
    const { x, z } = positionOf(target);
    const [other] = fight.enemiesNear(target, THROW_REACH, target);
    fight.hit(cast, target);
    for (const enemy of fight.living()) Object.assign(enemy, { awake: true, lureTimer: ability.lure.seconds });
    if (target.boss) {
      emit('skewered', { ability, target });
      return;
    }
    const goal = other ? positionOf(other) : lineToward({ x, z }, turnToward(hero, { x, z }), THROWN_ALONE);
    if (!target.dead) field.pushEnemy(target, (goal.x ?? goal.x1) - x, (goal.z ?? goal.z1) - z);
    const to = target.dead ? { x: goal.x ?? goal.x1, z: goal.z ?? goal.z1 } : positionOf(target);
    const line = { x0: x, z0: z, x1: to.x, z1: to.z };
    emit('thrown', { ability, target, line, seconds: THROW_SECONDS });
    if (!target.dead) emit('tossed', { enemy: target });
    fight.later('thrown-lands', cast, THROW_SECONDS, { line, targetId: target.id });
  }

  // --- what the hero knows in every body -------------------------------------------

  const isAnimal = () => now().animal !== null;

  // In another body. Whoever leaves two feet can leave roots behind, and whoever comes back
  // to them stays tough for a while.
  function changedInto(animal, before) {
    const combat = now();
    const { partingRoots, quickChange, thickSkinned } = passives();
    if (animal === before) return;
    if (quickChange?.opener) combat.openerTimer = quickChange.opener.seconds;
    if (animal === null && thickSkinned) combat.thickTimer = thickSkinned.seconds;
    if (animal === null || before !== null || !partingRoots || combat.partingWait > 0) return;
    const { x, z } = heroSpot();
    const cast = castOf({ slot: 'attack' });
    combat.partingWait = partingRoots.wait;
    emit('parting-roots', { x, z, radius: partingRoots.radius });
    for (const enemy of fight.enemiesNear('hero', partingRoots.radius)) {
      if (partingRoots.blow) fight.hit(cast, enemy, { blow: partingRoots.blow, tick: true });
      if (!enemy.dead) fight.root(enemy, partingRoots.pin);
    }
  }

  // The reserves fill up under an animal, and are used up on two feet.
  function tickReserve(delta) {
    const { deepReserves } = passives();
    const combat = now();
    if (!deepReserves) combat.reserve = 0;
    else if (isAnimal()) combat.reserve = Math.min(1, combat.reserve + delta / deepReserves.fills);
    else combat.reserve = Math.max(0, combat.reserve - delta / deepReserves.lasts);
  }

  function leftOver() {
    if (isAnimal()) return 0;
    const { deepReserves, thickSkinned } = passives();
    const skin = now().thickTimer > 0 ? thickSkinned?.armorPct ?? 0 : 0;
    return Math.min(MOST_LEFT_OVER, (deepReserves?.armorPct ?? 0) * now().reserve + skin);
  }

  // A blow that should have been the last one. Once in every fight there is still a sprout.
  const isSprout = () => now().sprout !== null;
  function growBack() {
    const { evergreen } = passives();
    if (!evergreen || now().regrown) return;
    getState().playerHp = 1;
    if (isAnimal()) fight.toTwoFeet();
    Object.assign(now(), { sprout: evergreen.seconds, regrown: true, ram: null, rampage: null, prey: null });
    emit('sprouts', { seconds: evergreen.seconds });
  }

  function tickSprout(delta) {
    if (!isSprout()) return;
    now().sprout -= delta;
    if (now().sprout > EPSILON) return;
    now().sprout = null;
    const { evergreen } = passives();
    if (!evergreen) return;
    fight.healHero(getState().playerMaxHp * evergreen.healPct, 'Evergreen');
    emit('grown-back', { radius: evergreen.burst?.radius ?? 0 });
    if (!evergreen.burst) return;
    for (const enemy of fight.enemiesNear('hero', evergreen.burst.radius)) fight.hit(castOf({ slot: 'attack' }), enemy, { blow: evergreen.burst });
  }

  // Where somebody fell, a flower comes up.
  function plant(victim) {
    const combat = now();
    const { x, z } = positionOf(victim);
    combat.flowerCount += 1;
    combat.flowers.push({ id: combat.flowerCount, x, z, left: passives().seedlings.seconds, glows: GLOWS_EVERY });
    if (combat.flowers.length > MOST_FLOWERS) combat.flowers.shift();
    emit('flower-grows', { x, z });
  }

  function tickFlowers(delta) {
    const combat = now();
    if (combat.flowers.length === 0) return;
    const { seedlings } = passives();
    const hero = heroSpot();
    const { playerHp, playerMaxHp } = getState();
    const reach = seedlings?.reach ?? FLOWER_REACH;
    // It waits for somebody who needs it.
    let needs = playerHp > 0 && playerHp < playerMaxHp && !isSprout();
    combat.flowers = combat.flowers.filter((flower) => {
      flower.left -= delta;
      flower.glows -= delta;
      if (!seedlings || flower.left <= 0) return false;
      if (needs && distanceBetween(hero, flower) <= reach) {
        fight.healHero(getKit().humanMaxHp * seedlings.healPct, 'Seedlings');
        emit('flower-picked', { x: flower.x, z: flower.z });
        needs = getState().playerHp < playerMaxHp;
        return false;
      }
      if (flower.glows <= 0) {
        flower.glows += GLOWS_EVERY;
        emit('flower-glows', { x: flower.x, z: flower.z, seconds: GLOWS_EVERY });
      }
      return true;
    });
  }

  // --- the roots -------------------------------------------------------------------

  // They close over everyone around the enemy, and what they press out heals the hero.
  function crush(cast, target) {
    const { ability } = cast;
    const { x, z } = positionOf(target);
    emit('roots-crush', { ability, x, z, radius: ability.radius });
    for (const enemy of fight.enemiesNear(target, ability.radius)) fight.hit(cast, enemy);
    fight.healHero(getState().playerMaxHp * ability.healPct, ability.name);
  }

  const MOVES = { shred, rampage, crush, crack, ram, plates: harden, skewer };

  const EVENTS = {
    // Down goes everyone it hits on its way, and whoever it lands on.
    'thrown-lands'(cast, { line, targetId }) {
      const { crash } = cast.ability;
      const spot = { x: line.x1, z: line.z1 };
      const down = fight.living().filter((enemy) => distanceBetween(positionOf(enemy), spot) <= crash.radius);
      const passed = fight.enemiesAlong(line, crash.width).filter((enemy) => !down.includes(enemy));
      emit('thrown-lands', { ability: cast.ability, spot, targetId });
      for (const enemy of [...down, ...passed]) fight.hit(cast, enemy, { blow: crash });
    },
  };

  function forget() {
    if (now().prey && !getKit().loaned.shred) now().prey = null;
    if (now().rampage && fight.abilityFor(now().rampage.slot)?.kind !== 'rampage') now().rampage = null;
    if (now().ram && fight.abilityFor(now().ram.slot)?.kind !== 'ram') now().ram = null;
  }

  return {
    EVENTS,
    MOVES,
    armorPct: () => 1 - [lone('armorPct'), passives().ancientScales?.armorPct ?? 0, stubborn(), hardened(), plates()?.armorPct ?? 0, leftOver()].reduce((left, pct) => left * (1 - pct), 1),
    bit,
    bonusAgainst,
    calmDown,
    changedInto,
    cling,
    // How quick key 1 can get, or null for no quicker than usual.
    fastest: () => (isRaving() ? passives().rage.fastest : prey() ? getKit().loaned.shred.fastest : null),
    forget,
    hastePct: () => (isRaving() ? passives().rage.hastePct : 0) + shredHaste(),
    hurtBy,
    isBusy,
    growBack,
    isInFront,
    isPlanted,
    isPutOff,
    isSprout,
    pastCrest,
    killed,
    letGo,
    mostFromOneBlow,
    promiseCrit,
    power: () => lone('damagePct') + seesRed() + (now().openerTimer > 0 ? passives().quickChange?.opener?.pct ?? 0 : 0),
    prey,
    // A boss that a T. rex stares at takes its time.
    restPaceOf: (enemy) => (enemy.boss ? 1 / (1 + (passives().staredown?.pct ?? 0)) : 1),
    stopRunning,
    takeCrit,
    tick,
    weaknessOf,
  };
}
