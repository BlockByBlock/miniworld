// Pure, zero-THREE, zero-DOM Skill Tree & deterministic Proc Engine shared by
// the rendered client (src/main.js), headless core (src/game/game-core.js),
// and UI view model (src/skill-tree-view.js).
//
// Design contracts (informed by World of ClaudeCraft Talents V1/V2):
// - Zero runtime tree-walking in combat loops: computeSkillModifiers() bakes a
//   flat SkillModifiers structure once on commit/load.
// - Zero RNG: all procs use deterministic counters and internal cooldowns.
// - Dormant-not-destroyed refunding: unallocating a parent leaves dependent
//   nodes marked dormant so players can swap points without rebuilding branches.

export const SKILL_BUILD_VERSION = 1;
const MAX_BUILD_STRING_LENGTH = 4096;
const ACTION_KEYS = Object.freeze(['sword', 'fire', 'freeze', 'heal', 'buff', 'signature']);

function isPlainRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function getClassSkillTree(worldData, classId = null) {
  const registry = worldData?.skillTree;
  if (!registry?.classes) return null;
  const resolvedId = classId ?? registry.defaultClass;
  const tree = registry.classes[resolvedId];
  return tree ? { ...tree, classId: resolvedId } : null;
}

export function getOathDef(classTree, oathId) {
  if (!classTree?.oaths || typeof oathId !== 'string') return null;
  return hasOwn(classTree.oaths, oathId) ? classTree.oaths[oathId] : null;
}

export function getSignatureDef(classTree, oathId) {
  return getOathDef(classTree, oathId)?.signature ?? null;
}

function defaultOathId(classTree) {
  const preset = classTree?.presets?.[classTree.defaultPreset];
  if (preset?.oath && getOathDef(classTree, preset.oath)) return preset.oath;
  return Object.keys(classTree?.oaths ?? {})[0] ?? 'vanguard';
}

export function emptyAllocation(classTree, oathId = null) {
  const resolvedOath = oathId && getOathDef(classTree, oathId) ? oathId : defaultOathId(classTree);
  return {
    classId: classTree?.classId ?? 'knight',
    oath: resolvedOath,
    ranks: {},
    choices: {},
  };
}

export function presetAllocation(classTree, presetId) {
  const preset = classTree?.presets?.[presetId];
  if (!preset) return emptyAllocation(classTree);
  return {
    classId: classTree.classId ?? 'knight',
    oath: preset.oath,
    ranks: { ...preset.ranks },
    choices: { ...(preset.choices ?? {}) },
  };
}

export function defaultAllocation(classTree) {
  if (!classTree) return emptyAllocation(null);
  return presetAllocation(classTree, classTree.defaultPreset);
}

export function cloneAllocation(allocation) {
  if (!allocation) return { classId: 'knight', oath: 'vanguard', ranks: {}, choices: {} };
  return {
    classId: allocation.classId ?? 'knight',
    oath: allocation.oath ?? 'vanguard',
    ranks: { ...(allocation.ranks ?? {}) },
    choices: { ...(allocation.choices ?? {}) },
  };
}

export function allocationsEqual(first, second) {
  if (!first || !second) return false;
  if ((first.classId ?? 'knight') !== (second.classId ?? 'knight')) return false;
  if (first.oath !== second.oath) return false;
  const r1 = first.ranks ?? {};
  const r2 = second.ranks ?? {};
  const rKeys1 = Object.keys(r1).filter((k) => r1[k] > 0);
  const rKeys2 = Object.keys(r2).filter((k) => r2[k] > 0);
  if (rKeys1.length !== rKeys2.length) return false;
  for (const key of rKeys1) {
    if (r1[key] !== r2[key]) return false;
  }
  const c1 = first.choices ?? {};
  const c2 = second.choices ?? {};
  const cKeys1 = Object.keys(c1).filter((k) => (r1[k] ?? 0) > 0);
  const cKeys2 = Object.keys(c2).filter((k) => (r2[k] ?? 0) > 0);
  if (cKeys1.length !== cKeys2.length) return false;
  for (const key of cKeys1) {
    if (c1[key] !== c2[key]) return false;
  }
  return true;
}

export function pointsSpent(allocation) {
  let total = 0;
  for (const rank of Object.values(allocation?.ranks ?? {})) {
    if (Number.isInteger(rank) && rank > 0) total += rank;
  }
  return total;
}

