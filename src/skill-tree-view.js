// Pure, zero-DOM view model for the 4-column SVG Skill Tree modal.
// Projects committed vs. staged allocations into node states, SVG connector
// coordinates, Oath metadata, and live stat/ability deltas.

import {
  allocationsEqual,
  canAllocateNode,
  computeBuildSummary,
  nodeUnlockStatus,
  pointsSpent,
  validateAllocation,
} from './game/skill-tree.js';

export const BRANCH_VIEWBOX = Object.freeze({
  width: 200,
  height: 396,
});

const TIER_Y = Object.freeze({
  1: 42,
  2: 114,
  3: 196,
  4: 272,
  5: 348,
});

export const OATH_GATE_DIVIDER_Y = 154;

export function nodeGridPosition(node) {
  const x = 54 + (node.col ?? 0) * 92;
  const y = TIER_Y[node.tier] ?? (42 + ((node.tier ?? 1) - 1) * 76);
  return {
    x,
    y,
    xPct: (x / BRANCH_VIEWBOX.width) * 100,
    yPct: (y / BRANCH_VIEWBOX.height) * 100,
  };
}

export function edgePathSvg(fromPos, toPos) {
  if (Math.abs(fromPos.x - toPos.x) < 1) {
    return `M ${fromPos.x} ${fromPos.y} L ${toPos.x} ${toPos.y}`;
  }
  const midY = (fromPos.y + toPos.y) / 2;
  return `M ${fromPos.x} ${fromPos.y} C ${fromPos.x} ${midY}, ${toPos.x} ${midY}, ${toPos.x} ${toPos.y}`;
}

export function skillTreeFitScale(naturalWidth, naturalHeight, availWidth, availHeight) {
  if (!Number.isFinite(naturalWidth) || !Number.isFinite(naturalHeight)
    || !Number.isFinite(availWidth) || !Number.isFinite(availHeight)
    || naturalWidth <= 0 || naturalHeight <= 0 || availWidth <= 0 || availHeight <= 0) {
    return 1;
  }
  const ratio = Math.min(availWidth / naturalWidth, availHeight / naturalHeight, 1);
  return Number(Math.max(0.62, ratio).toFixed(3));
}

function buildStatDeltas(before, after) {
  const rows = [
    { id: 'maxHp', label: 'Max HP', before: before.maxHp, after: after.maxHp, unit: '', lowerIsBetter: false },
    { id: 'moveSpeed', label: 'Speed', before: before.moveSpeed, after: after.moveSpeed, unit: '', lowerIsBetter: false },
    { id: 'swordDamage', label: 'Sword', before: before.swordDamage, after: after.swordDamage, unit: '', lowerIsBetter: false },
    { id: 'fireDamage', label: 'Fire', before: before.fireDamage, after: after.fireDamage, unit: '', lowerIsBetter: false },
    { id: 'frostCooldown', label: 'Frost CD', before: before.frostCooldown, after: after.frostCooldown, unit: 's', lowerIsBetter: true },
    { id: 'healAmount', label: 'Heal', before: before.healAmount, after: after.healAmount, unit: '', lowerIsBetter: false },
    { id: 'wardDuration', label: 'Ward', before: before.wardDuration, after: after.wardDuration, unit: 's', lowerIsBetter: false },
    {
      id: 'signature',
      label: after.signatureName,
      before: before.signatureDamage,
      after: after.signatureDamage,
      extra: `${after.signatureCooldown}s`,
      oathChanged: before.oath !== after.oath,
      unit: '',
      lowerIsBetter: false,
    },
  ];

  return rows.map((row) => {
    const diff = Number((row.after - row.before).toFixed(2));
    let trend = 'same';
    if (row.oathChanged) {
      trend = 'changed';
    } else if (Math.abs(diff) > 0.001) {
      const better = row.lowerIsBetter ? diff < 0 : diff > 0;
      trend = better ? 'up' : 'down';
    }
    return {
      ...row,
      diff,
      trend,
    };
  });
}

