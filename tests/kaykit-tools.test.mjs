// Checks the KayKit reference unpacker and GLB budget/rig validator against bundled game models.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { inspectModel } from '../tools/kaykit/check-model.mjs';
import { readGlb, unpackGlb } from '../tools/kaykit/unpack-ref.mjs';

test('check-model validates bundled KayKit heroes, skeletons, weapons, and props', () => {
  const hero = inspectModel('chars/players/mage.glb', { rig: 'hero', kind: 'hero' });
  assert.deepEqual(hero.errors, []);
  assert.equal(hero.boneCount, 23);
  assert.ok(hero.triangles > 5000 && hero.triangles < 10000);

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
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
