// Pure localStorage persistence for named player skill builds.
// Skipped automatically when storage is null (such as ?e2e test pages).

import { cloneAllocation, repairAllocation } from './game/skill-tree.js';

export const SKILL_LOADOUTS_KEY = 'forgotten-crypt:builds';
export const LAST_BUILD_KEY = 'forgotten-crypt:last-build';
export const MAX_SAVED_LOADOUTS = 6;
const MAX_NAME_LENGTH = 24;

function normalizeName(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
}

export function normalizeLoadouts(raw, classTree) {
  if (!Array.isArray(raw) || !classTree) return [];
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const name = normalizeName(entry.name);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      allocation: repairAllocation(classTree, entry.allocation),
    });
    if (out.length >= MAX_SAVED_LOADOUTS) break;
  }
  return out;
}

// The last applied build, so a new run starts with it. Returns null when there
// is none; a build from before a tree change is repaired rather than dropped.
export function readLastBuild(storage, classTree) {
  try {
    const parsed = JSON.parse(storage?.getItem(LAST_BUILD_KEY) ?? 'null');
    if (!classTree || !parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return repairAllocation(classTree, parsed);
  } catch {
    return null;
  }
}

export function writeLastBuild(storage, allocation) {
  try {
    storage?.setItem(LAST_BUILD_KEY, JSON.stringify(cloneAllocation(allocation)));
  } catch {
    // Storage may be unavailable or full; the build still applies to this run.
  }
}

export function readSkillLoadouts(storage, classTree) {
  try {
    const parsed = JSON.parse(storage?.getItem(SKILL_LOADOUTS_KEY) ?? 'null');
    return normalizeLoadouts(parsed, classTree);
  } catch {
    return [];
  }
}

export function writeSkillLoadouts(storage, loadouts) {
  try {
    storage?.setItem(SKILL_LOADOUTS_KEY, JSON.stringify(loadouts.slice(0, MAX_SAVED_LOADOUTS)));
  } catch {
    // Storage may be unavailable or full; callers keep in-memory state.
  }
}

export function saveSkillLoadout(storage, classTree, { name, allocation }) {
  if (!storage) return { ok: false, reason: 'Saved loadouts are unavailable in this session.', loadouts: [] };
  const cleanName = normalizeName(name);
  if (!cleanName) return { ok: false, reason: 'Enter a build name.', loadouts: readSkillLoadouts(storage, classTree) };
  const existing = readSkillLoadouts(storage, classTree);
  const repaired = repairAllocation(classTree, cloneAllocation(allocation));
  const matchIndex = existing.findIndex((entry) => entry.name.toLowerCase() === cleanName.toLowerCase());
  let next;
  if (matchIndex >= 0) {
    next = existing.map((entry, idx) => (idx === matchIndex ? { name: cleanName, allocation: repaired } : entry));
  } else {
    if (existing.length >= MAX_SAVED_LOADOUTS) {
      return { ok: false, reason: `You can save at most ${MAX_SAVED_LOADOUTS} builds.`, loadouts: existing };
    }
    next = [...existing, { name: cleanName, allocation: repaired }];
  }
  writeSkillLoadouts(storage, next);
  return { ok: true, name: cleanName, loadouts: next };
}

export function deleteSkillLoadout(storage, classTree, name) {
  if (!storage) return { ok: false, loadouts: [] };
  const cleanName = normalizeName(name);
  const existing = readSkillLoadouts(storage, classTree);
  const next = existing.filter((entry) => entry.name.toLowerCase() !== cleanName.toLowerCase());
  if (next.length === existing.length) return { ok: false, loadouts: existing };
  writeSkillLoadouts(storage, next);
  return { ok: true, loadouts: next };
}
