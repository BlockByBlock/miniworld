// The Druid's ways to fight: with thorns and roots, or as an animal. The wolf bites until
// it raves, and fights best alone. The raptor brings its enemies down, and hits those
// hardest. The bull runs through everyone with its horns. The Triceratops turns its crest of bone to
// whoever comes. The Stegosaurus pins them down one by one. styles.js says which move comes next, and combat.js owns the rules of a
// single blow, and those of changing shape. No THREE, no DOM.

import {
  distanceBetween, isAhead, lineToward, turnToward,
} from './lines.js';
import { comesUp } from './styles.js';

const EPSILON = 1e-9;
// How fast somebody goes on the horns, and how far in front of the hero they are.
const RAM_SPEED = 24;
const ON_THE_HORNS = 2.2;
// In short steps, because collisions only look at where a step ends. Whoever gets less
// far than this share of a step has met a wall.
const RAM_STEP = 0.3;
const MET_WALL = 0.5;
// How often blood plates heal, in seconds.
const PULSE = 1;
// How often the blows of a boss make a Stegosaurus stay for longer, in seconds.
const CHALLENGE_PAUSE = 1;
// A stampede that gets less far than this share of a step turns away from the wall, and
// how often it leaves a mark on the floor.
const AGAINST_A_WALL = 0.5;
const HOOFBEATS = 0.14;
// How far away the prey can be before the claws come out of it, and how much longer it is
// dazed once somebody has thrown the hero off.
const HOLDS_ON = 4.6;
const DAZED_AFTER = 0.3;
// A flower is picked by whoever walks over it.
const FLOWER_REACH = 1.6;
const MOST_FLOWERS = 12;
const GLOWS_EVERY = 0.4;
// How far beside the hero the old tree grows, and how long it stands after the fight.
const TREE_BESIDE = 2.2;
const TREE_LINGERS = 0.8;

export const createDruidState = () => ({
  // How many enemies a wolf has around it in the room, or 0 for anybody else.
  crowd: 0,
  // How often the bull was hit lately.
  red: 0,
  redTimer: 0,
  // Somebody on the horns: { id, turn, left, slot }, and how used the hide is to blows.
  ram: null,
  hide: 0,
  hideTimer: 0,
  // Running by itself: { left, ran, turn, beat, slot, hits }. `hits` says how long nobody is hit
  // again, by id.
  rampage: null,
  // How much of a second's feast the hero has had, and how many enemies and how many
  // hits on a boss might have given a potion.
  feasted: 0,
  ripKills: 0,
  ripHits: 0,
  // How many times as hard the next bite is, or 0 for no harder than usual.
  crit: 0,
  // Whoever lies under the hero: { id, shreds, left }. `shreds` counts the blows since then,
  // and `left` is how long the hero still holds on without another one.
  prey: null,
  challengeWait: 0,
  // What blood plates do for the hero in any body: { left, pulse, armorPct, healPct }.
  plates: null,
  // What the hero keeps after being an animal: how full the reserves are, from 0 to 1, how
  // long they stay wild and after which body, and how long the head start and the wait for
  // the next roots still are.
  reserve: 0,
  wildTimer: 0,
  wildAs: null,
  openerTimer: 0,
  partingWait: 0,
  // The tree that stands by the hero: { uid, x, z, left }, where `left` is how long until
  // deep roots close again. And how long until another one can grow.
  tree: null,
  treeWait: 0,
  // Where somebody fell: { id, x, z, left, glows }.
  flowers: [],
  flowerCount: 0,
});