function buildIndexes(classTree) {
  const branchById = new Map();
  for (const branch of classTree.branches) branchById.set(branch.id, branch);
  const nodeById = new Map();
  for (const node of classTree.nodes) nodeById.set(node.id, node);
  const orderedNodes = [...classTree.nodes].sort((a, b) => a.tier - b.tier || a.col - b.col);
  return { branchById, nodeById, orderedNodes };
}

export function validateAllocation(classTree, allocation) {
  const budget = classTree?.pointBudget ?? 15;
  const errors = [];
  const branchTotals = Object.fromEntries((classTree?.branches ?? []).map((b) => [b.id, 0]));
  const activeBranchTotals = Object.fromEntries((classTree?.branches ?? []).map((b) => [b.id, 0]));
  const dormantNodeIds = [];
  const activeNodeIds = new Set();

  if (!classTree || !isPlainRecord(allocation)) {
    return {
      ok: false,
      spent: 0,
      remaining: budget,
      budget,
      branchTotals,
      activeBranchTotals,
      dormantNodeIds,
      activeNodeIds,
      errors: ['Invalid skill allocation object.'],
    };
  }

  const oath = allocation.oath;
  if (typeof oath !== 'string' || !getOathDef(classTree, oath)) {
    errors.push(`Unknown oath "${oath}".`);
  }
  const ranks = isPlainRecord(allocation.ranks) ? allocation.ranks : null;
  const choices = isPlainRecord(allocation.choices) ? allocation.choices : {};
  if (!ranks) {
    errors.push('Missing ranks map.');
    return {
      ok: false,
      spent: 0,
      remaining: budget,
      budget,
      branchTotals,
      activeBranchTotals,
      dormantNodeIds,
      activeNodeIds,
      errors,
    };
  }

  const { branchById, nodeById, orderedNodes } = buildIndexes(classTree);
  let spent = 0;

  for (const [nodeId, rank] of Object.entries(ranks)) {
    const node = nodeById.get(nodeId);
    if (!node) {
      errors.push(`Unknown node "${nodeId}".`);
      continue;
    }
    if (!Number.isInteger(rank) || rank < 0 || rank > node.maxRank) {
      errors.push(`Invalid rank ${rank} for "${nodeId}".`);
      continue;
    }
    if (rank === 0) continue;
    spent += rank;
    branchTotals[node.branch] = (branchTotals[node.branch] ?? 0) + rank;
    if (node.shape === 'choice') {
      const picked = choices[nodeId];
      if (!node.options?.some((opt) => opt.id === picked)) {
        errors.push(`Choice node "${nodeId}" requires a valid option.`);
      }
    }
  }

  if (spent > budget) {
    errors.push(`Spent ${spent} points, exceeding budget of ${budget}.`);
  }

  // Evaluate tier-by-tier so dormant parents propagate cleanly to dependents
  // and dormant points never count toward higher tier point gates.
  const activeByBranchTier = new Map();
  for (const node of orderedNodes) {
    const rank = ranks[node.id] ?? 0;
    if (!Number.isInteger(rank) || rank < 1 || rank > node.maxRank) continue;
    const branch = branchById.get(node.branch);
    const oathAllowed = !node.oathOnly || branch?.oathId === oath;
    let priorActivePoints = 0;
    const tierMap = activeByBranchTier.get(node.branch);
    for (const [tier, pts] of tierMap?.entries() ?? []) {
      if (tier < node.tier) priorActivePoints += pts;
    }
    const gateMet = priorActivePoints >= node.pointsGate;
    const reqsMet = node.requires.length === 0
      || (node.requiresMode === 'any'
        ? node.requires.some((reqId) => activeNodeIds.has(reqId))
        : node.requires.every((reqId) => activeNodeIds.has(reqId)));

    if (oathAllowed && gateMet && reqsMet) {
      activeNodeIds.add(node.id);
      activeBranchTotals[node.branch] = (activeBranchTotals[node.branch] ?? 0) + rank;
      const map = activeByBranchTier.get(node.branch) ?? new Map();
      map.set(node.tier, (map.get(node.tier) ?? 0) + rank);
      activeByBranchTier.set(node.branch, map);
    } else {
      dormantNodeIds.push(node.id);
    }
  }

  return {
    ok: errors.length === 0 && dormantNodeIds.length === 0 && spent <= budget,
    spent,
    remaining: Math.max(0, budget - spent),
    budget,
    branchTotals,
    activeBranchTotals,
    dormantNodeIds,
    activeNodeIds,
    errors,
  };
}