export function buildSkillTreeView({
  worldData,
  classTree,
  committedAllocation,
  stagedAllocation,
  equippedItem = null,
  canEdit = true,
  lockReason = '',
  mode = 'town',
  difficulty = 'standard',
  loadouts = [],
  selectedNodeId = null,
}) {
  const validation = validateAllocation(classTree, stagedAllocation);
  const dormantSet = new Set(validation.dormantNodeIds);
  const committedSummary = computeBuildSummary(worldData, committedAllocation, equippedItem);
  const stagedSummary = computeBuildSummary(worldData, stagedAllocation, equippedItem);
  const dirty = !allocationsEqual(committedAllocation, stagedAllocation);
  const spent = pointsSpent(stagedAllocation);
  const budget = classTree.pointBudget;
  const unspent = Math.max(0, budget - spent);

  const oaths = Object.values(classTree.oaths).map((oath) => ({
    id: oath.id,
    name: oath.name,
    tagline: oath.tagline,
    color: oath.color,
    icon: oath.icon,
    mastery: oath.mastery,
    signature: oath.signature,
    presetId: oath.id,
    active: stagedAllocation.oath === oath.id,
    committed: committedAllocation.oath === oath.id,
  }));

  const activeOath = oaths.find((oath) => oath.active) ?? oaths[0];
  const nodeViewById = new Map();

  const branches = classTree.branches.map((branch) => {
    const branchNodes = classTree.nodes
      .filter((node) => node.branch === branch.id)
      .sort((a, b) => a.tier - b.tier || a.col - b.col);

    const nodes = branchNodes.map((node) => {
      const rank = stagedAllocation.ranks?.[node.id] ?? 0;
      const committedRank = committedAllocation.ranks?.[node.id] ?? 0;
      const isDormant = rank > 0 && dormantSet.has(node.id);
      const unlock = nodeUnlockStatus(classTree, stagedAllocation, node.id, validation);
      const pos = nodeGridPosition(node);
      const selectedOptionId = node.shape === 'choice'
        ? (stagedAllocation.choices?.[node.id] ?? node.options?.[0]?.id ?? null)
        : null;

      let state = 'locked';
      if (isDormant) state = 'dormant';
      else if (rank >= node.maxRank) state = 'maxed';
      else if (rank > 0) state = 'allocated';
      else if (unlock.unlocked && unspent > 0) state = 'available';

      const canIncrement = canEdit && canAllocateNode(classTree, stagedAllocation, node.id);
      const canDecrement = canEdit && rank > 0;
      const budgetBlocked = rank === 0 && unlock.unlocked && unspent === 0;

      const nodeView = {
        ...node,
        rank,
        committedRank,
        rankText: `${rank}/${node.maxRank}`,
        state,
        isDormant,
        unlocked: unlock.unlocked,
        unlockReason: isDormant
          ? (unlock.reason || 'Prerequisite or tier gate is no longer met.')
          : budgetBlocked
            ? 'All 15 skill points are allocated.'
            : unlock.reason,
        selectedOptionId,
        canIncrement,
        canDecrement,
        branchColor: branch.color,
        ...pos,
      };
      nodeViewById.set(node.id, nodeView);
      return nodeView;
    });

    const edges = [];
    for (const node of nodes) {
      for (const reqId of node.requires) {
        const parent = nodeViewById.get(reqId);
        if (!parent) continue;
        let edgeState = 'inactive';
        if (node.state === 'dormant') edgeState = 'dormant';
        else if (validation.activeNodeIds.has(reqId) && validation.activeNodeIds.has(node.id)) edgeState = 'active';
        else if (validation.activeNodeIds.has(reqId) && (node.state === 'available' || node.unlocked)) edgeState = 'unlockable';
        edges.push({
          id: `${reqId}->${node.id}`,
          fromId: reqId,
          toId: node.id,
          state: edgeState,
          path: edgePathSvg(parent, node),
        });
      }
    }

    const oathLocked = Boolean(branch.oathId && branch.oathId !== stagedAllocation.oath);
    const gateT3 = branch.tierGates?.[2] ?? 4;

    return {
      ...branch,
      spent: validation.branchTotals[branch.id] ?? 0,
      activeSpent: validation.activeBranchTotals[branch.id] ?? 0,
      oathLocked,
      showOathDivider: Boolean(branch.oathId),
      oathDividerY: OATH_GATE_DIVIDER_Y,
      oathDividerLabel: oathLocked
        ? `${classTree.oaths[branch.oathId]?.name ?? branch.name} Oath Only`
        : `Tier 3+ · ${gateT3} pts in ${branch.name}`,
      nodes,
      edges,
    };
  });

  const resolvedSelectedNode = (selectedNodeId && nodeViewById.get(selectedNodeId))
    ?? branches.find((b) => b.oathId === stagedAllocation.oath)?.nodes[0]
    ?? branches[0]?.nodes[0]
    ?? null;

  const canApply = canEdit && dirty && validation.ok;
  let applyLabel = 'Apply';
  if (validation.dormantNodeIds.length > 0) {
    applyLabel = `Resolve ${validation.dormantNodeIds.length} Dormant`;
  } else if (dirty && unspent > 0) {
    applyLabel = `Apply (${unspent} unspent)`;
  }

  return {
    classId: classTree.classId,
    className: classTree.name,
    canEdit,
    lockReason,
    mode,
    difficulty,
    canToggleDifficulty: mode === 'town',
    spent,
    budget,
    unspent,
    dirty,
    validation,
    dormantCount: validation.dormantNodeIds.length,
    canApply,
    applyLabel,
    oaths,
    activeOath,
    branches,
    selectedNode: resolvedSelectedNode,
    committedSummary,
    stagedSummary,
    deltas: buildStatDeltas(committedSummary, stagedSummary),
    presets: Object.entries(classTree.presets ?? {}).map(([id, preset]) => ({
      id,
      name: preset.name,
      oath: preset.oath,
    })),
    loadouts: Array.isArray(loadouts) ? loadouts : [],
  };
}
