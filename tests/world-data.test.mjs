import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import test from 'node:test';

import { clipsFor } from '../src/bodies/foe-bodies.js';
import { ultimatePicture } from '../src/game/heroes.js';
import { ABILITY_ICONS } from '../src/ui/hud-fx.js';
import { loadWorldData, validateWorldData, WORLD_DATA } from '../src/world-data.js';
import { clientSource } from './support/client-source.mjs';

// A mistake about one hero says nothing about the others, and checking a hero is slow.
const passedHeroes = new Set();
const check = (copy) => validateWorldData(copy, { passedHeroes });
check(WORLD_DATA.raw);

// Makes each mistake in a fresh copy of the data, which must then be refused with
// the message beside it. `part` picks what the mistakes are about.
function refuses(mistakes, part = (copy) => copy) {
  for (const [spoil, message] of mistakes) {
    const copy = structuredClone(WORLD_DATA.raw);
    spoil(part(copy));
    assert.throws(() => check(copy), message);
  }
}

test('loads the canonical registry and derives runtime maps', () => {
  assert.equal(WORLD_DATA.rooms.length, 44);
  assert.equal(WORLD_DATA.corridors.length, 43);
  assert.equal(Object.keys(WORLD_DATA.assets).length, 185);
  assert.deepEqual(
    Object.fromEntries(Object.entries(WORLD_DATA.assets).filter(([id]) => ['wall', 'wallCorner', 'banner'].includes(id))),
    {
      wall: '/assets/models/themes/crypt/wall.glb',
      wallCorner: '/assets/models/themes/crypt/wall_corner.glb',
      banner: '/assets/models/themes/crypt/banner_red.glb',
    },
  );
  assert.equal(Object.keys(WORLD_DATA.actions).length, 9);
  assert.equal(Object.keys(WORLD_DATA.items).length, 27);
  assert.equal(Object.keys(WORLD_DATA.enemyProfiles).length, 41);
  assert.equal(Object.keys(WORLD_DATA.encounters).length, 38);
  assert.equal(WORLD_DATA.chests.length, 20);
  assert.equal(WORLD_DATA.town.placements.length, 56);
  assert.equal(WORLD_DATA.town.npcs.length, 4);
  assert.equal(WORLD_DATA.tales.length, 7);
  assert.equal(WORLD_DATA.roomById.get('wardenKeep').label, "Warden's Keep");
  assert.equal(WORLD_DATA.roomBranch.westOssuary, 'west');
  assert.equal(WORLD_DATA.actions.attack.keys[0], 'Digit1');
  assert.equal(WORLD_DATA.actions.signature.keys[0], 'Digit3');
  assert.deepEqual(
    WORLD_DATA.map.rooms[0],
    { ...WORLD_DATA.raw.rooms[0].bounds, id: 'entrance', label: 'Entrance Vault', branch: null, openings: { north: [[-4, 4]] } },
  );
  assert.equal(WORLD_DATA.corridorById.get('entry-corridor').minZ, 18);
  assert.equal(Object.getPrototypeOf(WORLD_DATA.roomBranch), Object.prototype);
  assert.equal(loadWorldData(WORLD_DATA.raw).roomById instanceof Map, true);
});

test('exposes the runtime content contracts', () => {
  assert.deepEqual(Object.keys(WORLD_DATA.actions), ['attack', 'interrupt', 'signature', 'extra', 'skill1', 'skill2', 'skill3', 'skill4', 'ultimate']);
  const itemsOf = (kind) => Object.keys(WORLD_DATA.items).filter((id) => WORLD_DATA.items[id].kind === kind);
  assert.deepEqual(itemsOf('draft'), ['healingDraft']);
  assert.deepEqual(itemsOf('weapon'), ['rustedBlade', 'ossuaryEdge', 'thornGlaive', 'wreckersHook', 'greedTooth', 'tidecutter']);
  assert.deepEqual(itemsOf('armour'), ['burialShroud', 'barkhideVest', 'drownedMail', 'tyrantPlate', 'captainsCoat']);
  assert.equal(itemsOf('relic').length, 15);
  assert.deepEqual(Object.keys(WORLD_DATA.difficulties), ['standard', 'heroic']);
  assert.deepEqual(Object.keys(WORLD_DATA.heroes.roster), ['knight', 'mage', 'berserker', 'beastmaster', 'druid']);
  assert.deepEqual(Object.keys(WORLD_DATA.heroes.companions), ['wolf', 'secondWolf', 'thirdWolf', 'bull', 'stag', 'soldier', 'strawTwin', 'pastSelf', 'oldTree']);
  const bosses = Object.entries(WORLD_DATA.enemyProfiles).filter(([, { boss, champion }]) => boss && !champion).map(([id]) => id);
  assert.deepEqual(bosses, ['tyrant', 'gulper', 'warden', 'drake', 'motherGall', 'fathom', 'captain', 'risenWarden']);
  const homes = Object.entries(WORLD_DATA.encounters)
    .filter(([, groups]) => groups.some(({ foes }) => foes.some(([id]) => bosses.includes(id)))).map(([id]) => id);
  assert.deepEqual(homes, ['westCourt', 'eastCourt', 'wardenKeep', 'forestStones', 'shoreCamp', 'shoreHarbor', 'shoreWreck', 'ravenSquare']);
  assert.equal(WORLD_DATA.chests.some(({ id }) => id === 'warden-spoils'), true);
  assert.deepEqual(WORLD_DATA.town.npcs.map(({ name }) => name), [
    'Ranger Rowan',
    'Guard Elin',
    'Tinker Vale',
    'Wren',
  ]);
});

test('rejects duplicate content IDs', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.rooms.push(structuredClone(copy.rooms[0]));
  assert.throws(() => check(copy), /rooms.*duplicate.*entrance/i);
});

test('rejects missing cross-references', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.encounters.westGate[0].foes[0][0] = 'missing-profile';
  assert.throws(() => check(copy), /encounters\.westGate.*missing-profile/i);
});

test('rejects invalid corridor topology and geometry', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.corridors[0].connects = ['entrance'];
  assert.throws(() => check(copy), /corridors\[0\].*exactly two/i);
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
  assert.throws(() => check(copy), /corridors\[0\].*geometric.*neighbor/i);
});