export function nodeUnlockStatus(classTree, allocation, nodeId, validation = null) {
  const report = validation ?? validateAllocation(classTree, allocation);
  const { branchById, nodeById } = buildIndexes(classTree);
  const node = nodeById.get(nodeId);
  if (!node) return { unlocked: false, reason: 'Unknown node.' };
  const branch = branchById.get(node.branch);
  if (node.oathOnly && branch?.oathId !== allocation.oath) {
    const oathName = getOathDef(classTree, branch?.oathId)?.name ?? branch?.name ?? 'matching Oath';
    return { unlocked: false, reason: `Requires ${oathName} Oath.` };
  }
  let priorActivePoints = 0;
  for (const candidate of classTree.nodes) {
    if (candidate.branch !== node.branch || candidate.tier >= node.tier) continue;
    if (!report.activeNodeIds.has(candidate.id)) continue;
    priorActivePoints += allocation.ranks?.[candidate.id] ?? 0;
  }
  if (priorActivePoints < node.pointsGate) {
    return {
      unlocked: false,
      reason: `Requires ${node.pointsGate} points in ${branch?.name ?? node.branch} (${priorActivePoints}/${node.pointsGate}).`,
    };
  }
  if (node.requires.length > 0) {
    const reqsMet = node.requiresMode === 'any'
      ? node.requires.some((reqId) => report.activeNodeIds.has(reqId))
      : node.requires.every((reqId) => report.activeNodeIds.has(reqId));
    if (!reqsMet) {
      const names = node.requires.map((reqId) => nodeById.get(reqId)?.name ?? reqId);
      const joiner = node.requiresMode === 'any' ? ' or ' : ' and ';
      return { unlocked: false, reason: `Requires ${names.join(joiner)}.` };
    }
  }
  return { unlocked: true, reason: '' };
}

export function canAllocateNode(classTree, allocation, nodeId, optionId = null) {
  const report = validateAllocation(classTree, allocation);
  const node = classTree.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) return false;
  const currentRank = allocation.ranks?.[nodeId] ?? 0;
  // Allowing switching choice option in-place without spending another point.
  if (node.shape === 'choice' && currentRank === 1) {
    if (!optionId) return false;
    return node.options.some((opt) => opt.id === optionId) && allocation.choices?.[nodeId] !== optionId;
  }
  if (currentRank >= node.maxRank) return false;
  if (report.spent >= classTree.pointBudget) return false;
  return nodeUnlockStatus(classTree, allocation, nodeId, report).unlocked;
}

export function incrementNode(classTree, allocation, nodeId, optionId = null) {
  const next = cloneAllocation(allocation);
  const node = classTree.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) return next;
  const currentRank = next.ranks[nodeId] ?? 0;
  if (node.shape === 'choice') {
    const resolvedOption = optionId && node.options.some((opt) => opt.id === optionId)
      ? optionId
      : (next.choices[nodeId] ?? node.options[0].id);
    if (currentRank === 1) {
      // Switch option in-place if a specific different option was requested.
      next.choices[nodeId] = resolvedOption;
      return next;
    }
    if (!canAllocateNode(classTree, next, nodeId, resolvedOption)) return next;
    next.ranks[nodeId] = 1;
    next.choices[nodeId] = resolvedOption;
    return next;
  }
  if (!canAllocateNode(classTree, next, nodeId)) return next;
  next.ranks[nodeId] = currentRank + 1;
  return next;
}

// Decrements a node by 1 rank WITHOUT deleting dependent children (dormant-not-destroyed).
export function decrementNode(classTree, allocation, nodeId) {
  const next = cloneAllocation(allocation);
  const currentRank = next.ranks[nodeId] ?? 0;
  if (currentRank <= 0) return next;
  if (currentRank === 1) {
    delete next.ranks[nodeId];
    delete next.choices[nodeId];
  } else {
    next.ranks[nodeId] = currentRank - 1;
  }
  return next;
}

