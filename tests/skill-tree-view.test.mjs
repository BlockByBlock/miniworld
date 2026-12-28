import { strict as assert } from 'node:assert';
import test from 'node:test';

import { WORLD_DATA } from '../src/world-data.js';
import {
  decrementNode,
  emptyAllocation,
  getClassSkillTree,
  incrementNode,
  presetAllocation,
} from '../src/game/skill-tree.js';
import {
  buildSkillTreeView,
  edgePathSvg,
  nodeGridPosition,
  skillTreeFitScale,
} from '../src/skill-tree-view.js';

const tree = getClassSkillTree(WORLD_DATA);

test('projects all 4 branches, 30 nodes, SVG edge states, and live stat deltas', () => {
  const committed = presetAllocation(tree, 'vanguard');
  const staged = presetAllocation(tree, 'pyromancy');
  const view = buildSkillTreeView({
    worldData: WORLD_DATA,
    classTree: tree,
    committedAllocation: committed,
    stagedAllocation: staged,
    canEdit: true,
    mode: 'town',
    difficulty: 'standard',
  });

  assert.equal(view.branches.length, 4);
  assert.equal(view.branches.reduce((sum, b) => sum + b.nodes.length, 0), 30);
  assert.equal(view.oaths.length, 3);
  assert.equal(view.activeOath.id, 'pyromancy');
  assert.equal(view.dirty, true);
  assert.equal(view.canApply, true);
  assert.equal(view.canToggleDifficulty, true);

  // Pyromancy branch is unlocked; Vanguard & Rimeguard are oath-locked for Tier 3-5.
  assert.equal(view.branches.find((b) => b.id === 'pyromancy').oathLocked, false);
  assert.equal(view.branches.find((b) => b.id === 'vanguard').oathLocked, true);
  assert.equal(view.branches.find((b) => b.id === 'rimeguard').oathLocked, true);

  // Deltas highlight Fire increase and Signature change.
  const fireDelta = view.deltas.find((d) => d.id === 'fireDamage');
  const sigDelta = view.deltas.find((d) => d.id === 'signature');
  assert.equal(fireDelta.trend, 'up');
  assert.equal(sigDelta.trend, 'changed');
  assert.equal(sigDelta.label, 'Pyroclasm');
});

test('marks dormant nodes and edges cleanly and blocks Apply until resolved', () => {
  const committed = presetAllocation(tree, 'vanguard');
  let staged = decrementNode(tree, committed, 'van_cleave');
  staged = decrementNode(tree, staged, 'van_cleave');

  const view = buildSkillTreeView({
    worldData: WORLD_DATA,
    classTree: tree,
    committedAllocation: committed,
    stagedAllocation: staged,
    canEdit: true,
    mode: 'dungeon',
    difficulty: 'heroic',
  });

  assert.ok(view.dormantCount > 0);
  assert.equal(view.canApply, false);
  assert.equal(view.canToggleDifficulty, false);
  assert.match(view.applyLabel, /Resolve \d+ Dormant/);

  const vanBranch = view.branches.find((b) => b.id === 'vanguard');
  const sunderNode = vanBranch.nodes.find((n) => n.id === 'van_sunder');
  assert.equal(sunderNode.state, 'dormant');
  const dormantEdge = vanBranch.edges.find((e) => e.toId === 'van_sunder');
  assert.equal(dormantEdge.state, 'dormant');
});

test('shows unspent count in Apply label for valid partial builds and disables Apply in combat', () => {
  const committed = presetAllocation(tree, 'vanguard');
  let staged = emptyAllocation(tree, 'vanguard');
  staged = incrementNode(tree, staged, 'core_vigor');

  const partialView = buildSkillTreeView({
    worldData: WORLD_DATA,
    classTree: tree,
    committedAllocation: committed,
    stagedAllocation: staged,
    canEdit: true,
  });
  assert.equal(partialView.canApply, true);
  assert.equal(partialView.unspent, 14);
  assert.equal(partialView.applyLabel, 'Apply (14 unspent)');

  const lockedView = buildSkillTreeView({
    worldData: WORLD_DATA,
    classTree: tree,
    committedAllocation: committed,
    stagedAllocation: staged,
    canEdit: false,
    lockReason: 'Cannot change skills while guardians are engaged in this chamber.',
  });
  assert.equal(lockedView.canApply, false);
});

test('computes SVG paths and responsive fit scale cleanly', () => {
  const from = nodeGridPosition({ tier: 3, col: 0 });
  const to = nodeGridPosition({ tier: 4, col: 0.5 });
  assert.match(edgePathSvg(from, to), /^M .* C /);
  const straight = edgePathSvg(nodeGridPosition({ tier: 1, col: 0 }), nodeGridPosition({ tier: 2, col: 0 }));
  assert.match(straight, /^M .* L /);

  assert.equal(skillTreeFitScale(1000, 600, 1280, 720), 1);
  assert.equal(skillTreeFitScale(1000, 600, 800, 600), 0.8);
  assert.equal(skillTreeFitScale(1000, 600, 400, 300), 0.62);
});
