// Pure combat/run telemetry, Death Recap ring buffer, Delve Deeds persistence,
// and Encounter Journal data derived from WORLD_DATA. Zero THREE or DOM imports.

import { itemText } from './game/gear.js';

export const DEEDS_KEY = 'forgotten-crypt:deeds';
export const RECAP_LIMIT = 8;
export const SPEEDRUN_SECONDS = 1500;
export const INTERRUPT_DEED_TARGET = 3;
const CHAMPION_DEED_TARGET = 6;

// Winning once with each of these earns the All Heroes deed. Heroes added later
// do not raise the bar for players who already have it.
export const DEED_HERO_IDS = Object.freeze(['knight', 'mage', 'berserker', 'beastmaster']);
const VALID_HERO_IDS = new Set([...DEED_HERO_IDS, 'druid']);
const HERO_BY_OATH = { vanguard: 'knight', pyromancy: 'mage', rimeguard: 'mage' };

export const DEED_DEFS = Object.freeze([
  Object.freeze({
    id: 'untouched',
    name: 'Untouched',
    description: 'Get home without one marked attack of a boss or champion hitting you.',
  }),
  Object.freeze({
    id: 'interruptor',
    name: 'Spellbreaker',
    description: `Interrupt ${INTERRUPT_DEED_TARGET} enemy casts in one delve.`,
  }),
  Object.freeze({
    id: 'no_heal',
    name: 'Iron Resolve',
    description: 'Get home without using Heal or a Gravebloom Draft.',
  }),
  Object.freeze({
    id: 'speedrun',
    name: 'Swift Cryptwalker',
    description: 'Finish a run in under 25 minutes.',
  }),
  Object.freeze({
    id: 'heroic_clear',
    name: 'Heroic Cryptwalker',
    description: 'Get home on Heroic Crypt difficulty.',
  }),
  Object.freeze({
    id: 'champions',
    name: 'Every Side Road',
    description: 'Defeat all six champions in one delve, and get home.',
  }),
  Object.freeze({
    id: 'all_heroes',
    name: 'Four Lanterns',
    description: 'Get home with the Knight, Mage, Berserker, and Beastmaster.',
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
const RUN_STAT_KEYS = Object.freeze([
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
    evaluateVictoryDeeds(currentElapsed = 0, { difficulty = 'standard', champions = 0 } = {}) {
      const durationSeconds = this.getDuration(currentElapsed);
      const earned = [];
      if (stats.complete && stats.bossTelegraphHits === 0) earned.push('untouched');
      if (stats.castsInterrupted >= INTERRUPT_DEED_TARGET) earned.push('interruptor');
      if (stats.complete && stats.healsUsed === 0) earned.push('no_heal');
      if (stats.complete && durationSeconds > 0 && durationSeconds <= SPEEDRUN_SECONDS) earned.push('speedrun');
      if (difficulty === 'heroic') earned.push('heroic_clear');
      if (champions >= CHAMPION_DEED_TARGET) earned.push('champions');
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
  // Best times used to be kept as `bestClearSeconds`. The way was shorter before
  // the shore, so nobody could beat those now.
  const bestJourneySeconds = Number.isFinite(source.bestJourneySeconds) && source.bestJourneySeconds > 0
    ? Number(source.bestJourneySeconds.toFixed(1))
    : null;
  const clears = Number.isInteger(source.clears) && source.clears >= 0 ? source.clears : 0;
  return { unlocked, clearedHeroes, bestJourneySeconds, clears };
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
    bestJourneySeconds: clearSeconds !== null && Number.isFinite(clearSeconds) && clearSeconds > 0
      ? (existing.bestJourneySeconds === null
        ? Number(clearSeconds.toFixed(1))
        : Math.min(existing.bestJourneySeconds, Number(clearSeconds.toFixed(1))))
      : existing.bestJourneySeconds,
  };
  try {
    storage?.setItem(DEEDS_KEY, JSON.stringify(next));
  } catch {
    // Storage can be full or unavailable; return the computed record regardless.
  }
  return { record: next, newlyUnlocked };
}

// What the journal says about each enemy: where it lives, and what to do about it.
const ENEMY_NOTES = {
  husk: ['Everywhere · Swarm', 'Weak alone, and never alone. Hit many at once.'],
  guard: ['Everywhere · Fighter', 'Slow and steady. Leave it for last.'],
  bellKeeper: ['Bell Hub · Fighter', 'Slow, and all alone. Beating it is worth your first skill point and a draft. Then the bell tolls.'],
  wokenHusk: ['Bell Hub · Swarm', 'The bell wakes them, twice. They fall over at a touch, and each time is worth a skill point.'],
  wokenMonk: ['Bell Hub · Swarm', 'Comes with the husks, and carries a draft for you.'],
  bulwark: ['Everywhere · Shield', 'Its shield takes every blow until key 2 breaks it at once.'],
  rusher: ['Everywhere · Fighter', 'Fast, and hits harder than a guard.'],
  pulser: ['Everywhere · Caster', 'Marks the floor under you. Step away, or break the cast with key 2.'],
  support: ['Everywhere · Healer', 'Mends whoever is hurt most. Defeat it first.'],
  caller: ['Everywhere · Summoner', 'Raises husks until someone stops it. They fall with it.'],
  imp: ['West · Burns itself out', 'Runs up and explodes. Step back, and let it hurt its friends.'],
  fiend: ['West · Caster', 'Throws a lance of fire along a line. Sidestep.'],
  toad: ['East · Leaper', 'Leaps at whoever is farthest away. Watch for the circle.'],
  spitter: ['East · Shooter', 'Spits along a line, often, and stays far away.'],
  wraith: ['North · Ghost', 'Walks through columns and appears behind you.'],
  spider: ['North and forest · Swarm', 'Quick and small, and comes in numbers.'],
  raptor: ['Forest · Hunter', 'Runs its prey down in a straight line.'],
  shaman: ['Forest · Healer', 'Heals the pack and roots you to the spot.'],
  ogre: ['Forest · Brute', 'Its slam reaches all around. Step out, then hit back.'],
  slagGolem: ['Champion · Slag Pit', 'Break its shield with key 2 whenever it comes back.'],
  greedmaw: ['Champion · Reliquary', 'Not every chest is a chest. Stay close, and it cannot leap.'],
  broodmother: ['Champion · Web Cellar', 'Webs slow you down while her young arrive. Hit many at once.'],
  tyrant: ['Boss · Cinder Court', 'Stand before a pillar when it charges. Running into stone leaves it dazed.'],
  gulper: ['Boss · Tidal Court', 'Stand close when the whirlpool rises; only the middle is safe. At half health it hardens: key 2.'],
  warden: ['Boss · Warden\'s Keep', 'Its casts can all be broken. Past half health, everything gets faster.'],
  drake: ['Boss · The Old Stones', 'Never stand in front of it for long. It changes twice.'],
  crab: ['Shore · Swarm', 'Quick for its size, and never alone. Hit many at once.'],
  pincer: ['Shore · Shield', 'Its shell takes every blow until key 2 cracks it.'],
  deckhand: ['Shore · Swarm', 'The captain rings and more of them come. Leave none beside a bosun.'],
  bosun: ['Shore · Fighter', 'Throws a chain along a line. Sidestep, then close in.'],
  gunner: ['Shore · Shooter', 'Rolls kegs at whoever is farthest away. Reach it first.'],
  siren: ['Shore · Healer', 'Mends the crew and holds you in place. Defeat it first.'],
  cutthroat: ['Shore · Fighter', 'Lunges at whoever is farthest away. Step aside, then hit back.'],
  brute: ['Shore · Brute', 'Slow, and its slam reaches all around. Step out in time.'],
  oldBarnacle: ['Champion · Barnacle Burrow', 'Put a rock between you when it rushes. Hitting stone leaves it dazed.'],
  powderBram: ['Champion · Powder Store', 'Keep moving. Everything he throws goes off where you stood.'],
  lanternWidow: ['Champion · Widow\'s Reef', 'When the lighthouse turns, stand close to her; only the middle is dark.'],
  motherGall: ['Boss · Wreckers\' Camp', 'At half health she whistles for the camp. Save key 3 for that.'],
  fathom: ['Boss · The Old Harbor', 'Watch the spouts, and lead it over them. Near the end it hardens: key 2.'],
  captain: ['Boss · The Wreck', 'He rings for more crew twice. Stand close when the ship\'s bell tolls.'],
  risenWarden: ['Boss · Village Square', 'Stronger than in the keep, and in a hurry. It calls the dead of the village to its side.'],
};

export function buildEncounterJournal(worldData) {
  const profiles = worldData.enemyProfiles ?? {};
  const items = worldData.items ?? {};
  return {
    guardians: Object.entries(ENEMY_NOTES).map(([id, [role, detail]]) => ({ id, name: profiles[id].name, role, detail })),
    heroes: Object.entries(worldData.heroes.roster).map(([id, hero]) => ({
      id,
      name: hero.name,
      color: hero.color,
      signature: hero.abilities.signature.name,
      detail: `${hero.tagline} Interrupts with ${hero.abilities.interrupt.name}.`,
    })),
    gear: Object.entries(items).map(([id, item]) => ({
      id,
      name: item.name,
      kind: item.kind,
      rarity: item.rarity,
      color: item.color,
      description: itemText(item),
    })),
    tips: [
      'Choose a hero in Ravenrest Village with K, or by talking to Guard Elin. You keep that hero until the run ends.',
      'You start with your main attack and interrupt. The bell room is worth three skill points and five drafts: spend the points with K. Clear a room in a wing to earn key 3.',
      'Marks on the floor fill up before the blow lands. Step out, or break a glowing cast with key 2.',
      'The wing you leave for last grows stronger, so start with the one your hero likes less.',
      'A sign over a gate means a champion. You may walk past, but each one is worth a skill point.',
      'Every room you clear leaves one piece of gear. Better weapons and armour go on by themselves, and E swaps a relic.',
      'Drink a draft with Q, even in the middle of a swing. You can carry twenty.',
      'Traps hurt enemies far more than they hurt you. Lead them over.',
      'The bell in the hub gives all your skill points back, as often as you like. An ultimate stays.',
      'At level 13 a branch with eight points in it unlocks its ultimate on key R. Dealing and taking damage fills its bar.',
      'Enemies attack whoever is closest, but leapers and shooters pick whoever is farthest away.',
      'The road home from the forest is not the end. Show Tinker Vale what you took, and Guard Elin keeps the coast road.',
      'Right-click (or Shift+click) ground to walk; WASD cancels click-to-move immediately.',
      'Click the Archery Target in Ravenrest Village to test a hero and see live DPS, or toggle Heroic Crypt (+40% HP, +70% dmg) before entering.',
      'Use 30 FPS (Low power) or Reduced Motion in Pause settings on older laptops for quiet, steady pacing.',
    ],
  };
}