// Switching Oath auto-refunds ONLY the previous Oath's now-locked Tier 3–5 nodes,
// keeping Shared Core and Tier 1–2 splashes intact.
export function switchOathStaging(classTree, allocation, nextOath) {
  const next = cloneAllocation(allocation);
  if (!getOathDef(classTree, nextOath) || next.oath === nextOath) return next;
  const branchById = new Map(classTree.branches.map((branch) => [branch.id, branch]));
  next.oath = nextOath;
  for (const node of classTree.nodes) {
    if (!node.oathOnly) continue;
    if (branchById.get(node.branch)?.oathId !== nextOath) {
      delete next.ranks[node.id];
      delete next.choices[node.id];
    }
  }
  return next;
}

export function refundDormantNodes(classTree, allocation) {
  const next = cloneAllocation(allocation);
  const report = validateAllocation(classTree, next);
  for (const nodeId of report.dormantNodeIds) {
    delete next.ranks[nodeId];
    delete next.choices[nodeId];
  }
  return next;
}

// Repairs an untrusted, legacy, or migrated allocation into a guaranteed valid build.
export function repairAllocation(classTree, raw) {
  if (!classTree) return emptyAllocation(null);
  if (!isPlainRecord(raw)) return defaultAllocation(classTree);
  const oath = typeof raw.oath === 'string' && getOathDef(classTree, raw.oath)
    ? raw.oath
    : defaultOathId(classTree);
  const nodeById = new Map(classTree.nodes.map((node) => [node.id, node]));
  const ranks = {};
  const choices = {};

  if (isPlainRecord(raw.ranks)) {
    const rawChoices = isPlainRecord(raw.choices) ? raw.choices : {};
    for (const [nodeId, value] of Object.entries(raw.ranks)) {
      const node = nodeById.get(nodeId);
      if (!node || !Number.isInteger(value) || value < 1) continue;
      const clamped = Math.min(node.maxRank, value);
      if (node.shape === 'choice') {
        const picked = rawChoices[nodeId];
        const validOpt = node.options.some((opt) => opt.id === picked) ? picked : node.options[0].id;
        ranks[nodeId] = 1;
        choices[nodeId] = validOpt;
      } else {
        ranks[nodeId] = clamped;
      }
    }
  }

  let candidate = {
    classId: classTree.classId ?? 'knight',
    oath,
    ranks,
    choices,
  };

  // Strip dormant nodes first.
  candidate = refundDormantNodes(classTree, candidate);

  // If still over budget, trim highest-tier nodes first, then re-strip any new dormants.
  const trimOrder = [...classTree.nodes].sort((a, b) => b.tier - a.tier || b.col - a.col);
  while (pointsSpent(candidate) > classTree.pointBudget) {
    let trimmed = false;
    for (const node of trimOrder) {
      if ((candidate.ranks[node.id] ?? 0) > 0) {
        candidate = decrementNode(classTree, candidate, node.id);
        candidate = refundDormantNodes(classTree, candidate);
        trimmed = true;
        break;
      }
    }
    if (!trimmed) break;
  }

  return candidate;
}

// --- Precomputed Flat Modifiers ------------------------------------------

function zeroAbilityMod() {
  return {
    dmgPct: 0,
    cooldownPct: 0,
    cooldownFlat: 0,
    castTimePct: 0,
    rangeFlat: 0,
    radiusFlat: 0,
    projectileSpeedPct: 0,
    castWhileMoving: false,
    cleaveCount: 0,
    cleavePct: 0,
    cleaveRadius: 0,
    splashPct: 0,
    splashRadius: 0,
    burnDamage: 0,
    burnDuration: 0,
    vsBurningDmgPct: 0,
    vsFrozenDmgPct: 0,
    vsIsolatedDmgPct: 0,
    executeThreshold: 0,
    executeDmgPct: 0,
    freezeDurationFlat: 0,
    freezeWardenDurationFlat: 0,
    freezeSplashCount: 0,
    freezeSplashDurationPct: 0,
    freezeSplashRadius: 0,
    healFractionBonus: 0,
    wardDurationFlat: 0,
    wardDamageMultBonus: 0,
    wardOtherCooldownShave: 0,
    wardChillRadius: 0,
    wardChillSlowPct: 0,
    wardChillDuration: 0,
    whileWardDmgPct: 0,
    slowPct: 0,
    slowDuration: 0,
    doubleStrikePct: 0,
    healPerHit: 0,
    healPerHitCap: 0,
    extendWardOnMultiHit: 0,
    multiHitThreshold: 0,
    detonateBurnPct: 0,
    empoweredDetonateBurnPct: 0,
    reigniteBurn: false,
  };
}

