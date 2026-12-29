// The one route from Ravenrest through the crypt and the forest and home again,
// shared by tests/game-core.test.mjs, tests/browser/delve.test.mjs, and
// tools/crypt-headless.mjs, so the walkthrough exists exactly once.
//
// Ordinary rooms are cleared through clearRoom(), an accelerated test
// affordance that stands in for room combat; every boss is fought for real.

import { WORLD_DATA } from '../world-data.js';
import { isInside } from './foes.js';
import { resolveKit } from './heroes.js';
import { pointAlong } from './lines.js';
import { learnBlock } from './skill-tree.js';
import { zoneContains } from './world-rules.js';

const FIGHT_LOOP_GUARD = 6000;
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
  { type: 'tick', delta: 1.0 },
];

// Everything after that.
export const CRYPT_STEPS = [
  gate('entry-corridor'), move(0, 14),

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

export const DELVE_STEPS = [...VILLAGE_STEPS, ...CRYPT_STEPS];

// How far away a foe can be for this ability to be worth using. One the hero
// casts on themselves is worth it as soon as a foe is near.
export const reachOf = (ability) => ability.range || 9;

// Whether a player would use this now: with foes near, or hurt, for an escape.
export function worthUsing(ability, { distance, health }) {
  if (!ability || distance > reachOf(ability)) return false;
  return ability.kind !== 'blink' || health < 0.5;
}

// The next skill to learn, filling the branches in the given order, or null when
// everything is learned or the points have to be saved up for it.
export function nextSkill(hero, { learned, points }, branches = [0, 1, 2]) {
  for (const index of branches) {
    const next = hero.tree[index].skills.find(({ id }) => !learned.includes(id));
    if (next) return learnBlock(hero, { learned, points }, next.id) === null ? next.id : null;
  }
  return null;
}

export function spendPoints(core, branches) {
  for (;;) {
    const { hero } = core.describe();
    const skillId = nextSkill(WORLD_DATA.heroes.roster[hero.id], hero, branches);
    if (!skillId) return;
    core.learnSkill(skillId);
  }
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

// Someone who steps out of marks, but notices only `dodges` out of every three.
// Returns where to go, or null to stay and fight.
export function createDodger(dodges) {
  let seen = 0;
  let known = new Set();
  let ignored = new Set();
  return (hero, threats, options) => {
    const names = threats.map(({ label, shapes: [shape] }) => `${label}${shape.x ?? shape.x0}`);
    for (const name of names) {
      if (known.has(name)) continue;
      seen += 1;
      if (seen % 3 >= dodges) ignored.add(name);
    }
    known = new Set(names);
    ignored = new Set([...ignored].filter((name) => known.has(name)));
    return stepClear(hero, threats.filter((_, index) => !ignored.has(names[index])), options);
  };
}

// Fights through real useAction() calls until the room is clear: step out of
// marks, heal when low, guard when pressed, then whatever hits. Returns false on
// defeat.
export function fight(core, roomId, { dodges = 2 } = {}) {
  const dodge = createDodger(dodges);
  // The guard counts simulation turns (waits included), not swings.
  for (let turn = 0; turn < FIGHT_LOOP_GUARD; turn += 1) {
    const view = core.describe();
    if (view.failed) return false;
    const { player } = view;
    const standing = view.enemies.filter((enemy) => !enemy.dead && enemy.roomId === roomId);
    if (!standing.some(({ calledBy }) => !calledBy)) return true;
    const distanceTo = (enemy) => Math.hypot(enemy.x - player.x, enemy.z - player.z);
    const foes = standing.filter(({ dormant }) => !dormant).sort((first, second) => distanceTo(first) - distanceTo(second));

    const away = dodge(player, view.threats, { speed: WORLD_DATA.player.speed, canStand: core.canStand });
    if (away) {
      // With a wall in the way, take the hit and think again.
      if (!core.moveTo(away.x, away.z).ok) core.tick(0.1);
      continue;
    }
    if (foes.length === 0) {
      core.tick(0.1);
      continue;
    }
    const kit = resolveKit(WORLD_DATA.heroes, {
      heroId: view.hero.id, signatureId: view.hero.signatureId, learned: view.hero.learned,
    });
    const health = player.hp / player.maxHp;
    // A draft takes no time, so nobody dies with one in the pack.
    const draft = player.inventory.findIndex((itemId) => WORLD_DATA.items[itemId]?.kind === 'consumable');
    if (health < 0.4 && draft >= 0) core.consume(draft);
    const distance = distanceTo(foes[0]);
    const slot = [
      health < 0.5 && 'heal', health < 0.8 && 'guard',
      ...['signature', 'key3', 'key7', 'key8'].filter((name) => worthUsing(kit.abilities[name], { distance, health })),
      'interrupt', 'attack',
    ].find((candidate) => candidate && core.useAction(candidate, foes[0].id).ok);
    if (slot) {
      core.tick(Math.max(0.1, kit.abilities[slot].recovery));
      continue;
    }
    const reach = kit.abilities.attack.range * 0.85;
    if (distance <= reach) {
      core.tick(0.1);
      continue;
    }
    const step = Math.min(distance - reach, 1);
    core.moveTo(
      player.x + ((foes[0].x - player.x) / distance) * step,
      player.z + ((foes[0].z - player.z) / distance) * step,
    );
    core.tick(0.1);
  }
  throw new Error(`the fight in ${roomId} did not converge`);
}

// Picks up the drafts that the fight left on the floor, as long as there is room.
function gatherDrafts(core, roomId) {
  const room = WORLD_DATA.roomById.get(roomId);
  const lying = core.describe().loot.filter((drop) => !drop.collected && drop.itemId === 'healingDraft' && zoneContains(room, drop.x, drop.z));
  for (const { x, z } of lying) {
    if (!core.describe().player.inventory.includes(null)) return;
    if (core.moveTo(x, z).ok) core.interact();
  }
}

// Executes DELVE_STEPS against a fresh core. `onStep` receives each completed
// step for logging; failures throw with the step description.
export function runDelve(core, { onStep, champions = false, branches, everyRoom = false } = {}) {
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
        if (step.type === 'clearRoom' && !everyRoom) expect(core.clearRoom(step.roomId), `clearRoom ${step.roomId}`);
        else if (!fight(core, step.roomId)) throw new Error(`the hero fell in ${step.roomId}`);
        if (everyRoom) gatherDrafts(core, step.roomId);
        spendPoints(core, branches);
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
    onStep?.(step);
  }
  const result = core.describe();
  if (!result.finished) throw new Error('The delve did not finish at the exit.');
  return result;
}
