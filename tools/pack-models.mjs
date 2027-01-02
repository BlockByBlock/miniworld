// Rebuilds the bundled hero, beast, and scenery models from a World of
// ClaudeCraft checkout, keeping only what this game uses.
//
//   node tools/pack-models.mjs <path to its public/models> [names of single models]
//
// Every KayKit adventurer has the same skeleton and the same clips, so the
// clips are stored once in hero_clips.glb and stripped from each character.
// Likewise every prop in a KayKit pack uses the same picture, so one model keeps
// it and the others name that model in `extras.mapFrom`. Skeletons that move alike
// share clips the same way, through `clipsFrom`. linkSharedParts() in src/models.js
// joins everything again.

import { createHash } from 'node:crypto';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUTPUT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets', 'models');
const MESHOPT = 'EXT_meshopt_compression';

const HERO_CLIPS = [
  'Death_A', 'Hit_A', 'Idle', 'Running_A', 'Walking_A',
  '1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal', '2H_Melee_Attack_Chop',
  'Block', 'Shield_Bash', 'Punch_A',
  'Dualwield_Melee_Attack_Chop', '2H_Ranged_Shoot', 'Spellcast_Raise', 'Spellcast_Shoot', 'Spellcasting', 'Cheer',
];
const ENEMY_CLIPS = [
  'Death_A', 'Hit_A', 'Idle', 'Idle_Combat', 'Running_A', 'Walking_A',
  '1H_Melee_Attack_Chop', '2H_Melee_Attack_Chop', 'Spellcast_Raise',
];
// Quaternius's monsters come in three builds, each with its own clip names.
const FLYER_CLIPS = ['Death', 'Fast_Flying', 'Flying_Idle', 'Headbutt', 'HitReact', 'Punch'];
const WALKER_CLIPS = ['Death', 'HitReact', 'Idle', 'Jump', 'Jump_Idle', 'Jump_Land', 'Punch', 'Run', 'Walk', 'Weapon'];
const SPIDER_CLIPS = ['Spider_Attack', 'Spider_Death', 'Spider_Idle', 'Spider_Jump', 'Spider_Walk'];
const BEAST_CLIPS = ['Attack', 'Attack_Headbutt', 'Death', 'Gallop', 'Idle_HitReact_Left', 'Walk', 'Idle_2', 'Idle'];

