// Pure combat/run telemetry, Death Recap ring buffer, Delve Deeds persistence,
// and Encounter Journal data derived from WORLD_DATA. Zero THREE or DOM imports.

export const DEEDS_KEY = 'forgotten-crypt:deeds';
export const RECAP_LIMIT = 8;
export const SPEEDRUN_SECONDS = 300;
export const INTERRUPT_DEED_TARGET = 3;

// Winning once with each of these earns the All Heroes deed. Heroes added later
// do not raise the bar for players who already have it.
export const DEED_HERO_IDS = Object.freeze(['knight', 'mage', 'berserker', 'beastmaster']);
const VALID_HERO_IDS = new Set(DEED_HERO_IDS);
const HERO_BY_OATH = { vanguard: 'knight', pyromancy: 'mage', rimeguard: 'mage' };

export const DEED_DEFS = Object.freeze([
  Object.freeze({
    id: 'untouched',
    name: 'Untouched',
    description: 'Clear the crypt without taking a hit from Warden Slam or Soul Collapse.',
  }),
  Object.freeze({
    id: 'interruptor',
    name: 'Spellbreaker',
    description: `Interrupt ${INTERRUPT_DEED_TARGET} enemy casts in one delve.`,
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
  Object.freeze({
    id: 'heroic_clear',
    name: 'Heroic Cryptwalker',
    description: 'Clear the crypt on Heroic Crypt difficulty.',
  }),
  Object.freeze({
    id: 'all_heroes',
    name: 'Four Lanterns',
    description: 'Clear the crypt with the Knight, Mage, Berserker, and Beastmaster.',
  }),
  // Can no longer be earned, so it is listed only for players who have it.
  Object.freeze({
    id: 'oathmaster',
    name: 'Oathmaster',
    description: 'Cleared the crypt with all three Oaths, before the heroes arrived.',
    retired: true,
  }),
]);

const VALID_DEED_IDS = new Set(DEED_DEFS.map((deed) => deed.id));

export function formatDuration(seconds) {
  const clamped = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

// Saved with each checkpoint so a resumed delve keeps its whole history.
export const RUN_STAT_KEYS = Object.freeze([
  'damageDealt',
  'damageTaken',
  'damageAbsorbed',
  'healingDone',
  'healsUsed',
  'castsInterrupted',
  'attacksDodged',
  'bossTelegraphHits',
  'enemiesDefeated',
]);

export function isValidRunStats(value) {
  const isCount = (number) => Number.isFinite(number) && number >= 0;
  return Boolean(value) && typeof value === 'object'
    && typeof value.complete === 'boolean'
    && isCount(value.durationSeconds)
    && RUN_STAT_KEYS.every((key) => isCount(value[key]));
}

export function createRunTracker() {
  let stats = emptyStats();
  let recap = [];

  function emptyStats() {
    return {
      ...Object.fromEntries(RUN_STAT_KEYS.map((key) => [key, 0])),
      startedAtElapsed: null,
      // False when the delve began before its stats were saved.
      complete: true,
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
    // Checkpoints written before stats were saved have none to restore. Their
    // history is unknown, so that delve cannot claim a time or a flawless deed.
    resume(saved, elapsed) {
      this.reset(elapsed);
      if (!saved) {
        stats.complete = false;
        return;
      }
      for (const key of RUN_STAT_KEYS) stats[key] = saved[key];
      stats.complete = saved.complete;
      stats.startedAtElapsed = elapsed - saved.durationSeconds;
    },
    snapshot(elapsed) {
      return {
        ...Object.fromEntries(RUN_STAT_KEYS.map((key) => [key, stats[key]])),
        complete: stats.complete,
        durationSeconds: this.getDuration(elapsed),
      };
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
    evaluateVictoryDeeds(currentElapsed = 0, { difficulty = 'standard' } = {}) {
      const durationSeconds = this.getDuration(currentElapsed);
      const earned = [];
      if (stats.complete && stats.bossTelegraphHits === 0) earned.push('untouched');
      if (stats.castsInterrupted >= INTERRUPT_DEED_TARGET) earned.push('interruptor');
      if (stats.complete && stats.healsUsed === 0) earned.push('no_heal');
      if (stats.complete && durationSeconds > 0 && durationSeconds <= SPEEDRUN_SECONDS) earned.push('speedrun');
      if (difficulty === 'heroic') earned.push('heroic_clear');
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
  const cleared = [
    ...(Array.isArray(source.clearedHeroes) ? source.clearedHeroes : []),
    ...(Array.isArray(source.clearedOaths) ? source.clearedOaths.map((oath) => HERO_BY_OATH[oath]) : []),
  ];
  const clearedHeroes = [...new Set(cleared.filter((id) => VALID_HERO_IDS.has(id)))];
  const bestClearSeconds = Number.isFinite(source.bestClearSeconds) && source.bestClearSeconds > 0
    ? Number(source.bestClearSeconds.toFixed(1))
    : null;
  const clears = Number.isInteger(source.clears) && source.clears >= 0 ? source.clears : 0;
  return { unlocked, clearedHeroes, bestClearSeconds, clears };
}

export function readDeeds(storage) {
  try {
    return normalizeDeedRecord(JSON.parse(storage?.getItem(DEEDS_KEY) ?? 'null'));
  } catch {
    return normalizeDeedRecord(null);
  }
}

// A clear with an unknown time passes `cleared` without `clearSeconds`.
export function recordDeedProgress(storage, {
  earnedIds = [], clearSeconds = null, cleared = clearSeconds !== null, heroId = null,
} = {}) {
  const existing = readDeeds(storage);
  const existingSet = new Set(existing.unlocked);
  const clearedHeroes = new Set(existing.clearedHeroes);
  if (cleared && VALID_HERO_IDS.has(heroId)) clearedHeroes.add(heroId);
  const allEarned = [...earnedIds];
  if (DEED_HERO_IDS.every((id) => clearedHeroes.has(id))) {
    allEarned.push('all_heroes');
  }
  const newlyUnlocked = [];
  for (const id of allEarned) {
    if (!VALID_DEED_IDS.has(id)) continue;
    if (!existingSet.has(id)) {
      existingSet.add(id);
      newlyUnlocked.push(id);
    }
  }
  const next = {
    unlocked: [...existingSet],
    clearedHeroes: [...clearedHeroes],
    clears: existing.clears + (cleared ? 1 : 0),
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
        detail: `Steady ${profiles.guard?.damage ?? 2}-damage strikes. Drops Ossuary Edge (+20% main attack damage).`,
      },
      {
        name: 'Crypt Rusher',
        role: 'Fast Skirmisher',
        detail: `Closes quickly (${profiles.rusher?.damage ?? 3} dmg). Drops Gravebloom Drafts (+30 vitality).`,
      },
      {
        name: 'Death Pulser',
        role: 'Ranged Caster · Interruptible',
        detail: `Casts Death Pulse (${profiles.pulser?.damage ?? 5} AoE dmg). Use your interrupt (2) while it casts. Drops Rimebound Rune.`,
      },
      {
        name: 'Grave Support',
        role: 'Healer & Caster · Interruptible',
        detail: `Restores injured allies (+${profiles.support?.heal ?? 10} HP) and casts Grave Bolt. Defeat it early. Drops Ember Charm.`,
      },
      {
        name: 'The Crypt Warden',
        role: 'Boss · Two Phases',
        detail: 'Summons two thralls at 55% HP. At 50% HP enters Phase II, accelerates, and swaps Warden Slam for Soul Collapse (12 dmg), aimed at whoever is closest. Its casts can be interrupted.',
      },
    ],
    heroes: Object.entries(worldData.heroes.roster).map(([id, hero]) => ({
      id,
      name: hero.name,
      color: hero.color,
      signature: hero.signatures.map(({ name }) => name).join(' or '),
      detail: `${hero.tagline} Interrupts with ${hero.abilities.interrupt.name}.`,
    })),
    relics: Object.entries(items).map(([id, item]) => ({
      id,
      name: item.name,
      kind: item.kind,
      rarity: item.rarity,
      color: item.color,
      description: item.description,
    })),
    tips: [
      'Choose a hero in Ravenrest Village with K, or by talking to Guard Elin. You keep that hero until the run ends.',
      'You start with your main attack and interrupt. Clear a room to earn key 6, and spend the skill points you gain for kills with K.',
      'Key 2 cancels glowing enemy ground casts.',
      'Enemies attack whoever is closest. A Beastmaster who loses their beasts is next in line.',
      'Right-click (or Shift+click) ground to walk; WASD cancels click-to-move immediately.',
      'Click the Archery Target in Ravenrest Village to test a hero and see live DPS, or toggle Heroic Crypt (+75% HP, +50% dmg) before entering.',
      'Use 30 FPS (Low power) or Reduced Motion in Pause settings on older laptops for quiet, steady pacing.',
    ],
  };
}
