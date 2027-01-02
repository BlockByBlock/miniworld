// How a Mage of Frost fights: cold fills a bar on every enemy, and whoever is full of it
// freezes solid. styles.js says which move comes next, and combat.js owns the rules of a
// single blow. No THREE, no DOM.

const EPSILON = 1e-9;
// How often the hero looks who is near.
const LOOK_SECONDS = 0.1;
const BITE_SECONDS = 1;
const SPLINTER_SECONDS = 0.07;

export const createFrostState = () => ({
  // When the hero looks around again, and when frostbite hurts again.
  frostIn: 0,
  biteIn: BITE_SECONDS,
  // How many times cold had a chance to freeze somebody at once.
  flashTries: 0,
  // For how long the dome of ice stands, how long until it may close again, how many blows
  // it had a chance at, and how much it has kept from the hero.
  dome: 0,
  domeWait: 0,
  domeTries: 0,
  domeKept: 0,
  isDomeUp: false,
});

// Who needs how much cold. Every champion is a boss as well.
const sizeOf = ({ champion, boss }) => (champion ? 'champion' : boss ? 'boss' : 'foe');

// How full the cold bar of an enemy looks. While the ice holds, it says how much of that is left.
export const coldShare = ({ cold, frozenTimer, frozenFor }) => (frozenTimer > 0 ? Math.min(1, frozenTimer / Math.max(frozenFor, EPSILON)) : cold);

