import { strict as assert } from 'node:assert';
import test from 'node:test';

import {
  DEEDS_KEY,
  DEED_DEFS,
  INTERRUPT_DEED_TARGET,
  RECAP_LIMIT,
  SPEEDRUN_SECONDS,
  buildEncounterJournal,
  createPracticeMeter,
  createRunTracker,
  formatDuration,
  normalizeDeedRecord,
  readDeeds,
  recordDeedProgress,
} from '../src/run-tracker.js';
import { WORLD_DATA } from '../src/world-data.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}

test('formats run durations cleanly across edge values', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(-5), '0:00');
  assert.equal(formatDuration(Number.NaN), '0:00');
  assert.equal(formatDuration(9.9), '0:09');
  assert.equal(formatDuration(125.4), '2:05');
});

test('tracks combat stats, caps death recap entries, and evaluates delve deeds accurately', () => {
  const tracker = createRunTracker();
  tracker.reset(10);

  tracker.recordPlayerDamageDealt(120);
  tracker.recordEnemyDefeated();
  tracker.recordDodge({ t: 5, source: 'Crypt Warden', attack: 'WARDEN SLAM' });
  // Absorbed boss telegraph hit must not disqualify Untouched.
  tracker.recordPlayerHit({
    t: 12,
    source: 'Crypt Warden',
    attack: 'SOUL COLLAPSE',
    amount: 12,
    hpAfter: 100,
    absorbed: true,
    isBossTelegraph: true,
  });
  for (let i = 0; i < INTERRUPT_DEED_TARGET; i += 1) {
    tracker.recordInterrupt({ t: 15 + i, targetName: 'Death Pulser', castLabel: 'DEATH PULSE' });
  }

  const perfectStats = tracker.getStats(10 + 180);
  assert.equal(perfectStats.durationSeconds, 180);
  assert.equal(perfectStats.damageDealt, 120);
  assert.equal(perfectStats.damageAbsorbed, 12);
  assert.equal(perfectStats.bossTelegraphHits, 0);
  assert.equal(perfectStats.castsInterrupted, INTERRUPT_DEED_TARGET);
  assert.equal(perfectStats.attacksDodged, 1);
  assert.equal(perfectStats.enemiesDefeated, 1);
  assert.deepEqual(tracker.evaluateVictoryDeeds(10 + 180), ['untouched', 'interruptor', 'no_heal', 'speedrun']);

  // Taking an unabsorbed boss telegraph hit and healing disqualifies untouched and no_heal;
  // exceeding SPEEDRUN_SECONDS disqualifies speedrun.
  tracker.recordPlayerHit({
    t: 20,
    source: 'Crypt Warden',
    attack: 'WARDEN SLAM',
    amount: 10,
    hpAfter: 90,
    absorbed: false,
    isBossTelegraph: true,
  });
  tracker.recordHeal({ t: 22, source: 'Heal', amount: 10, hpAfter: 100, countsForDeed: true });
  assert.deepEqual(tracker.evaluateVictoryDeeds(10 + SPEEDRUN_SECONDS + 5), ['interruptor']);

  // Recap ring buffer keeps only the most recent RECAP_LIMIT events.
  for (let i = 0; i < RECAP_LIMIT + 5; i += 1) {
    tracker.recordPlayerHit({ t: 30 + i, source: 'Crypt Guard', attack: 'STRIKE', amount: 2, hpAfter: 80 - i });
  }
  const recap = tracker.getDeathRecap();
  assert.equal(recap.length, RECAP_LIMIT);
  assert.equal(recap[0].t, 35);
  assert.equal(recap.at(-1).t, 30 + RECAP_LIMIT + 4);
});

test('a resumed delve keeps its time and stats, and one without saved stats claims neither', () => {
  const first = createRunTracker();
  first.reset(0);
  first.recordHeal({ amount: 10 });
  first.recordPlayerHit({ amount: 10, isBossTelegraph: true });
  first.recordInterrupt({});
  const saved = JSON.parse(JSON.stringify(first.snapshot(1500)));

  // The page clock restarts at zero after a reload.
  const resumed = createRunTracker();
  resumed.resume(saved, 0);
  assert.equal(resumed.getDuration(90), 1590);
  assert.equal(resumed.getStats(90).castsInterrupted, 1);
  assert.deepEqual(resumed.evaluateVictoryDeeds(90), []);

  const unknown = createRunTracker();
  unknown.resume(undefined, 0);
  for (let i = 0; i < INTERRUPT_DEED_TARGET; i += 1) unknown.recordInterrupt({});
  assert.deepEqual(unknown.evaluateVictoryDeeds(90), ['interruptor']);
  assert.equal(unknown.snapshot(90).complete, false);

  const storage = createMemoryStorage();
  const { record } = recordDeedProgress(storage, { cleared: true, clearSeconds: null });
  assert.deepEqual(record, { unlocked: [], bestJourneySeconds: null, clears: 1, clearedHeroes: [] });
});

