// Which models are needed first, and which each journey adds.
import { ROOM_DECORATIONS } from './game/room-decorations.js';

// The village is built first, and then the crypt, both behind the first loading card.
// The shore comes when the hero is back in between, and the overrun village right after
// it, each behind a card of its own. So the models come in parts. `npm test` checks that none is missing: neither
// a model, nor the one its picture is painted on.

// Seen past the fences.
const SCENERY = ['crypt', 'townWindmill', 'townChurch', 'pineOrange', 'pineYellow', 'deadTree'];
// The farm animals borrow the Beastmaster's models.
const ANIMALS = ['wolf', 'bull'];
// What a hero can already do in front of the practice target.
const SHOWS = ['heroClips', 'axe'];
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
  ['skeletonMinion', 'skeletonAxe', 'handslot.r'],
  ['skeletonShield', 'shield', 'handslot.l'],
];

// Between and around the coves. Nothing else shows these.
const COAST = [
  'palmA', 'palmB', 'palmC', 'seaRockA', 'seaRockB', 'seaRockC', 'dock', 'dockBroken', 'cannon', 'anchor', 'hullHouse', 'longboat', 'rowboat', 'sailingShip',
];
// The animals of an Aqua Master, whose clips and shapes sea-props.js bakes.
const SEA = ['mantaRay', 'shark', 'dolphin'];
// Beyond the fences of the overrun village, and between them.
const HOMESTEADS = [
  'townTavern', 'townHomeA', 'townHomeB', 'townChurch', 'townWindmill', 'townFence', 'pineOrange', 'pineYellow', 'deadTree', 'haybale', 'boneA', 'pumpkin', 'openGrave',
  // The dead who only stand and look.
  'skeletonMinion',
];
// The plain skeletons are painted with the golem's picture. Everyone made for this game is
// painted with Vale's. The dead move like the warrior or like the mage, whom nobody sees.
const FOE_LENDERS = ['skeletonGolem', 'vale', 'skeletonWarrior', 'skeletonMage'];

// Who walks where `isThere` says yes to the region.
function foesIn({ rooms, encounters, enemyProfiles }, isThere) {
  const profiles = rooms.filter(({ region }) => isThere(region))
    .flatMap(({ id }) => encounters[id] ?? []).flatMap(({ foes }) => foes).map(([profileKey]) => enemyProfiles[profileKey]);
  const called = profiles.flatMap(({ moves = [] }) => moves).filter(({ calls }) => calls).map(({ calls }) => enemyProfiles[calls]);
  return new Set([...profiles, ...called].map(({ assetKey }) => assetKey));
}

// The animals a hero can turn into, and what they wear and hold for a branch, wherever they are.
const formsOf = ({ heroes }) => Object.values(heroes.roster).flatMap(({ forms = {}, tree }) => [
  ...Object.values(forms), ...tree.flatMap(({ look }) => (look ? [look, ...Object.values(look.weapons)] : [])),
].map(({ assetKey }) => assetKey));

// Everything but what only the shore shows.
export function cryptAssets(world) {
  const here = foesIn(world, (region) => region !== 'shore');
  const onlyThere = new Set([...COAST, ...[...foesIn(world, (region) => region === 'shore')].filter((key) => !here.has(key) && !formsOf(world).includes(key))]);
  return new Set(Object.keys(world.assets).filter((key) => !onlyThere.has(key)));
}

// Everything one place shows, for a run that goes on there: nobody has been in the
// crypt then.
function assetsOf(world, place, extra) {
  const foes = foesIn(world, (region) => region === place);
  const furniture = world.rooms.filter(({ region }) => region === place).flatMap(({ id }) => ROOM_DECORATIONS[id] ?? [])
    .map(({ op, asset }) => asset ?? { tent: 'tent', standingStone: 'rockB' }[op]).filter(Boolean);
  const held = HELD.filter(([holder]) => foes.has(holder)).map(([, weapon]) => weapon);
  const beasts = Object.values(world.heroes.companions).map(({ assetKey }) => assetKey);
  return new Set([...extra, ...FOE_LENDERS, ...foes, ...furniture, ...held, ...beasts, ...formsOf(world), ...SEA, 'chest', 'chestGold']);
}

export const shoreAssets = (world) => assetsOf(world, 'shore', COAST);
export const ravenrestAssets = (world) => assetsOf(world, 'ravenrest', HOMESTEADS);
