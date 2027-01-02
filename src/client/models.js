// Loads models and textures, a few at a time.
import * as THREE from 'three';
import { assetUrl } from '../asset-url.js';
import { attachEquipment } from '../bodies/actor.js';
import { HELD, villageAssets } from '../asset-order.js';
import { mergeCharacter } from '../bodies/character-merge.js';
import { assets, disposeUnusedAssets, linkSharedParts } from '../models.js';
import { SEA_MODELS } from '../effects/sea-props.js';
import { WORLD_DATA } from '../world-data.js';
import { ASSETS } from './world.js';
import { loader } from './stage.js';
import { setLoading } from './journeys.js';

export let spellTextures = null;
export let noiseTexture = null;

async function loadTextures() {
  const loader = new THREE.TextureLoader();
  const [particles, sigils, noise, asura] = await Promise.all(['particles', 'sigils', 'noise', 'asura'].map((name) => (
    loader.loadAsync(assetUrl(`/assets/vfx/${name}.webp`)))));
  noise.wrapS = THREE.RepeatWrapping;
  noise.wrapT = THREE.RepeatWrapping;
  noiseTexture = noise;
  spellTextures = { particles, sigils, noise, asura };
}

const VILLAGE_ASSETS = villageAssets(WORLD_DATA);
const assetsOf = (keys) => Object.fromEntries(keys.map((key) => [key, ASSETS[key]]));

export async function loadVillageModels() {
  const entries = Object.entries(assetsOf([...VILLAGE_ASSETS]));
  let loadedCount = 0;
  let failed = false;
  setLoading(0.05, 'Calling the cryptwalker');
  await Promise.all([loadTextures(), ...entries.map(async ([key, url]) => {
    try {
      assets.set(key, await loader.loadAsync(assetUrl(url)));
    } catch (error) {
      failed = true;
      throw error;
    }
    loadedCount += 1;
    // After one model fails, start() shows the error; later loads keep it.
    if (!failed) setLoading(0.05 + (loadedCount / entries.length) * 0.35, `Raising Ravenrest (${loadedCount}/${entries.length})`);
  })]);
  linkSharedParts(assetsOf([...VILLAGE_ASSETS]));
  for (const { scene: model } of assets.values()) mergeCharacter(model);
}

const MODELS_PER_STEP = 4;

// All of them are fetched at once, and unpacked a few at a time.
export function* loadModels(keys) {
  const missing = [...keys].filter((key) => !assets.has(key));
  const files = missing.map(async (key) => {
    const answer = await fetch(assetUrl(ASSETS[key]));
    if (!answer.ok) throw new Error(`${ASSETS[key]} answered ${answer.status}.`);
    return answer.arrayBuffer();
  });
  // Whoever waits for a file hears that it failed. The others need no one to listen.
  for (const file of files) file.catch(() => {});
  const unpack = async (key, index) => assets.set(key, await loader.parseAsync(await files[index], ''));
  for (let first = 0; first < missing.length; first += MODELS_PER_STEP) {
    yield Promise.all(missing.slice(first, first + MODELS_PER_STEP).map((key, at) => unpack(key, first + at)));
  }
  linkSharedParts(ASSETS);
  // Put in their hands before the parts are joined, so arms cost no draw call.
  for (const [holder, weapon, hand] of HELD) if (missing.includes(holder)) attachEquipment(assets.get(holder).scene, weapon, hand);
  const inParts = new Set(Object.values(SEA_MODELS));
  for (const key of missing) {
    if (!inParts.has(key)) mergeCharacter(assets.get(key).scene);
    yield;
  }
}

export function unloadModels(keepKeys, options) {
  return disposeUnusedAssets(keepKeys, options);
}
