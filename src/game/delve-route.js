// The one route of a whole run: from Ravenrest through the crypt and the forest,
// home, along the shore, and through the village once the dead are in it. Shared by tests/game-core.test.mjs,
// tests/browser/delve.test.mjs, and tools/crypt-headless.mjs, so the walkthrough
// exists exactly once.
//
// Ordinary rooms are cleared through clearRoom(), an accelerated test
// affordance that stands in for room combat; every boss is fought for real.

import { WORLD_DATA } from '../world-data.js';
import { isInside } from './foes.js';
import { RARITIES, verdictOn } from './gear.js';
import { resolveKit } from './heroes.js';
import { pointAlong } from './lines.js';
import { formsOpen, giantAhead, learnBlock, nextEntries, openUltimates, skillLevel } from './skill-tree.js';
import { zoneContains } from './world-rules.js';

// How soon somebody notices that they need a draft.
const SIP_SECONDS = 0.25;
// How often somebody who parries looks for the next blow.
const GLANCE_SECONDS = 0.05;
const FIGHT_LOOP_GUARD = 6000;
// How many shadows are enough for a Dark End, and how many bombs around somebody are.
const ENOUGH_SHADOWS = 6;
const FEW_BOMBS = 5;
const MANY_BOMBS = 12;
const gate = (corridorId) => ({ type: 'openGate', corridorId });
const move = (x, z) => ({ type: 'moveTo', x, z });
const clear = (roomId) => ({ type: 'clearRoom', roomId });
const boss = (roomId) => ({ type: 'fight', roomId });
const chest = (chestId) => ({ type: 'interact', kind: 'chest', id: chestId });
// Champions may be skipped, and so may the way to them and back.
const champion = (...steps) => steps.map((step) => ({ ...step, champion: true }));

// From the tavern, around the well, down to the archery yard, and into the crypt.
const VILLAGE_STEPS = [
  move(-3, 0), move(-3, 6), move(0.8, 9.6),
  { type: 'talkTo', role: 'Hunter' },
  { type: 'tick', delta: 1.0, leadsTo: 'dungeon' },
];

// From the crypt's door to the village.
export const CRYPT_STEPS = [
  gate('entry-corridor'), move(0, 14), clear('hub'), move(-4, 11),

  // West: out through the Burial Hall, and back through the Cinder Court.
  gate('west-corridor'), move(-26, 9), clear('westGate'),
  gate('west-deep-corridor'), move(-46, 9), clear('westBurial'), move(-47, 5),
  gate('west-drop'), move(-47, -5), clear('westOssuary'),
  ...champion(move(-47, -13), gate('slag-corridor'), move(-47, -24), boss('slagPit'), move(-47, -23), gate('slag-corridor'), move(-47, -11)),
  move(-42, -8), gate('west-court-corridor'), move(-30, -8), boss('westCourt'),
  move(-26, -14.4), chest('west-seal'), move(-21, -3),
  gate('west-return'), move(-9, -3),

  // East, the same way around.
  move(-9, 8), move(9, 8), gate('east-corridor'), move(26, 8), clear('eastGate'),
  gate('east-deep-corridor'), move(45, 9), clear('eastFlooded'), move(55, 5),
  gate('east-drop'), move(55, -5), clear('eastCistern'),
  ...champion(move(53, -13), gate('reliquary-corridor'), move(53, -24), boss('reliquary'), move(53, -23), gate('reliquary-corridor'), move(53, -11)),
  move(47, -8), gate('east-court-corridor'), move(33, -8), boss('eastCourt'),
  move(28, -14.4), chest('east-seal'), move(21, -3),
  gate('east-return'), move(9, -3),

  // North, down to the Warden.
  move(0, -3), gate('north-corridor'), move(0, -17), clear('northHall'), move(-10, -23),
  gate('archive-corridor'), move(-21.6, -23), clear('northLibrary'), move(-27, -36), chest('archive-key'), move(-21, -36),
  gate('echo-corridor'), move(-9, -36), clear('northEcho'),
  ...champion(move(10, -40), gate('web-corridor'), move(23, -40), boss('webCellar'), move(21, -40), gate('web-corridor'), move(9, -40)),
  move(0, -43), gate('warden-corridor'), move(0, -55), boss('wardenKeep'),
  move(-6, -65.8), chest('warden-spoils'), move(0, -66.6), { type: 'interact', kind: 'passage', id: 'keep-stairs' },

  // Through the Gloamwood and home.
  move(0, -112), gate('trail-glade'), move(0, -128), clear('forestGlade'), move(13, -134),
  gate('trail-camp'), move(29, -134), clear('forestCamp'), move(35, -143),
  gate('trail-stones'), move(35, -157), boss('forestStones'), move(22, -172),
  gate('trail-home'), move(6, -172), move(-9, -172),
];

