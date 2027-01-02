#!/usr/bin/env node
// Scans every GLB listed in src/data/assets.json for mapFrom/clipsFrom links and
// writes the sorted dependency map to src/data/asset-deps.json.
//   node tools/sync-asset-deps.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ASSETS_JSON = new URL('../src/data/assets.json', import.meta.url);
const DEPS_JSON = new URL('../src/data/asset-deps.json', import.meta.url);
const PUBLIC_ROOT = new URL('../public/', import.meta.url);

// Reads the JSON chunk of a GLB and returns unique mapFrom/clipsFrom references.
export function readGlbLenderRefs(glbPath) {
  const file = readFileSync(glbPath);
  const header = file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8');
  return [...new Set([...header.matchAll(/"(?:mapFrom|clipsFrom)":"([^"]+)"/g)].map(([, ref]) => ref))];
}

// Builds the deterministic { assetKey: [lenderKey, ...] } map from assets.json and GLB headers.
export function computeAssetDeps(assets, resolveFile = (url) => new URL(url.replace(/^\/+/, ''), PUBLIC_ROOT)) {
  const firstKeyByUrl = new Map();
  for (const [key, url] of Object.entries(assets)) {
    if (!firstKeyByUrl.has(url)) firstKeyByUrl.set(url, key);
  }
  const deps = {};
  for (const key of Object.keys(assets).sort()) {
    const refs = readGlbLenderRefs(resolveFile(assets[key]));
    const lenders = [];
    for (const ref of refs) {
      const lenderKey = Object.prototype.hasOwnProperty.call(assets, ref) ? ref : firstKeyByUrl.get(ref);
      if (!lenderKey) throw new Error(`${key} borrows from ${ref}, which is not in src/data/assets.json`);
      if (lenderKey !== key && !lenders.includes(lenderKey)) lenders.push(lenderKey);
    }
    if (lenders.length > 0) deps[key] = lenders.sort();
  }
  return deps;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const checkOnly = process.argv.includes('--check');
  const assets = JSON.parse(readFileSync(ASSETS_JSON, 'utf8'));
  const expected = `${JSON.stringify(computeAssetDeps(assets), null, 2)}\n`;
  if (checkOnly) {
    const current = readFileSync(DEPS_JSON, 'utf8');
    if (current !== expected) {
      console.error('src/data/asset-deps.json is out of date. Run: node tools/sync-asset-deps.mjs');
      process.exit(1);
    }
    console.log('src/data/asset-deps.json is up to date.');
  } else {
    writeFileSync(DEPS_JSON, expected);
    console.log(`Wrote ${Object.keys(JSON.parse(expected)).length} asset dependency entries to src/data/asset-deps.json.`);
  }
}
