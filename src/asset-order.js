import { ROOM_DECORATIONS } from './game/room-decorations.js';

// The village opens first, and the crypt is fetched and built while the hero is
// on the way to Rowan. The shore comes last, while the hero is back in between. So
// the models come in three parts. `npm test` checks that none is missing: neither
// a model, nor the one its picture is painted on.

// Seen past the fences.
const SCENERY = ['crypt', 'townWindmill', 'townChurch', 'pineOrange', 'pineYellow', 'deadTree'];
// The farm animals borrow the Beastmaster's models.
const ANIMALS = ['wolf', 'bull'];
// What a hero can already do in front of the practice target.
const SHOWS = ['heroClips', 'bannerShield', 'axe'];
// Their pictures are painted on the models above.
const LENDERS = ['shield', 'archGate', 'townBlacksmith', 'townBarrel', 'boneA', 'barrelStack'];

export function villageAssets({ town, heroes }) {
  const worn = Object.values(heroes.roster).flatMap(({ assetKey, weapons }) => [
    assetKey, ...Object.values(weapons).map((weapon) => weapon.assetKey),
  ]);
  const standing = [...town.placements, ...town.npcs].map(({ assetKey }) => assetKey);
  return new Set([...standing, ...worn, ...SCENERY, ...ANIMALS, ...SHOWS, ...LENDERS]);
}

// What enemies hold: who, what, and in which hand.
export const HELD = [
  ['skeletonMage', 'skeletonStaff', 'handslot.r'],
  ['skeletonMinion', 'skeletonAxe', 'handslot.r'],
  ['skeletonShield', 'shield', 'handslot.l'],
  ['wrecker', 'sword', 'handslot.r'],
  ['wreckerBrute', 'axe', 'handslot.r'],
  ['drownedCaptain', 'sword', 'handslot.r'],
];

// Between and around the coves. Nothing else shows these.
const COAST = [
  'palmA', 'palmB', 'palmC', 'seaRockA', 'seaRockB', 'seaRockC', 'dock', 'dockBroken', 'cannon', 'anchor', 'hullHouse', 'longboat', 'rowboat', 'sailingShip',
];
// The skeletons of the crew are painted with its picture.
const CREW_LENDERS = ['skeletonGolem'];

function foesIn({ rooms, encounters, enemyProfiles }, isShore) {
  const profiles = rooms.filter(({ region }) => (region === 'shore') === isShore)
    .flatMap(({ id }) => encounters[id] ?? []).flatMap(({ foes }) => foes).map(([profileKey]) => enemyProfiles[profileKey]);
  const called = profiles.flatMap(({ moves = [] }) => moves).filter(({ calls }) => calls).map(({ calls }) => enemyProfiles[calls]);
  return new Set([...profiles, ...called].map(({ assetKey }) => assetKey));
}

// Everything but what only the shore shows.
export function cryptAssets(world) {
  const here = foesIn(world, false);
  const onlyThere = new Set([...COAST, ...[...foesIn(world, true)].filter((key) => !here.has(key))]);
  return new Set(Object.keys(world.assets).filter((key) => !onlyThere.has(key)));
}

// Everything the shore shows, for a run that goes on there: nobody has been in the
// crypt then.
export function shoreAssets(world) {
  const foes = foesIn(world, true);
  const furniture = world.rooms.filter(({ region }) => region === 'shore').flatMap(({ id }) => ROOM_DECORATIONS[id] ?? [])
    .map(({ op, asset }) => asset ?? { tent: 'tent', standingStone: 'rockB' }[op]).filter(Boolean);
  const held = HELD.filter(([holder]) => foes.has(holder)).map(([, weapon]) => weapon);
  const beasts = Object.values(world.heroes.companions).map(({ assetKey }) => assetKey);
  return new Set([...COAST, ...CREW_LENDERS, ...foes, ...furniture, ...held, ...beasts, 'chest', 'chestGold']);
}