// Vale reads the chart, and Elin opens the coast road.
const VILLAGE_STOP_STEPS = [
  move(0.5, 7), move(5, 5), { type: 'talkTo', role: 'Artificer' },
  move(0.5, 7), move(-3, 6), move(-5.2, 4.6), { type: 'talkTo', role: 'Town guard' },
  { type: 'tick', delta: 1.0, leadsTo: 'dungeon' },
];

// From cove to cove along the shore, around to the wreck, and home over the cliffs.
const SHORE_STEPS = [
  move(20, -220), gate('coast-dunes'), move(9, -220), clear('shoreDunes'), move(-12, -221),
  gate('coast-flats'), move(-23, -221), clear('shoreFlats'), move(-33, -230),
  gate('coast-pools'), move(-33, -241), clear('shorePools'),
  ...champion(move(-44, -249), gate('coast-burrow'), move(-56, -249), boss('shoreBurrow'), move(-54, -249), gate('coast-burrow'), move(-43, -249)),
  move(-20, -249), gate('coast-camp'), move(-9, -249), boss('shoreCamp'), move(12, -249),
  gate('coast-grove'), move(23, -249), clear('shoreGrove'), move(42, -249),
  gate('coast-harbor'), move(54, -249), boss('shoreHarbor'),
  ...champion(move(65, -240), gate('coast-powder'), move(65, -229), boss('shorePowder'), move(65, -230), gate('coast-powder'), move(65, -241)),
  move(74, -262), gate('coast-graveyard'), move(74, -287), clear('shoreGraveyard'),
  ...champion(move(78, -295), gate('coast-reef'), move(89, -295), boss('shoreReef'), move(88, -295), gate('coast-reef'), move(77, -295)),
  move(54, -295), gate('coast-hold'), move(43, -295), clear('shoreHold'), move(26, -295),
  gate('coast-anchors'), move(15, -295), clear('shoreAnchors'), move(-4, -295),
  gate('coast-wreck'), move(-15, -295), boss('shoreWreck'), move(-37, -304.8), chest('captain-chest'), move(-44, -296),
  gate('coast-road'), move(-55, -296), move(-69, -296),
];

// Up the road into the overrun village: Rowan in the archery yard, Elin at the
// market, Vale in the forge, and then the Warden in the square.
const RAVENREST_STEPS = [
  move(0, -350), gate('raven-gate'), move(0, -360), clear('ravenGate'), move(10.5, -367),
  gate('raven-yard'), move(21, -367), clear('ravenYard'), move(20, -367), gate('raven-yard'), move(10, -367), move(0, -375.5),
  gate('raven-street'), move(0, -386), clear('ravenStreet'), move(-11.5, -395),
  gate('raven-market'), move(-22, -395), clear('ravenMarket'), move(-21, -395), gate('raven-market'), move(-11, -395), move(11.5, -395),
  gate('raven-forge'), move(22, -395), clear('ravenForge'), move(21, -395), gate('raven-forge'), move(11, -395), move(0, -405.5),
  gate('raven-square'), move(0, -416), boss('ravenSquare'), move(0, -432.8), chest('crown-rest'),
  { type: 'tick', delta: 0.2, leadsTo: 'town' },
];

// In the morning, Wren is waiting.
const HOMECOMING_STEPS = [move(-3, 10), { type: 'talkTo', role: 'Lost hero' }];

