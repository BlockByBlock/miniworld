import { strict as assert } from 'node:assert';
import test from 'node:test';

import { WORLD_DATA } from '../src/world-data.js';
import {
  allocationsEqual,
  canAllocateNode,
  checkRenewalEcho,
  computeBuildSummary,
  computeSkillModifiers,
  consumeEmpowerForAction,
  createProcState,
  decrementNode,
  defaultAllocation,
  emptyAllocation,
  evaluateProcEvent,
  exportSkillBuild,
  getClassSkillTree,
  importSkillBuild,
  incrementNode,
  nodeUnlockStatus,
  peekEmpowerForAction,
  pointsSpent,
  presetAllocation,
  refundDormantNodes,
  repairAllocation,
  switchOathStaging,
  tickProcState,
  validateAllocation,
} from '../src/game/skill-tree.js';
import {
  MAX_SAVED_LOADOUTS,
  SKILL_LOADOUTS_KEY,
  deleteSkillLoadout,
  readSkillLoadouts,
  saveSkillLoadout,
} from '../src/skill-loadouts.js';

const tree = getClassSkillTree(WORLD_DATA);

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

test('all three starter presets validate cleanly at exactly 15/15 points', () => {
  for (const presetId of ['vanguard', 'pyromancy', 'rimeguard']) {
    const alloc = presetAllocation(tree, presetId);
    const report = validateAllocation(tree, alloc);
    assert.equal(report.ok, true, `${presetId} preset invalid: ${report.errors.join(', ')}`);
    assert.equal(report.spent, 15);
    assert.equal(report.remaining, 0);
    assert.deepEqual(report.dormantNodeIds, []);
  }
  assert.equal(allocationsEqual(defaultAllocation(tree), presetAllocation(tree, 'vanguard')), true);
});

test('enforces oath-exclusive Tier 3-5 locks while allowing Tier 1-2 cross-branch splashes', () => {
  let alloc = emptyAllocation(tree, 'vanguard');
  // Cross-branch splashes into Pyromancy Tier 1-2 succeed.
  alloc = incrementNode(tree, alloc, 'pyro_burn');
  alloc = incrementNode(tree, alloc, 'pyro_burn');
  assert.equal(alloc.ranks.pyro_burn, 2);
  assert.equal(canAllocateNode(tree, alloc, 'pyro_haste'), true);
  alloc = incrementNode(tree, alloc, 'pyro_haste');
  alloc = incrementNode(tree, alloc, 'pyro_haste');
  assert.equal(alloc.ranks.pyro_haste, 2);

  // Even with 4 points in Pyromancy, Tier 3 is oath-locked under Vanguard Oath.
  const t3Status = nodeUnlockStatus(tree, alloc, 'pyro_choice_cast');
  assert.equal(t3Status.unlocked, false);
  assert.match(t3Status.reason, /Pyromancy Oath/i);
  assert.equal(canAllocateNode(tree, alloc, 'pyro_choice_cast'), false);
});

test('dormant-not-destroyed refunding cascades cleanly and blocks commit until resolved', () => {
  let alloc = presetAllocation(tree, 'vanguard');
  assert.equal(validateAllocation(tree, alloc).ok, true);

  // Decrementing Tier 1 node drops Vanguard below gate & breaks chain without deleting children.
  alloc = decrementNode(tree, alloc, 'van_cleave');
  alloc = decrementNode(tree, alloc, 'van_cleave');
  assert.equal(alloc.ranks.van_cleave, undefined);
  assert.equal(alloc.ranks.van_sunder, 2);
  assert.equal(alloc.ranks.van_keystone, 1);

  const report = validateAllocation(tree, alloc);
  assert.equal(report.ok, false);
  assert.ok(report.dormantNodeIds.includes('van_sunder'));
  assert.ok(report.dormantNodeIds.includes('van_choice_tempo'));
  assert.ok(report.dormantNodeIds.includes('van_keystone'));

  // Re-investing van_cleave restores all dormant dependents automatically.
  alloc = incrementNode(tree, alloc, 'van_cleave');
  alloc = incrementNode(tree, alloc, 'van_cleave');
  assert.equal(validateAllocation(tree, alloc).ok, true);

  // Refunding dormant strips only invalid dependents.
  alloc = decrementNode(tree, alloc, 'van_cleave');
  alloc = decrementNode(tree, alloc, 'van_cleave');
  const refunded = refundDormantNodes(tree, alloc);
  assert.equal(validateAllocation(tree, refunded).ok, true);
  assert.equal(refunded.ranks.core_vigor, 2);
  assert.equal(refunded.ranks.van_keystone, undefined);
});

