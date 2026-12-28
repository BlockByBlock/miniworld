// Rebuilds the bundled hero, beast, and scenery models from a World of
// ClaudeCraft checkout, keeping only what this game uses.
//
//   node tools/pack-models.mjs <path to its public/models>
//
// Every KayKit adventurer has the same skeleton and the same clips, so the
// clips are stored once in hero_clips.glb and stripped from each character.
// Likewise every prop in a KayKit pack uses the same picture, so one model keeps
// it and the others name that model in `extras.mapFrom`; linkSharedMaps() in
// src/models.js joins them again.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUTPUT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets', 'models');
const MESHOPT = 'EXT_meshopt_compression';

const HERO_CLIPS = [
  'Death_A', 'Hit_A', 'Idle', 'Running_A', 'Walking_A',
  '1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '2H_Melee_Attack_Chop', 'Block',
  'Dualwield_Melee_Attack_Chop', '2H_Ranged_Shoot', 'Spellcast_Raise', 'Spellcast_Shoot', 'Spellcasting', 'Cheer',
];
const BEAST_CLIPS = ['Attack', 'Attack_Headbutt', 'Death', 'Gallop', 'Idle_HitReact_Left', 'Walk', 'Idle_2', 'Idle'];

const JOBS = [
  { from: 'chars/players/knight.glb', to: 'chars/players/hero_clips.glb', clips: HERO_CLIPS, clipsOnly: true },
  ...['knight', 'ranger', 'rogue', 'mage', 'barbarian'].map((name) => ({
    from: `chars/players/${name}.glb`, to: `chars/players/${name}.glb`, clips: [],
  })),
  { from: 'creatures/wolf.glb', to: 'chars/beasts/wolf.glb', clips: BEAST_CLIPS },
  { from: 'creatures/bull.glb', to: 'chars/beasts/bull.glb', clips: BEAST_CLIPS },
  ...['axe_2handed', 'crossbow_2handed', 'staff', 'shield_square'].map((name) => ({
    from: `weapons/${name}.glb`, to: `weapons/${name}.glb`, clips: [],
  })),
  ...[
    'tree_pine_orange_large', 'tree_pine_yellow_large', 'tree_pine_yellow_medium', 'tree_dead_large',
    'pumpkin_orange', 'pumpkin_orange_jackolantern', 'post_lantern', 'scarecrow', 'haybale',
    'bookcase_double', 'gravestone', 'grave_a', 'shrine_candles', 'plaque_candles', 'post_skull', 'ribcage',
    'banner_patternc_blue', 'banner_patterna_white', 'banner_shield_red', 'sword_shield',
    'coin_stack_large', 'rocks_gold', 'keg_decorated',
  ].map((name) => ({ from: `dungeon/${name}.glb`, to: `dungeon/${name}.glb`, clips: [] })),
  ...['hexr_windmill', 'hexr_church'].map((name) => ({
    from: `biome/${name}.glb`, to: `biome/${name}.glb`, clips: [],
  })),
];

function readGlb(path) {
  const file = readFileSync(path);
  const jsonLength = file.readUInt32LE(12);
  return {
    gltf: JSON.parse(file.toString('utf8', 20, 20 + jsonLength)),
    binary: file.subarray(20 + jsonLength + 8),
  };
}

function pad(buffer, fill) {
  const extra = (4 - (buffer.length % 4)) % 4;
  return extra ? Buffer.concat([buffer, Buffer.alloc(extra, fill)]) : buffer;
}

function writeGlb(path, gltf, binary) {
  const json = pad(Buffer.from(JSON.stringify(gltf)), 0x20);
  const header = Buffer.alloc(20);
  header.write('glTF', 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + binary.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.write('JSON', 16);
  const binaryHeader = Buffer.alloc(8);
  binaryHeader.writeUInt32LE(binary.length, 0);
  binaryHeader.write('BIN\0', 4);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([header, json, binaryHeader, binary]));
}