test('rejects doorways with insufficient player clearance in either direction', () => {
  const narrowCorridors = [
    ['entry-corridor', { minX: -1, maxX: 1 }],
    ['west-corridor', { minZ: 6.75, maxZ: 9.25 }],
  ];
  for (const [id, bounds] of narrowCorridors) {
    const copy = structuredClone(WORLD_DATA.raw);
    Object.assign(copy.corridors.find((corridor) => corridor.id === id).bounds, bounds);
    assert.throws(() => check(copy), /doorway.*clearance/i);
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

test('rejects gates, stairs, and bells that would trap a player', () => {
  const corridor = (copy, id) => copy.corridors.find((candidate) => candidate.id === id);
  const mistakes = [
    [(copy) => { corridor(copy, 'north-corridor').needs = 'two-seals'; }, /corridors\[\d+\]\.needs/],
    [(copy) => { corridor(copy, 'west-return').opensFrom = 'eastCourt'; }, /corridors\[\d+\]\.opensFrom/],
    [(copy) => { corridor(copy, 'slag-corridor').sign = { name: 'Slagheart' }; }, /corridors\[\d+\]\.sign/],
    [(copy) => { copy.passages[0].needs = 'coffee'; }, /passages\[0\]\.needs/],
    [(copy) => { copy.passages[0].to.position = [99, 99]; }, /passages\[0\]\.to/],
    [(copy) => { copy.bell.position = [99, 0]; }, /bell/],
    [(copy) => { copy.rooms.find(({ id }) => id === 'westBurial').traps[0].x = 0; }, /traps\[0\].*inside its room/],
    [(copy) => { copy.rooms.find(({ id }) => id === 'westBurial').traps[0].kind = 'lava'; }, /traps\[0\]\.kind/],
    [(copy) => { delete copy.rooms.find(({ id }) => id === 'westBurial').traps[0].foeDamage; }, /traps\[0\]\.foeDamage/],
    [(copy) => { copy.rooms.find(({ id }) => id === 'westBurial').traps[0].first = -1; }, /traps\[0\]\.first/],
    [(copy) => { copy.rooms.find(({ id }) => id === 'westBurial').traps = 'many'; }, /traps: expected an array/],
    [(copy) => { copy.rooms.find(({ id }) => id === 'westBurial').traps[0] = null; }, /traps\[0\]: expected an object/],
    [(copy) => { copy.rooms[0].mood = 'gloomy'; }, /rooms\[0\]\.mood/],
    [(copy) => { copy.rooms[0].strength = 0; }, /rooms\[0\]\.strength/],
    [(copy) => { copy.rooms[0].might = 'much'; }, /rooms\[0\]\.might/],
    [(copy) => { copy.rooms[0].region = 'moon'; }, /rooms\[0\]\.region/],
    [(copy) => { copy.regions.forest.minX = 'far'; }, /regions\.forest/],
    [(copy) => { copy.passages[0].position = ['a', 0]; }, /passages\[0\]\.position/],
    [(copy) => { copy.passages[0].to = { ...copy.passages[0], to: undefined }; }, /passages\[0\]\.to/],
    [(copy) => { for (const passage of copy.passages) delete passage.needs; }, /passages: nothing opens/],
    [(copy) => { copy.encounters.westGate = []; }, /encounters\.westGate/],
    [(copy) => { for (const foe of copy.encounters.westGate[0].foes) foe[3] = 2; }, /nobody is there to begin with/],
    [(copy) => { copy.encounters.westGate[0].foes[0][3] = 1.5; }, /wave must be a whole number/],
    [(copy) => { copy.encounters.westGate[0].foes[0][1] = 40; }, /encounters\.westGate/],
    [(copy) => { copy.encounters.nowhere = copy.encounters.westGate; }, /encounters\.nowhere/],
  ];
  refuses(mistakes);
});

test('rejects enemies that would break or quietly do nothing in a fight', () => {
  const mistakes = [
    [(profiles) => { profiles.guard.stands = 'back'; }, /guard\.stands/],
    [(profiles) => { profiles.guard.assetKey = 'ghoul'; }, /unknown asset ghoul/],
    [(profiles) => { delete profiles.husk.damage; }, /husk.*can do no harm/],
    [(profiles) => { profiles.pulser.moves[0].type = 'zap'; }, /pulser\.moves\[0\]\.type/],
    [(profiles) => { delete profiles.pulser.moves[0].radius; }, /pulser\.moves\[0\]\.radius/],
    [(profiles) => { profiles.pulser.moves[0].radios = 3; }, /radios.*unknown field/],
    [(profiles) => { profiles.toad.moves[0].hunts = 'hero'; }, /hunts.*true or false/],
    [(profiles) => { delete profiles.tyrant.moves[2].degrees; }, /tyrant\.moves\[2\]\.degrees/],
    [(profiles) => { profiles.caller.moves[0].calls = 'nobody'; }, /unknown enemy nobody/],
    [(profiles) => { profiles.warden.phases[0].below = 2; }, /phases\[0\]\.below/],
    [(profiles) => { profiles.drake.phases[1].below = 0.9; }, /phases\[1\]\.below/],
    [(profiles) => { profiles.tyrant.phases[0].haste = -1; }, /phases\[0\]\.haste/],
    [(profiles) => { profiles.gulper.phases[0].shield = 'thick'; }, /phases\[0\]\.shield/],
    [(profiles) => { profiles.tyrant.moves[0].phase = 3; }, /moves\[0\]\.phase.*never happens/],
    [(profiles) => { profiles.tyrant.moves[0].act = 'dance'; }, /moves\[0\]\.act/],
    [(profiles) => { profiles.tyrant.moves[0].recovery = 0; }, /moves\[0\]\.recovery/],
    [(profiles) => { profiles.pulser.moves[0].at = 'there'; }, /pulser\.moves\[0\]\.at/],
    [(profiles) => { const ring = profiles.warden.moves.find(({ type }) => type === 'ring'); ring.inner = ring.radius; }, /inner.*smaller/],
    [(profiles) => { profiles.wraith.ghost = 'yes'; }, /wraith\.ghost/],
    [(profiles) => { profiles.warden.blow = 7; }, /warden\.blow/],
    [(profiles) => { profiles.guard.loot = 'crown'; }, /unknown item crown/],
    [(profiles) => { profiles.guard.loot = 'frostRune'; }, /guard\.loot.*no draft/],
    [(profiles) => { profiles.warden.treasure = 'healingDraft'; }, /warden\.treasure.*no gear/],
    [(profiles) => { profiles.husk.treasure = 'frostRune'; }, /husk\.treasure.*only a boss/],
  ];
  refuses(mistakes, ({ enemyProfiles }) => enemyProfiles);
});

test('rejects gear that would do nothing, or say something else than it does', () => {
  refuses([
    [(items) => { items.frostRune.kind = 'equipment'; }, /frostRune\.kind/],
    [(items) => { items.frostRune.effect = 'shelter'; }, /no relic can do shelter/],
    [(items) => { delete items.frostRune.slots; }, /frostRune\.slots/],
    [(items) => { items.frostRune.slots = ['kick']; }, /unknown action kick/],
    [(items) => { items.ossuaryEdge.slots = ['extra']; }, /main attack and nothing else/],
    [(items) => { items.frostRune.max = 0.1; }, /frostRune\.max.*more than min/],
    [(items) => { items.burialShroud.max = 1; }, /burialShroud\.max.*something over/],
    [(items) => { delete items.fourthKnell.every; }, /fourthKnell\.every/],
    [(items) => { items.fourthKnell.every = 2.5; }, /fourthKnell\.every.*whole number/],
    [(items) => { items.fourthKnell.every = 1; }, /fourthKnell\.every.*at least 2/],
    [(items) => { items.fourthKnell.description = 'Every fourth main attack strikes twice, for {value%}.'; }, /fourthKnell\.description.*every/],
    [(items) => { items.galePlume.description = 'Guard is windy.'; }, /galePlume\.description/],
    [(items) => { items.galePlume.found = ['shore', 'forest']; }, /galePlume\.found.*order/],
    [(items) => { items.galePlume.found = ['attic']; }, /galePlume\.found/],
    [(items) => { items.galePlume.above = 1; }, /galePlume\.above.*less than 1/],
    [(items) => { delete items.galePlume.above; }, /galePlume\.above/],
    [(items) => { items.winterPhial.max = 1.5; }, /winterPhial\.max.*no more than 1/],
    [(items) => { delete items.winterPhial.seconds; }, /winterPhial\.seconds/],
    [(items) => { items.broodFang.max = 2; }, /broodFang\.max.*no more than 1/],
    [(items) => { items.gulperGullet.min = 0; }, /gulperGullet\.min/],
    [(items) => { items.barnacleShell.description = 'Nothing hurts you.'; }, /barnacleShell\.description/],
    [(items) => { items.drownedMail.found = ['shore']; }, /no armour is found in the ravenrest/],
  ], ({ items }) => items);
});

test('a champion waits behind a sign, and nothing else does', () => {
  const { corridors, encounters, enemyProfiles } = WORLD_DATA;
  const homes = Object.entries(encounters)
    .filter(([, groups]) => groups.some(({ foes }) => foes.some(([id]) => enemyProfiles[id].champion))).map(([id]) => id);
  const signed = corridors.filter(({ sign }) => sign);
  assert.deepEqual(signed.map(({ connects }) => connects[1]).sort(), homes.sort());
  for (const { sign, connects: [, roomId] } of signed) {
    assert.equal(enemyProfiles[encounters[roomId][0].foes[0][0]].name, sign.name);
    assert.equal(corridors.filter(({ connects }) => connects.includes(roomId)).length, 1, 'a side room is a dead end');
  }
});

test('loading bounds preserves the validated progression corridor identity and endpoints', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  const north = copy.corridors.find((corridor) => corridor.id === 'north-corridor');
  Object.assign(north.bounds, { id: 'north-entry', connects: ['hub', 'northLibrary'] });

  const world = loadWorldData(copy);
  assert.deepEqual(world.corridorById.get('north-corridor')?.connects, ['hub', 'northHall']);
});

test('the shore stands on its own: no way in from the crypt, and no room that nobody can reach', () => {
  const corridor = (copy, id) => copy.corridors.find((candidate) => candidate.id === id);
  const room = (copy, id) => copy.rooms.find((candidate) => candidate.id === id);
  const mistakes = [
    [(copy) => { copy.passages[0].to = { roomId: 'shoreLanding', position: [28, -219] }; }, /passages\[0\]\.to: must not join two journeys/],
    [(copy) => { copy.corridors.splice(copy.corridors.indexOf(corridor(copy, 'coast-hold')), 1); }, /no way leads to shoreHold/],
    [(copy) => { delete corridor(copy, 'coast-road').needs; }, /no gate needs both-halves/],
    [(copy) => { room(copy, 'shoreDunes').region = 'forest'; }, /rooms\[\d+\]\.region/],
    [(copy) => { room(copy, 'ravenYard').region = 'shore'; }, /rooms\[\d+\]\.region: a room of the ravenrest journey/],
    [(copy) => { corridor(copy, 'raven-gate').connects[0] = 'shoreRoad'; }, /must not join two journeys/],
    [(copy) => { copy.corridors.splice(copy.corridors.indexOf(corridor(copy, 'raven-forge')), 1); }, /no way leads to ravenForge/],
    [(copy) => { delete corridor(copy, 'raven-square').needs; }, /no gate needs everyone-safe/],
    [(copy) => { copy.chests.find(({ id }) => id === 'crown-rest').roomId = 'ravenStreet'; }, /crown-rest/],
    [(copy) => { room(copy, 'shoreRoad').bounds.minX = -60; }, /shore journey starts and ends inside shoreRoad/],
    [(copy) => { copy.chests.find(({ id }) => id === 'captain-chest').roomId = 'shoreHold'; }, /captain-chest/],
  ];
  refuses(mistakes);
});

test('rejects malformed town placements', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.town.placements = null;
  assert.throws(() => check(copy), /town\.placements.*array/i);
});

test('rejects malformed town NPCs', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  delete copy.town.npcs;
  assert.throws(() => check(copy), /town\.npcs.*array/i);
});

