// The village opens first, and the crypt is fetched and built while the hero is
// on the way to Rowan. So these models come first, and everything else after.

// Seen past the fences.
const SCENERY = ['crypt', 'townWindmill', 'townChurch', 'pineOrange', 'pineYellow', 'deadTree'];
// The farm animals borrow the Beastmaster's models.
const ANIMALS = ['wolf', 'bull'];
// What a hero can already do in front of the practice target.
const SHOWS = ['heroClips', 'bannerShield', 'axe'];
// Their pictures are painted on the models above. `npm test` checks that nobody
// is missing.
const LENDERS = ['shield', 'archGate', 'townBlacksmith', 'townBarrel', 'boneA', 'barrelStack'];

export function villageAssets({ town, heroes }) {
  const worn = Object.values(heroes.roster).flatMap(({ assetKey, weapons }) => [
    assetKey, ...Object.values(weapons).map((weapon) => weapon.assetKey),
  ]);
  const standing = [...town.placements, ...town.npcs].map(({ assetKey }) => assetKey);
  return new Set([...standing, ...worn, ...SCENERY, ...ANIMALS, ...SHOWS, ...LENDERS]);
}
