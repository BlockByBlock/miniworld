import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { villageAssets } from '../src/asset-order.js';
import { WORLD_DATA } from '../src/world-data.js';

const { assets } = WORLD_DATA;
const publicFile = (url) => new URL(`../public${url}`, import.meta.url);
const keyOf = new Map(Object.entries(assets).map(([key, url]) => [url, key]));

// The models whose picture or clips this one borrows.
function lendersOf(key) {
  const file = readFileSync(publicFile(assets[key]));
  const header = file.subarray(20, 20 + file.readUInt32LE(12)).toString();
  return [...header.matchAll(/"(?:mapFrom|clipsFrom)":"([^"]+)"/g)].map(([, url]) => keyOf.get(url));
}

test('the village has everything it needs, and leaves the crypt for later', () => {
  const early = villageAssets(WORLD_DATA);
  for (const key of early) {
    assert.ok(assets[key], `there is no model called ${key}`);
    for (const lender of lendersOf(key)) assert.ok(early.has(lender), `${key} borrows from ${lender}, which comes later`);
  }
  const bytes = (keys) => keys.reduce((sum, key) => sum + readFileSync(publicFile(assets[key])).length, 0);
  const all = Object.keys(assets);
  assert.ok(bytes([...early]) < bytes(all) * 0.5, 'more than half of all models came first');
  const { enemyProfiles } = WORLD_DATA;
  assert.deepEqual(Object.values(enemyProfiles).filter(({ assetKey }) => early.has(assetKey)), [], 'no enemy is needed in the village');
});
