// Checks the KayKit reference unpacker, GLB packer, and budget/rig validator against bundled game models.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { inspectModel } from '../tools/kaykit/check-model.mjs';
import { packCustomGlb } from '../tools/kaykit/pack-model.mjs';
import { readGlb, unpackGlb } from '../tools/kaykit/unpack-ref.mjs';

test('check-model validates bundled KayKit heroes, skeletons, weapons, props, and custom outlaw', () => {
  const hero = inspectModel('chars/players/mage.glb', { rig: 'hero', kind: 'hero' });
  assert.deepEqual(hero.errors, []);
  assert.equal(hero.boneCount, 23);
  assert.ok(hero.triangles > 5000 && hero.triangles < 10000);

  const outlaw = inspectModel('chars/enemies/outlaw.glb', { rig: 'hero', kind: 'hero' });
  assert.deepEqual(outlaw.errors, []);
  assert.equal(outlaw.boneCount, 23);
  assert.equal(outlaw.primitives, 1);
  assert.ok(outlaw.triangles > 5000 && outlaw.triangles <= 10000);

  const skel = inspectModel('chars/enemies/skeleton_mage.glb', { rig: 'skeleton41', kind: 'skeleton' });
  assert.deepEqual(skel.errors, []);
  assert.equal(skel.boneCount, 41);

  const staff = inspectModel('weapons/staff.glb', { rig: 'static', kind: 'weapon' });
  assert.deepEqual(staff.errors, []);
  assert.equal(staff.boneCount, 0);

  const chest = inspectModel('dungeon/chest.glb', { rig: 'static', kind: 'prop' });
  assert.deepEqual(chest.errors, []);
});

test('unpack-ref decodes meshopt, KTX2 textures, and extras.mapFrom into plain GLBs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kaykit-unpack-'));
  try {
    // 1. Direct KTX2 + meshopt model (KayKit Mage)
    const mageOut = join(dir, 'mage.glb');
    const magePng = join(dir, 'mage.png');
    await unpackGlb('chars/players/mage.glb', mageOut, { pngOut: magePng });
    const { gltf: mage } = readGlb(mageOut);
    assert.ok(!(mage.extensionsUsed ?? []).includes('EXT_meshopt_compression'));
    assert.ok(!(mage.extensionsUsed ?? []).includes('KHR_texture_basisu'));
    assert.equal(mage.images?.[0]?.mimeType, 'image/png');
    assert.ok(statSync(magePng).size > 1000);

    // 2. Shared mapFrom texture model (Dungeon chest borrows texture from barrel_small_stack.glb)
    const chestOut = join(dir, 'chest.glb');
    const chestRes = await unpackGlb('dungeon/chest.glb', chestOut);
    assert.equal(chestRes.hasTexture, true);
    const { gltf: chest } = readGlb(chestOut);
    assert.equal(chest.images?.[0]?.mimeType, 'image/png');
    assert.ok(chest.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture != null);

    // 3. Packed custom KayKit-style model (meshopt + embedded PNG atlas)
    const outlawOut = join(dir, 'outlaw.glb');
    const outlawRes = await unpackGlb('chars/enemies/outlaw.glb', outlawOut);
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
    await unpackGlb('chars/enemies/outlaw.glb', plain);
    const plainSize = statSync(plain).size;

    const mapFrom = '/assets/models/chars/villagers/vale.glb';
    const clipsFrom = '/assets/models/chars/players/hero_clips.glb';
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