test('switching Oath auto-refunds only the old Oath Tier 3-5 nodes and preserves Core and T1-2 splashes', () => {
  const alloc = presetAllocation(tree, 'vanguard');
  const switched = switchOathStaging(tree, alloc, 'pyromancy');
  assert.equal(switched.oath, 'pyromancy');
  // Core & Tier 1-2 splashes preserved
  assert.equal(switched.ranks.core_vigor, 2);
  assert.equal(switched.ranks.core_relic, 1);
  assert.equal(switched.ranks.van_cleave, 2);
  assert.equal(switched.ranks.van_edge, 2);
  assert.equal(switched.ranks.van_sunder, 2);
  assert.equal(switched.ranks.pyro_burn, 2);
  // Vanguard Tier 3-5 auto-refunded
  assert.equal(switched.ranks.van_choice_tempo, undefined);
  assert.equal(switched.ranks.van_riposte, undefined);
  assert.equal(switched.ranks.van_bleed, undefined);
  assert.equal(switched.ranks.van_keystone, undefined);
  assert.equal(validateAllocation(tree, switched).ok, true);
  assert.equal(pointsSpent(switched), 11);
});

test('choice nodes allow switching options in-place and repairAllocation sanitizes corrupt data', () => {
  let alloc = presetAllocation(tree, 'pyromancy');
  assert.equal(alloc.choices.pyro_choice_cast, 'firestarter');
  let mods = computeSkillModifiers(tree, alloc);
  assert.equal(mods.abilities.fire.castWhileMoving, true);

  // Switch option in-place without spending another point.
  alloc = incrementNode(tree, alloc, 'pyro_choice_cast', 'seared_earth');
  assert.equal(pointsSpent(alloc), 15);
  assert.equal(alloc.choices.pyro_choice_cast, 'seared_earth');
  mods = computeSkillModifiers(tree, alloc);
  assert.equal(mods.abilities.fire.castWhileMoving, false);
  assert.ok(mods.abilities.signature.slowDuration > 0);

  // Repair corrupt, over-budget, unknown-node, and missing-choice input.
  const repaired = repairAllocation(tree, {
    oath: 'invalid_oath',
    ranks: {
      core_vigor: 99,
      fake_node: 3,
      van_keystone: 1,
      van_cleave: 2,
      van_edge: 3,
      van_sunder: 2,
      van_warstride: 2,
      van_choice_tempo: 1,
      van_riposte: 2,
      van_bleed: 2,
      pyro_burn: 3,
      rime_shatter: 3,
    },
    choices: {},
  });
  const check = validateAllocation(tree, repaired);
  assert.equal(check.ok, true);
  assert.ok(check.spent <= 15);
});

