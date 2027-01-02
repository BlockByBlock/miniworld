#!/usr/bin/env node
// Validates a GLB against Forgotten Crypt's performance budget and KayKit rig/material rules.
//   node tools/kaykit/check-model.mjs <model.glb> [--rig hero|skeleton23|skeleton41|static] [--kind hero|skeleton|weapon|prop|building]
import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PERFORMANCE_BUDGET } from '../../src/optimization-contracts.js';
import { readGlb, resolveModelPath } from './unpack-ref.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const RIG_REFS = {
  hero: 'shared/heroes/mage.glb',
  skeleton23: 'creatures/undead/skeleton_warrior.glb',
  skeleton41: 'creatures/undead/skeleton_mage.glb',
};

const TRI_GUIDES = {
  hero: [4500, 9200],
  skeleton: [4000, 8000],
  weapon: [150, 1600],
  prop: [40, 2500],
  building: [500, 4200],
};

function bonesOf(gltf) {
  const skin = gltf.skins?.[0];
  if (!skin) return [];
  return skin.joints.map((idx) => gltf.nodes[idx]?.name ?? '').sort();
}

export function inspectModel(filePath, { rig = 'hero', kind = null } = {}) {
  const fullPath = resolveModelPath(filePath);
  const bytes = statSync(fullPath).size;
  const { gltf } = readGlb(fullPath);

  let triangles = 0;
  let primitives = 0;
  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      primitives++;
      if (prim.indices != null) {
        triangles += Math.floor((gltf.accessors[prim.indices]?.count ?? 0) / 3);
      } else if (prim.attributes?.POSITION != null) {
        triangles += Math.floor((gltf.accessors[prim.attributes.POSITION]?.count ?? 0) / 3);
      }
    }
  }

  const materials = (gltf.materials ?? []).map((mat) => ({
    name: mat.name ?? '(unnamed)',
    roughness: mat.pbrMetallicRoughness?.roughnessFactor,
    metallic: mat.pbrMetallicRoughness?.metallicFactor,
    mapFrom: mat.extras?.mapFrom ?? null,
    emissive: Boolean(mat.emissiveFactor?.some((v) => v > 0)),
  }));
  const images = (gltf.images ?? []).map((im) => ({ name: im.name ?? '', mimeType: im.mimeType ?? '' }));
  const bones = bonesOf(gltf);

  const errors = [];
  const warnings = [];

  if (bytes > PERFORMANCE_BUDGET.maxSingleAssetBytes) {
    errors.push(`File size ${(bytes / 1024).toFixed(1)} KB exceeds maxSingleAssetBytes (${PERFORMANCE_BUDGET.maxSingleAssetBytes / 1024} KB)`);
  }
  if (triangles > PERFORMANCE_BUDGET.maxSingleModelTriangles) {
    errors.push(`Triangles ${triangles} exceed maxSingleModelTriangles (${PERFORMANCE_BUDGET.maxSingleModelTriangles})`);
  }
  if (triangles === 0) errors.push('Model has 0 triangles');

  if (rig === 'static') {
    if (bones.length > 0) warnings.push(`Expected static model, found ${bones.length} skin joints`);
  } else if (RIG_REFS[rig]) {
    const refPath = resolve(REPO_ROOT, 'public/assets/models', RIG_REFS[rig]);
    const refBones = bonesOf(readGlb(refPath).gltf);
    if (bones.length !== refBones.length || bones.some((b, i) => b !== refBones[i])) {
      errors.push(`Skeleton mismatch vs ${RIG_REFS[rig]}: got ${bones.length} joints, expected ${refBones.length}`);
    }
  }

  for (const mat of materials) {
    if (mat.metallic != null && mat.metallic > 0.15) {
      warnings.push(`Material "${mat.name}" has metallic=${mat.metallic}; KayKit models keep metallic=0`);
    }
    if (!mat.emissive && mat.roughness != null && (mat.roughness < 0.35 || mat.roughness > 0.75)) {
      warnings.push(`Material "${mat.name}" has roughness=${mat.roughness}; KayKit models use 0.45-0.60 (0.50 for characters/weapons)`);
    }
  }
  if (primitives > 2 && rig === 'hero') {
    warnings.push(`Model has ${primitives} primitives (draw calls); custom hero models should merge to 1 (or 2 with Glow)`);
  }
  if (kind && TRI_GUIDES[kind]) {
    const [lo, hi] = TRI_GUIDES[kind];
    if (triangles < lo || triangles > hi) {
      warnings.push(`Triangles ${triangles} sit outside typical KayKit ${kind} range (${lo}-${hi})`);
    }
  }

  return { fullPath, bytes, triangles, primitives, materials, images, boneCount: bones.length, errors, warnings };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let rig = 'hero';
  let kind = null;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--rig') rig = args[++i];
    else if (args[i] === '--kind') kind = args[++i];
    else positional.push(args[i]);
  }
  const [target] = positional;
  if (!target) {
    console.error('Usage: node tools/kaykit/check-model.mjs <model.glb> [--rig hero|skeleton23|skeleton41|static] [--kind hero|skeleton|weapon|prop|building]');
    process.exit(1);
  }
  const res = inspectModel(target, { rig, kind });
  console.log(`${res.fullPath}`);
  console.log(`  size=${(res.bytes / 1024).toFixed(1)} KB  tris=${res.triangles}  prims=${res.primitives}  joints=${res.boneCount}  images=${res.images.length}`);
  console.log(`  materials=${res.materials.map((m) => `${m.name}(r=${m.roughness ?? '?'},m=${m.metallic ?? '?'}${m.mapFrom ? `,mapFrom=${m.mapFrom}` : ''})`).join(', ')}`);
  for (const w of res.warnings) console.log(`  WARN: ${w}`);
  for (const e of res.errors) console.error(`  FAIL: ${e}`);
  process.exit(res.errors.length ? 1 : 0);
}
