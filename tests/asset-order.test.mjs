import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { cryptAssets, pinnedAssets, ravenrestAssets, shoreAssets, villageAssets, withLenders } from '../src/asset-order.js';
import { assetUrl } from '../src/asset-url.js';
import { assets as loadedAssets, disposeUnusedAssets, linkSharedParts } from '../src/models.js';
import { WORLD_DATA } from '../src/world-data.js';
import { computeAssetDeps } from '../tools/sync-asset-deps.mjs';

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

test('src/data/asset-deps.json stays in sync with GLB mapFrom/clipsFrom headers', () => {
  assert.deepEqual(WORLD_DATA.assetDeps, computeAssetDeps(assets));
  const transitive = withLenders(['a'], { a: ['b'], b: ['c'] });
  assert.deepEqual([...transitive].sort(), ['a', 'b', 'c']);
});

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

test('pinnedAssets keeps village, persistent run models, next journey, and all their lenders', () => {
  const kept = pinnedAssets(WORLD_DATA, shoreAssets(WORLD_DATA));
  for (const key of villageAssets(WORLD_DATA)) assert.ok(kept.has(key), `missing village asset ${key}`);
  for (const key of shoreAssets(WORLD_DATA)) assert.ok(kept.has(key), `missing shore asset ${key}`);
  for (const key of kept) {
    for (const lenders of lendersOf(key)) assert.ok(lenders.some((lender) => kept.has(lender)), `pinned ${key} lost lender ${lenders[0]}`);
  }
  // Crypt-only models are eligible for eviction when leaving the crypt for the shore.
  assert.equal(kept.has('coffin'), false);
  assert.equal(kept.has('bookcase'), false);
});

test('linkSharedParts resolves both URLs and logical asset keys, and disposeUnusedAssets protects shared textures', (t) => {
  t.after(() => { loadedAssets.clear(); });
  loadedAssets.clear();

  let sharedTexDisposed = 0;
  let privateTexDisposed = 0;
  let keptGeoDisposed = 0;
  let evictedGeoDisposed = 0;

  const sharedTex = new THREE.Texture();
  sharedTex.dispose = () => { sharedTexDisposed += 1; };
  const privateTex = new THREE.Texture();
  privateTex.dispose = () => { privateTexDisposed += 1; };

  const keptGeo = new THREE.BoxGeometry(1, 1, 1);
  keptGeo.dispose = () => { keptGeoDisposed += 1; };
  const evictedGeo = new THREE.BoxGeometry(1, 1, 1);
  evictedGeo.dispose = () => { evictedGeoDisposed += 1; };

  const lenderMat = new THREE.MeshBasicMaterial({ map: sharedTex });
  const lenderScene = new THREE.Group();
  lenderScene.add(new THREE.Mesh(keptGeo, lenderMat));
  const clip = new THREE.AnimationClip('Idle', 1, []);

  const borrowerMat = new THREE.MeshBasicMaterial();
  borrowerMat.userData.mapFrom = 'lender';
  const borrowerScene = new THREE.Group();
  borrowerScene.add(new THREE.Mesh(evictedGeo, borrowerMat));

  const standaloneMat = new THREE.MeshBasicMaterial({ map: privateTex });
  const standaloneScene = new THREE.Group();
  standaloneScene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), standaloneMat));

  loadedAssets.set('lender', { scene: lenderScene, animations: [clip], asset: {} });
  loadedAssets.set('borrower', { scene: borrowerScene, animations: [], asset: { extras: { clipsFrom: 'lender' } } });
  loadedAssets.set('standalone', { scene: standaloneScene, animations: [], asset: {} });

  linkSharedParts({
    lender: '/assets/models/shared/lender.glb',
    borrower: '/assets/models/themes/crypt/borrower.glb',
    standalone: '/assets/models/themes/crypt/standalone.glb',
  });
  assert.equal(borrowerMat.map, sharedTex);
  assert.deepEqual(loadedAssets.get('borrower').animations, [clip]);

  // The next journey links again, and must not touch what is already on screen.
  const { version } = borrowerMat;
  linkSharedParts({ lender: '/assets/models/shared/lender.glb', borrower: '/assets/models/themes/crypt/borrower.glb' });
  assert.equal(borrowerMat.version, version, 'a model that has its picture is not prepared again');

  // Two models may wear the same material, and one of them stays.
  let sharedMatDisposed = 0;
  lenderMat.addEventListener('dispose', () => { sharedMatDisposed += 1; });
  standaloneScene.add(new THREE.Mesh(keptGeo, lenderMat));

  const evicted = disposeUnusedAssets(new Set(['lender']));
  assert.deepEqual(evicted.sort(), ['borrower', 'standalone']);
  assert.equal(loadedAssets.has('lender'), true);
  assert.equal(loadedAssets.has('borrower'), false);
  assert.equal(sharedTexDisposed, 0, 'lender texture must never be disposed when borrower is evicted');
  assert.equal(sharedMatDisposed, 0, 'a material that a kept model wears must stay');
  assert.equal(keptGeoDisposed, 0);
  assert.equal(evictedGeoDisposed, 1);
  assert.equal(privateTexDisposed, 1);
});

test('assetUrl resolves optional CDN base cleanly without mangling canonical or absolute URLs', () => {
  assert.equal(assetUrl('/assets/models/shared/heroes/knight.glb', ''), '/assets/models/shared/heroes/knight.glb');
  assert.equal(assetUrl('/assets/models/shared/heroes/knight.glb', 'https://assets.example.com/'), 'https://assets.example.com/assets/models/shared/heroes/knight.glb');
  assert.equal(assetUrl('assets/images/scenes/crypt.webp', 'https://assets.example.com'), 'https://assets.example.com/assets/images/scenes/crypt.webp');
  assert.equal(assetUrl('https://cdn.other.test/a.webp', 'https://assets.example.com'), 'https://cdn.other.test/a.webp');
});
