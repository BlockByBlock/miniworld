import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import test from 'node:test';

import { ABILITY_ICONS } from '../src/hud-fx.js';
import { loadWorldData, validateWorldData, WORLD_DATA } from '../src/world-data.js';

test('loads the canonical registry and derives runtime maps', () => {
  assert.equal(WORLD_DATA.rooms.length, 11);
  assert.equal(WORLD_DATA.corridors.length, 10);
  assert.equal(Object.keys(WORLD_DATA.assets).length, 88);
  assert.deepEqual(
    Object.fromEntries(Object.entries(WORLD_DATA.assets).filter(([id]) => ['wall', 'wallCorner', 'banner'].includes(id))),
    {
      wall: '/assets/models/dungeon/wall.glb',
      wallCorner: '/assets/models/dungeon/wall_corner.glb',
      banner: '/assets/models/dungeon/banner_red.glb',
    },
  );
  assert.equal(Object.keys(WORLD_DATA.actions).length, 8);
  assert.equal(Object.keys(WORLD_DATA.items).length, 5);
  assert.equal(Object.keys(WORLD_DATA.enemyProfiles).length, 5);
  assert.equal(WORLD_DATA.enemySpawns.length, 36);
  assert.equal(WORLD_DATA.enemySpawns.filter(({ profileKey }) => profileKey === 'warden').length, 1);
  assert.equal(WORLD_DATA.chests.length, 7);
  assert.equal(WORLD_DATA.town.placements.length, 56);
  assert.equal(WORLD_DATA.town.npcs.length, 3);
  assert.equal(WORLD_DATA.roomById.get('wardenKeep').label, "Warden's Keep");
  assert.equal(WORLD_DATA.roomBranch.westOssuary, 'west');
  assert.equal(WORLD_DATA.actions.attack.keys[0], 'Digit1');
  assert.equal(WORLD_DATA.actions.signature.keys[0], 'Digit6');
  assert.deepEqual(
    WORLD_DATA.map.rooms[0],
    { ...WORLD_DATA.raw.rooms[0].bounds, id: 'entrance', label: 'Entrance Vault', branch: null, openings: { north: [[-4, 4]] } },
  );
  assert.equal(WORLD_DATA.corridorById.get('entry-corridor').minZ, 18);
  assert.equal(Object.getPrototypeOf(WORLD_DATA.roomBranch), Object.prototype);
  assert.equal(loadWorldData(WORLD_DATA.raw).roomById instanceof Map, true);
});

test('exposes the runtime content contracts', () => {
  assert.deepEqual(Object.keys(WORLD_DATA.actions), ['attack', 'interrupt', 'key3', 'heal', 'guard', 'signature', 'key7', 'key8']);
  assert.deepEqual(Object.keys(WORLD_DATA.items), [
    'healingDraft',
    'ossuaryEdge',
    'emberCharm',
    'frostRune',
    'wardenRelic',
  ]);
  assert.deepEqual(Object.keys(WORLD_DATA.difficulties), ['standard', 'heroic']);
  assert.deepEqual(Object.keys(WORLD_DATA.heroes.roster), ['knight', 'mage', 'berserker', 'beastmaster']);
  assert.deepEqual(Object.keys(WORLD_DATA.heroes.companions), ['wolf', 'bull', 'stag', 'image']);
  assert.equal(WORLD_DATA.enemySpawns.length, 36);
  assert.equal(WORLD_DATA.enemySpawns.filter(({ profileKey }) => profileKey === 'warden').length, 1);
  assert.equal(WORLD_DATA.enemySpawns.filter(({ name }) => name === 'Crypt Warden').length, 1);
  assert.equal(WORLD_DATA.chests.length, 7);
  assert.equal(WORLD_DATA.chests.some(({ id }) => id === 'warden-spoils'), true);
  assert.deepEqual(WORLD_DATA.town.npcs.map(({ name }) => name), [
    'Ranger Rowan',
    'Guard Elin',
    'Tinker Vale',
  ]);
});

test('rejects duplicate content IDs', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.rooms.push(structuredClone(copy.rooms[0]));
  assert.throws(() => validateWorldData(copy), /rooms.*duplicate.*entrance/i);
});

test('rejects missing cross-references', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.enemySpawns[0].profileKey = 'missing-profile';
  assert.throws(() => validateWorldData(copy), /enemySpawns\[0\].*profile/i);
});

test('rejects invalid corridor topology and geometry', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.corridors[0].connects = ['entrance'];
  assert.throws(() => validateWorldData(copy), /corridors\[0\].*exactly two/i);
});

test('rejects corridors with a third geometric room neighbor', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.rooms.push({
    id: 'third-room',
    label: 'Third Room',
    branch: null,
    bounds: { minX: -4, maxX: 4, minZ: 18, maxZ: 22 },
    openings: {},
  });
  assert.throws(() => validateWorldData(copy), /corridors\[0\].*geometric.*neighbor/i);
});