export const DELVE_STEPS = [
  ...VILLAGE_STEPS, ...CRYPT_STEPS, ...VILLAGE_STOP_STEPS, ...SHORE_STEPS, ...RAVENREST_STEPS, ...HOMECOMING_STEPS,
];

// Whether a player would use this now. What surrounds the hero has to reach a foe, and
// anything else is worth it as soon as one is near.
export function worthUsing(ability, distance) {
  if (!ability) return false;
  const {
    kind, range, damage, radius,
  } = ability;
  // The wolf has to be near, and it runs to them by itself.
  if (kind === 'alpha') return true;
  return distance <= (range || (damage && radius) || 9);
}

// Every Rewind in a jump ahead repeats what came right before it, so that is when to jump.
// Nightshade belongs to a Cheap Steal, and a Dark End is worth it once there are shadows to spend.
export const isTooEarly = ({ abilities, chain }, slot, { comingKind, hasStunned, shadows }) => {
  const { kind } = abilities[slot];
  if (kind === 'nightshade') return !hasStunned;
  if (kind === 'darkEnd') return shadows < ENOUGH_SHADOWS;
  return kind === 'tomorrow' && comingKind !== 'rewind' && chain.some((move) => move.kind === 'rewind');
};

// Whether an Assassin would set off the bombs now: as soon as they are enough for
// somebody, or else once there are a few, and with a Chain Reaction a few more.
export function isTimeForBombs({ passives: { bomb, chainReaction } }, { effects: { bombs }, standing }) {
  if (bombs.length === 0) return false;
  const enough = chainReaction ? MANY_BOMBS : FEW_BOMBS;
  return standing.some((enemy) => {
    const near = bombs.filter(({ x, z }) => Math.hypot(x - enemy.x, z - enemy.z) <= bomb.radius).length;
    const each = enemy.boss ? bomb.wardenDamage : bomb.damage;
    return near >= enough || (near > 0 && near * each >= enemy.hp);
  });
}

// Who borrows time has a Frostbolt ready again while the last one still holds.
const isStillHeld = ({ passives }, { frozenTimer, stunTimer }) => (
  passives.borrowed !== undefined && Math.max(frozenTimer, stunTimer) > 0.5);

// The next skill to learn or to raise, filling the branches in the given order, or
// null when everything is learned or the points have to be saved up for it. Within
// a branch, whatever is open rises together. `version` says which of the two each
// skill becomes, and `first` what has to come before everything else.
export function nextSkill(hero, { learned, points }, { branches = [0, 1, 2], version = 0, first = [] } = {}) {
  const wanted = first.find((entry) => learnBlock(hero, { learned, points: Infinity }, entry) === null);
  if (wanted) return learnBlock(hero, { learned, points }, wanted) === null ? wanted : null;
  for (const index of branches) {
    const { forms } = hero.tree[index];
    if (forms) {
      // One side is enough for anybody.
      const other = hero.tree.some((branch) => branch.forms && branch.forms !== forms && skillLevel(learned, branch.forms[0].body) > 0);
      const next = other ? null : forms.find(({ body }) => learnBlock(hero, { learned, points: Infinity }, body) === null);
      if (next) return learnBlock(hero, { learned, points }, next.body) === null ? next.body : null;
      continue;
    }
    const open = hero.tree[index].skills
      .map((skill) => {
        const entries = nextEntries(learned, skill);
        return { entry: entries[version] ?? entries[0], level: skillLevel(learned, skill.id) };
      })
      .filter(({ entry }) => learnBlock(hero, { learned, points: Infinity }, entry) === null)
      .sort((first, second) => first.level - second.level);
    if (open.length > 0) return learnBlock(hero, { learned, points }, open[0].entry) === null ? open[0].entry : null;
  }
  return null;
}

// The ultimate of the first branch that has one open, or null when none has yet, or when
// a giant is worth waiting for.
export function nextUltimate(hero, progress, { branches = [0, 1, 2] } = {}) {
  const open = openUltimates(hero, progress);
  const ahead = giantAhead(hero, progress);
  const first = branches.map((index) => hero.tree[index]).find((branch) => branch === ahead || open.includes(branch.ultimate.id));
  return first && first !== ahead ? first.ultimate.id : null;
}

