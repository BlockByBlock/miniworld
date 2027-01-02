#!/usr/bin/env node
// Packs a custom Blender GLB for public/assets/models/: optionally links a shared
// palette via extras.mapFrom (dropping the duplicate embedded image), links clips
// via extras.clipsFrom, compacts unused buffer views, and runs meshopt compression
// when --compress is passed (using gltf-transform if installed).
//   node tools/kaykit/pack-model.mjs <in.glb> <out.glb> [--map-from /assets/models/...] [--clips-from /assets/models/...] [--compress]
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlb, writeGlb } from './unpack-ref.mjs';

const MESHOPT = 'EXT_meshopt_compression';

function compactBuffers(gltf, binary) {
  const usedViews = new Set();
  for (const acc of gltf.accessors ?? []) {
    if (acc.bufferView != null) usedViews.add(acc.bufferView);
    if (acc.sparse?.indices?.bufferView != null) usedViews.add(acc.sparse.indices.bufferView);
    if (acc.sparse?.values?.bufferView != null) usedViews.add(acc.sparse.values.bufferView);
  }
  for (const img of gltf.images ?? []) {
    if (img.bufferView != null) usedViews.add(img.bufferView);
  }

  const remap = new Map();
  const newViews = [];
  const chunks = [];
  let offset = 0;

  for (const oldIdx of [...usedViews].sort((a, b) => a - b)) {
    const view = gltf.bufferViews[oldIdx];
    const ext = view.extensions?.[MESHOPT];
    const srcOff = ext ? (ext.byteOffset ?? 0) : (view.byteOffset ?? 0);
    const srcLen = ext ? ext.byteLength : view.byteLength;
    const raw = binary.subarray(srcOff, srcOff + srcLen);
    const pad = (4 - (raw.length % 4)) % 4;
    const padded = pad ? Buffer.concat([raw, Buffer.alloc(pad)]) : Buffer.from(raw);
    const copy = structuredClone(view);
    if (copy.extensions?.[MESHOPT]) copy.extensions[MESHOPT].byteOffset = offset;
    else copy.byteOffset = offset;
    remap.set(oldIdx, newViews.length);
    newViews.push(copy);
    chunks.push(padded);
    offset += padded.length;
  }

  for (const acc of gltf.accessors ?? []) {
    if (acc.bufferView != null) acc.bufferView = remap.get(acc.bufferView);
    if (acc.sparse?.indices?.bufferView != null) acc.sparse.indices.bufferView = remap.get(acc.sparse.indices.bufferView);
    if (acc.sparse?.values?.bufferView != null) acc.sparse.values.bufferView = remap.get(acc.sparse.values.bufferView);
  }
  for (const img of gltf.images ?? []) {
    if (img.bufferView != null) img.bufferView = remap.get(img.bufferView);
  }

  gltf.bufferViews = newViews;
  const merged = Buffer.concat(chunks);
  gltf.buffers = [{ byteLength: merged.length }];
  return merged;
}

export function packCustomGlb(inPath, outPath, { mapFrom = null, clipsFrom = null, compress = false, gltfTransformBin = null } = {}) {
  const src = resolve(inPath);
  const dst = resolve(outPath);
  let workingIn = src;
  let tmpDir = null;

  try {
    if (compress) {
      tmpDir = mkdtempSync(join(tmpdir(), 'kaykit-pack-'));
      const compressed = join(tmpDir, 'meshopt.glb');
      const cmd = gltfTransformBin || process.env.GLTF_TRANSFORM_BIN || 'gltf-transform';
      const run = spawnSync(cmd, ['optimize', src, compressed, '--compress', 'meshopt', '--texture-compress', 'false'], {
        encoding: 'utf8',
      });
      if (run.status !== 0) {
        throw new Error(`meshopt compression failed (${cmd}): ${run.stderr || run.stdout || run.error?.message}`);
      }
      workingIn = compressed;
    }

    const { gltf, binary } = readGlb(workingIn);

    if (mapFrom) {
      for (const mat of gltf.materials ?? []) {
        if (!mat.pbrMetallicRoughness?.baseColorTexture) continue;
        delete mat.pbrMetallicRoughness.baseColorTexture;
        mat.extras = { ...(mat.extras ?? {}), mapFrom };
      }
      delete gltf.textures;
      delete gltf.images;
      delete gltf.samplers;
    }

    if (clipsFrom) {
      gltf.asset = { ...(gltf.asset ?? { version: '2.0' }), extras: { ...(gltf.asset?.extras ?? {}), clipsFrom } };
    }

    const compacted = compactBuffers(gltf, binary);
    writeGlb(dst, gltf, compacted);
    return { src, dst, bytes: statSync(dst).size };
  } finally {
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let mapFrom = null;
  let clipsFrom = null;
  let compress = false;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--map-from') mapFrom = args[++i];
    else if (args[i] === '--clips-from') clipsFrom = args[++i];
    else if (args[i] === '--compress') compress = true;
    else positional.push(args[i]);
  }
  const [input, output] = positional;
  if (!input || !output) {
    console.error('Usage: node tools/kaykit/pack-model.mjs <in.glb> <out.glb> [--map-from /assets/models/...] [--clips-from /assets/models/...] [--compress]');
    process.exit(1);
  }
  const res = packCustomGlb(input, output, { mapFrom, clipsFrom, compress });
  console.log(`Packed ${res.src} -> ${res.dst} (${(res.bytes / 1024).toFixed(1)} KB)`);
}