test('the people of the village look like themselves everywhere, and like no hero and no enemy', () => {
  const { town, tales, guide, heroes, enemyProfiles } = WORLD_DATA;
  const looks = new Map();
  for (const { name, assetKey, height } of [...town.npcs, ...tales.filter(({ kind }) => kind === 'person'), guide]) {
    if (!looks.has(name)) looks.set(name, { assetKey, height });
    assert.deepEqual({ assetKey, height }, looks.get(name), `${name} looks different somewhere`);
  }
  const models = [...looks.values()].map(({ assetKey }) => WORLD_DATA.assets[assetKey]);
  assert.equal(new Set(models).size, looks.size, 'two of them share a body');
  const taken = new Set([...Object.values(heroes.roster), ...Object.values(enemyProfiles)].map(({ assetKey }) => WORLD_DATA.assets[assetKey]));
  assert.deepEqual(models.filter((model) => taken.has(model)), []);
});

test('the Wreckers, the drowned crew, the casters of the crypt, and the Bell Keeper each have a body nobody else has', () => {
  const { heroes, enemyProfiles, assets } = WORLD_DATA;
  const everyone = [...Object.values(heroes.roster), ...Object.values(enemyProfiles)];
  for (const key of ['cutthroat', 'brute', 'powderBram', 'motherGall', 'captain', 'deckhand', 'bosun', 'gunner', 'bellKeeper', 'pulser', 'support', 'caller']) {
    const model = assets[enemyProfiles[key].assetKey];
    assert.equal(everyone.filter(({ assetKey }) => assets[assetKey] === model).length, 1, `someone else looks like ${key}`);
  }
});

test('the models that wait for their chapter fit the bones, the colors, and the clips of the others', () => {
  const headerOf = (url) => {
    const file = readFileSync(publicPath(url));
    return JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
  };
  const bonesOf = ({ nodes, skins }) => skins[0].joints.map((joint) => nodes[joint].name).sort();
  const bones = bonesOf(headerOf(WORLD_DATA.assets.vale));
  const waiting = {
    'creatures/raiders': ['digger', 'blaster', 'handler', 'paymaster', 'foreman'],
    'creatures/monsters': ['strong_demon'],
    'creatures/undead': ['bone_giant'],
    'shared/villagers': ['harbor_trader', 'lost_traveler'],
    'shared/heroes': [
      'necromancer', 'necromancer_devil', 'dragon_knight_gold', 'dark_knight', 'dragon_knight',
      'rogue_shadow', 'rogue_blade_dancer', 'rogue_master_assassin',
    ],
  };
  const people = Object.entries(waiting).flatMap(([folder, names]) => names.map((name) => `/assets/models/${folder}/${name}.glb`));
  const things = ['dagger', 'scythe', 'pickaxe', 'dynamite', 'dragon_wings', 'shadow_dagger', 'dancer_blade', 'soul_scythe', 'assassin_bomb'].map((name) => `/assets/models/shared/weapons/${name}.glb`);
  things.push('/assets/models/shared/props/job_board.glb', '/assets/models/shared/props/lotus.glb', '/assets/models/shared/beasts/dino_collar.glb');
  for (const url of [...people, ...things]) {
    const header = headerOf(url);
    if (people.includes(url)) assert.deepEqual(bonesOf(header), bones, `${url} has other bones`);
    assert.deepEqual(header.images ?? [], [], `${url} carries a picture of its own`);
    const lenders = header.materials.map(({ extras }) => extras?.mapFrom).filter(Boolean);
    assert.deepEqual(lenders, [WORLD_DATA.assets.vale], url);
    const { clipsFrom } = header.asset.extras ?? {};
    if (clipsFrom) assert.ok(headerOf(clipsFrom).animations.length, `${clipsFrom} has no clips`);
  }
});

test('somebody in the village can always move the story on', () => {
  const villager = (copy, name) => copy.town.npcs.find((npc) => npc.name === name);
  const mistakes = [
    [(copy) => { villager(copy, 'Wren').chapter = 'shore'; }, /nobody is the Lost hero in chapter home/],
    [(copy) => { villager(copy, 'Guard Elin').chapter = 'crypt'; }, /nobody is the Town guard in chapter shore/],
    [(copy) => { villager(copy, 'Ranger Rowan').role = 'Baker'; }, /nobody is the Hunter in chapter crypt/],
    [(copy) => { villager(copy, 'Wren').chapter = 'encore'; }, /town\.npcs\[3\]\.chapter/],
    [(copy) => { villager(copy, 'Wren').tint = 'blue'; }, /town\.npcs\[3\]\.tint/],
  ];
  refuses(mistakes);
});