export function spendPoints(core, plan) {
  for (;;) {
    const { hero } = core.describe();
    const entry = nextSkill(WORLD_DATA.heroes.roster[hero.id], hero, plan);
    if (!entry) break;
    core.learnSkill(entry);
  }
  const { hero } = core.describe();
  const ultimateId = nextUltimate(WORLD_DATA.heroes.roster[hero.id], hero, plan);
  if (ultimateId) core.unlockUltimate(ultimateId);
}

// Where to step to leave every mark on the floor, or null when the hero stands
// clear or cannot make it in time. `canStand(point)` rules out walls.
export function stepClear(hero, threats, { speed, canStand = () => true }) {
  const near = threats.filter(({ shapes }) => shapes.some((shape) => isInside(hero, shape)));
  if (near.length === 0) return null;
  const left = Math.min(...near.map(({ remaining }) => remaining));
  const safe = (point) => !threats.some(({ shapes }) => shapes.some((shape) => isInside(point, shape)));
  for (let distance = 0.6; distance <= speed * left; distance += 0.6) {
    for (let turn = 0; turn < 16; turn += 1) {
      const point = pointAlong(hero, (turn / 16) * Math.PI * 2, distance);
      if (safe(point) && canStand(point)) return point;
    }
  }
  return null;
}

// Someone who notices only so many out of every three things. Takes the names of all that
// are there now, and returns those that were missed.
function createWatcher(noticed) {
  let seen = 0;
  let known = new Set();
  let missed = new Set();
  return (names) => {
    for (const name of names) {
      if (known.has(name)) continue;
      seen += 1;
      if (seen % 3 >= noticed) missed.add(name);
    }
    known = new Set(names);
    missed = new Set([...missed].filter((name) => known.has(name)));
    return missed;
  };
}

// Someone who steps out of marks, but notices only `dodges` out of every three.
// Returns where to go, or null to stay and fight.
export function createDodger(dodges) {
  const watch = createWatcher(dodges);
  return (hero, threats, options) => {
    const names = threats.map(({ label, shapes: [shape] }) => `${label}${shape.x ?? shape.x0}`);
    const missed = watch(names);
    return stepClear(hero, threats.filter((_, index) => !missed.has(names[index])), options);
  };
}

// How long before it lands somebody who waits for a blow raises the sword.
const SWORD_LEAD_SECONDS = 0.35;
const SPELL_BREAKER_REACH = 8;
// A Shield Slam is for somebody in trouble: this little health, or this many enemies this close.
const TROUBLE = { health: 0.4, enemies: 3, radius: 4 };

// Someone who fights as a Duelist, but notices only `notices` out of every three blows, marks
// on the floor, and spells. Goes by what describeFight() says.
export function createDuelist(notices) {
  const watch = createWatcher(notices);
  const watchCasts = createWatcher(notices);
  const nameOf = ({ label, shapes: [shape] }) => `${label}${shape.x ?? shape.x0}`;
  const noticed = ({ swings, threats }) => {
    const missed = watch([...swings.map(({ id }) => id), ...threats.map(nameOf)]);
    return { swings: swings.filter(({ id }) => !missed.has(id)), marks: threats.filter((threat) => !missed.has(nameOf(threat))) };
  };
  // Some of what a boss marks gets past the sword, so it is only worth it for the reward.
  const isForSword = ({ parryWait, effects }, { remaining, byBoss }) => parryWait < remaining && !(byBoss && effects.reward > 0);
  return {
    // Whether to raise the sword now.
    isDue(view) {
      const { swings, marks } = noticed(view);
      const coming = [...swings, ...marks.filter((mark) => isForSword(view, mark) && mark.shapes.some((shape) => isInside(view.player, shape)))];
      return view.parryWait <= 0 && coming.some(({ remaining }) => remaining < SWORD_LEAD_SECONDS);
    },
    // The marks that are better left than parried.
    toLeave: (view) => noticed(view).marks.filter((mark) => !isForSword(view, mark)),
    // What to pick for the next good parry, and who casts something that it breaks right now.
    pick({ effects: { reward }, player, standing }) {
      const within = (radius) => standing.filter(({ x, z, dormant }) => !dormant && Math.hypot(x - player.x, z - player.z) < radius);
      const casting = within(SPELL_BREAKER_REACH).filter(({ isCasting }) => isCasting);
      const missed = watchCasts(casting.map(({ id }) => id));
      const caster = reward > 0 ? casting.find(({ id }) => !missed.has(id)) ?? null : null;
      if (caster) return { use: 'spellBreaker', caster };
      const isInTrouble = player.hp < player.maxHp * TROUBLE.health || within(TROUBLE.radius).length >= TROUBLE.enemies;
      return { use: isInTrouble ? 'shieldSlam' : 'perfect', caster };
    },
  };
}