test('deterministic zero-RNG proc engine evaluates every trigger, empower window, echo, and ICD', () => {
  // 1. Vanguard: Sundering Rhythm (every 3rd sword), Executioner's March (kill), Riposte Ward (wardAbsorb).
  const vanAlloc = {
    classId: 'knight',
    oath: 'vanguard',
    ranks: { van_cleave: 2, van_edge: 2, van_sunder: 2, van_warstride: 2, van_riposte: 2 },
    choices: {},
  };
  assert.equal(validateAllocation(tree, vanAlloc).ok, true);
  const vanMods = computeSkillModifiers(tree, vanAlloc);
  const vanProc = createProcState();
  assert.deepEqual(evaluateProcEvent(vanMods, vanProc, { type: 'cast', action: 'sword' }), []);
  assert.deepEqual(evaluateProcEvent(vanMods, vanProc, { type: 'cast', action: 'sword' }), []);
  const thirdCast = evaluateProcEvent(vanMods, vanProc, { type: 'cast', action: 'sword' });
  assert.equal(thirdCast.length, 1);
  assert.equal(thirdCast[0].kind, 'empowerNext');
  assert.ok(peekEmpowerForAction(vanProc, 'signature'));
  assert.equal(peekEmpowerForAction(vanProc, 'sword'), null);
  const consumed = consumeEmpowerForAction(vanProc, 'signature');
  assert.ok(consumed.dmgPct > 0);
  assert.equal(peekEmpowerForAction(vanProc, 'signature'), null);

  const onKill = evaluateProcEvent(vanMods, vanProc, { type: 'kill' });
  assert.ok(onKill.some((o) => o.kind === 'speedAndHeal'));
  assert.ok(vanProc.speedBuff?.speedPct > 0);

  const onAbsorb = evaluateProcEvent(vanMods, vanProc, { type: 'wardAbsorb' });
  assert.ok(onAbsorb.some((o) => o.kind === 'reflectAndShave' && o.reflectDamage === 20));
  // Riposte Ward reflects every absorbed hit without an ICD.
  assert.equal(evaluateProcEvent(vanMods, vanProc, { type: 'wardAbsorb' }).length, 1);

  // 2. Pyromancy: Cauterize on burning kill & Molten Cascade on every 3rd Fire.
  const pyroAlloc = {
    classId: 'knight',
    oath: 'pyromancy',
    ranks: { pyro_burn: 2, pyro_splash: 2, pyro_stoke: 2, pyro_siphon: 2, pyro_overload: 2 },
    choices: {},
  };
  assert.equal(validateAllocation(tree, pyroAlloc).ok, true);
  const pyroMods = computeSkillModifiers(tree, pyroAlloc);
  const pyroProc = createProcState();
  const cauterize = evaluateProcEvent(pyroMods, pyroProc, { type: 'killBurning' });
  assert.ok(cauterize.some((o) => o.kind === 'healAndShave' && o.healFlat > 0));

  // 3. Rimeguard: Spellbreaker's Focus (interrupt), Renewal Echo (healCast -> <40% HP), Snap Freeze (shatter + 6s ICD), Undying Bastion (lethalHit + 90s ICD).
  let rimeAlloc = presetAllocation(tree, 'rimeguard');
  rimeAlloc = incrementNode(tree, rimeAlloc, 'rime_choice_sustain', 'renewal_echo');
  const rimeMods = computeSkillModifiers(tree, rimeAlloc);
  const rimeProc = createProcState();
  const interrupted = evaluateProcEvent(rimeMods, rimeProc, { type: 'interrupt' });
  assert.ok(interrupted.some((o) => o.kind === 'refundAndHeal' && o.refundFraction === 0.3 && o.healFlat === 8));

  const healCast = evaluateProcEvent(rimeMods, rimeProc, { type: 'healCast' });
  assert.ok(healCast.some((o) => o.kind === 'renewalEcho'));
  assert.equal(checkRenewalEcho(rimeProc, 60, 100), null);
  const triggeredEcho = checkRenewalEcho(rimeProc, 35, 100);
  assert.equal(triggeredEcho?.healFlat, 28);
  assert.equal(checkRenewalEcho(rimeProc, 30, 100), null);

  const shattered = evaluateProcEvent(rimeMods, rimeProc, { type: 'shatter' });
  assert.ok(shattered.some((o) => o.kind === 'shaveAndEmpower'));
  // 6s ICD prevents immediate second Snap Freeze proc.
  assert.deepEqual(evaluateProcEvent(rimeMods, rimeProc, { type: 'shatter' }), []);
  tickProcState(rimeProc, 6.1);
  assert.equal(evaluateProcEvent(rimeMods, rimeProc, { type: 'shatter' }).length, 1);

  const cheat = evaluateProcEvent(rimeMods, rimeProc, { type: 'lethalHit' });
  assert.ok(cheat.some((o) => o.kind === 'cheatDeath' && o.triggerNova === true));
  // 90s ICD prevents second cheat death until expired.
  assert.deepEqual(evaluateProcEvent(rimeMods, rimeProc, { type: 'lethalHit' }), []);
  tickProcState(rimeProc, 91);
  assert.equal(evaluateProcEvent(rimeMods, rimeProc, { type: 'lethalHit' }).length, 1);
});