const JOBS = [
  { from: 'chars/players/knight.glb', to: 'shared/heroes/hero_clips.glb', clips: HERO_CLIPS, clipsOnly: true },
  ...['knight', 'ranger', 'rogue', 'rogue_hooded', 'mage', 'barbarian', 'druid'].map((name) => ({
    from: `chars/players/${name}.glb`, to: `shared/heroes/${name}.glb`, clips: [],
  })),
  ...['mage', 'warrior', 'golem'].map((name) => ({
    from: `chars/enemies/skeleton_${name}.glb`, to: `creatures/undead/skeleton_${name}.glb`, clips: ENEMY_CLIPS,
  })),
  // These two move exactly as the other two do.
  ...[['minion', 'mage'], ['rogue', 'warrior']].map(([name, twin]) => ({
    from: `chars/enemies/skeleton_${name}.glb`, to: `creatures/undead/skeleton_${name}.glb`, clips: [], clipsFrom: `creatures/undead/skeleton_${twin}.glb`,
  })),
  { from: 'creatures/ghost.glb', to: 'creatures/undead/ghost.glb', clips: FLYER_CLIPS },
  ...['demon', 'glubevolved', 'tribal', 'dragonevolved'].map((name) => ({
    from: `creatures/${name}.glb`, to: `creatures/monsters/${name}.glb`, clips: FLYER_CLIPS,
  })),
  ...['demonalt', 'frog', 'orc'].map((name) => ({
    from: `creatures/${name}.glb`, to: `creatures/monsters/${name}.glb`, clips: WALKER_CLIPS,
  })),
  { from: 'creatures/spider.glb', to: 'creatures/monsters/spider.glb', clips: SPIDER_CLIPS },
  { from: 'creatures/goblin.glb', to: 'creatures/monsters/goblin.glb', clips: ['Attack', 'Death', 'HitRecieve', 'Idle', 'Jump', 'Run', 'Walk'] },
  { from: 'creatures/crabenemy.glb', to: 'creatures/monsters/crabenemy.glb', clips: ['Bite_Front', 'Bite_InPlace', 'Death', 'HitRecieve', 'Idle', 'Jump', 'Walk'] },
  { from: 'creatures/velociraptor.glb', to: 'creatures/monsters/velociraptor.glb', clips: ['Velociraptor_Attack', 'Velociraptor_Death', 'Velociraptor_Idle', 'Velociraptor_Jump', 'Velociraptor_Run', 'Velociraptor_Walk'] },
  { from: 'creatures/wolf.glb', to: 'shared/beasts/wolf.glb', clips: BEAST_CLIPS },
  { from: 'creatures/bull.glb', to: 'shared/beasts/bull.glb', clips: BEAST_CLIPS },
  { from: 'creatures/stag.glb', to: 'shared/beasts/stag.glb', clips: BEAST_CLIPS },
  ...['manta_ray', 'shark', 'dolphin'].map((name) => ({
    from: `biome/sea_${name}.glb`, to: `shared/beasts/sea_${name}.glb`, clips: ['Swim'],
  })),
  ...['axe_2handed', 'crossbow_2handed', 'staff', 'shield_square', 'skeleton_staff', 'skeleton_axe'].map((name) => ({
    from: `weapons/${name}.glb`, to: `shared/weapons/${name}.glb`, clips: [],
  })),
  ...['tree_pine_orange_large', 'tree_pine_yellow_large', 'tree_pine_yellow_medium', 'tree_dead_large'].map((name) => ({
    from: `dungeon/${name}.glb`, to: `themes/forest/${name}.glb`, clips: [],
  })),
  ...['pumpkin_orange', 'pumpkin_orange_jackolantern', 'post_lantern', 'scarecrow', 'haybale'].map((name) => ({
    from: `dungeon/${name}.glb`, to: `themes/village/${name}.glb`, clips: [],
  })),
  { from: 'dungeon/chest_mimic.glb', to: 'creatures/monsters/chest_mimic.glb', clips: [] },
  ...[
    'bookcase_double', 'gravestone', 'grave_a', 'shrine_candles', 'plaque_candles', 'post_skull', 'ribcage',
    'banner_patternc_blue', 'banner_patterna_white', 'banner_shield_red', 'sword_shield',
    'coin_stack_large', 'rocks_gold', 'keg_decorated',
    'floor_tile_big_spikes', 'floor_tile_big_grate', 'stairs_wide', 'pillar_decorated',
    'table_long_decorated_a', 'shelf_small_candles', 'floor_dirt_grave',
  ].map((name) => ({ from: `dungeon/${name}.glb`, to: `themes/crypt/${name}.glb`, clips: [] })),
  ...['mushroom', 'rock_1', 'rock_2', 'rock_3'].map((name) => ({
    from: `foliage/${name}.glb`, to: `themes/forest/${name}.glb`, clips: [],
  })),
  ...['hexr_windmill', 'hexr_church'].map((name) => ({
    from: `biome/${name}.glb`, to: `themes/village/${name}.glb`, clips: [],
  })),
  ...['camp_tent', 'camp_fire_pit', 'camp_signpost', 'camp_bedroll'].map((name) => ({
    from: `biome/${name}.glb`, to: `themes/forest/${name}.glb`, clips: [],
  })),
  ...[
    'beach_palm_1', 'beach_palm_2', 'beach_palm_3', 'beach_rock_sand_a', 'beach_rock_sand_b', 'beach_rock_sand_c',
    'beach_dock', 'beach_dock_broken', 'beach_cannon', 'beach_anchor', 'beach_house', 'beach_ship', 'hex_ship_blue',
  ].map((name) => ({ from: `biome/${name}.glb`, to: `themes/shore/${name}.glb`, clips: [] })),
  { from: 'props/rowboat.glb', to: 'themes/shore/rowboat.glb', clips: [] },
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

const COMPONENTS = { SCALAR: 1, VEC3: 3, VEC4: 4 };
const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5126: Float32Array };