// How little health somebody has left before they press key 4. A heal must not go to waste,
// whoever hits harder the more hurt they are keeps it for later, and the others press it soon.
function extraBelow({ abilities: { extra }, style }) {
  if (extra?.kind === 'heal') return 0.65;
  return style.rage ? 0.5 : 0.8;
}

// Drinks one draft if the hero has less than this share of their health.
function drinkBelow(core, share) {
  const { player } = core.describeFight();
  return player.hp < player.maxHp * share && core.drink().ok;
}

// Fights through real useAction() calls until the room is clear: step out of
// marks, heal when low, guard when pressed, parry, then whatever hits. Returns false on
// defeat. `onTurn` receives what the hero sees before each decision, and `thirst` is
// the share of their health below which they drink.
export function fight(core, roomId, { dodges = 2, parries = 2, thirst = 0.5, onTurn } = {}) {
  const dodge = createDodger(dodges);
  const duelist = createDuelist(parries);
  // Nobody learns anything in the middle of a fight.
  const { id: heroId, ...grown } = core.describe().hero;
  let kit = resolveKit(WORLD_DATA.heroes, { heroId, ...grown, combat: core.describe().effects });
  const forms = formsOpen(kit.hero, grown.learned);
  // Lets time go by. A Duelist looks for blows to parry meanwhile. Returns whether one was
  // turned aside, so that key 1 works at once.
  const isDuelist = kit.abilities.interrupt.kind === 'parry';
  const isParrier = isDuelist && parries > 0;
  const pass = (seconds) => {
    if (!isParrier) {
      core.tick(seconds);
      return false;
    }
    for (let left = seconds; left > 1e-6; left -= GLANCE_SECONDS) {
      const before = core.describeFight(roomId);
      if (duelist.isDue(before)) core.useAction('interrupt');
      core.tick(Math.min(left, GLANCE_SECONDS));
      if (!before.effects.hasParried && core.describeFight(roomId).effects.hasParried) return true;
    }
    return false;
  };
  // The guard counts simulation turns (waits included), not swings.
  for (let turn = 0; turn < FIGHT_LOOP_GUARD; turn += 1) {
    // Two quick blows can take half of somebody's health, also on the way out of a mark.
    drinkBelow(core, thirst);
    const view = core.describeFight(roomId);
    onTurn?.(view);
    if (view.failed) return false;
    const { player, standing } = view;
    if (!standing.some(({ calledBy }) => !calledBy)) return true;
    const distanceTo = (enemy) => Math.hypot(enemy.x - player.x, enemy.z - player.z);
    // Whoever is nearest, but a Sniper stays with the enemy whose weak spot is open,
    // as long as they can reach it.
    const { aimId } = view.effects;
    // Who wants to be alone with the boss gets rid of the others first.
    const isInTheWay = ({ boss }) => Boolean(kit.passives.alone) && !boss;
    const farness = (enemy) => (enemy.id === aimId && distanceTo(enemy) <= kit.abilities.attack.range ? 0 : distanceTo(enemy) - (isInTheWay(enemy) ? 20 : 0));
    const foes = standing.filter(({ dormant }) => !dormant).sort((first, second) => farness(first) - farness(second));

    const options = { speed: WORLD_DATA.player.speed, canStand: core.canStand };
    const away = isParrier ? stepClear(player, duelist.toLeave(view), options) : dodge(player, view.threats, options);
    if (away) {
      // With a wall in the way, take the hit and think again.
      if (!core.moveTo(away.x, away.z).ok) pass(0.1);
      continue;
    }
    if (foes.length === 0) {
      pass(0.1);
      continue;
    }
    if (isTimeForBombs(kit, view)) core.setOffBombs();
    const health = player.hp / player.maxHp;
    // A draft takes no time, so nobody dies with one left.
    if (health < thirst - 0.1 && player.drafts > 0) core.drink();
    // The ancient animal for a crowd or somebody big, while it lasts, and else the first one,
    // so that the ancient one has more left for the next fight.
    const isWorthIt = foes.length > 2 || foes.some(({ boss, champion }) => boss || champion);
    for (const { body, lasts } of [...forms].reverse()) {
      if ((!lasts || isWorthIt) && (body === view.effects.animal || core.changeForm(body).ok)) break;
    }
    const { animal } = core.describeFight().effects;
    if (animal !== (kit.form?.body ?? null)) kit = resolveKit(WORLD_DATA.heroes, { heroId, ...grown, animal });
    // It runs by itself, so all there is to do is to turn it, back to whoever is behind.
    if (view.effects.rampage) {
      const [goal] = foes.filter(({ id }) => !(view.effects.rampage.hits[id] > 0.4));
      core.steer(goal?.x, goal?.z);
      core.tick(0.1);
      continue;
    }
    const distance = distanceTo(foes[0]);
    // On top of somebody, only key 1 counts.
    const { prey } = core.describeFight().effects;
    let recovery = 0;
    // An opening leap reaches less far than a throw.
    let isShort = false;
    const pick = isDuelist ? duelist.pick(view) : null;
    if (pick) core.pickUse(pick.use);
    const isUsed = (prey ? ['attack'] : [
      pick?.caster && 'attack',
      health < extraBelow(kit) && 'extra',
      ...['ultimate', 'signature', 'skill1', 'skill2', 'skill3', 'skill4'].filter((name) => worthUsing(kit.abilities[name], distance) && !isTooEarly(kit, name, view.effects)),
      !isDuelist && !isStillHeld(kit, foes[0]) && 'interrupt', 'attack',
    ]).some((slot, index) => {
      if (!slot) return false;
      const outcome = core.useAction(slot, (index === 0 && pick?.caster ? pick.caster : foes[0]).id);
      ({ recovery } = outcome);
      if (slot === 'attack') isShort = outcome.reason === 'out-of-range' && Boolean(kit.loaned.leap);
      return outcome.ok;
    });
    if (isUsed) {
      // Drinking works in the middle of a swing, too.
      for (let left = Math.max(0.1, recovery); left > 1e-6; left -= SIP_SECONDS) {
        const hasParried = pass(Math.min(left, SIP_SECONDS));
        drinkBelow(core, thirst);
        if (hasParried) break;
      }
      continue;
    }
    // Between two of those blows it stays where it is.
    if (prey) {
      core.tick(0.05);
      continue;
    }
    const reach = (isShort ? Math.min(kit.loaned.leap.range, kit.abilities.attack.range) : kit.abilities.attack.range) * 0.85;
    if (distance <= reach) {
      pass(0.1);
      continue;
    }
    const step = Math.min(distance - reach, 1);
    core.moveTo(
      player.x + ((foes[0].x - player.x) / distance) * step,
      player.z + ((foes[0].z - player.z) / distance) * step,
    );
    pass(0.1);
  }
  throw new Error(`the fight in ${roomId} did not converge`);
}

