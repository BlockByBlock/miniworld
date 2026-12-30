import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cryptAssets, ravenrestAssets, shoreAssets, villageAssets } from '../src/asset-order.js';
import { WORLD_DATA } from '../src/world-data.js';

const { assets } = WORLD_DATA;
const publicFile = (url) => new URL(`../public${url}`, import.meta.url);
// Two enemies may wear the same model with other things in their hands.
const keysOf = Map.groupBy(Object.keys(assets), (key) => assets[key]);

// The models whose picture or clips this one borrows.
function lendersOf(key) {
  const file = readFileSync(publicFile(assets[key]));
  const header = file.subarray(20, 20 + file.readUInt32LE(12)).toString();
  return [...header.matchAll(/"(?:mapFrom|clipsFrom)":"([^"]+)"/g)].map(([, url]) => keysOf.get(url));
}

test('the village has everything it needs, and leaves the crypt for later', () => {
  const early = villageAssets(WORLD_DATA);
  for (const key of early) {
    assert.ok(assets[key], `there is no model called ${key}`);
    for (const lenders of lendersOf(key)) assert.ok(lenders.some((lender) => early.has(lender)), `${key} borrows from ${lenders[0]}, which comes later`);
  }
  const bytes = (keys) => keys.reduce((sum, key) => sum + readFileSync(publicFile(assets[key])).length, 0);
  const all = Object.keys(assets);
  assert.ok(bytes([...early]) < bytes(all) * 0.5, 'more than half of all models came first');
  const { enemyProfiles } = WORLD_DATA;
  assert.deepEqual(Object.values(enemyProfiles).filter(({ assetKey }) => early.has(assetKey)), [], 'no enemy is needed in the village');
});

test('every journey can be shown without the ones before it, and the crypt leaves the shore for later', () => {
  const early = villageAssets(WORLD_DATA);
  const crypt = cryptAssets(WORLD_DATA);
  const shore = shoreAssets(WORLD_DATA);
  const ravenrest = ravenrestAssets(WORLD_DATA);
  assert.deepEqual(Object.keys(assets).filter((key) => !early.has(key) && !crypt.has(key) && !shore.has(key) && !ravenrest.has(key)), [], 'some model is never loaded');
  for (const [name, part] of Object.entries({ crypt, shore, ravenrest })) {
    for (const key of part) {
      assert.ok(assets[key], `there is no model called ${key}`);
      for (const lenders of lendersOf(key)) {
        assert.ok(lenders.some((lender) => early.has(lender) || part.has(lender)), `${key} borrows from ${lenders[0]}, which the ${name} does not load`);
      }
    }
  }
  const { rooms, encounters, enemyProfiles } = WORLD_DATA;
  for (const { id, region } of rooms) {
    const part = { shore, ravenrest }[region] ?? crypt;
    for (const [profileKey] of (encounters[id] ?? []).flatMap(({ foes }) => foes)) assert.ok(part.has(enemyProfiles[profileKey].assetKey), `nobody loads ${profileKey}`);
  }
  for (const key of ['sailingShip', 'crab', 'drownedCaptain']) assert.ok(!crypt.has(key), `${key} belongs to the shore`);
});