// `core` is what styles.js shares with every hero's styles.
export function createFrostStyles({
  getState, getKit, emit, fight, now, byId, castOf, comesUp, borrowTime, ignite,
}) {
  const styleNow = () => getKit().style;
  const passives = () => getKit().passives;
  // Every Mage knows how cold works, because any of them can learn a skill that is cold.
  const bar = () => getKit().coldBar;
  const isIced = ({ frozenTimer }) => frozenTimer > 0;
  const isBig = ({ boss, tough }) => boss || tough;

  // --- the cold bar ------------------------------------------------------------------

  // How many shards it takes to fill, and more after every time it was full.
  function needOf(enemy) {
    const size = sizeOf(enemy);
    return bar().needs[size] + (bar().more[size] ?? 0) * enemy.freezes;
  }

  // Whoever has been frozen once never gets quite warm again, for those who know how.
  const warmest = (enemy) => (enemy.wasFrozen ? passives().frostbite?.stays ?? 0 : 0);

  // `share` is how much of the bar it fills.
  function fillCold(enemy, share) {
    if (!bar() || enemy.dead || isIced(enemy)) return;
    enemy.coldTimer = bar().holds;
    enemy.cold = Math.min(1, enemy.cold + share);
    if (enemy.cold < 1 - EPSILON) return;
    enemy.freezes += 1;
    fight.freeze(enemy, bar().freeze);
  }

  // As much cold as this many shards, and now and then as much as it takes.
  function addCold(enemy, count) {
    if (!bar() || enemy.dead || isIced(enemy)) return;
    if (!flashes(enemy, count)) fillCold(enemy, count / needOf(enemy));
  }

  // The more cold at once, the likelier. It is a gift: the next time takes no more hits than
  // it would have.
  function flashes(enemy, count) {
    const { flashFreeze } = passives();
    if (!flashFreeze) return false;
    now().flashTries += 1;
    if (!comesUp(now().flashTries, (isBig(enemy) ? flashFreeze.big : flashFreeze.chance) * Math.min(1, count))) return false;
    const { radius = 0, share, freeze = bar().freeze } = flashFreeze;
    emit('flash-freeze', { enemy, radius });
    Object.assign(enemy, { cold: 1, coldTimer: bar().holds });
    fight.freeze(enemy, freeze);
    if (radius) for (const other of fight.enemiesNear(enemy, radius, enemy)) fillCold(other, share);
    return true;
  }

  // Somebody has just frozen solid, whoever did it. Ice that comes from elsewhere leaves the
  // bar as it is.
  function froze(enemy) {
    enemy.wasFrozen = true;
    enemy.brittle = 0;
    enemy.cold = Math.max(warmest(enemy), enemy.cold < 1 - EPSILON ? enemy.cold : 0);
    const { iceRing, warmIce } = passives();
    if (iceRing) now().ringWait = Math.max(0, now().ringWait - iceRing.sooner);
    if (warmIce) warm(enemy, warmIce);
  }

  // A Warm Heart gets a spark back from everybody who freezes, and some burn for it.
  function warm(enemy, rules) {
    emit('warm-spark', { enemy });
    fight.healHero(getState().playerMaxHp * (enemy.boss ? rules.bossPct : rules.healPct), 'Warm Heart');
    if (rules.damage) fight.hit(castOf({ slot: 'attack' }), enemy, { blow: rules, tick: true, statuses: false });
  }

  const coldPart = (enemy) => (enemy.cold > 0 && !isIced(enemy) && bar() ? bar().most * enemy.cold : 0);

  // How much more somebody takes who is frozen, from everyone.
  function moreOn(enemy) {
    const { coldBar, brittle } = styleNow();
    if (!coldBar || !isIced(enemy)) return 0;
    return coldBar.morePct + (brittle?.pct ?? 0) * enemy.brittle;
  }

  // --- key 1 -------------------------------------------------------------------------

  function throwSpear(cast, target) {
    borrowTime();
    fight.fly(cast, target, () => {
      pierce(cast, target);
      ignite(target);
    });
  }

  function pierce(cast, target) {
    const { cleanBreak } = styleNow();
    const wasIced = isIced(target);
    const isClean = wasIced && Boolean(cleanBreak) && (isBig(target) || target.hp < target.maxHp * cleanBreak.below);
    const scale = (wasIced ? cast.ability.vsIce : 1) * (isClean && isBig(target) ? cleanBreak.times : 1);
    const atLeast = isClean && !isBig(target) ? target.hp : 0;
    if (wasIced) emit('ice-struck', { target, isClean: atLeast > 0 });
    fight.hit(cast, target, { scale, atLeast });
  }

  // --- a ball of ice -------------------------------------------------------------------

  // Somebody alone gets all of it at once.
  function throwBall(cast, target) {
    fight.fly(cast, target, () => {
      const { ability } = cast;
      if (fight.enemiesNear(target, ability.jumpRadius, target).length > 0) {
        ballLands(cast, target, { index: 0, visits: {} });
        return;
      }
      emit('ball-bursts', { target, ability });
      fight.hit(cast, target, { blow: ability.alone });
    });
  }

  function ballLands(cast, target, { index, visits }) {
    const { ability } = cast;
    emit('ball-lands', { target, ability, index });
    const near = fight.enemiesNear(target, ability.jumpRadius, target);
    fight.hit(cast, target, { scale: 1 + ability.harderPct * index, tick: index > 0 });
    visits[target.id] = (visits[target.id] ?? 0) + 1;
    if (index >= ability.jumps) return;
    // To whoever it has met the least, and the closest of those.
    const [next] = near.filter(({ dead }) => !dead).sort((first, second) => (visits[first.id] ?? 0) - (visits[second.id] ?? 0));
    if (!next) return;
    emit('ball-jumps', { from: target, to: next, ability, index, seconds: ability.every });
    fight.later('ball', cast, ability.every, { targetId: next.id, index: index + 1, visits });
  }

  // --- what else is cold ---------------------------------------------------------------

  function raiseRing() {
    const { iceRing } = passives();
    now().ringWait = iceRing.wait;
    emit('ice-ring', { radius: iceRing.radius });
    for (const enemy of fight.enemiesNear('hero', iceRing.radius)) fight.hit(castOf({ slot: 'attack' }), enemy, { blow: iceRing, tick: true });
  }

  // Whoever hit the hero is sorry for it.
  function answer(attacker) {
    const { iceArmor } = passives();
    if (!iceArmor || attacker.dead) return;
    const near = iceArmor.radius ? fight.enemiesNear(attacker, iceArmor.radius, attacker) : [];
    emit('ice-armor', { enemy: attacker, radius: iceArmor.radius ?? 0 });
    for (const enemy of [attacker, ...near]) addCold(enemy, iceArmor.cold);
  }

  // --- the Snow Queen, who closes a dome of ice around the hero -------------------------

  // Called before a blow lands, so that the dome softens the one that closes it, too.
  function brace({ attacker }) {
    const { snowQueen } = passives();
    const combat = now();
    if (!snowQueen || !attacker || combat.dome > 0 || combat.domeWait > 0) return;
    const { playerHp, playerMaxHp } = getState();
    const { chance, most, seconds, wait, saves } = snowQueen;
    const health = playerHp / playerMaxHp;
    combat.domeTries += 1;
    if (!comesUp(combat.domeTries, chance + (most - chance) * (1 - health))) return;
    Object.assign(combat, { dome: seconds, domeWait: wait, domeKept: 0, isDomeUp: true });
    emit('dome-closes', { seconds });
    if (saves && health < saves.below) fight.healHero(playerMaxHp * saves.healPct, 'Snow Queen');
  }

  const domePct = () => (now().dome > 0 ? passives().snowQueen?.armorPct ?? 0 : 0);

  function hurtBy(amount) {
    const pct = domePct();
    if (pct) now().domeKept += amount * (pct / (1 - pct));
  }

  function domeMelts() {
    const combat = now();
    const back = combat.domeKept * (passives().snowQueen?.healPct ?? 0);
    Object.assign(combat, { dome: 0, domeKept: 0, isDomeUp: false });
    emit('dome-melts', { amount: back });
    if (back > 0) fight.healHero(back, 'Snow Queen');
  }

  // --- time goes by --------------------------------------------------------------------

  // An enemy has just lost some of its health.
  function struck(enemy, lost, { source, tick: isSmall }) {
    const { brittle } = styleNow();
    if (!brittle || !isIced(enemy) || source !== 'hero') return;
    enemy.brittle = Math.min(brittle.most, enemy.brittle + 1);
    // No splinter comes from a splinter, or from something that goes on and on.
    if (!brittle.splinter || isSmall) return;
    fight.later('splinter', castOf({ slot: 'attack' }), SPLINTER_SECONDS, { fromId: enemy.id });
  }

  function tick(delta) {
    if (!bar()) return;
    const combat = now();
    const { iceRing, frostbite } = passives();
    if (combat.isDomeUp && combat.dome === 0) domeMelts();
    let isFight = false;
    for (const enemy of fight.living()) {
      isFight ||= enemy.awake;
      if (isIced(enemy)) {
        enemy.coldTimer = bar().holds;
        continue;
      }
      enemy.brittle = 0;
      const least = warmest(enemy);
      if (enemy.coldTimer <= 0 && enemy.cold > least) enemy.cold = Math.max(least, enemy.cold - bar().melts * delta);
    }
    if (!isFight) return;
    combat.frostIn -= delta;
    if (combat.frostIn <= EPSILON) {
      combat.frostIn = LOOK_SECONDS;
      if (iceRing && combat.ringWait === 0 && fight.enemiesNear('hero', iceRing.reach).some(({ awake }) => awake)) raiseRing();
    }
    combat.biteIn -= delta;
    if (combat.biteIn > EPSILON) return;
    combat.biteIn = BITE_SECONDS;
    if (!frostbite?.bite) return;
    const { bite } = frostbite;
    for (const enemy of fight.living()) if (enemy.wasFrozen) fight.damageEnemy(enemy, enemy.boss ? bite.wardenDamage : bite.damage, { source: 'frostbite', tick: true });
  }

  const EVENTS = {
    ball(cast, { targetId, index, visits }) {
      const target = byId(targetId);
      if (target && cast.ability.kind === 'chainFrost') ballLands(cast, target, { index, visits });
    },
    splinter(cast, { fromId }) {
      const from = byId(fromId);
      const { splinter } = styleNow().brittle ?? {};
      if (!from || !splinter) return;
      const [target] = fight.enemiesNear(from, splinter.radius, from);
      if (!target) return;
      emit('splinter', { from, target });
      fight.hit(cast, target, { blow: splinter, tick: true });
    },
  };

  return {
    EVENTS,
    MOVES: { spear: throwSpear, chainFrost: throwBall },
    addCold,
    answer,
    armorPct: () => 1 - (1 - (passives().iceArmor?.pct ?? 0)) * (1 - domePct()),
    brace,
    forget() {
      if (!bar()) for (const enemy of fight.living()) Object.assign(enemy, { cold: 0, brittle: 0 });
    },
    froze,
    hurtBy,
    pierce,
    moreOn,
    // How fast time passes for somebody who is cold, and how much weaker they hit.
    paceOf: (enemy) => 1 - coldPart(enemy),
    struck,
    tick,
    weaknessOf: (attacker) => (attacker ? coldPart(attacker) : 0),
  };
}