function emptyModifiers(classTree, oathId) {
  const oathDef = getOathDef(classTree, oathId);
  return {
    classId: classTree?.classId ?? 'knight',
    oath: oathDef?.id ?? null,
    oathDef,
    signature: oathDef?.signature ?? null,
    selected: {},
    stats: {
      maxHpFlat: 0,
      moveSpeedPct: 0,
      relicPowerPct: 0,
      consumableHealPct: 0,
      cacheHealFlat: 0,
      damageTakenReductionPct: 0,
    },
    abilities: Object.fromEntries(ACTION_KEYS.map((key) => [key, zeroAbilityMod()])),
    procs: [],
  };
}

// Keys where the largest configured radius/threshold/duration wins instead of summing.
const MAX_AGGREGATE_KEYS = new Set([
  'cleaveRadius',
  'splashRadius',
  'burnDuration',
  'executeThreshold',
  'freezeSplashRadius',
  'wardChillRadius',
  'wardChillSlowPct',
  'wardChillDuration',
  'slowPct',
  'slowDuration',
  'multiHitThreshold',
]);

function accumulateEffect(mods, effect) {
  if (!effect || typeof effect !== 'object') return;
  if (effect.stats) {
    for (const [key, value] of Object.entries(effect.stats)) {
      if (hasOwn(mods.stats, key) && Number.isFinite(value)) {
        mods.stats[key] += value;
      }
    }
  }
  if (effect.abilities) {
    for (const [actionId, mod] of Object.entries(effect.abilities)) {
      const target = mods.abilities[actionId];
      if (!target || !mod) continue;
      for (const [key, value] of Object.entries(mod)) {
        if (!hasOwn(target, key)) continue;
        if (typeof value === 'boolean') {
          if (value) target[key] = true;
        } else if (Number.isFinite(value)) {
          if (MAX_AGGREGATE_KEYS.has(key)) target[key] = Math.max(target[key], value);
          else target[key] += value;
        }
      }
    }
  }
  if (Array.isArray(effect.procs)) {
    for (const proc of effect.procs) {
      // Replace any earlier proc with the same id so higher ranks never duplicate.
      const existingIndex = mods.procs.findIndex((candidate) => candidate.id === proc.id);
      if (existingIndex >= 0) mods.procs[existingIndex] = proc;
      else mods.procs.push(proc);
    }
  }
}

export function computeSkillModifiers(classTree, allocation) {
  const safe = repairAllocation(classTree, allocation);
  const mods = emptyModifiers(classTree, safe.oath);
  if (!classTree) return mods;

  if (mods.oathDef?.mastery?.effect) {
    accumulateEffect(mods, mods.oathDef.mastery.effect);
  }

  const report = validateAllocation(classTree, safe);
  for (const node of classTree.nodes) {
    if (!report.activeNodeIds.has(node.id)) continue;
    const rank = safe.ranks[node.id] ?? 0;
    if (rank < 1) continue;
    mods.selected[node.id] = rank;
    if (node.shape === 'choice') {
      const optionId = safe.choices[node.id];
      const option = node.options.find((candidate) => candidate.id === optionId);
      if (option) {
        mods.selected[option.id] = true;
        accumulateEffect(mods, option.effect);
      }
    } else {
      const effect = node.rankEffects?.[rank - 1];
      if (effect) accumulateEffect(mods, effect);
    }
  }

  // Clamp defensive reduction and cooldown caps safely.
  mods.stats.damageTakenReductionPct = Math.min(0.6, Math.max(0, mods.stats.damageTakenReductionPct));
  return mods;
}

// --- Deterministic Zero-RNG Proc Runtime ---------------------------------

export function createProcState() {
  return {
    counters: {},
    icds: {},
    empower: null,
    speedBuff: null,
    echo: null,
  };
}