test('rejects a guide to the bell who has nothing to say or nowhere to stand', () => {
  refuses([
    [(copy) => { delete copy.guide; }, /guide: is required/],
    [(copy) => { copy.guide.assetKey = 'nobody'; }, /guide\.assetKey/],
    [(copy) => { delete copy.guide.height; }, /guide\.height/],
    [(copy) => { copy.guide.name = ''; }, /guide\.name/],
    [(copy) => { delete copy.guide.lines.point; }, /guide\.lines\.point: expected/],
    [(copy) => { copy.guide.lines.joke = 'Knock, knock.'; }, /guide\.lines\.joke: nobody ever says this/],
    [(copy) => { copy.guide.spots.bell = []; }, /guide\.spots\.bell/],
    [(copy) => { copy.guide.spots.roof = [[0, 0]]; }, /guide\.spots\.roof: nobody ever stands there/],
    [(copy) => { copy.guide.mood = 'grim'; }, /guide\.mood: unknown field/],
    [(copy) => { copy.guide.spots.aside[0] = [0, 25]; }, /guide\.spots\.aside.*inside hub/],
    [(copy) => { copy.guide.spots.gate[0] = [0, 0]; }, /guide\.spots\.gate.*inside entrance/],
  ]);
});

test('rejects notes and strangers that nobody could read or meet', () => {
  const giver = (copy) => copy.tales.find(({ gift }) => gift);
  const mistakes = [
    [(copy) => { delete copy.tales; }, /tales: is required/],
    [(copy) => { copy.tales[0].position = [99, 0]; }, /tales\[0\]\.position/],
    [(copy) => { copy.tales[0].roomId = 'attic'; }, /tales\[0\]\.position/],
    [(copy) => { copy.tales[0].lines = []; }, /tales\[0\]\.lines/],
    [(copy) => { copy.tales[0].lines = ['']; }, /tales\[0\]\.lines/],
    [(copy) => { copy.tales[0].kind = 'song'; }, /tales\[0\]\.kind/],
    [(copy) => { copy.tales[1].id = copy.tales[0].id; }, /tales.*duplicate/i],
    [(copy) => { copy.tales[1] = null; }, /tales\[1\]/],
    [(copy) => { copy.tales[2].assetKey = 'nobody'; }, /tales\[2\]\.assetKey/],
    [(copy) => { copy.tales[2].from = [0, 0]; }, /tales\[2\]\.from/],
    [(copy) => { delete copy.tales[2].height; }, /tales\[2\]\.height/],
    [(copy) => { giver(copy).gift = 'arrows'; }, /tales\[4\]\.gift/],
    [(copy) => { giver(copy).gift.effect = 'luck'; }, /tales\[4\]\.gift\.effect/],
    [(copy) => { giver(copy).gift.amount = 12; }, /tales\[4\]\.gift\.amount/],
    [(copy) => { delete giver(copy).gift.text; }, /tales\[4\]\.gift\.text/],
    [(copy) => { delete copy.encounters.ravenYard; }, /tales\[4\]\.gift: nobody guards the room/],
    [(copy) => { copy.enemyProfiles.warden.blow = ''; }, /enemyProfiles\.warden\.blow/],
    [(copy) => { copy.enemyProfiles.husk.hops = 'yes'; }, /enemyProfiles\.husk\.hops/],
  ];
  refuses(mistakes);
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
    assert.throws(() => check(copy), new RegExp(`${id}.*${field}`, 'i'));
  }
});

test('rejects renamed reserved progression chests', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.chests.find((chest) => chest.id === 'west-seal').id = 'renamed-seal';
  assert.throws(() => check(copy), /missing progression chest west-seal/i);
});