test('rejects doorways with insufficient player clearance in either direction', () => {
  const narrowCorridors = [
    ['entry-corridor', { minX: -1, maxX: 1 }],
    ['west-corridor', { minZ: 6.75, maxZ: 9.25 }],
  ];
  for (const [id, bounds] of narrowCorridors) {
    const copy = structuredClone(WORLD_DATA.raw);
    Object.assign(copy.corridors.find((corridor) => corridor.id === id).bounds, bounds);
    assert.throws(() => validateWorldData(copy), /doorway.*clearance/i);
  }
});

test('a doorway must reach the walkable space in each connected room', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  const entry = copy.corridors.find((corridor) => corridor.id === 'entry-corridor');
  Object.assign(entry.bounds, { minX: 7, maxX: 11, minZ: 18, maxZ: 20 });
  assert.doesNotThrow(() => loadWorldData(copy));

  Object.assign(entry.bounds, { minZ: 18.04 });
  assert.throws(() => loadWorldData(copy), /doorway.*walkable.*hub/i);

  Object.assign(entry.bounds, { minX: 9, maxX: 13, minZ: 18 });
  assert.throws(() => loadWorldData(copy), /doorway.*walkable.*entrance/i);
});

test('rejects missing or reassigned progression corridors', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  const north = copy.corridors.find((corridor) => corridor.id === 'north-corridor');
  const keep = copy.corridors.find((corridor) => corridor.id === 'warden-corridor');
  north.id = 'north-entry';
  assert.throws(() => validateWorldData(copy), /missing progression corridor north-corridor/i);
  [north.id, keep.id] = [keep.id, 'north-corridor'];
  assert.throws(() => validateWorldData(copy), /north-corridor.*connect.*hub.*northHall/i);
});

test('loading bounds preserves the validated progression corridor identity and endpoints', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  const north = copy.corridors.find((corridor) => corridor.id === 'north-corridor');
  Object.assign(north.bounds, { id: 'north-entry', connects: ['hub', 'northLibrary'] });

  const world = loadWorldData(copy);
  assert.deepEqual(world.corridorById.get('north-corridor')?.connects, ['hub', 'northHall']);
});

test('rejects malformed town placements', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.town.placements = null;
  assert.throws(() => validateWorldData(copy), /town\.placements.*array/i);
});

test('rejects malformed town NPCs', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  delete copy.town.npcs;
  assert.throws(() => validateWorldData(copy), /town\.npcs.*array/i);
});

test('rejects reserved progression chest mismatches', () => {
  const mismatches = [
    ['west-seal', 'branch', 'east'],
    ['east-seal', 'kind', 'cache'],
    ['archive-key', 'roomId', 'hub'],
    ['warden-spoils', 'branch', 'north'],
  ];
  for (const [id, field, value] of mismatches) {
    const copy = structuredClone(WORLD_DATA.raw);
    copy.chests.find((chest) => chest.id === id)[field] = value;
    assert.throws(() => validateWorldData(copy), new RegExp(`${id}.*${field}`, 'i'));
  }
});

test('rejects renamed reserved progression chests', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.chests.find((chest) => chest.id === 'west-seal').id = 'renamed-seal';
  assert.throws(() => validateWorldData(copy), /missing progression chest west-seal/i);
});

test('rejects unsafe or missing asset paths', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.assets.knight = '/assets/../secret.glb';
  assert.throws(() => validateWorldData(copy), /assets\.knight.*path/i);
});

test('all canonical asset files exist under public', () => {
  const publicAssetPaths = new Set();
  const collectFiles = (directory, prefix) => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      const assetPath = `${prefix}/${name}`;
      if (statSync(path).isDirectory()) collectFiles(path, assetPath);
      else if (statSync(path).isFile()) publicAssetPaths.add(assetPath.replaceAll('\\', '/'));
    }
  };
  collectFiles(fileURLToPath(new URL('../public/assets/', import.meta.url)), '/assets');
  validateWorldData(WORLD_DATA.raw, { assetPaths: publicAssetPaths });

  const copy = structuredClone(WORLD_DATA.raw);
  copy.heroes.roster.mage.portrait = '/assets/portraits/wizard.webp';
  assert.throws(() => validateWorldData(copy, { assetPaths: publicAssetPaths }), /mage\.portrait.*does not exist/);
});

test('rejects invalid geometry and missing progression records', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.rooms[0].bounds.maxX = copy.rooms[0].bounds.minX;
  copy.chests = copy.chests.filter(({ id }) => id !== 'warden-spoils');
  assert.throws(() => validateWorldData(copy), /rooms\[0\].*bounds|warden-spoils/i);
});