// What a careful player does before opening the next gate: rests, and drinks what it
// takes to go on with most of their health.
function rest(core) {
  const { player } = core.describe();
  if (player.hp < player.maxHp * 0.9) core.useAction('extra');
  core.tick(1);
  while (drinkBelow(core, 0.75));
}

// What someone goes by who has to choose between two relics.
function worthOf({ itemId, value }) {
  const { rarity, min, max } = WORLD_DATA.items[itemId];
  return RARITIES.indexOf(rarity) + (value - min) / (max - min + 1);
}

// Picks up whatever in the room is any good.
function gather(core, roomId) {
  const room = WORLD_DATA.roomById.get(roomId);
  for (const drop of core.describe().loot.filter(({ x, z }) => zoneContains(room, x, z))) {
    const { player } = core.describe();
    const verdict = verdictOn(drop, player, WORLD_DATA.items);
    const isBetter = verdict === 'ask' && worthOf(drop) > worthOf(player.gear.relic);
    if ((verdict === 'take' || isBetter) && core.moveTo(drop.x, drop.z).ok) core.interact();
  }
}

// The same, and what it cost: how long it took, how many drafts, the smallest share of
// their health the hero had left, and how many times all of it was lost in between. What an
// animal loses does not count as hurt: the hero behind it is as well as before.
function timedFight(core, roomId, { thirst, parries }) {
  const { elapsed: from, player: { drafts } } = core.describe();
  let lowest = 1;
  let hurt = 0;
  let before = null;
  const isWon = fight(core, roomId, {
    thirst,
    parries,
    onTurn({ player, effects }) {
      const share = player.hp / player.maxHp;
      lowest = Math.min(lowest, share);
      if (before !== null && !effects?.animal) hurt += Math.max(0, before - share);
      before = effects?.animal ? null : share;
    },
  });
  const { elapsed, player } = core.describe();
  return { isWon, seconds: elapsed - from, drafts: drafts - player.drafts, lowest, hurt };
}