test('rejects unsafe or missing asset paths', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.assets.knight = '/assets/../secret.glb';
  assert.throws(() => check(copy), /assets\.knight.*path/i);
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
  // An ultimate has its picture under its own name.
  const unseen = new Set(publicAssetPaths);
  unseen.delete('/assets/images/ultimates/timeStop.webp');
  assert.throws(() => validateWorldData(WORLD_DATA.raw, { assetPaths: unseen }), /timeStop\.id.*does not exist/);
  // Pictures that the page and the code name themselves.
  const named = [clientSource(), ...['../index.html', '../src/ui/dialogue.js'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8'))].flatMap((text) => text.match(/\/assets\/[\w/-]+\.(?:webp|svg|png)/g));
  assert.ok(named.length >= 10, `found ${named}`);
  for (const path of named) assert.ok(publicAssetPaths.has(path), path);

  const copy = structuredClone(WORLD_DATA.raw);
  copy.heroes.roster.mage.portrait = '/assets/images/portraits/wizard.webp';
  assert.throws(() => validateWorldData(copy, { assetPaths: publicAssetPaths }), /mage\.portrait.*does not exist/);
});

test('the credits and the notices only name files that are there', () => {
  const there = readdirSync(publicPath('/assets'), { recursive: true }).map((file) => `/assets/${file.replaceAll('\\', '/')}`);
  for (const name of ['ASSET_CREDITS.md', 'THIRD_PARTY_NOTICES.md']) {
    const text = readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
    for (const [, path] of text.matchAll(/`public(\/assets\/[^`]*)`/g)) {
      // A star stands for any name, and a folder for whatever is in it.
      const wanted = new RegExp(`^${path.split('*').map((part) => part.replaceAll('.', '\\.')).join('[^/]*')}${path.endsWith('/') ? '' : '$'}`);
      assert.ok(there.some((known) => wanted.test(known)), `${name} names public${path}`);
    }
  }
});

test('rejects broken, self-referencing, duplicate, or cyclic assetDeps entries', () => {
  refuses([
    [(copy) => { copy.assetDeps.unknownModel = ['vale']; }, /assetDeps\.unknownModel.*unknown asset/],
    [(copy) => { copy.assetDeps.knight = []; }, /assetDeps\.knight.*non-empty array/],
    [(copy) => { copy.assetDeps.knight = ['missingLender']; }, /assetDeps\.knight\[0\].*unknown lender/],
    [(copy) => { copy.assetDeps.knight = ['knight']; }, /assetDeps\.knight\[0\].*cannot depend on itself/],
    [(copy) => { copy.assetDeps.knight = ['vale', 'vale']; }, /assetDeps\.knight\[1\].*duplicate lender/],
    [(copy) => { copy.assetDeps.knight = ['mage']; copy.assetDeps.mage = ['knight']; }, /assetDeps\..*cyclic dependency/],
  ]);
});

test('rejects invalid geometry and missing progression records', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.rooms[0].bounds.maxX = copy.rooms[0].bounds.minX;
  copy.chests = copy.chests.filter(({ id }) => id !== 'warden-spoils');
  assert.throws(() => check(copy), /rooms\[0\].*bounds|warden-spoils/i);
});

const frostSkill = ({ mage }, id) => mage.tree[1].skills.find((skill) => skill.id === id);
const sniperSkill = ({ beastmaster }, wanted) => beastmaster.tree[2].skills.find(({ id }) => id === wanted);
const earthSkill = ({ berserker }, wanted) => berserker.tree[2].skills.find(({ id }) => id === wanted);

test('rejects heroes that would break or quietly do nothing in a fight', () => {
  const mistakes = [
    [(heroes) => { heroes.default = 'paladin'; }, /unknown hero paladin/],
    [({ roster }) => { roster.mage.assetKey = 'wizard'; }, /unknown asset wizard/],
    [({ roster }) => { roster.knight.abilities.attack.kind = 'kick'; }, /unknown ability kind kick/],
    [({ roster }) => { delete roster.knight.abilities.interrupt.interrupts; }, /interrupts.*must be true/],
    [({ roster }) => { roster.knight.tree.pop(); }, /tree of 3 named branches/],
    [({ roster }) => { roster.knight.tree[1].skills.pop(); }, /with a style, 9 skills, and an ultimate each/],
    [({ roster }) => { roster.beastmaster.tree[0].skills[0].levels[1] = {}; }, /second_wolf\.levels\[1\].*does nothing/],
    [({ roster }) => { roster.beastmaster.tree[0].skills[0].levels.pop(); }, /needs 2 levels, and 2 versions with one more each/],
    [({ roster }) => { roster.beastmaster.tree[0].skills[0].versions.pop(); }, /needs 2 levels, and 2 versions with one more each/],
    [({ roster }) => { const [first, second] = roster.beastmaster.tree[0].skills[0].versions; second.id = first.id; }, /versions.*need different ids/],
    [({ roster }) => { roster.beastmaster.tree[0].skills[1].id = 'big.bite'; }, /without a dot/],
    [({ roster }) => { roster.beastmaster.tree[2].skills[3].improves = 'up_again'; }, /improves.*earlier skill of the same branch/],
    // Words that promise what the ability does not have, or leave out what changed.
    [({ roster }) => { roster.beastmaster.tree[1].skills[0].text = 'Bites for {interrupt.damag} more.'; }, /has a number it cannot find/],
    [({ roster }) => { roster.beastmaster.tree[1].skills[0].text = 'It hurts.'; }, /says the same at level 2/],
    [(heroes) => { heroes.pointsPerLevel = 0; }, /pointsPerLevel.*whole number/],
    // Whoever can have everything has nothing to choose.
    [(heroes) => { heroes.pointsPerLevel = 9; }, /could learn everything/],
    [(heroes) => { delete heroes.growth.damage; }, /heroes\.growth/],
    [(heroes) => { heroes.charge.boss = 0; }, /heroes\.charge/],
    [({ roster }) => { delete roster.knight.tree[0].skills[4].levels[0].abilities.skill1.seconds; }, /perfect_moment.*seconds.*required/],
    [({ roster }) => { delete roster.knight.tree[0].ultimate; }, /an ultimate each/],
    [({ roster }) => { roster.knight.tree[0].ultimate.id = roster.knight.tree[1].ultimate.id; }, /a different ultimate in each branch/],
    [({ roster }) => { delete roster.knight.tree[0].ultimate.share; }, /swordStorm\.share is required|swordStorm\.share/],
    [({ roster }) => { roster.knight.tree[0].skills[4].levels[0].abilities.ultimate = {}; }, /unknown ability slot/],
    // Cold that never fills a bar, or never melts, and two skills for the same key.
    [({ roster }) => { delete roster.mage.tree[1].style.coldBar.needs.champion; }, /coldBar/],
    [({ roster }) => { roster.mage.tree[1].style.coldBar.melts = 0; }, /coldBar/],
    [({ roster }) => { roster.mage.tree[1].style.coldBar.most = 1.5; }, /coldBar/],
    [({ roster }) => { roster.mage.tree[1].style.moves.shard1.cold = 0; }, /cold/],
    [({ roster }) => { frostSkill(roster, 'brittle').levels[0].style.brittle.most = 0; }, /brittle/],
    [({ roster }) => { frostSkill(roster, 'brittle').versions[1].levels[0].style.brittle.splinter.radius = -1; }, /brittle/],
    [({ roster }) => { frostSkill(roster, 'flash_freeze').levels[0].passives.flashFreeze.big = 3; }, /flashFreeze/],
    [({ roster }) => { delete frostSkill(roster, 'ring_of_ice').levels[0].passives.iceRing.sooner; }, /iceRing/],
    [({ roster }) => { frostSkill(roster, 'frostbite').levels[0].passives.frostbite.stays = 2; }, /frostbite/],
    [({ roster }) => { delete frostSkill(roster, 'ring_of_ice').levels[0].passives.iceRing.cold; }, /iceRing/],
    [({ roster }) => { delete frostSkill(roster, 'ice_armor').levels[0].passives.iceArmor.cold; }, /iceArmor/],
    [({ roster }) => { delete frostSkill(roster, 'chain_frost').levels[0].abilities.skill4.jumpRadius; }, /jumpRadius.*required/],
    [({ roster }) => { delete frostSkill(roster, 'chain_frost').levels[0].abilities.skill4.alone.cold; }, /alone/],
    [({ roster }) => { frostSkill(roster, 'snow_queen').levels[0].passives.snowQueen.chance = 2; }, /snowQueen/],
    [({ roster }) => { delete frostSkill(roster, 'snow_queen').versions[1].levels[0].passives.snowQueen.saves.below; }, /snowQueen/],
    [({ roster }) => { roster.mage.tree[0].skills[0].levels[0].abilities = { skill4: structuredClone(frostSkill(roster, 'chain_frost').levels[0].abilities.skill4) }; }, /no more than one new skill for skill4/],
    [({ roster }) => { roster.mage.tree[2].skills[3].levels[0].companionStats = { wolf: { height: 2 } }; }, /does not have/],
    [(heroes) => { heroes.levels[3] = 1; }, /levels.*rising/],
    // An animal that would never come back, or never run out.
    [({ roster }) => { roster.druid.animals.rest = 0; }, /druid\.animals/],
    [({ roster }) => { delete roster.druid.tree[1].forms[1].lasts.refill; }, /forms\[1\]\.lasts/],
    [({ roster }) => { roster.druid.tree[1].forms[1].lasts.again = 0; }, /forms\[1\]\.lasts/],
    // A misspelled bonus.
    [({ roster }) => { roster.mage.tree[1].skills[4].levels[1].abilities.skill2.chil = { after: 1 }; }, /chil.*unknown field/],
    [({ roster }) => { roster.mage.tree[2].skills[0].levels[1].passives = { ecko: { every: 3 } }; }, /ecko.*unknown field/],
    [({ roster }) => { roster.beastmaster.companions = ['bear']; }, /unknown companion bear/],
    // A way to fight, its moves, and its rows.
    [({ roster }) => { roster.berserker.tree[0].skills.pop(); }, /with a style, 9 skills, and an ultimate each/],
    [({ roster }) => { roster.berserker.tree[0].skills[3].row = 0; }, /row.*3 skills in each row/],
    [({ roster }) => { roster.berserker.tree[0].skills[0].levels[0].abilities = { skill1: { cooldown: 9 } }; }, /row.*a skill on a key cannot be in the first row/],
    [({ roster }) => { roster.berserker.tree[0].skills[0].versions[0].levels.push({ passives: { maxHpPct: 1 } }); }, /2 versions with one more each/],
    [({ roster }) => { roster.berserker.tree[1].style.moves.recall.kind = 'boomerang'; }, /unknown ability kind boomerang/],
    [({ roster }) => { delete roster.berserker.tree[1].style.moves.recall.width; }, /width.*required/],
    [({ roster }) => { roster.berserker.tree[2].style.moves.jump.perStep = { pct: 0.3 }; }, /perStep/],
    [({ roster }) => { roster.berserker.tree[0].style.moves.bloodfeast.feastPct = 1.8; }, /feastPct/],
    [({ roster }) => { delete roster.berserker.tree[0].skills.find(({ id }) => id === 'madness').levels[0].style.madness.feasts; }, /style\.madness\.feasts.*expected a whole number of Bloodfeasts/],
    [({ roster }) => { roster.berserker.tree[0].skills.find(({ id }) => id === 'madness').levels[0].style.madness.hops = 0; }, /hops/],
    [({ roster }) => { delete roster.berserker.tree[0].skills.find(({ id }) => id === 'bloodlust').levels[0].passives.bloodlust.healPct; }, /bloodlust/],
    [({ roster }) => { roster.berserker.tree[2].style.stil = 3; }, /stil.*unknown field/],
    [({ roster }) => { roster.mage.tree[0].challenge = 'hard'; }, /Fire\.challenge.*expected easy/],
    [({ roster }) => { roster.knight.tree[1].challenge = 'normal'; }, /firstPath.*has to be an easy way to fight/],
    [(heroes) => { heroes.firstPath = 'Fire'; }, /firstPath.*has to be an easy way to fight/],
    [({ roster }) => { roster.knight.tree[2].style.light.holds = 0; }, /style\.light: has an invalid value/],
    [({ roster }) => { roster.berserker.tree[0].style.rage.fullAt = 2; }, /style\.rage: has an invalid value/],
    [({ roster }) => { roster.beastmaster.tree[1].style.charge = {}; }, /style\.charge: unknown field/],
    [({ roster }) => { roster.mage.tree[2].style.moves.rewind.learns = { seconds: 1 }; }, /rewind\.learns: has an invalid value/],
    [({ roster }) => { roster.berserker.tree[0].style.text = 'Costs {moves.cut9.costPct%}.'; }, /style.*has a number it cannot find/],
    [({ roster }) => { delete roster.berserker.tree[2].skills.find(({ id }) => id === 'rock_hard').onlyWith; }, /onlyWith.*has to say what it works with/],
    [({ roster }) => { roster.berserker.tree[0].skills[0].onlyWith = ['go_madder']; }, /onlyWith.*unknown skill/],
    [({ roster }) => { roster.berserker.tree[0].skills[0].levels[0].passives.finish = { damage: 3 }; }, /finish/],
    [({ roster }) => { roster.berserker.tree[2].skills.find(({ id }) => id === 'skull_bash').elsewhere[0].levels[0].passives.secondSkull.every = 0.5; }, /secondSkull/],
    [({ roster }) => { roster.berserker.tree[2].skills.find(({ id }) => id === 'rock_hard').elsewhere[0].levels[0].passives.stoneSkin.armorPct = 2; }, /stoneSkin/],
    [({ roster }) => { roster.berserker.tree[2].skills.find(({ id }) => id === 'head_start').elsewhere[0].levels[0].passives.leap.radius = -1; }, /leap/],
    [({ roster }) => { roster.berserker.tree[1].skills.find(({ id }) => id === 'skull_splitter').elsewhere[0].levels[0].passives.hurl.axes = 0.5; }, /hurl/],
    [({ roster }) => { roster.berserker.tree[1].skills.find(({ id }) => id === 'strong_catch').elsewhere[0].levels[0].passives.catching.every = -1; }, /catching/],
    [({ roster }) => { roster.berserker.tree[1].skills.find(({ id }) => id === 'iron_arm').elsewhere[0].levels[0].passives.opening.damagePct = 0; }, /opening/],
    [({ roster }) => { delete roster.berserker.tree[1].skills.find(({ id }) => id === 'last_throw').elsewhere[0].levels[0].style.comesAlong.last.family; }, /comesAlong\.last\.family.*required/],
    [({ roster }) => { roster.berserker.tree[2].skills.find(({ id }) => id === 'earthquake').elsewhere[0].levels[0].style.comesAlong.earthquake.at = 'anywhere'; }, /comesAlong\.earthquake\.at/],
    [({ roster }) => { roster.knight.tree[2].skills.find(({ id }) => id === 'verdict').elsewhere[0].levels[0].style.judgement.bossPct = 0; }, /judgement/],
    [({ roster }) => { delete roster.knight.tree[2].style.moves.pillar.mendPct; }, /mendPct.*required/],
    [({ roster }) => { delete roster.knight.tree[2].skills[6].levels[0].style.moves.hammer.mendPct; }, /mendPct.*required/],
    // What a Sniper keeps enemies away with.
    [({ roster }) => { delete sniperSkill(roster, 'hop_back').levels[0].passives.hopBack.smoke.slowSeconds; }, /hopBack: has an invalid value/],
    [({ roster }) => { sniperSkill(roster, 'far_away').levels[0].passives.farAway.slowSeconds = 0; }, /farAway: has an invalid value/],
    [({ roster }) => { delete sniperSkill(roster, 'steady_hands').levels[0].passives.steady.push; }, /steady: has an invalid value/],
    [({ roster }) => { delete sniperSkill(roster, 'hold_still').levels[0].passives.holdStill.armorPct; }, /holdStill: has an invalid value/],
    [({ roster }) => { delete sniperSkill(roster, 'straw_twin').levels[0].style.twin.armorPct; }, /twin: has an invalid value/],
    [({ roster }) => { sniperSkill(roster, 'companion').levels[0].style.companion.armorPct = 2; }, /companion: has an invalid value/],
    [({ roster }) => { delete sniperSkill(roster, 'giant_crossbow').levels[0].abilities.skill3.damage; }, /damage.*required/],
    [({ roster }) => { delete sniperSkill(roster, 'giant_crossbow').levels[0].abilities.skill3.armorPct; }, /armorPct.*required/],
    [({ roster }) => { delete sniperSkill(roster, 'giant_crossbow').levels[0].abilities.skill3.toughPct; }, /toughPct.*required/],
    // Animals to turn into come one after the other, and each has its price.
    [({ roster }) => { roster.druid.tree[1].forms = []; }, /forms.*at least one form/],
    [({ roster }) => { roster.druid.tree[1].forms[0].body = 'poodle'; }, /unknown form poodle/],
    [({ roster }) => { roster.druid.tree[1].forms[1].cost = 0; }, /cost/],
    [({ roster }) => { delete roster.druid.tree[2].forms[0].cost; }, /cost.*required/],
    [({ roster }) => { roster.druid.tree[1].forms[1].key = '4'; }, /key/],
    [({ roster }) => { delete roster.druid.tree[1].forms[0].speedPct; }, /speedPct.*required/],
    [({ roster }) => { roster.druid.forms.wolf.stride = 0; }, /forms.wolf/],
    [({ roster }) => { roster.druid.tree[1].forms[1].egg.damagePct = 2; }, /egg/],
    [({ roster }) => { delete roster.druid.tree[0].skills.find(({ id }) => id === 'still_wild').levels[0].passives.stillWild.strike.wardenDamage; }, /stillWild/],
    [({ roster }) => { roster.druid.tree[1].forms[0].egg = { damagePct: 0.1 }; }, /needs an animal before it/],
    [({ roster }) => { roster.druid.forms.bull.assetKey = 'cow'; }, /unknown asset cow/],
    [({ roster }) => { roster.druid.tree[1].forms[0].traits[0].text = 'Heals {bloodThirst.much}.'; }, /has a number it cannot find/],
    [({ roster }) => { roster.druid.tree[1].skills.length = 6; }, /skills, and an ultimate each/],
    [({ roster }) => { roster.knight.tree[2].skills[3].levels[0].style.judgement.most = 0; }, /judgement/],
    [({ roster }) => { delete roster.knight.tree[2].skills[5].levels[0].style.moves.pillar.holy.feeds; }, /holy/],
    [({ roster }) => { roster.knight.tree[1].style.shield.fills = 50; }, /style\.shield: has an invalid value/],
    [({ roster }) => { delete roster.knight.tree[1].skills.find(({ id }) => id === 'iron_giant').levels[0].abilities.skill2.slams.radius; }, /giantSlam\.radius.*required/],
    [({ roster }) => { roster.berserker.tree[2].style.tremor = { holds: 4 }; }, /style\.tremor: has an invalid value/],
    [({ roster }) => { roster.berserker.tree[2].skills.find(({ id }) => id === 'second_jump').levels[0].style.landed = { armorPct: 2, seconds: 1 }; }, /style\.landed: has an invalid value/],
    [({ roster }) => { roster.berserker.tree[2].style.moves.jump.aftershock.pct = 2; }, /aftershock/],
    [({ roster }) => { delete earthSkill(roster, 'boulder').levels[0].abilities.skill3.shatter; }, /shatter.*required/],
    [({ roster }) => { earthSkill(roster, 'boulder').levels[0].abilities.skill3.shatter.pct = 2; }, /shatter/],
    [({ roster }) => { delete earthSkill(roster, 'boulder').levels[0].abilities.skill3.bossTremor; }, /bossTremor.*required/],
    [({ roster }) => { earthSkill(roster, 'rubble').levels[0].style.rubble.most = 13; }, /style\.rubble: has an invalid value/],
    [({ roster }) => { delete earthSkill(roster, 'rubble').levels[0].style.rubble.seconds; }, /style\.rubble: has an invalid value/],
    [({ roster }) => { delete roster.knight.tree[1].skills[5].levels[0].style.taunt.warden; }, /taunt/],
    [({ roster }) => { roster.knight.tree[2].skills.find(({ id }) => id === 'wide_pillar').elsewhere[0].levels[0].style.faith.mendPct = 2; }, /faith/],
    [({ roster }) => { roster.knight.tree[2].skills.find(({ id }) => id === 'blinding').elsewhere[1].levels[0].style.dazzle.chance = 2; }, /dazzle/],
    [({ roster }) => { roster.knight.tree[2].skills.find(({ id }) => id === 'first_light').elsewhere[0].levels[0].style.entrance.seconds = 0; }, /entrance/],
    [({ roster }) => { roster.knight.tree[1].skills.find(({ id }) => id === 'coiled_spring').elsewhere[1].levels[0].style.spring.chance = 2; }, /spring/],
    [({ roster }) => { roster.knight.tree[1].skills.find(({ id }) => id === 'coiled_spring').elsewhere[0].levels[0].style.light.faster = 0; }, /light/],
    [({ roster }) => { roster.knight.tree[1].skills.find(({ id }) => id === 'heavy_hands').elsewhere[1].levels[0].style.heavy.reach = 0; }, /heavy/],
    [({ roster }) => { roster.knight.tree[0].skills.find(({ id }) => id === 'three_stabs').elsewhere[0].levels[0].style.moves.bash1.flurry.onward = 1; }, /flurry/],
    [({ companions }) => { delete companions.soldier.visits; }, /reinforcement.*has to call somebody who only visits/],
    [({ roster }) => { roster.knight.tree[1].skills.find(({ id }) => id === 'reinforcement').levels[0].passives.reinforcement.wait = 1; }, /reinforcement: has to go before the next one comes/],
    [({ roster }) => { delete roster.knight.tree[0].style.reward; }, /Duelist\.style: needs both a reward/],
    [({ roster }) => { delete roster.knight.tree[0].style.instead; }, /Duelist\.style: needs both a reward/],
    [({ roster }) => { roster.druid.abilities.extra.description = 'Heals {much}.'; }, /extra\.description: has a number it cannot find/],
    [({ roster }) => { frostSkill(roster, 'snow_queen').levels[0].passives.snowQueen.wait = 1; }, /snowQueen: has to go before the next one comes/],
    [({ roster }) => { frostSkill(roster, 'snow_queen').levels[0].passives.snowQueen.chance = 0.99; }, /snowQueen: has to be likeliest when nearly dead/],
    [({ companions }) => { companions.soldier.behind = 2; }, /soldier\.behind/],
    [({ companions }) => { companions.strawTwin.role = 'striker'; }, /strawTwin.speed: is required/],
    [({ companions }) => { delete companions.strawTwin.taunts; }, /strawTwin.taunts: is required/],
    [({ companions }) => { delete companions.pastSelf.taunts; }, /pastSelf.taunts: is required/],
    [({ roster }) => { roster.mage.tree[2].skills[8].levels[0].passives.secondSelf.kind = 'wolf'; }, /secondSelf: has to call a decoy/],
    [({ roster }) => { roster.mage.tree[2].skills[8].levels[1].passives.secondSelf.pct = 0; }, /secondSelf/],
    [({ roster }) => { delete roster.mage.tree[2].skills[4].levels[0].abilities.skill3.radius; }, /skill3.radius: is required/],
    [({ companions }) => { delete companions.oldTree.grows; }, /oldTree.clips: is required/],
    [({ companions }) => { companions.oldTree.grows = 'fast'; }, /oldTree.grows/],
    [({ roster }) => { roster.druid.tree[0].skills.find(({ id }) => id === 'old_tree').levels[0].passives.treeHelp.kind = 'wolf'; }, /treeHelp: has to call a decoy/],
    [({ roster }) => { roster.druid.tree[0].skills.find(({ id }) => id === 'old_tree').levels[0].passives.treeHelp.wait = 5; }, /treeHelp: has to go before the next one comes/],
    [({ roster }) => { roster.druid.tree[0].skills.find(({ id }) => id === 'old_tree').versions[1].levels[0].passives.treeHelp.crash.radius = 0; }, /treeHelp/],
    [({ companions }) => { companions.strawTwin.holds = 'broom'; }, /strawTwin.holds/],
    [({ roster }) => { delete roster.mage.tree.find(({ name }) => name === 'Time').skills.find(({ id }) => id === 'echo').levels[0].passives.echo.rewindPct; }, /echo/],
    [({ roster }) => { roster.beastmaster.tree.find(({ name }) => name === 'Aqua Master').style.becomes.wolf.swims = 'whale'; }, /style.becomes/],
    [({ roster }) => { const { style } = roster.beastmaster.tree.find(({ name }) => name === 'Aqua Master'); style.becomes.cat = style.becomes.wolf; }, /becomes: unknown companion cat/],
    [({ roster }) => { roster.beastmaster.tree.find(({ name }) => name === 'Aqua Master').style.keys.signature.color = 'blue'; }, /style.keys/],
    [({ roster }) => { roster.beastmaster.tree[2].skills[6].levels[0].style.twin.every = 5; }, /twin: has to go before the next one comes/],
    [({ roster }) => { roster.beastmaster.tree[2].skills[7].levels[0].style.companion.kind = 'cat'; }, /companion: unknown companion cat/],
    [({ roster }) => { roster.knight.tree[0].skills[1].levels[0].passives.parry.chance = 25; }, /parry/],
    [({ roster }) => { roster.knight.tree[0].skills[8].levels[0].passives.finisher = { below: 0.33 }; }, /finisher/],
    [({ roster }) => { delete roster.mage.tree[1].style.moves.spear.vsIce; }, /spear/],
    [({ roster }) => { roster.mage.tree[0].style.flame.max = 2.5; }, /flame/],
    [({ roster }) => { roster.mage.tree[0].skills[1].levels[0].passives.tooHot.throwPct = 10; }, /tooHot/],
    [({ roster }) => { roster.mage.tree[0].skills[1].versions[0].levels[0].passives.tooHot.expose = { pct: 0.3 }; }, /tooHot/],
    [({ roster }) => { roster.mage.tree[2].skills[1].levels[0].passives.rewind = { undo: 0.5 }; }, /rewind/],
    // What the Mage's first skills do for the other ways to fight.
    [({ roster }) => { delete roster.mage.tree[0].skills[2].elsewhere[0].levels[0].passives.warmIce.bossPct; }, /warmIce: has an invalid value/],
    [({ roster }) => { roster.mage.tree[0].skills[2].elsewhere[1].levels[0].passives.warmRewind.healPct = 2; }, /warmRewind: has an invalid value/],
    [({ roster }) => { delete roster.mage.tree[2].skills[1].elsewhere[0].levels[0].passives.undoBlow.wait; }, /undoBlow: has an invalid value/],
    [({ roster }) => { roster.beastmaster.tree[1].skills[4].levels[0].abilities.skill2.perCharge = 0; }, /perCharge/],
    [({ roster }) => { roster.beastmaster.tree[1].ultimate.drag = -1; }, /drag/],
    [({ roster }) => { delete roster.beastmaster.tree[2].style.moves.pierce.length; }, /length.*required/],
    [({ roster }) => { roster.beastmaster.tree[2].style.aim.steps = 0; }, /style\.aim: has an invalid value/],
    [({ roster }) => { roster.beastmaster.tree[1].skills[5].levels[0].passives.charged.through = 1.2; }, /charged/],
    [({ roster }) => { roster.beastmaster.tree[0].skills[8].levels[0].passives.wall = { hpPct: 1 }; }, /wall/],
    [({ roster }) => { delete roster.mage.style; }, /style/],
    [({ companions }) => { delete companions.wolf.speed; }, /speed.*required/],
    [({ companions }) => { companions.bull.charge.width = 0; }, /charge/],
    [({ companions }) => { companions.soldier.freeze = 5; }, /freeze.*unknown field/],
    // Misplaced or misspelled parts, which would otherwise be ignored.
    [(heroes) => { heroes.rooster = {}; }, /heroes\.rooster.*unknown field/],
    [({ roster }) => { roster.mage.passive = {}; }, /mage\.passive.*unknown field/],
    [({ roster }) => { roster.mage.abilities.gaurd = {}; }, /gaurd.*unknown ability slot/],
    [({ roster }) => { roster.mage.tree[0].skills[0].efect = {}; }, /efect.*unknown field/],
    [({ companions }) => { companions.wolf.role = 'mascot'; }, /companions\.wolf\.role/],
  ];
  refuses(mistakes, ({ heroes }) => heroes);
});

test('a hero who passed is checked again as soon as anything they depend on is different', () => {
  const passed = new Set();
  const checkWith = (spoil = () => {}) => {
    const copy = structuredClone(WORLD_DATA.raw);
    spoil(copy);
    validateWorldData(copy, { passedHeroes: passed });
  };
  const spoilt = ({ heroes }) => { heroes.roster.mage.vitality = 0; };
  assert.throws(() => checkWith(spoilt), /mage.*vitality/);
  assert.equal(passed.size, 0, 'nobody passes with a mistake around');
  checkWith();
  assert.equal(passed.size, Object.keys(WORLD_DATA.heroes.roster).length);
  for (const attempt of [1, 2]) assert.throws(() => checkWith(spoilt), /mage.*vitality/, `attempt ${attempt}`);
  // Neither of these is written in the entry of any one hero.
  assert.throws(() => checkWith(({ heroes }) => { delete heroes.companions.wolf; }), /unknown companion wolf/);
  assert.throws(() => checkWith(({ heroes }) => { heroes.levels.push(...Array.from({ length: 200 }, (_, index) => 1e7 + index)); }), /could learn everything/);
});

test('rejects impossible difficulties', () => {
  const copy = structuredClone(WORLD_DATA.raw);
  copy.difficulties.heroic.enemyHpMult = 0;
  assert.throws(() => check(copy), /enemyHpMult/i);
});

const publicPath = (path) => fileURLToPath(new URL(`../public${path}`, import.meta.url));

function materialsIn(assetKey) {
  const buffer = readFileSync(publicPath(WORLD_DATA.assets[assetKey]));
  return JSON.parse(buffer.toString('utf8', 20, 20 + buffer.readUInt32LE(12))).materials.map(({ name }) => name);
}

function clipsIn(assetKey, url = WORLD_DATA.assets[assetKey]) {
  const buffer = readFileSync(publicPath(url));
  const { asset, animations = [], skins = [] } = JSON.parse(buffer.toString('utf8', 20, 20 + buffer.readUInt32LE(12)));
  // A skeleton that moves like another borrows its clips.
  if (asset.extras?.clipsFrom) return clipsIn(null, asset.extras.clipsFrom);
  // So does anyone with a skeleton like a hero's and no clips of their own.
  if (animations.length === 0 && skins.length > 0) return clipsIn('heroClips');
  return new Set(animations.map(({ name }) => name));
}

test('every enemy has all the clips its body plays', () => {
  for (const [profileKey, { assetKey }] of Object.entries(WORLD_DATA.enemyProfiles)) {
    const names = [...clipsIn(assetKey)].map((name) => name.toLowerCase());
    // The mimic is a chest. It hops.
    if (assetKey === 'mimic') continue;
    for (const [act, patterns] of Object.entries(clipsFor(assetKey))) {
      assert.ok(patterns.some((pattern) => names.some((name) => name.includes(pattern.toLowerCase()))), `${profileKey} has no clip for ${act}`);
    }
  }
});

test('no two skills, versions, or ultimates of a hero share a name', () => {
  for (const { name, tree } of Object.values(WORLD_DATA.heroes.roster)) {
    const names = tree.flatMap(({ skills, ultimate }) => [ultimate, ...skills, ...skills.flatMap(({ versions }) => versions)]).map((part) => part.name);
    assert.deepEqual(names.filter((other, index) => names.indexOf(other) !== index), [], name);
  }
});

test('every boss and champion has a title, and a picture for the health bar and for the card, and no picture is left over', () => {
  const grand = Object.entries(WORLD_DATA.enemyProfiles).filter(([, { boss, champion }]) => boss || champion);
  for (const [key, { title }] of grand) assert.ok(title, `${key} has no title`);
  for (const folder of ['/assets/images/bosses', '/assets/images/bosses/large']) {
    const pictures = readdirSync(publicPath(folder)).filter((name) => name.endsWith('.webp'));
    assert.deepEqual(pictures.sort(), grand.map(([key]) => `${key}.webp`).sort(), folder);
  }
});

test('every hero model, weapon, portrait, clip, and icon the data names really exists', () => {
  const { roster, companions } = WORLD_DATA.heroes;
  const heroClips = clipsIn('heroClips');
  for (const hero of Object.values(roster)) {
    assert.ok(statSync(publicPath(hero.portrait)).isFile());
    for (const { name, assetKey, clips, colors } of Object.values(hero.forms ?? {})) {
      const there = clipsIn(assetKey);
      for (const clip of Object.values(clips)) assert.ok(there.has(clip), `${name} uses a missing clip ${clip}`);
      const coats = materialsIn(assetKey);
      for (const coat of Object.keys(colors)) assert.ok(coats.includes(coat), `${name} has no ${coat}`);
    }
    for (const { body, abilities = {}, traits = [] } of hero.tree.flatMap(({ forms = [], great = [] }) => [...forms, great].flat())) {
      for (const icon of [body, ...[...Object.values(abilities), ...traits].map((part) => part.icon)]) assert.ok(ABILITY_ICONS[icon], `${body} uses a missing icon ${icon}`);
    }
    const skills = hero.tree.flatMap((branch) => branch.skills);
    const levels = skills.flatMap((skill) => [skill, ...skill.versions]).flatMap((part) => part.levels);
    // A level names a clip or an icon only where it changes one.
    const learned = levels.flatMap(({ abilities = {} }) => Object.values(abilities)).filter(({ clip, icon }) => clip || icon);
    assert.ok(learned.length >= (hero.forms ? 0 : 3));
    const moves = [hero, ...hero.tree.filter(({ forms }) => !forms), ...levels].flatMap(({ style }) => Object.values(style?.moves ?? {}));
    const ultimates = hero.tree.map(({ ultimate }) => ultimate);
    for (const ultimate of ultimates) assert.ok(statSync(publicPath(ultimatePicture(ultimate))).isFile());
    for (const { name, clip, icon } of [...Object.values(hero.abilities), ...moves, ...learned, ...ultimates]) {
      if (clip) assert.ok(heroClips.has(clip), `${name} uses a missing clip ${clip}`);
      if (icon) assert.ok(ABILITY_ICONS[icon], `${name} uses a missing icon ${icon}`);
    }
    for (const { name, icon } of skills) assert.ok(ABILITY_ICONS[icon], `${name} uses a missing icon ${icon}`);
  }
  for (const { name, assetKey, clips } of Object.values(companions)) {
    const available = Object.values(roster).some((hero) => hero.assetKey === assetKey) ? heroClips : clipsIn(assetKey);
    for (const clip of Object.values(clips ?? {})) assert.ok(available.has(clip), `${name} uses a missing clip ${clip}`);
  }
});