// `core` is what styles.js shares with every hero's styles.
export function createDruidStyles({
  getState, getKit, positionOf, field, emit, fight, now, heroSpot, byId, castOf,
}) {
  // Key 1 has to wait until nobody is on the horns anymore.
  const isBusy = () => Boolean(now().ram || now().rampage);

  function tick(delta) {
    if (now().redTimer === 0) now().red = 0;
    if (now().hideTimer === 0) now().hide = 0;
    tickRam(delta);
    tickRampage(delta);
    tickPlates(delta);
    tickPrey(delta);
    tickReserve(delta);
    tickTree(delta);
    tickFlowers(delta);
    if (now().feasted > 0) now().feasted = Math.max(0, now().feasted - (passives().feast?.most ?? 1) * delta);
    countCrowd();
  }

  // --- what the wolf knows ---------------------------------------------------------

  const passives = () => getKit().passives;

  const countCrowd = () => { now().crowd = passives().alphaWolf ? fight.living().length : 0; };
  // What it gets out of a full room, and out of somebody who is the last one.
  const forEach = (gift, what) => (gift ? Math.min(gift.most, now().crowd) * gift[what] : 0);
  const lone = (what) => (now().crowd === 1 ? passives().loneTarget?.[what] ?? 0 : 0);

  function bit(enemy, { source, slot, tick: isSmall }) {
    if (source !== 'hero' || slot === 'ultimate' || isSmall) return;
    const { feast, rip } = passives();
    const combat = now();
    if (feast && getState().playerHp > 0) {
      const share = Math.min(feast.healPct, feast.most - combat.feasted);
      combat.feasted += share;
      fight.trickle(getState().playerMaxHp * share, 'Feast');
    }
    if (!rip || !isBoss(enemy) || enemy.ripped >= rip.most) return;
    combat.ripHits += 1;
    if (!comesUp(combat.ripHits, rip.bossChance)) return;
    enemy.ripped += 1;
    emit('ripped-loose', { enemy, itemId: 'healingDraft' });
  }

  // A champion is one of the others here.
  const isBoss = (enemy) => enemy.boss && !enemy.champion;

  function killed(victim) {
    countCrowd();
    const { rip } = passives();
    if (rip && !isBoss(victim) && !victim.calledBy) {
      now().ripKills += 1;
      if (comesUp(now().ripKills, rip.chance)) emit('ripped-loose', { enemy: victim, itemId: 'healingDraft' });
    }
    if (passives().seedlings && !victim.calledBy) plant(victim);
  }

  // --- what the raptor knows -------------------------------------------------------

  // How much harder this enemy is hit, which a T. rex does to bosses with key 1.
  const bonusAgainst = (enemy, slot) => (enemy.heldTimer > 0 ? passives().heldTight?.pct ?? 0 : 0)
    + (enemy.boss && slot === 'attack' ? passives().apexPredator?.pct ?? 0 : 0);

  // Nobody is swallowed or impaled from across the room. That waits.
  const isPutOff = ({ kind, range }) => ['devour', 'impale'].includes(kind) && fight.enemiesNear('hero', range).length === 0;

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

  // Running with somebody on the horns, or by itself.
  const isPlanted = () => now().ram !== null || now().rampage !== null;

  function hurtBy({ attacker, isSpell, isBossTelegraph }) {
    const { ancientHide, seeingRed } = passives();
    const combat = now();
    if (ancientHide) Object.assign(combat, { hide: Math.min(ancientHide.most, combat.hide + 1), hideTimer: ancientHide.seconds });
    if (seeingRed) Object.assign(combat, { red: Math.min(seeingRed.most, combat.red + 1), redTimer: seeingRed.seconds });
    if (attacker?.boss) stayOn();
    if (isSpell || isBossTelegraph) letGo({ isThrown: true });
    callTree();
  }

  function stubborn() {
    const { stubborn: gift } = passives();
    return gift && getState().playerHp < getState().playerMaxHp * gift.below ? gift.armorPct : 0;
  }
  const seesRed = () => (passives().seeingRed?.pct ?? 0) * now().red;

  // --- what the Triceratops knows --------------------------------------------------

  // A crest of bone stands between the hero and whoever is in front.
  function isInFront({ attacker, origin = attacker && positionOf(attacker) }) {
    const { crestShield } = passives();
    return Boolean(crestShield && origin) && isAhead(heroSpot(), origin, field.heroTurn(), crestShield.degrees);
  }

  // How much of a blow gets past it. A spell breaks, unless it is a boss's.
  function pastCrest(info) {
    if (!isInFront(info)) return 1;
    const { armorPct, bossPct } = passives().crestShield;
    if (!info.isSpell) return 1 - armorPct;
    return info.attacker?.boss ? 1 - bossPct : 0;
  }
  const hardened = () => (passives().ancientHide?.pct ?? 0) * now().hide;

  // It runs by itself, and the player only turns it.
  function rampage({ slot, ability }) {
    now().rampage = { left: ability.seconds, ran: 0, turn: field.heroTurn(), beat: 0, slot, hits: {} };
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
    run.ran += delta;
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
      const { momentum } = passives();
      if (momentum) run.left = Math.max(run.left, Math.min(run.left + momentum.seconds, momentum.longest - run.ran));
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

  // Those who fight up close dare not come near. A boss does.
  const isCowed = (enemy) => passives().impressiveScale === true && enemy.stands === 'close' && !isBoss(enemy);

  // Whatever they were up to, they think better of it.
  function awe() {
    const enemies = fight.living().filter(isCowed);
    if (enemies.length === 0) return;
    for (const enemy of enemies) enemy.pendingEnemyAttack = null;
    emit('awed', { enemies });
  }

  // A tail that goes through the whole room is one mighty blow for somebody big.
  const meantFor = (ability, target) => (target?.boss && ability?.arcDegrees && getKit().loaned.challenge) || ability;

  // A boss that fights back keeps the hero in this body for longer. Something that goes on
  // hurting counts once in a while.
  function stayOn() {
    const { primalChallenge } = passives();
    const { ultimate, challengeWait } = now();
    if (!primalChallenge || !ultimate || challengeWait > 0) return;
    now().challengeWait = CHALLENGE_PAUSE;
    ultimate.extra = Math.min(fight.mostExtra(), ultimate.extra + primalChallenge.stays);
  }

  // They belong to the hero, and not to the body.
  function growPlates({ ability }) {
    const { seconds, armorPct, healPct } = ability;
    now().plates = { left: seconds, pulse: PULSE, armorPct, healPct };
    emit('blood-plates', { ability, blind: fight.living().filter(isUnseen) });
  }

  function tickPlates(delta) {
    const { plates } = now();
    if (!plates) return;
    plates.left -= delta;
    plates.pulse -= delta;
    if (plates.pulse <= EPSILON && getState().playerHp > 0) {
      plates.pulse += PULSE;
      fight.healHero(getState().playerMaxHp * plates.healPct, 'Blood Plates', { quiet: true });
    }
    if (plates.left <= EPSILON) now().plates = null;
  }

  // Only the big ones still see the hero.
  const isUnseen = (enemy) => now().plates !== null && !enemy.boss;

  const mostFromOneBlow = () => (passives().wellPlated ? getState().playerMaxHp * passives().wellPlated.pct : Infinity);

  // One spike is enough for anybody, so the next one is for the biggest of the others.
  function impale(cast, target) {
    const canBe = (enemy) => !enemy.boss && !enemy.impaled;
    const others = canBe(target) ? [] : fight.enemiesNear('hero', cast.ability.range).filter(canBe);
    const enemy = others.reduce((biggest, other) => (biggest && biggest.maxHp >= other.maxHp ? biggest : other), null) ?? target;
    emit('impales', { target: enemy });
    fight.hit(cast, enemy);
    if (!enemy.dead && !enemy.boss) enemy.impaled = true;
  }

  // --- what the hero knows in every body -------------------------------------------

  const isAnimal = () => now().animal !== null;

  // In another body. Whoever leaves two feet can leave roots behind, and whoever comes back
  // to them stays wild for a while.
  function changedInto(animal, before) {
    const combat = now();
    const { partingRoots, quickChange, stillWild } = passives();
    if (animal === before) return;
    countCrowd();
    awe();
    if (quickChange?.opener) combat.openerTimer = quickChange.opener.seconds;
    Object.assign(combat, { wildAs: before, wildTimer: animal === null && stillWild ? stillWild.seconds : 0 });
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

  const leftOver = () => (isAnimal() ? 0 : (passives().deepReserves?.armorPct ?? 0) * now().reserve);

  // How much harder the spells of a human hit who was an animal a moment ago.
  const wildness = () => (now().wildTimer > 0 ? passives().stillWild?.pct ?? 0 : 0);

  // The animal strikes along with key 1, at whoever that was for. That is no spell, so being
  // wild makes it no harder.
  function followUp(cast, target) {
    const { stillWild } = passives();
    if (wildness() === 0 || !target) return;
    const ability = getKit().remains[now().wildAs];
    const near = stillWild.radius ? fight.enemiesNear(target, stillWild.radius) : [target];
    if (near.every(({ dead }) => dead)) return;
    emit('strikes-along', { ability, target });
    for (const enemy of near) fight.hit({ ...cast, ability, move: null, echo: true }, enemy, { blow: stillWild.strike, bonus: -stillWild.pct });
  }

  // Whoever is badly hurt gets help from a tree, which comes out of the floor beside them and
  // takes the blows.
  function callTree() {
    const { treeHelp } = passives();
    const { playerHp, playerMaxHp } = getState();
    if (!treeHelp || now().treeWait > 0 || playerHp <= 0 || playerHp >= playerMaxHp * treeHelp.below) return;
    now().treeWait = treeHelp.wait;
    const companion = fight.callBeast(treeHelp.kind, treeHelp.seconds);
    const { x, z } = heroSpot();
    const turn = field.heroTurn();
    // From where the hero stands, because there may be a wall in between.
    field.putCompanion(companion, x, z);
    field.runCompanion(companion, Math.cos(turn) * TREE_BESIDE, -Math.sin(turn) * TREE_BESIDE);
    const spot = positionOf(companion);
    now().tree = { uid: companion.uid, x: spot.x, z: spot.z, left: treeHelp.every ?? 0 };
    emit('tree-grows', { companion });
    closeRoots();
  }

  function closeRoots() {
    const { treeHelp: { radius, pin } } = passives();
    const { x, z } = now().tree;
    emit('tree-grips', { x, z, radius });
    for (const enemy of fight.enemiesNear({ x, z }, radius)) fight.root(enemy, pin);
  }

  function tickTree(delta) {
    const { tree } = now();
    if (!tree) return;
    const { treeHelp } = passives();
    const standing = getState().companions.find(({ uid, down }) => uid === tree.uid && !down);
    if (standing && treeHelp) {
      // It does not come along to the next room.
      if (!fight.living().some(({ awake }) => awake)) standing.remaining = Math.min(standing.remaining, TREE_LINGERS);
      if (!treeHelp.every) return;
      tree.left -= delta;
      if (tree.left > EPSILON) return;
      tree.left += treeHelp.every;
      closeRoots();
      return;
    }
    now().tree = null;
    if (!treeHelp?.crash) return;
    emit('tree-crashes', { x: tree.x, z: tree.z, radius: treeHelp.crash.radius });
    fight.strikeAt(castOf({ slot: 'attack' }), tree, treeHelp.crash);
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
    let needs = playerHp > 0 && playerHp < playerMaxHp;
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

  const MOVES = { shred, rampage, crush, crack, ram, plates: growPlates, impale };

  function forget() {
    if (now().prey && !getKit().loaned.shred) now().prey = null;
    if (now().rampage && fight.abilityFor(now().rampage.slot)?.kind !== 'rampage') now().rampage = null;
    if (now().ram && fight.abilityFor(now().ram.slot)?.kind !== 'ram') now().ram = null;
  }

  return {
    MOVES,
    armorPct: () => 1 - [forEach(passives().alphaWolf, 'armorPct'), lone('armorPct'), stubborn(), hardened(), now().plates?.armorPct ?? 0, leftOver()].reduce((left, pct) => left * (1 - pct), 1),
    bit,
    bonusAgainst,
    changedInto,
    cling,
    followUp,
    // How quick key 1 can get, or null for no quicker than usual.
    fastest: () => (passives().hunger ? passives().hunger.fastest : prey() ? getKit().loaned.shred.fastest : null),
    forget,
    hastePct: () => forEach(passives().hunger, 'hastePct') + shredHaste(),
    hurtBy,
    isBusy,
    isInFront,
    isPlanted,
    isPutOff,
    isUnseen,
    isCowed,
    meantFor,
    pastCrest,
    killed,
    letGo,
    mostFromOneBlow,
    promiseCrit,
    power: () => forEach(passives().alphaWolf, 'damagePct') + lone('damagePct') + seesRed() + wildness() + (now().openerTimer > 0 ? passives().quickChange?.opener?.pct ?? 0 : 0),
    prey,
    // A boss that a T. rex stares at takes its time.
    restPaceOf: (enemy) => (enemy.boss ? 1 / (1 + (passives().staredown?.pct ?? 0)) : 1),
    stopRunning,
    takeCrit,
    tick,
    weaknessOf,
  };
}