// Executes DELVE_STEPS against a fresh core. `onStep` receives each completed
// step for logging, and how the fight went if there was one; failures throw with the step description. `until(view)` ends
// the delve early, and then no boss is fought either, because someone only wants to
// be there (see scenes.js).
export function runDelve(core, { onStep, champions = false, plan, thirst, parries, everyRoom = false, until = null } = {}) {
  const initial = core.describe();
  if (initial.mode !== 'town' || initial.interactionCount > 0 || initial.started
    || initial.finished || initial.failed) {
    throw new Error('The full delve requires a fresh game.');
  }
  const expect = (outcome, what) => {
    if (!outcome.ok) throw new Error(`${what}: ${outcome.reason}`);
    return outcome;
  };
  for (const step of DELVE_STEPS) {
    if (step.champion && !champions) continue;
    let fought = null;
    switch (step.type) {
      case 'talkTo':
        expect(core.talkTo(step.role), `talkTo ${step.role}`);
        break;
      case 'openGate':
        expect(core.openGate(step.corridorId), `gate ${step.corridorId}`);
        break;
      case 'moveTo':
        expect(core.moveTo(step.x, step.z), `moveTo(${step.x}, ${step.z})`);
        break;
      case 'clearRoom':
      case 'fight':
        if (until || (step.type === 'clearRoom' && !everyRoom)) expect(core.clearRoom(step.roomId), `clearRoom ${step.roomId}`);
        else {
          fought = timedFight(core, step.roomId, { thirst, parries });
          if (!fought.isWon) throw new Error(`the hero fell in ${step.roomId}`);
        }
        if (everyRoom || until) gather(core, step.roomId);
        if (everyRoom) rest(core);
        spendPoints(core, plan);
        break;
      case 'interact': {
        let outcome = expect(core.interact(), step.id);
        // Something may have dropped in front of it.
        while (outcome.kind === 'loot') outcome = expect(core.interact(), step.id);
        const found = outcome.chestId ?? outcome.passageId;
        if (outcome.kind !== step.kind || found !== step.id) throw new Error(`expected ${step.id}, got ${found ?? outcome.kind}`);
        break;
      }
      case 'tick':
        core.tick(step.delta);
        break;
      default:
        throw new Error(`Unknown delve step type: ${step.type}`);
    }
    onStep?.(step, fought);
    if (until?.(core.describe())) return core.describe();
  }
  const result = core.describe();
  if (!result.finished) throw new Error('The delve did not finish in the village.');
  return result;
}
