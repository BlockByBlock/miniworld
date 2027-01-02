// Checks the KayKit reference unpacker, GLB packer, modular character assembler, and budget/rig validator.
import { strict as assert } from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { inspectModel } from '../tools/kaykit/check-model.mjs';
import { packCustomGlb } from '../tools/kaykit/pack-model.mjs';
import { readGlb, unpackGlb } from '../tools/kaykit/unpack-ref.mjs';

test('check-model validates bundled KayKit heroes, skeletons, weapons, props, and custom outlaw', () => {
  const hero = inspectModel('shared/heroes/mage.glb', { rig: 'hero', kind: 'hero' });
  assert.deepEqual(hero.errors, []);
  assert.equal(hero.boneCount, 23);
  assert.ok(hero.triangles > 5000 && hero.triangles < 10000);

  const outlaw = inspectModel('creatures/raiders/outlaw.glb', { rig: 'hero', kind: 'hero' });
  assert.deepEqual(outlaw.errors, []);
  assert.equal(outlaw.boneCount, 23);
  assert.equal(outlaw.primitives, 1);
  assert.ok(outlaw.triangles > 5000 && outlaw.triangles <= 10000);

  const skel = inspectModel('creatures/undead/skeleton_mage.glb', { rig: 'skeleton41', kind: 'skeleton' });
  assert.deepEqual(skel.errors, []);
  assert.equal(skel.boneCount, 41);

  const staff = inspectModel('shared/weapons/staff.glb', { rig: 'static', kind: 'weapon' });
  assert.deepEqual(staff.errors, []);
  assert.equal(staff.boneCount, 0);

  const chest = inspectModel('shared/props/chest.glb', { rig: 'static', kind: 'prop' });
  assert.deepEqual(chest.errors, []);
});

test('unpack-ref decodes meshopt, KTX2 textures, and extras.mapFrom into plain GLBs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kaykit-unpack-'));
  try {
    // 1. Direct KTX2 + meshopt model (KayKit Mage)
    const mageOut = join(dir, 'mage.glb');
    const magePng = join(dir, 'mage.png');
    await unpackGlb('shared/heroes/mage.glb', mageOut, { pngOut: magePng });
    const { gltf: mage } = readGlb(mageOut);
    assert.ok(!(mage.extensionsUsed ?? []).includes('EXT_meshopt_compression'));
    assert.ok(!(mage.extensionsUsed ?? []).includes('KHR_texture_basisu'));
    assert.equal(mage.images?.[0]?.mimeType, 'image/png');
    assert.ok(statSync(magePng).size > 1000);

    // 2. Shared mapFrom texture model (Dungeon chest borrows texture from barrel_small_stack.glb)
    const chestOut = join(dir, 'chest.glb');
    const chestRes = await unpackGlb('shared/props/chest.glb', chestOut);
    assert.equal(chestRes.hasTexture, true);
    const { gltf: chest } = readGlb(chestOut);
    assert.equal(chest.images?.[0]?.mimeType, 'image/png');
    assert.ok(chest.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture != null);

    // 3. Packed custom KayKit-style model (meshopt + embedded PNG atlas)
    const outlawOut = join(dir, 'outlaw.glb');
    const outlawRes = await unpackGlb('creatures/raiders/outlaw.glb', outlawOut);
    assert.equal(outlawRes.hasTexture, true);
    const { gltf: outlaw } = readGlb(outlawOut);
    assert.ok(!(outlaw.extensionsUsed ?? []).includes('EXT_meshopt_compression'));
    assert.equal(outlaw.images?.[0]?.mimeType, 'image/png');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pack-model links shared mapFrom/clipsFrom and compacts dropped image buffers', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kaykit-pack-test-'));
  try {
    const plain = join(dir, 'plain.glb');
    const packed = join(dir, 'packed.glb');
    await unpackGlb('creatures/raiders/outlaw.glb', plain);
    const plainSize = statSync(plain).size;

    const mapFrom = '/assets/models/shared/villagers/vale.glb';
    const clipsFrom = '/assets/models/shared/heroes/hero_clips.glb';
    const res = packCustomGlb(plain, packed, { mapFrom, clipsFrom });
    assert.ok(res.bytes < plainSize, 'stripping embedded image should shrink packed GLB');

    const { gltf } = readGlb(packed);
    assert.equal(gltf.images, undefined);
    assert.equal(gltf.textures, undefined);
    assert.equal(gltf.materials?.[0]?.extras?.mapFrom, mapFrom);
    assert.equal(gltf.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture, undefined);
    assert.equal(gltf.asset?.extras?.clipsFrom, clipsFrom);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('modular assembler lists swappable parts, validates recipes, and catches conflicts', () => {
  const catalog = JSON.parse(execFileSync('python3', ['tools/kaykit/assemble.py', '--list-parts'], { encoding: 'utf8' }));
  for (const slot of ['base', 'hair', 'headgear', 'facewear', 'torso', 'arms', 'legs', 'shoulders', 'waist', 'hips', 'back', 'weapon']) {
    assert.ok(Array.isArray(catalog[slot]) && catalog[slot].length > 0, `slot '${slot}' should expose modular parts`);
  }

  for (const [file, expectedHair, expectedZones] of [
    ['tools/kaykit/recipes/outlaw.json', 'hat', ['mouth', 'nose']],
    ['tools/kaykit/recipes/town_guard.json', 'hidden', ['brows', 'ears']],
    ['tools/kaykit/recipes/herbalist.json', 'hooded', ['ears', 'thighs']],
    ['tools/kaykit/recipes/blacksmith.json', 'full', []],
    ['tools/kaykit/recipes/apprentice.json', 'hat', []],
  ]) {
    const res = JSON.parse(execFileSync('python3', ['tools/kaykit/assemble.py', '--recipe', file, '--validate'], { encoding: 'utf8' }));
    assert.equal(res.valid, true, `${file} should validate cleanly`);
    assert.equal(res.hair_mode, expectedHair);
    assert.deepEqual(res.hidden_zones, expectedZones);
    assert.ok(res.clearance.waist_r > 0, `${file} should propagate outerwear waist clearance`);
  }

  // Conflicting headgear must be rejected
  const conflict = spawnSync('python3', [
    'tools/kaykit/assemble.py', '--recipe', 'tools/kaykit/recipes/outlaw.json',
    '--set', 'headgear=slouch_hat,wizard_hat', '--validate',
  ], { encoding: 'utf8' });
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stdout, /conflicts with/);

  // Unknown part ID must be rejected
  const badPart = spawnSync('python3', [
    'tools/kaykit/assemble.py', '--recipe', 'tools/kaykit/recipes/outlaw.json',
    '--set', 'torso=nonexistent_armor', '--validate',
  ], { encoding: 'utf8' });
  assert.notEqual(badPart.status, 0);
  assert.match(badPart.stdout, /Unknown part/);
});