test('practice meter computes sliding DPS and resets cleanly', () => {
  const meter = createPracticeMeter(5);
  assert.deepEqual(meter.summary(0), { dps: 0, hits: 0, lastHit: null });

  meter.recordHit(1, 22, 'Sword');
  meter.recordHit(2, 34, 'Fire');
  assert.deepEqual(meter.summary(2), { dps: 56, hits: 2, lastHit: { t: 2, damage: 34, abilityName: 'Fire' } });

  // After 5s window expires past t=1, only the t=2 hit remains.
  assert.deepEqual(meter.summary(6.5), { dps: 8, hits: 1, lastHit: { t: 2, damage: 34, abilityName: 'Fire' } });

  meter.reset();
  assert.deepEqual(meter.summary(7), { dps: 0, hits: 0, lastHit: null });
});

test('persists delve deeds safely, deduplicates IDs, and tracks Heroic and hero progress', () => {
  const storage = createMemoryStorage();
  assert.deepEqual(readDeeds(storage), { unlocked: [], bestJourneySeconds: null, clears: 0, clearedHeroes: [] });

  const first = recordDeedProgress(storage, {
    earnedIds: ['untouched', 'speedrun', 'invalid_id', 'untouched'],
    clearSeconds: 245.67,
    heroId: 'knight',
  });
  assert.deepEqual(first.newlyUnlocked, ['untouched', 'speedrun']);
  assert.deepEqual(first.record, {
    unlocked: ['untouched', 'speedrun'],
    bestJourneySeconds: 245.7,
    clears: 1,
    clearedHeroes: ['knight'],
  });

  const second = recordDeedProgress(storage, {
    earnedIds: ['speedrun', 'no_heal'],
    clearSeconds: 198.24,
    heroId: 'mage',
  });
  assert.deepEqual(second.newlyUnlocked, ['no_heal']);
  assert.deepEqual(second.record, {
    unlocked: ['untouched', 'speedrun', 'no_heal'],
    bestJourneySeconds: 198.2,
    clears: 2,
    clearedHeroes: ['knight', 'mage'],
  });

  // The deed arrives with the fourth hero, whatever the order.
  const third = recordDeedProgress(storage, { clearSeconds: 310, heroId: 'beastmaster' });
  assert.deepEqual(third.newlyUnlocked, []);
  const fourth = recordDeedProgress(storage, { clearSeconds: 300, heroId: 'berserker' });
  assert.equal(fourth.record.bestJourneySeconds, 198.2);
  assert.equal(fourth.record.clears, 4);
  assert.deepEqual(fourth.newlyUnlocked, ['all_heroes']);

  // Clears and deeds from before heroes existed still count.
  storage.setItem(DEEDS_KEY, JSON.stringify({ unlocked: ['oathmaster'], clears: 5, clearedOaths: ['vanguard', 'pyromancy', 'rimeguard'] }));
  assert.deepEqual(readDeeds(storage), {
    unlocked: ['oathmaster'], bestJourneySeconds: null, clears: 5, clearedHeroes: ['knight', 'mage'],
  });

  // Heroic victory evaluates heroic_clear deed cleanly.
  const tracker = createRunTracker();
  tracker.reset(0);
  const standardDeeds = tracker.evaluateVictoryDeeds(100, { difficulty: 'standard' });
  const heroicDeeds = tracker.evaluateVictoryDeeds(100, { difficulty: 'heroic' });
  assert.equal(tracker.evaluateVictoryDeeds(100, { champions: 5 }).includes('champions'), false);
  assert.equal(tracker.evaluateVictoryDeeds(100, { champions: 6 }).includes('champions'), true);
  assert.equal(standardDeeds.includes('heroic_clear'), false);
  assert.equal(heroicDeeds.includes('heroic_clear'), true);

  storage.setItem(DEEDS_KEY, '{corrupt');
  assert.deepEqual(readDeeds(storage), { unlocked: [], bestJourneySeconds: null, clears: 0, clearedHeroes: [] });
  assert.deepEqual(normalizeDeedRecord({ unlocked: ['no_heal'], clears: -2, bestJourneySeconds: -1 }), {
    unlocked: ['no_heal'],
    bestJourneySeconds: null,
    clears: 0,
    clearedHeroes: [],
  });
  // Times from before the shore was part of the way do not count.
  assert.equal(normalizeDeedRecord({ clears: 3, bestClearSeconds: 312 }).bestJourneySeconds, null);
  assert.equal(DEED_DEFS.filter(({ retired }) => !retired).length, 7);
});

test('builds Encounter Journal directly from WORLD_DATA including the heroes', () => {
  const journal = buildEncounterJournal(WORLD_DATA);
  assert.deepEqual(journal.heroes.map(({ name }) => name), ['Knight', 'Mage', 'Berserker', 'Beastmaster', 'Druid', 'Rogue']);
  assert.equal(journal.heroes[1].signature, 'Gravity Well');
  assert.deepEqual(journal.guardians.map(({ id }) => id).sort(), Object.keys(WORLD_DATA.enemyProfiles).sort(), 'every enemy is in the journal');
  assert.equal(journal.gear.length, Object.keys(WORLD_DATA.items).length);
  assert.ok(journal.guardians.some((entry) => entry.name === 'Crypt Warden'));
  assert.ok(journal.gear.some((entry) => entry.name === 'Rimebound Rune'));
  assert.ok(journal.tips.length >= 4);
});
