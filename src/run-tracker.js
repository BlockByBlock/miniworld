// Pure combat/run telemetry, Death Recap ring buffer, Delve Deeds persistence,
// and Encounter Journal data derived from WORLD_DATA. Zero THREE or DOM imports.

export const DEEDS_KEY = 'forgotten-crypt:deeds';
export const RECAP_LIMIT = 8;
export const SPEEDRUN_SECONDS = 300;
export const INTERRUPT_DEED_TARGET = 3;

export const DEED_DEFS = Object.freeze([
  Object.freeze({
    id: 'untouched',
    name: 'Untouched',
    description: 'Clear the crypt without taking a hit from Warden Slam or Soul Collapse.',
  }),
  Object.freeze({
    id: 'interruptor',
    name: 'Spellbreaker',
    description: `Interrupt ${INTERRUPT_DEED_TARGET} enemy casts with Frostbolt in one delve.`,
  }),
  Object.freeze({
    id: 'no_heal',
    name: 'Iron Resolve',
    description: 'Clear the crypt without using Heal or a Gravebloom Draft.',
  }),
  Object.freeze({
    id: 'speedrun',
    name: 'Swift Cryptwalker',
    description: 'Clear the crypt in under 5 minutes.',
  }),
]);

const VALID_DEED_IDS = new Set(DEED_DEFS.map((deed) => deed.id));