// Drops accessors and buffer views that nothing references any more, then lays
// the remaining bytes out again. Meshopt views keep their compressed bytes.
function compact(gltf, binary) {
  const accessorIds = new Set();
  const useAccessor = (id) => { if (id !== undefined) accessorIds.add(id); };
  for (const mesh of gltf.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      useAccessor(primitive.indices);
      Object.values(primitive.attributes).forEach(useAccessor);
      for (const target of primitive.targets ?? []) Object.values(target).forEach(useAccessor);
    }
  }
  for (const skin of gltf.skins ?? []) useAccessor(skin.inverseBindMatrices);
  for (const animation of gltf.animations ?? []) {
    for (const sampler of animation.samplers) {
      useAccessor(sampler.input);
      useAccessor(sampler.output);
    }
  }
  const accessorOrder = [...accessorIds].sort((a, b) => a - b);
  const accessorMap = new Map(accessorOrder.map((id, index) => [id, index]));
  const accessors = accessorOrder.map((id) => gltf.accessors[id]);

  const viewOrder = [...new Set([
    ...accessors.map(({ bufferView }) => bufferView),
    ...(gltf.images ?? []).map(({ bufferView }) => bufferView),
  ].filter((id) => id !== undefined))].sort((a, b) => a - b);
  const viewMap = new Map(viewOrder.map((id, index) => [id, index]));

  const chunks = [];
  let length = 0;
  let fallbackLength = 0;
  const bufferViews = viewOrder.map((id) => {
    const view = structuredClone(gltf.bufferViews[id]);
    const packed = view.extensions?.[MESHOPT];
    const source = packed ?? view;
    const start = source.byteOffset ?? 0;
    const bytes = pad(Buffer.from(binary.subarray(start, start + source.byteLength)), 0);
    source.buffer = 0;
    source.byteOffset = length;
    chunks.push(bytes);
    length += bytes.length;
    if (packed) {
      view.buffer = 1;
      view.byteOffset = fallbackLength;
      fallbackLength += Math.ceil(view.byteLength / 4) * 4;
    }
    return view;
  });

  const remap = (id) => accessorMap.get(id);
  for (const mesh of gltf.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      if (primitive.indices !== undefined) primitive.indices = remap(primitive.indices);
      for (const key of Object.keys(primitive.attributes)) primitive.attributes[key] = remap(primitive.attributes[key]);
      for (const target of primitive.targets ?? []) for (const key of Object.keys(target)) target[key] = remap(target[key]);
    }
  }
  for (const skin of gltf.skins ?? []) {
    if (skin.inverseBindMatrices !== undefined) skin.inverseBindMatrices = remap(skin.inverseBindMatrices);
  }
  for (const animation of gltf.animations ?? []) {
    for (const sampler of animation.samplers) {
      sampler.input = remap(sampler.input);
      sampler.output = remap(sampler.output);
    }
  }
  for (const accessor of accessors) if (accessor.bufferView !== undefined) accessor.bufferView = viewMap.get(accessor.bufferView);
  for (const image of gltf.images ?? []) if (image.bufferView !== undefined) image.bufferView = viewMap.get(image.bufferView);
  gltf.accessors = accessors;
  gltf.bufferViews = bufferViews;
  gltf.buffers = [{ byteLength: length }];
  if (fallbackLength > 0) gltf.buffers.push({ byteLength: fallbackLength, extensions: { [MESHOPT]: { fallback: true } } });
  return Buffer.concat(chunks);
}

function pack({ from, to, clips, clipsOnly = false }, sourceRoot) {
  const { gltf, binary } = readGlb(join(sourceRoot, from));
  gltf.animations = (gltf.animations ?? []).filter(({ name }) => clips.includes(name));
  if (gltf.animations.length === 0) delete gltf.animations;
  if (clipsOnly) {
    for (const key of ['meshes', 'skins', 'materials', 'textures', 'images', 'samplers']) delete gltf[key];
    for (const node of gltf.nodes) {
      delete node.mesh;
      delete node.skin;
    }
    gltf.extensionsUsed = [MESHOPT, 'KHR_mesh_quantization'];
    gltf.extensionsRequired = gltf.extensionsUsed;
  }
  const packed = compact(gltf, binary);
  writeGlb(join(OUTPUT_ROOT, to), gltf, packed);
  return { to, bytes: packed.length + JSON.stringify(gltf).length };
}

// Leaves each picture in the first bundled model that uses it.
function shareTextures() {
  const world = JSON.parse(readFileSync(join(OUTPUT_ROOT, '../../../src/data/world.json'), 'utf8'));
  const owners = new Map();
  for (const url of [...new Set(Object.values(world.assets))].sort()) {
    const path = join(OUTPUT_ROOT, '../..', url);
    const { gltf, binary } = readGlb(path);
    const drop = new Set();
    for (const material of gltf.materials ?? []) {
      const slot = material.pbrMetallicRoughness?.baseColorTexture;
      if (!slot || slot.extensions) continue;
      const texture = gltf.textures[slot.index];
      const image = texture.extensions?.KHR_texture_basisu?.source ?? texture.source;
      const view = gltf.bufferViews[gltf.images[image].bufferView];
      const start = view.byteOffset ?? 0;
      const hash = createHash('md5').update(binary.subarray(start, start + view.byteLength)).digest('hex');
      if (!owners.has(hash)) owners.set(hash, url);
      if (owners.get(hash) === url) continue;
      material.extras = { ...material.extras, mapFrom: owners.get(hash) };
      delete material.pbrMetallicRoughness.baseColorTexture;
      drop.add(image);
    }
    // Only a model whose every picture is shared elsewhere gets smaller.
    if (drop.size === 0 || drop.size !== gltf.images.length) continue;
    for (const key of ['images', 'textures', 'samplers']) delete gltf[key];
    writeGlb(path, gltf, compact(gltf, binary));
  }
  console.log(`${owners.size} pictures shared by ${Object.keys(world.assets).length} models`);
}

const sourceRoot = process.argv[2];
if (!sourceRoot) {
  console.error('Usage: node tools/pack-models.mjs <path to World of ClaudeCraft public/models>');
  process.exit(1);
}
for (const job of JOBS) {
  const { to, bytes } = pack(job, sourceRoot);
  console.log(`${to} ${Math.round(bytes / 1024)} KB`);
}
shareTextures();