test('Base64 build string codec round-trips valid builds and rejects tampered strings', () => {
  const pyro = presetAllocation(tree, 'pyromancy');
  const encoded = exportSkillBuild(pyro);
  assert.equal(typeof encoded, 'string');
  assert.ok(encoded.length > 10);

  const imported = importSkillBuild(encoded, WORLD_DATA);
  assert.equal(imported.ok, true);
  assert.equal(allocationsEqual(imported.allocation, pyro), true);

  assert.equal(importSkillBuild('', WORLD_DATA).ok, false);
  assert.equal(importSkillBuild('not!valid!base64', WORLD_DATA).ok, false);
  assert.equal(importSkillBuild(Buffer.from(JSON.stringify({ v: 99, c: 'knight', o: 'vanguard', r: {}, x: {} })).toString('base64'), WORLD_DATA).ok, false);
  assert.equal(importSkillBuild(Buffer.from(JSON.stringify({ v: 1, c: 'knight', o: 'vanguard', r: { van_keystone: 1 }, x: {} })).toString('base64'), WORLD_DATA).ok, false);
});

test('skill-loadouts persists up to 6 builds, updates by name, deletes cleanly, and ignores blocked storage', () => {
  const storage = memoryStorage();
  assert.deepEqual(readSkillLoadouts(storage, tree), []);

  for (let i = 1; i <= MAX_SAVED_LOADOUTS; i += 1) {
    const res = saveSkillLoadout(storage, tree, {
      name: `Build ${i}`,
      allocation: presetAllocation(tree, i % 2 === 0 ? 'pyromancy' : 'vanguard'),
    });
    assert.equal(res.ok, true);
  }
  assert.equal(readSkillLoadouts(storage, tree).length, MAX_SAVED_LOADOUTS);

  // 7th distinct name is rejected when full.
  const overflow = saveSkillLoadout(storage, tree, { name: 'Build 7', allocation: presetAllocation(tree, 'rimeguard') });
  assert.equal(overflow.ok, false);

  // Updating an existing name succeeds even at max capacity.
  const overwrite = saveSkillLoadout(storage, tree, { name: 'Build 1', allocation: presetAllocation(tree, 'rimeguard') });
  assert.equal(overwrite.ok, true);
  assert.equal(readSkillLoadouts(storage, tree).find((b) => b.name === 'Build 1')?.allocation.oath, 'rimeguard');

  // Delete frees a slot.
  const removed = deleteSkillLoadout(storage, tree, overwrite.name);
  assert.equal(removed.ok, true);
  assert.equal(readSkillLoadouts(storage, tree).length, MAX_SAVED_LOADOUTS - 1);

  // Corrupt JSON & null storage fail safely.
  storage.setItem(SKILL_LOADOUTS_KEY, '{broken');
  assert.deepEqual(readSkillLoadouts(storage, tree), []);
  assert.equal(saveSkillLoadout(null, tree, { name: 'NoStorage', allocation: presetAllocation(tree, 'vanguard') }).ok, false);
});

test('computeBuildSummary reflects Oath stats and Relic Affinity amplification', () => {
  const van = computeBuildSummary(WORLD_DATA, presetAllocation(tree, 'vanguard'), null);
  const withEdge = computeBuildSummary(WORLD_DATA, presetAllocation(tree, 'vanguard'), WORLD_DATA.items.ossuaryEdge);
  assert.equal(van.oath, 'vanguard');
  assert.equal(van.maxHp, 130);
  assert.ok(withEdge.swordDamage > van.swordDamage);
  assert.equal(van.signatureName, 'Whirlwind Cleave');
});