export function tickProcState(procState, delta) {
  if (!procState || !Number.isFinite(delta) || delta <= 0) return;
  for (const key of Object.keys(procState.icds)) {
    procState.icds[key] -= delta;
    if (procState.icds[key] <= 1e-9) delete procState.icds[key];
  }
  if (procState.empower) {
    procState.empower.remaining -= delta;
    if (procState.empower.remaining <= 1e-9) procState.empower = null;
  }
  if (procState.speedBuff) {
    procState.speedBuff.remaining -= delta;
    if (procState.speedBuff.remaining <= 1e-9) procState.speedBuff = null;
  }
  if (procState.echo) {
    procState.echo.remaining -= delta;
    if (procState.echo.remaining <= 1e-9) procState.echo = null;
  }
}

export function peekEmpowerForAction(procState, action) {
  const emp = procState?.empower;
  if (!emp || emp.remaining <= 1e-9) return null;
  return emp.actions.includes(action) ? emp : null;
}

export function consumeEmpowerForAction(procState, action) {
  const emp = peekEmpowerForAction(procState, action);
  if (!emp) return null;
  procState.empower = null;
  return emp;
}

export function checkRenewalEcho(procState, hp, maxHp) {
  const echo = procState?.echo;
  if (!echo || echo.remaining <= 1e-9 || hp <= 0 || maxHp <= 0) return null;
  if (hp / maxHp >= echo.hpThreshold) return null;
  procState.echo = null;
  return { id: echo.id, name: echo.name, healFlat: echo.healFlat };
}

export function evaluateProcEvent(mods, procState, event) {
  const outcomes = [];
  if (!mods?.procs?.length || !procState || !event?.type) return outcomes;

  for (const proc of mods.procs) {
    const trigger = proc.trigger;
    if (!trigger) continue;
    if ((procState.icds[proc.id] ?? 0) > 1e-9) continue;

    let fired = false;
    if (trigger.on === 'castNth' && event.type === 'cast') {
      if (trigger.actions.includes(event.action)) {
        const nextCount = (procState.counters[proc.id] ?? 0) + 1;
        if (nextCount >= trigger.n) {
          procState.counters[proc.id] = 0;
          fired = true;
        } else {
          procState.counters[proc.id] = nextCount;
        }
      }
    } else if (trigger.on === event.type) {
      fired = true;
    }

    if (!fired) continue;
    if (trigger.icd > 0) procState.icds[proc.id] = trigger.icd;

    const resp = proc.response;
    if (resp.kind === 'empowerNext') {
      procState.empower = {
        id: proc.id,
        name: proc.name,
        actions: [...resp.actions],
        dmgPct: resp.dmgPct,
        remaining: resp.duration,
        duration: resp.duration,
      };
    } else if (resp.kind === 'speedAndHeal') {
      procState.speedBuff = {
        id: proc.id,
        name: proc.name,
        speedPct: resp.speedPct,
        remaining: resp.duration,
        duration: resp.duration,
      };
    } else if (resp.kind === 'renewalEcho') {
      procState.echo = {
        id: proc.id,
        name: proc.name,
        hpThreshold: resp.hpThreshold,
        healFlat: resp.healFlat,
        remaining: resp.duration,
        duration: resp.duration,
      };
    } else if (resp.kind === 'shaveAndEmpower') {
      procState.empower = {
        id: proc.id,
        name: proc.name,
        actions: [...resp.empowerActions],
        dmgPct: resp.dmgPct,
        remaining: resp.duration,
        duration: resp.duration,
      };
    }

    outcomes.push({
      procId: proc.id,
      procName: proc.name,
      ...resp,
    });
  }

  return outcomes;
}

// --- Versioned Base64 Build String Codec ---------------------------------