function readAccessor(gltf, binary, id) {
  const { bufferView, byteOffset = 0, componentType, count, type } = gltf.accessors[id];
  const view = gltf.bufferViews[bufferView];
  const packed = view.extensions?.[MESHOPT];
  let bytes;
  if (packed) {
    bytes = new Uint8Array(packed.count * packed.byteStride);
    const source = binary.subarray(packed.byteOffset ?? 0, (packed.byteOffset ?? 0) + packed.byteLength);
    MeshoptDecoder.decodeGltfBuffer(bytes, packed.count, packed.byteStride, source, packed.mode, packed.filter);
  } else {
    bytes = new Uint8Array(binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
  }
  const width = COMPONENTS[type];
  const stride = (view.byteStride ?? packed?.byteStride ?? 0) || width * ARRAYS[componentType].BYTES_PER_ELEMENT;
  return Array.from({ length: count }, (_, at) => [...new ARRAYS[componentType](bytes.buffer.slice(
    byteOffset + at * stride, byteOffset + at * stride + width * ARRAYS[componentType].BYTES_PER_ELEMENT,
  ))]);
}

// Clips describe every bone three times over, even the ones that hold still, and
// each track costs a few hundred bytes of description. Drops tracks that move no
// skin, and those that only repeat the pose the model already stands in.
function dropStillTracks(gltf, binary) {
  const moving = new Set((gltf.skins ?? []).flatMap(({ joints }) => joints));
  const parents = new Map();
  gltf.nodes.forEach(({ children = [] }, id) => children.forEach((child) => parents.set(child, id)));
  for (const id of [...moving]) for (let at = parents.get(id); at !== undefined; at = parents.get(at)) moving.add(at);
  gltf.nodes.forEach(({ mesh }, id) => { if (mesh !== undefined) moving.add(id); });
  const rest = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
  let dropped = 0;
  for (const animation of gltf.animations ?? []) {
    animation.channels = animation.channels.filter(({ sampler, target }) => {
      if (moving.size > 0 && !moving.has(target.node)) { dropped += 1; return false; }
      const accessor = gltf.accessors[animation.samplers[sampler].output];
      const scale = accessor.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[accessor.componentType] : 1;
      const pose = gltf.nodes[target.node][target.path] ?? rest[target.path];
      const still = readAccessor(gltf, binary, animation.samplers[sampler].output)
        .every((key) => key.every((value, axis) => Math.abs(value / scale - pose[axis]) < 5e-4));
      if (still) dropped += 1;
      return !still;
    });
    const used = [...new Set(animation.channels.map(({ sampler }) => sampler))];
    animation.samplers = used.map((id) => animation.samplers[id]);
    for (const channel of animation.channels) channel.sampler = used.indexOf(channel.sampler);
  }
  return dropped;
}

function pack({ from, to, clips, clipsOnly = false, clipsFrom }, sourceRoot) {
  const { gltf, binary } = readGlb(join(sourceRoot, from));
  gltf.animations = (gltf.animations ?? []).filter(({ name }) => clips.includes(name));
  if (gltf.animations.length === 0) delete gltf.animations;
  if (clipsFrom) gltf.asset.extras = { ...gltf.asset.extras, clipsFrom: `/assets/models/${clipsFrom}` };
  dropStillTracks(gltf, binary);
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
  const models = JSON.parse(readFileSync(join(OUTPUT_ROOT, '../../../src/data/assets.json'), 'utf8'));
  const owners = new Map();
  for (const url of [...new Set(Object.values(models))].sort()) {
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
    if (gltf.images && drop.size !== gltf.images.length) continue;
    // Without pictures, a model must not ask the viewer to read them.
    if (!gltf.images && !gltf.extensionsUsed?.includes('KHR_texture_basisu')) continue;
    for (const key of ['images', 'textures', 'samplers']) delete gltf[key];
    for (const key of ['extensionsUsed', 'extensionsRequired']) {
      gltf[key] = gltf[key]?.filter((name) => name !== 'KHR_texture_basisu');
    }
    writeGlb(path, gltf, compact(gltf, binary));
  }
  console.log(`${owners.size} pictures shared by ${Object.keys(models).length} models`);
}

const [sourceRoot, ...only] = process.argv.slice(2);
if (!sourceRoot) {
  console.error('Usage: node tools/pack-models.mjs <path to World of ClaudeCraft public/models> [names of single models]');
  process.exit(1);
}
await MeshoptDecoder.ready;
for (const job of JOBS.filter(({ to }) => only.length === 0 || only.includes(basename(to, '.glb')))) {
  const { to, bytes } = pack(job, sourceRoot);
  console.log(`${to} ${Math.round(bytes / 1024)} KB`);
}
shareTextures();
