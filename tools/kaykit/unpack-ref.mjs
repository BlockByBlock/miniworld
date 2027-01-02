#!/usr/bin/env node
// Unpacks any bundled game GLB (decoding meshopt, KTX2 Basis textures, and
// extras.mapFrom texture links) into a plain Blender-ready GLB and optional PNG.
//   node tools/kaykit/unpack-ref.mjs <model-path-under-public/assets/models> <out.glb> [--png <out.png>]
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { deflateSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PUBLIC_ROOT = join(REPO_ROOT, 'public');
const MODELS_ROOT = join(PUBLIC_ROOT, 'assets', 'models');
const BASIS_DIR = join(PUBLIC_ROOT, 'basis');

const MESHOPT = 'EXT_meshopt_compression';
const BASISU = 'KHR_texture_basisu';
const C_TF_RGBA32 = 13;

let basisPromise = null;

function loadBasis() {
  if (!basisPromise) {
    basisPromise = (async () => {
      const code = readFileSync(join(BASIS_DIR, 'basis_transcoder.js'), 'utf8');
      const wasmBinary = readFileSync(join(BASIS_DIR, 'basis_transcoder.wasm'));
      const modObj = { exports: {} };
      const sandbox = {
        module: modObj,
        exports: modObj.exports,
        require: createRequire(join(BASIS_DIR, 'basis_transcoder.js')),
        __dirname: BASIS_DIR,
        __filename: join(BASIS_DIR, 'basis_transcoder.js'),
        process, Buffer, console, URL, WebAssembly, TextDecoder, TextEncoder,
        setTimeout, clearTimeout, performance,
      };
      vm.runInNewContext(code, sandbox);
      const factory = sandbox.BASIS || modObj.exports;
      const mod = await factory({ wasmBinary });
      mod.initializeBasis();
      return mod;
    })();
  }
  return basisPromise;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 4, 'ascii');
  const body = Buffer.concat([head.subarray(4), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([head, data, crc]);
}

export function rgbaToPng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const dst = y * (stride + 1);
    raw[dst] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, dst + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function readGlb(filePath) {
  const file = readFileSync(filePath);
  const jsonLength = file.readUInt32LE(12);
  return {
    gltf: JSON.parse(file.toString('utf8', 20, 20 + jsonLength)),
    binary: file.subarray(20 + jsonLength + 8),
  };
}

function pad4(buf, fill) {
  const extra = (4 - (buf.length % 4)) % 4;
  return extra ? Buffer.concat([buf, Buffer.alloc(extra, fill)]) : buf;
}

export function writeGlb(filePath, gltf, binary) {
  const json = pad4(Buffer.from(JSON.stringify(gltf)), 0x20);
  const bin = pad4(binary, 0);
  const header = Buffer.alloc(20);
  header.write('glTF', 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + bin.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.write('JSON', 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.write('BIN\0', 4);
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, Buffer.concat([header, json, binHeader, bin]));
}

let cachedAssetMap = null;
function assetMap() {
  if (!cachedAssetMap) {
    cachedAssetMap = JSON.parse(readFileSync(join(REPO_ROOT, 'src', 'data', 'assets.json'), 'utf8'));
  }
  return cachedAssetMap;
}

export function resolveModelPath(input) {
  if (isAbsolute(input) && existsSync(input)) return input;
  const fromKey = assetMap()[input];
  const normalized = fromKey ?? input;
  for (const candidate of [
    resolve(REPO_ROOT, normalized),
    join(PUBLIC_ROOT, normalized.replace(/^\/+/, '')),
    join(MODELS_ROOT, normalized.replace(/^\/+/, '')),
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`Model not found: ${input}`);
}

async function decodeKtx2ToPng(ktx2Bytes) {
  const basis = await loadBasis();
  const file = new basis.KTX2File(new Uint8Array(ktx2Bytes));
  if (!file.isValid()) {
    file.delete();
    throw new Error('Invalid KTX2 image payload');
  }
  const width = file.getWidth();
  const height = file.getHeight();
  if (!file.startTranscoding()) {
    file.close();
    file.delete();
    throw new Error('KTX2 startTranscoding failed');
  }
  const dstSize = file.getImageTranscodedSizeInBytes(0, 0, 0, C_TF_RGBA32);
  const rgba = new Uint8Array(dstSize);
  if (!file.transcodeImage(rgba, 0, 0, 0, C_TF_RGBA32, 0, -1, -1)) {
    file.close();
    file.delete();
    throw new Error('KTX2 transcodeImage failed');
  }
  file.close();
  file.delete();
  return { width, height, png: rgbaToPng(width, height, rgba) };
}

async function extractFirstImageAsPng(glbPath) {
  const { gltf, binary } = readGlb(glbPath);
  const image = gltf.images?.[0];
  if (!image || image.bufferView == null) return null;
  const view = gltf.bufferViews[image.bufferView];
  const raw = binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  if (image.mimeType === 'image/ktx2') {
    const { png } = await decodeKtx2ToPng(raw);
    return { name: image.name || 'shared_texture', png };
  }
  return { name: image.name || 'shared_texture', png: Buffer.from(raw) };
}

// Decodes meshopt buffer views, converts KTX2 images to PNG, and inlines
// extras.mapFrom textures so Blender can import any bundled game model cleanly.
export async function unpackGlb(inputPath, outPath, { pngOut = null } = {}) {
  await MeshoptDecoder.ready;
  const srcPath = resolveModelPath(inputPath);
  const { gltf, binary } = readGlb(srcPath);

  const chunks = [];
  let offset = 0;
  const appendChunk = (bytes) => {
    const aligned = pad4(Buffer.from(bytes), 0);
    const start = offset;
    chunks.push(aligned);
    offset += aligned.length;
    return { byteOffset: start, byteLength: bytes.length };
  };

  // 1. Decode all existing bufferViews (decompressing meshopt views in place).
  const newViews = [];
  for (const view of gltf.bufferViews ?? []) {
    const ext = view.extensions?.[MESHOPT];
    if (ext) {
      const srcOff = ext.byteOffset ?? 0;
      const compressed = binary.subarray(srcOff, srcOff + ext.byteLength);
      const out = new Uint8Array(ext.count * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, compressed, ext.mode, ext.filter);
      const placed = appendChunk(out);
      const clean = { buffer: 0, ...placed };
      if (view.byteStride != null) clean.byteStride = view.byteStride;
      if (view.target != null) clean.target = view.target;
      newViews.push(clean);
    } else {
      const srcOff = view.byteOffset ?? 0;
      const raw = binary.subarray(srcOff, srcOff + view.byteLength);
      const placed = appendChunk(raw);
      const clean = { buffer: 0, ...placed };
      if (view.byteStride != null) clean.byteStride = view.byteStride;
      if (view.target != null) clean.target = view.target;
      newViews.push(clean);
    }
  }
  gltf.bufferViews = newViews;

  // 2. Transcode embedded KTX2 images to PNG and update texture references.
  let firstPng = null;
  for (const image of gltf.images ?? []) {
    if (image.bufferView == null) continue;
    const view = gltf.bufferViews[image.bufferView];
    const raw = Buffer.concat(chunks).subarray(view.byteOffset, view.byteOffset + view.byteLength);
    if (image.mimeType === 'image/ktx2') {
      const { png } = await decodeKtx2ToPng(raw);
      const placed = appendChunk(png);
      gltf.bufferViews[image.bufferView] = { buffer: 0, ...placed };
      image.mimeType = 'image/png';
      if (!firstPng) firstPng = png;
    } else if (!firstPng && image.mimeType === 'image/png') {
      firstPng = Buffer.from(raw);
    }
  }

  for (const texture of gltf.textures ?? []) {
    const ext = texture.extensions?.[BASISU];
    if (ext && ext.source != null) texture.source = ext.source;
    if (texture.extensions) {
      delete texture.extensions[BASISU];
      if (Object.keys(texture.extensions).length === 0) delete texture.extensions;
    }
  }

  // 3. Inline shared textures referenced via material.extras.mapFrom.
  const sharedByLender = new Map();
  for (const mat of gltf.materials ?? []) {
    const lender = mat.extras?.mapFrom;
    if (!lender) continue;
    const pbr = mat.pbrMetallicRoughness ?? (mat.pbrMetallicRoughness = {});
    if (pbr.baseColorTexture) continue;
    let texIdx = sharedByLender.get(lender);
    if (texIdx == null) {
      const extracted = await extractFirstImageAsPng(resolveModelPath(lender));
      if (extracted) {
        const placed = appendChunk(extracted.png);
        const bvIdx = gltf.bufferViews.length;
        gltf.bufferViews.push({ buffer: 0, ...placed });
        gltf.images = gltf.images ?? [];
        const imgIdx = gltf.images.length;
        gltf.images.push({ name: extracted.name, mimeType: 'image/png', bufferView: bvIdx });
        gltf.textures = gltf.textures ?? [];
        texIdx = gltf.textures.length;
        gltf.textures.push({ source: imgIdx });
        sharedByLender.set(lender, texIdx);
        if (!firstPng) firstPng = extracted.png;
      }
    }
    if (texIdx != null) pbr.baseColorTexture = { index: texIdx };
  }

  // 4. Clean up decoded extension declarations and update single binary buffer size.
  for (const key of ['extensionsUsed', 'extensionsRequired']) {
    if (!gltf[key]) continue;
    gltf[key] = gltf[key].filter((name) => name !== MESHOPT && name !== BASISU);
    if (gltf[key].length === 0) delete gltf[key];
  }
  const mergedBin = Buffer.concat(chunks);
  gltf.buffers = [{ byteLength: mergedBin.length }];

  writeGlb(outPath, gltf, mergedBin);
  if (pngOut && firstPng) {
    mkdirSync(dirname(pngOut), { recursive: true });
    writeFileSync(pngOut, firstPng);
  }
  return { srcPath, outPath, bytes: mergedBin.length, hasTexture: Boolean(firstPng) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let pngOut = null;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--png') pngOut = args[++i];
    else positional.push(args[i]);
  }
  const [input, output] = positional;
  if (!input || !output) {
    console.error('Usage: node tools/kaykit/unpack-ref.mjs <model> <out.glb> [--png <out.png>]');
    process.exit(1);
  }
  const result = await unpackGlb(input, output, { pngOut });
  console.log(`Unpacked ${result.srcPath} -> ${result.outPath} (${(result.bytes / 1024).toFixed(1)} KB bin, tex=${result.hasTexture})`);
}