function encodeBase64(text) {
  if (typeof Buffer !== 'undefined') return Buffer.from(text, 'utf8').toString('base64');
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(encoded) {
  if (typeof Buffer !== 'undefined') return Buffer.from(encoded, 'base64').toString('utf8');
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function exportSkillBuild(allocation) {
  const clean = cloneAllocation(allocation);
  const compactRanks = {};
  for (const key of Object.keys(clean.ranks).sort()) {
    if (Number.isInteger(clean.ranks[key]) && clean.ranks[key] > 0) {
      compactRanks[key] = clean.ranks[key];
    }
  }
  const compactChoices = {};
  for (const key of Object.keys(clean.choices).sort()) {
    if (compactRanks[key] > 0 && typeof clean.choices[key] === 'string') {
      compactChoices[key] = clean.choices[key];
    }
  }
  const payload = {
    v: SKILL_BUILD_VERSION,
    c: clean.classId,
    o: clean.oath,
    r: compactRanks,
    x: compactChoices,
  };
  return encodeBase64(JSON.stringify(payload));
}

export function importSkillBuild(encoded, worldData) {
  if (typeof encoded !== 'string') return { ok: false, reason: 'Build string must be text.' };
  const trimmed = encoded.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_BUILD_STRING_LENGTH) {
    return { ok: false, reason: 'Malformed build string.' };
  }
  let parsed;
  try {
    parsed = JSON.parse(decodeBase64(trimmed));
  } catch {
    return { ok: false, reason: 'Malformed build string.' };
  }
  const allowed = new Set(['v', 'c', 'o', 'r', 'x']);
  if (!isPlainRecord(parsed) || Object.keys(parsed).some((key) => !allowed.has(key))) {
    return { ok: false, reason: 'Malformed build string.' };
  }
  if (parsed.v !== SKILL_BUILD_VERSION) {
    return { ok: false, reason: `Unsupported build version ${parsed.v}.` };
  }
  const classTree = getClassSkillTree(worldData, parsed.c);
  if (!classTree) {
    return { ok: false, reason: `Unknown hero class "${parsed.c}".` };
  }
  if (!isPlainRecord(parsed.r) || !isPlainRecord(parsed.x)) {
    return { ok: false, reason: 'Malformed build ranks or choices.' };
  }
  const allocation = {
    classId: classTree.classId,
    oath: parsed.o,
    ranks: { ...parsed.r },
    choices: { ...parsed.x },
  };
  const check = validateAllocation(classTree, allocation);
  if (!check.ok) {
    return {
      ok: false,
      reason: check.errors[0] ?? 'Build has unmet prerequisites or tier gates.',
    };
  }
  return { ok: true, allocation };
}

// --- Live Stat & Ability Delta Summary -----------------------------------

export function computeBuildSummary(worldData, allocation, equippedItem = null) {
  const classTree = getClassSkillTree(worldData, allocation?.classId);
  const mods = computeSkillModifiers(classTree, allocation);
  const relicScale = 1 + (mods.stats.relicPowerPct ?? 0);
  const relicDmgMult = (action) => {
    const base = equippedItem?.damage?.[action] ?? 1;
    return 1 + (base - 1) * relicScale;
  };
  const relicCdMult = (action) => {
    const base = equippedItem?.cooldown?.[action] ?? 1;
    return Math.max(0.35, 1 - (1 - base) * relicScale);
  };
  const effCd = (action, baseCd) => {
    const am = mods.abilities[action];
    const scaled = baseCd * Math.max(0.35, 1 + (am?.cooldownPct ?? 0)) * relicCdMult(action) + (am?.cooldownFlat ?? 0);
    return Number(Math.max(0.3, scaled).toFixed(2));
  };
  const effDmg = (action, base) => {
    const am = mods.abilities[action];
    return Math.round(base * (1 + (am?.dmgPct ?? 0)) * relicDmgMult(action));
  };
  const maxHp = Math.round(worldData.player.maxHp + mods.stats.maxHpFlat);
  const moveSpeed = Number((worldData.player.speed * (1 + mods.stats.moveSpeedPct)).toFixed(2));
  const sig = mods.signature;
  return {
    oath: mods.oath,
    oathName: mods.oathDef?.name ?? 'None',
    maxHp,
    moveSpeed,
    damageReductionPct: Math.round(mods.stats.damageTakenReductionPct * 100),
    swordDamage: effDmg('sword', 22),
    swordCooldown: effCd('sword', worldData.actions.sword.cooldown),
    fireDamage: effDmg('fire', 34),
    fireCooldown: effCd('fire', worldData.actions.fire.cooldown),
    frostCooldown: effCd('freeze', worldData.actions.freeze.cooldown),
    frostFreezeSeconds: Number((6 + (mods.abilities.freeze.freezeDurationFlat ?? 0)).toFixed(1)),
    healAmount: Math.round(maxHp * (0.3 + (mods.abilities.heal.healFractionBonus ?? 0))),
    wardDuration: Number((8 + (mods.abilities.buff.wardDurationFlat ?? 0)).toFixed(1)),
    signatureName: sig?.name ?? 'Signature',
    signatureDamage: sig ? effDmg('signature', sig.damage) : 0,
    signatureCooldown: sig ? effCd('signature', sig.cooldown) : 0,
  };
}
