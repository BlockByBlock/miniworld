// Canonical delve route, shared by tests/game-core.test.mjs,
// tests/browser/delve.test.mjs, and tools/crypt-headless.mjs so the
// walkthrough exists exactly once.
//
// Ordinary rooms are cleared through clearRoom(), an accelerated test
// affordance that stands in for room combat; the Warden is fought for real.

import { WORLD_DATA } from '../world-data.js';
import { resolveKit } from './heroes.js';
import { learnBlock } from './skill-tree.js';

const WARDEN_ID = 'crypt-warden';
const FIGHT_LOOP_GUARD = 4000;

export const DELVE_STEPS = [
  { type: 'talkTo', role: 'Hunter' },
  { type: 'tick', delta: 1.0 },

  // West branch.
  { type: 'openGate', corridorId: 'entry-corridor' },
  { type: 'moveTo', x: 0, z: 12.5 },
  { type: 'openGate', corridorId: 'west-corridor' },
  { type: 'moveTo', x: -26, z: 9 },
  { type: 'clearRoom', roomId: 'westGate' },
  { type: 'openGate', corridorId: 'west-deep-corridor' },
  { type: 'moveTo', x: -47, z: 9 },
  { type: 'clearRoom', roomId: 'westBurial' },
  { type: 'openGate', corridorId: 'west-drop' },
  { type: 'moveTo', x: -47, z: -13 },
  { type: 'clearRoom', roomId: 'westOssuary' },
  { type: 'interact', chestId: 'west-seal', label: 'west seal' },

  // East branch.
  { type: 'openGate', corridorId: 'west-drop' },
  { type: 'moveTo', x: -47, z: 9 },
  { type: 'openGate', corridorId: 'west-deep-corridor' },
  { type: 'moveTo', x: -26, z: 9 },
  { type: 'openGate', corridorId: 'west-corridor' },
  { type: 'moveTo', x: 0, z: 12.5 },
  { type: 'openGate', corridorId: 'east-corridor' },
  { type: 'moveTo', x: 26, z: 9 },
  { type: 'clearRoom', roomId: 'eastGate' },
  { type: 'openGate', corridorId: 'east-deep-corridor' },
  { type: 'moveTo', x: 47, z: 9 },
  { type: 'clearRoom', roomId: 'eastFlooded' },
  { type: 'openGate', corridorId: 'east-drop' },
  { type: 'moveTo', x: 47, z: -12.5 },
  { type: 'clearRoom', roomId: 'eastReliquary' },
  { type: 'interact', chestId: 'east-seal', label: 'east seal' },

  // North branch.
  { type: 'openGate', corridorId: 'east-drop' },
  { type: 'moveTo', x: 47, z: 9 },
  { type: 'openGate', corridorId: 'east-deep-corridor' },
  { type: 'moveTo', x: 26, z: 9 },
  { type: 'openGate', corridorId: 'east-corridor' },
  { type: 'moveTo', x: 0, z: 8 },
  { type: 'openGate', corridorId: 'north-corridor' },
  { type: 'moveTo', x: 0, z: -8 },
  { type: 'clearRoom', roomId: 'northHall' },
  { type: 'openGate', corridorId: 'archive-corridor' },
  { type: 'moveTo', x: 0, z: -27 },
  { type: 'clearRoom', roomId: 'northLibrary' },
  { type: 'interact', chestId: 'archive-key', label: 'archive key' },

  { type: 'openGate', corridorId: 'warden-corridor' },
  { type: 'moveTo', x: 0, z: -36 },
  { type: 'kill', targetId: WARDEN_ID },
  { type: 'clearRoom', roomId: 'wardenKeep' },

  { type: 'moveTo', x: 0, z: -47.5 },
  { type: 'interact', chestId: 'warden-spoils', label: "warden's spoils" },

  // Return to the entrance vault and finish at the southern exit.
  { type: 'openGate', corridorId: 'warden-corridor' },
  { type: 'moveTo', x: 0, z: -27 },
  { type: 'openGate', corridorId: 'archive-corridor' },
  { type: 'moveTo', x: 0, z: -8 },
  { type: 'openGate', corridorId: 'north-corridor' },
  { type: 'moveTo', x: 0, z: 12.5 },
  { type: 'openGate', corridorId: 'entry-corridor' },
  { type: 'moveTo', x: 0, z: 31.2 },
];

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

// Fights through real useAction() calls until every listed enemy is dead: heal
// when low, guard when pressed, then whatever hits. Returns false on defeat.
export function fight(core, targetIds) {
  // The guard counts simulation turns (waits included), not swings.
  for (let turn = 0; turn < FIGHT_LOOP_GUARD; turn += 1) {
    const view = core.describe();
    if (view.failed) return false;
    const { player } = view;
    const distanceTo = (enemy) => Math.hypot(enemy.x - player.x, enemy.z - player.z);
    const foes = view.enemies.filter(({ id, dead }) => !dead && targetIds.includes(id))
      .sort((first, second) => distanceTo(first) - distanceTo(second));
    if (foes.length === 0) return true;
    const kit = resolveKit(WORLD_DATA.heroes, {
      heroId: view.hero.id, signatureId: view.hero.signatureId, learned: view.hero.learned,
    });
    const health = player.hp / player.maxHp;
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
  throw new Error(`the fight with ${targetIds.join(', ')} did not converge`);
}

// Executes DELVE_STEPS against a fresh core. `onStep` receives
// each completed step for logging; failures throw with the step description.
export function runDelve(core, { onStep } = {}) {
  const initial = core.describe();
  if (initial.mode !== 'town' || initial.interactionCount > 0 || initial.started
    || initial.finished || initial.failed) {
    throw new Error('The full delve requires a fresh game.');
  }
  for (const step of DELVE_STEPS) {
    switch (step.type) {
      case 'talkTo': {
        const outcome = core.talkTo(step.role);
        if (!outcome.ok) throw new Error(`talkTo ${step.role}: ${outcome.reason}`);
        break;
      }
      case 'openGate': {
        const outcome = core.openGate(step.corridorId);
        if (!outcome.ok) throw new Error(`gate ${step.corridorId}: ${outcome.reason}`);
        break;
      }
      case 'moveTo': {
        const outcome = core.moveTo(step.x, step.z);
        if (!outcome.ok) throw new Error(`moveTo(${step.x}, ${step.z}): ${outcome.reason}`);
        break;
      }
      case 'clearRoom': {
        const outcome = core.clearRoom(step.roomId);
        if (!outcome.ok) throw new Error(`clearRoom ${step.roomId}: ${outcome.reason}`);
        break;
      }
      case 'interact': {
        const outcome = core.interact();
        if (!outcome.ok) throw new Error(`${step.label ?? 'interact'}: ${outcome.reason}`);
        if (outcome.kind !== 'chest' || outcome.chestId !== step.chestId) {
          throw new Error(`${step.label}: expected chest ${step.chestId}, got ${outcome.chestId ?? outcome.kind}`);
        }
        break;
      }
      case 'kill':
        if (!fight(core, [step.targetId])) throw new Error(`the hero fell to ${step.targetId}`);
        break;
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