test('rejects heroes that would break or quietly do nothing in a fight', () => {
  const mistakes = [
    [(heroes) => { heroes.default = 'paladin'; }, /unknown hero paladin/],
    [({ roster }) => { roster.mage.assetKey = 'wizard'; }, /unknown asset wizard/],
    [({ roster }) => { roster.knight.abilities.attack.kind = 'kick'; }, /unknown ability kind kick/],
    [({ roster }) => { delete roster.knight.abilities.interrupt.interrupts; }, /interrupts.*must be true/],
    [({ roster }) => { roster.knight.tree.pop(); }, /tree of 3 named branches/],
    [({ roster }) => { roster.knight.tree[1].skills.pop(); }, /with 4 skills each/],
    [({ roster }) => { roster.knight.tree[0].skills[0].effect = {}; }, /does nothing/],
    [({ roster }) => { roster.knight.tree[0].skills[3].cost = 1.5; }, /whole number of points/],
    [({ roster }) => { delete roster.knight.tree[0].skills[1].effect.abilities.key3.width; }, /blade_rush.*width.*required/],
    [({ roster }) => { roster.mage.tree[2].skills[1].effect.companions = []; }, /unknown companion image/],
    [({ roster }) => { roster.mage.tree[2].skills[3].effect.companionStats = { wolf: { height: 2 } }; }, /does not have/],
    [(heroes) => { heroes.levels[3] = 1; }, /levels.*rising/],
    // A misspelled bonus.
    [({ roster }) => { roster.mage.tree[1].skills[0].effect.abilities.attack = { vsFrozn: 0.5 }; }, /vsFrozn.*unknown field/],
    [({ roster }) => { roster.mage.tree[2].skills[0].effect.passives = { coldownPct: 0.5 }; }, /coldownPct.*unknown field/],
    [({ roster }) => { roster.beastmaster.companions = ['bear']; }, /unknown companion bear/],
    // Misplaced or misspelled parts, which would otherwise be ignored.
    [(heroes) => { heroes.rooster = {}; }, /heroes\.rooster.*unknown field/],
    [({ roster }) => { roster.mage.passive = {}; }, /mage\.passive.*unknown field/],
    [({ roster }) => { roster.mage.abilities.gaurd = {}; }, /gaurd.*unknown ability slot/],
    [({ roster }) => { roster.mage.tree[0].skills[0].efect = {}; }, /efect.*unknown field/],
    [({ companions }) => { companions.wolf.role = 'mascot'; }, /companions\.wolf\.role/],
  ];
  for (const [damage, message] of mistakes) {
    const copy = structuredClone(WORLD_DATA.raw);
    damage(copy.heroes);
    assert.throws(() => validateWorldData(copy), message);
  }
});

test('rejects impossible difficulties', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.difficulties.heroic.enemyHpMult = 0;
  assert.throws(() => validateWorldData(copy), /enemyHpMult/i);
});

const publicPath = (path) => fileURLToPath(new URL(`../public${path}`, import.meta.url));

function clipsIn(assetKey, url = WORLD_DATA.assets[assetKey]) {
  const buffer = readFileSync(publicPath(url));
  const { asset, animations = [] } = JSON.parse(buffer.toString('utf8', 20, 20 + buffer.readUInt32LE(12)));
  // A skeleton that moves like another borrows its clips.
  if (asset.extras?.clipsFrom) return clipsIn(null, asset.extras.clipsFrom);
  return new Set(animations.map(({ name }) => name));
}

test('each kind of enemy has a model of its own, with every clip it plays', () => {
  const looks = new Map();
  for (const { profileKey, assetKey } of WORLD_DATA.enemySpawns) {
    looks.set(profileKey, (looks.get(profileKey) ?? new Set()).add(assetKey));
  }
  const models = [...looks.values()].flatMap((keys) => [...keys]);
  assert.equal(models.length, Object.keys(WORLD_DATA.enemyProfiles).length, 'one model per kind');
  assert.equal(new Set(models).size, models.length, 'no two kinds look the same');
  for (const assetKey of models) {
    const clips = clipsIn(assetKey);
    for (const clip of ['Idle', 'Walking_A', 'Running_A', 'Hit_A', 'Death_A', '1H_Melee_Attack_Chop', '2H_Melee_Attack_Chop']) {
      assert.ok(clips.has(clip), `${assetKey} has no ${clip}`);
    }
  }
});

test('every hero model, weapon, portrait, clip, and icon the data names really exists', () => {
  const { heal, roster, companions } = WORLD_DATA.heroes;
  const heroClips = clipsIn('heroClips');
  for (const hero of Object.values(roster)) {
    assert.ok(statSync(publicPath(hero.portrait)).isFile());
    const skills = hero.tree.flatMap((branch) => branch.skills);
    const learned = skills.flatMap(({ effect }) => Object.values(effect.abilities ?? {})).filter(({ kind }) => kind);
    assert.equal(learned.length, 3);
    for (const { name, clip, icon } of [heal, ...Object.values(hero.abilities), ...hero.signatures, ...learned]) {
      assert.ok(heroClips.has(clip), `${name} uses a missing clip ${clip}`);
      assert.ok(ABILITY_ICONS[icon], `${name} uses a missing icon ${icon}`);
    }
    for (const { name, icon } of skills) assert.ok(ABILITY_ICONS[icon], `${name} uses a missing icon ${icon}`);
  }
  for (const { name, assetKey, clips } of Object.values(companions)) {
    const available = assetKey === 'mage' ? heroClips : clipsIn(assetKey);
    for (const clip of Object.values(clips)) assert.ok(available.has(clip), `${name} uses a missing clip ${clip}`);
  }
});