export function formatDuration(seconds) {
  const clamped = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function createRunTracker() {
  let stats = emptyStats();
  let recap = [];

  function emptyStats() {
    return {
      damageDealt: 0,
      damageTaken: 0,
      damageAbsorbed: 0,
      healingDone: 0,
      healsUsed: 0,
      castsInterrupted: 0,
      attacksDodged: 0,
      bossTelegraphHits: 0,
      enemiesDefeated: 0,
      startedAtElapsed: null,
    };
  }

  function pushRecap(entry) {
    recap.push(entry);
    if (recap.length > RECAP_LIMIT) recap.shift();
  }

  return {
    reset(startedAtElapsed = null) {
      stats = emptyStats();
      stats.startedAtElapsed = startedAtElapsed;
      recap = [];
    },
    markDungeonStart(elapsed) {
      if (stats.startedAtElapsed === null) stats.startedAtElapsed = elapsed;
    },
    recordPlayerHit({
      t = 0,
      source = 'Guardian',
      attack = 'Strike',
      amount = 0,
      hpAfter = 0,
      absorbed = false,
      isBossTelegraph = false,
    }) {
      if (absorbed) {
        stats.damageAbsorbed += Math.max(0, amount);
      } else {
        stats.damageTaken += Math.max(0, amount);
        if (isBossTelegraph) stats.bossTelegraphHits += 1;
      }
      pushRecap({
        kind: absorbed ? 'absorbed' : 'hit',
        t: Number(t.toFixed(1)),
        source,
        attack,
        amount,
        hpAfter: Math.max(0, Math.ceil(hpAfter)),
      });
    },
    recordPlayerDamageDealt(amount) {
      if (Number.isFinite(amount) && amount > 0) stats.damageDealt += Math.round(amount);
    },
    recordHeal({ t = 0, source = 'Heal', amount = 0, hpAfter = 0, countsForDeed = true }) {
      if (countsForDeed) stats.healsUsed += 1;
      if (Number.isFinite(amount) && amount > 0) {
        stats.healingDone += Math.round(amount);
        pushRecap({
          kind: 'heal',
          t: Number(t.toFixed(1)),
          source,
          attack: source,
          amount: Math.round(amount),
          hpAfter: Math.max(0, Math.ceil(hpAfter)),
        });
      }
    },
    recordDodge({ t = 0, source = 'Guardian', attack = 'Ground cast' }) {
      stats.attacksDodged += 1;
      pushRecap({
        kind: 'dodge',
        t: Number(t.toFixed(1)),
        source,
        attack,
        amount: 0,
        hpAfter: null,
      });
    },
    recordInterrupt({ t = 0, targetName = 'Guardian', castLabel = 'Cast' }) {
      stats.castsInterrupted += 1;
      pushRecap({
        kind: 'interrupt',
        t: Number(t.toFixed(1)),
        source: targetName,
        attack: castLabel,
        amount: 0,
        hpAfter: null,
      });
    },
    recordEnemyDefeated() {
      stats.enemiesDefeated += 1;
    },
    getDuration(currentElapsed) {
      if (stats.startedAtElapsed === null) return Math.max(0, currentElapsed);
      return Math.max(0, currentElapsed - stats.startedAtElapsed);
    },
    getStats(currentElapsed = 0) {
      return {
        ...stats,
        durationSeconds: this.getDuration(currentElapsed),
      };
    },
    getDeathRecap() {
      return [...recap];
    },
    evaluateVictoryDeeds(currentElapsed = 0) {
      const durationSeconds = this.getDuration(currentElapsed);
      const earned = [];
      if (stats.bossTelegraphHits === 0) earned.push('untouched');
      if (stats.castsInterrupted >= INTERRUPT_DEED_TARGET) earned.push('interruptor');
      if (stats.healsUsed === 0) earned.push('no_heal');
      if (durationSeconds > 0 && durationSeconds <= SPEEDRUN_SECONDS) earned.push('speedrun');
      return earned;
    },
  };
}

export function createPracticeMeter(windowSeconds = 5) {
  const hits = [];

  function prune(now) {
    while (hits.length > 0 && now - hits[0].t > windowSeconds) hits.shift();
  }

  return {
    reset() {
      hits.length = 0;
    },
    recordHit(now, damage, abilityName) {
      hits.push({ t: now, damage, abilityName });
      prune(now);
    },
    summary(now) {
      prune(now);
      if (hits.length === 0) return { dps: 0, hits: 0, lastHit: null };
      const total = hits.reduce((sum, entry) => sum + entry.damage, 0);
      const span = Math.max(1, now - hits[0].t);
      return {
        dps: Math.round(total / span),
        hits: hits.length,
        lastHit: hits.at(-1),
      };
    },
  };
}

export function normalizeDeedRecord(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const unlocked = Array.isArray(source.unlocked)
    ? [...new Set(source.unlocked.filter((id) => VALID_DEED_IDS.has(id)))]
    : [];
  const bestClearSeconds = Number.isFinite(source.bestClearSeconds) && source.bestClearSeconds > 0
    ? Number(source.bestClearSeconds.toFixed(1))
    : null;
  const clears = Number.isInteger(source.clears) && source.clears >= 0 ? source.clears : 0;
  return { unlocked, bestClearSeconds, clears };
}

export function readDeeds(storage) {
  try {
    return normalizeDeedRecord(JSON.parse(storage?.getItem(DEEDS_KEY) ?? 'null'));
  } catch {
    return normalizeDeedRecord(null);
  }
}

export function recordDeedProgress(storage, { earnedIds = [], clearSeconds = null } = {}) {
  const existing = readDeeds(storage);
  const existingSet = new Set(existing.unlocked);
  const newlyUnlocked = [];
  for (const id of earnedIds) {
    if (!VALID_DEED_IDS.has(id)) continue;
    if (!existingSet.has(id)) {
      existingSet.add(id);
      newlyUnlocked.push(id);
    }
  }
  const next = {
    unlocked: [...existingSet],
    clears: existing.clears + (clearSeconds !== null ? 1 : 0),
    bestClearSeconds: clearSeconds !== null && Number.isFinite(clearSeconds) && clearSeconds > 0
      ? (existing.bestClearSeconds === null
        ? Number(clearSeconds.toFixed(1))
        : Math.min(existing.bestClearSeconds, Number(clearSeconds.toFixed(1))))
      : existing.bestClearSeconds,
  };
  try {
    storage?.setItem(DEEDS_KEY, JSON.stringify(next));
  } catch {
    // Storage can be full or unavailable; return the computed record regardless.
  }
  return { record: next, newlyUnlocked };
}

export function buildEncounterJournal(worldData) {
  const profiles = worldData.enemyProfiles ?? {};
  const items = worldData.items ?? {};
  return {
    guardians: [
      {
        name: 'Crypt Guard',
        role: 'Melee Frontline',
        detail: `Steady ${profiles.guard?.damage ?? 2}-damage strikes. Drops Ossuary Edge (+20% Sword damage).`,
      },
      {
        name: 'Crypt Rusher',
        role: 'Fast Skirmisher',
        detail: `Closes quickly (${profiles.rusher?.damage ?? 3} dmg). Drops Gravebloom Drafts (+30 vitality).`,
      },
      {
        name: 'Death Pulser',
        role: 'Ranged Caster · Interruptible',
        detail: `Casts Death Pulse (${profiles.pulser?.damage ?? 5} AoE dmg). Freeze with Frostbolt (3) to interrupt. Drops Rimebound Rune.`,
      },
      {
        name: 'Grave Support',
        role: 'Healer & Caster · Interruptible',
        detail: `Restores injured allies (+${profiles.support?.heal ?? 10} HP) and casts Grave Bolt. Focus or freeze early. Drops Ember Charm.`,
      },
      {
        name: 'The Crypt Warden',
        role: 'Boss · Two Phases',
        detail: 'Summons two thralls at 55% HP. At 50% HP enters Phase II, accelerates, and swaps Warden Slam for player-targeted Soul Collapse (12 dmg). Frostbolt interrupts casts for 3.5s.',
      },
    ],
    relics: Object.entries(items).map(([id, item]) => ({
      id,
      name: item.name,
      kind: item.kind,
      rarity: item.rarity,
      color: item.color,
      description: item.description,
    })),
    tips: [
      'Frostbolt (3) cancels glowing enemy ground casts and triggers an INTERRUPTED bonus.',
      'Right-click (or Shift+click) ground to walk; WASD cancels click-to-move immediately.',
      'Click the Archery Target in Ravenrest Village to test abilities and live DPS before entering.',
      'Use 30 FPS (Low power) or Reduced Motion in Pause settings on older laptops for quiet, steady pacing.',
    ],
  };
}
