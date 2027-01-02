"""Declarative modular KayKit character & weapon assembler.

Builds 1-draw-call rigged KayKit-style characters from a shared base body plus
swappable modular parts (hair, headgear, facewear, torso, arms, legs, shoulders,
waist, hips, back, weapons, and optional external GLB attachments).

Usage:
  # List all registered modular parts (works in plain python3 without Blender):
  python3 tools/kaykit/assemble.py --list-parts

  # Validate a recipe without launching Blender:
  python3 tools/kaykit/assemble.py --recipe tools/kaykit/recipes/outlaw.json --validate

  # Build a character from a JSON recipe (optional editable .blend + manifest + pack):
  blender --background --python tools/kaykit/assemble.py -- \
    --recipe tools/kaykit/recipes/outlaw.json \
    --out dist/models/outlaw.glb \
    --blend dist/models/outlaw.blend \
    --manifest dist/models/outlaw.manifest.json

  # Export a clean base character mannequin for custom Blender sculpting:
  blender --background --python tools/kaykit/assemble.py -- \
    --base-only --out dist/models/base_adventurer.glb --blend dist/models/base_adventurer.blend

  # Export any modular weapon standalone (grip at origin, blade +Z):
  blender --background --python tools/kaykit/assemble.py -- \
    --weapon cutlass --out dist/models/cutlass.glb
"""

import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(THIS_DIR, "..", ".."))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

import kaykit_kit as kk
from character_builder import CharacterContext, build_atlas_palette
from parts import MULTI_SLOTS, get_part, list_parts, resolve_recipe
from parts.base_body import build_base_mannequin


def _apply_overrides(recipe, set_args, color_args):
    """Apply CLI --set slot=value and --color role=#top,#bot overrides onto a recipe copy."""
    out = json.loads(json.dumps(recipe))
    parts_cfg = out.setdefault("parts", {})
    palette_cfg = out.setdefault("palette", {})

    for item in set_args or []:
        if "=" not in item:
            raise ValueError(f"--set expects key=value, got '{item}'")
        k, v = item.split("=", 1)
        k, v = k.strip(), v.strip()
        if k in ("name", "base", "rig", "expression"):
            out[k] = v
        elif k in MULTI_SLOTS:
            parts_cfg[k] = [p.strip() for p in v.split(",") if p.strip()] if v and v != "none" else []
        else:
            parts_cfg[k] = None if v in ("", "none", "null") else v

    for item in color_args or []:
        if "=" not in item:
            raise ValueError(f"--color expects role=#hex or role=#top,#bot, got '{item}'")
        role, val = item.split("=", 1)
        role, val = role.strip(), val.strip()
        palette_cfg[role] = [c.strip() for c in val.split(",")] if "," in val else val

    return out


def _sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _run_packer(raw_glb, out_glb, *, map_from=None, clips_from=None, compress=False):
    cmd = ["node", os.path.join(THIS_DIR, "pack-model.mjs"), raw_glb, out_glb]
    if map_from:
        cmd.extend(["--map-from", map_from])
    if clips_from:
        cmd.extend(["--clips-from", clips_from])
    if compress:
        cmd.append("--compress")
    subprocess.run(cmd, check=True)


def assemble_character(recipe, out_glb, *, out_blend=None, manifest_path=None,
                       base_only=False, pack=False, compress=False, map_from=None, clips_from=None):
    if kk.bpy is None:
        raise RuntimeError("Blender (bpy) is required to build GLB models. Run with `blender --background --python tools/kaykit/assemble.py -- ...`.")

    resolved = resolve_recipe(recipe)
    if resolved["errors"]:
        raise ValueError("Recipe validation failed:\n  - " + "\n  - ".join(resolved["errors"]))

    palette = build_atlas_palette(recipe.get("palette"))
    kk.clear_scene()

    out_glb_abs = os.path.abspath(out_glb)
    out_blend_abs = os.path.abspath(out_blend) if out_blend else None
    os.makedirs(os.path.dirname(out_glb_abs), exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        tex_path = os.path.join(tmp, f"{resolved['name'].lower()}_tex.png")
        kk.generate_gradient_atlas(tex_path, palette=palette)
        mat = kk.get_material(resolved["name"].lower(), tex_path, roughness=0.5, metallic=0.0)
        arm = kk.load_rig_from_repo(resolved["rig"])

        ctx = CharacterContext(
            name=resolved["name"],
            mat=mat,
            arm=arm,
            expression=resolved["expression"],
            hidden_zones=resolved["hidden_zones"],
            hair_mode=resolved["hair_mode"],
            clearance=resolved["clearance"],
        )

        # 1. Build zone-aware base preset
        ctx.current_slot = "base"
        resolved["base_spec"].builder(ctx, resolved["base_options"])

        if base_only:
            build_base_mannequin(ctx)
        else:
            # 2. Build all selected modular parts in deterministic layer order
            for slot, spec, opts in resolved["selections"]:
                ctx.current_slot = slot
                spec.builder(ctx, opts)

            # 3. Attach any hybrid external/bundled GLB pieces
            ctx.current_slot = "attachments"
            for idx, att in enumerate(resolved["attachments"]):
                ctx.attach_glb(
                    att["glb"],
                    att.get("bone", "chest"),
                    loc=tuple(att.get("loc", (0, 0, 0))),
                    rot_deg=tuple(att.get("rot", (0, 0, 0))),
                    scale=att.get("scale", 1.0),
                    recolor=att.get("color"),
                    name_prefix=att.get("name", f"Attach_{idx}"),
                )

        # Move armature into its own Rig collection so editable .blend masters are tidy
        rig_col = ctx.get_collection("Rig")
        for existing in list(arm.users_collection):
            existing.objects.unlink(arm)
        rig_col.objects.link(arm)

        pre_join_tris = sum(ctx.slot_tris.values())
        print(f"ASSEMBLED {ctx.name}: parts={len(ctx.parts)} pre_join_tris={pre_join_tris} "
              f"hair_mode={ctx.hair_mode} hidden_zones={sorted(ctx.hidden_zones)}")

        raw_export = os.path.join(tmp, "raw.glb") if (pack or compress or map_from or clips_from) else out_glb_abs
        _, _, exported_tris = kk.join_and_export(
            ctx.name, ctx.parts, ctx.tags, arm, raw_export,
            out_blend=out_blend_abs, glow_parts=ctx.glow_parts, save_unjoined_blend=True,
        )

        if raw_export != out_glb_abs:
            _run_packer(raw_export, out_glb_abs, map_from=map_from, clips_from=clips_from, compress=compress)

    manifest = {
        "name": ctx.name,
        "base": recipe.get("base", "adventurer"),
        "rig": resolved["rig"],
        "expression": resolved["expression"],
        "hair_mode": ctx.hair_mode,
        "hidden_zones": sorted(ctx.hidden_zones),
        "clearance": ctx.clearance,
        "parts": [f"{slot}:{spec.part_id}" for slot, spec, _ in resolved["selections"]],
        "slot_triangles": ctx.slot_tris,
        "triangles": exported_tris,
        "bytes": os.path.getsize(out_glb_abs),
        "sha256": _sha256(out_glb_abs),
    }
    if manifest_path:
        os.makedirs(os.path.dirname(os.path.abspath(manifest_path)), exist_ok=True)
        with open(manifest_path, "w", encoding="utf-8") as fh:
            json.dump(manifest, fh, indent=2)
            fh.write("\n")
    return manifest


def assemble_weapon(weapon_id, out_glb, *, palette_overrides=None, out_blend=None,
                    pack=False, compress=False, map_from=None):
    if kk.bpy is None:
        raise RuntimeError("Blender (bpy) is required to build GLB models.")
    spec = get_part("weapon", weapon_id)
    palette = build_atlas_palette(palette_overrides)
    kk.clear_scene()

    out_glb_abs = os.path.abspath(out_glb)
    out_blend_abs = os.path.abspath(out_blend) if out_blend else None
    os.makedirs(os.path.dirname(out_glb_abs), exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        tex_path = os.path.join(tmp, f"{weapon_id}_tex.png")
        kk.generate_gradient_atlas(tex_path, palette=palette)
        mat = kk.get_material(weapon_id, tex_path, roughness=0.5, metallic=0.0)
        ctx = CharacterContext(name=weapon_id, mat=mat, arm=None)
        ctx.current_slot = "weapon"
        spec.builder(ctx, {"standalone": True})
        raw_export = os.path.join(tmp, "raw.glb") if (pack or compress or map_from) else out_glb_abs
        _, _, tris = kk.join_and_export(weapon_id, ctx.parts, ctx.tags, None, raw_export,
                                        out_blend=out_blend_abs, glow_parts=ctx.glow_parts, save_unjoined_blend=True)
        if raw_export != out_glb_abs:
            _run_packer(raw_export, out_glb_abs, map_from=map_from, compress=compress)
    return {"weapon": weapon_id, "triangles": tris, "bytes": os.path.getsize(out_glb_abs)}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser(description="Assemble modular KayKit-style characters or standalone weapons.")
    ap.add_argument("--list-parts", action="store_true", help="Print all registered modular parts as JSON and exit")
    ap.add_argument("--recipe", default=None, help="Path to character recipe JSON")
    ap.add_argument("--base-only", action="store_true", help="Export a clean base character mannequin")
    ap.add_argument("--weapon", default=None, help="Export a standalone weapon part by id")
    ap.add_argument("--validate", action="store_true", help="Validate recipe without running Blender")
    ap.add_argument("--out", default=None, help="Output GLB path")
    ap.add_argument("--blend", default=None, help="Optional editable pre-join .blend output path")
    ap.add_argument("--manifest", default=None, help="Optional JSON build manifest output path")
    ap.add_argument("--pack", action="store_true", help="Run tools/kaykit/pack-model.mjs on the exported GLB")
    ap.add_argument("--compress", action="store_true", help="Compress via pack-model.mjs --compress (meshopt)")
    ap.add_argument("--map-from", default=None, help="Link shared palette via pack-model.mjs --map-from")
    ap.add_argument("--clips-from", default=None, help="Link shared clips via pack-model.mjs --clips-from")
    ap.add_argument("--set", dest="overrides", action="append", help="Override recipe field/slot (e.g. --set headgear=wizard_hat)")
    ap.add_argument("--color", dest="colors", action="append", help="Override palette color (e.g. --color accent=#2e8b57)")
    args = ap.parse_args(argv)

    if args.list_parts:
        print(json.dumps(list_parts(), indent=2))
        return

    if args.weapon:
        if not args.out:
            ap.error("--out is required with --weapon")
        pal_overrides = {}
        for item in args.colors or []:
            role, val = item.split("=", 1)
            pal_overrides[role.strip()] = [c.strip() for c in val.split(",")] if "," in val else val.strip()
        res = assemble_weapon(args.weapon, args.out, palette_overrides=pal_overrides,
                              out_blend=args.blend, pack=args.pack, compress=args.compress, map_from=args.map_from)
        print(json.dumps(res))
        return

    if args.recipe:
        with open(args.recipe, "r", encoding="utf-8") as fh:
            recipe = json.load(fh)
    elif args.base_only:
        recipe = {"name": "BaseAdventurer", "base": "adventurer", "expression": "calm", "parts": {}}
    else:
        ap.error("Specify --list-parts, --recipe <file.json>, --base-only, or --weapon <id>")

    recipe = _apply_overrides(recipe, args.overrides, args.colors)
    resolved = resolve_recipe(recipe)
    # Validate palette overrides too
    pal_err = None
    try:
        build_atlas_palette(recipe.get("palette"))
    except (KeyError, ValueError) as exc:
        pal_err = str(exc)

    all_errors = list(resolved["errors"]) + ([pal_err] if pal_err else [])
    if args.validate:
        summary = {
            "valid": len(all_errors) == 0,
            "name": resolved["name"],
            "hair_mode": resolved["hair_mode"],
            "hidden_zones": resolved["hidden_zones"],
            "clearance": resolved["clearance"],
            "parts": [f"{slot}:{spec.part_id}" for slot, spec, _ in resolved["selections"]],
            "errors": all_errors,
        }
        print(json.dumps(summary, indent=2))
        if all_errors:
            sys.exit(1)
        return

    if all_errors:
        print("Recipe validation failed:\n  - " + "\n  - ".join(all_errors), file=sys.stderr)
        sys.exit(1)

    if not args.out:
        ap.error("--out is required when building a model")

    manifest = assemble_character(
        recipe, args.out,
        out_blend=args.blend,
        manifest_path=args.manifest,
        base_only=args.base_only,
        pack=args.pack,
        compress=args.compress,
        map_from=args.map_from,
        clips_from=args.clips_from,
    )
    print(f"MANIFEST {manifest['name']}: tris={manifest['triangles']} bytes={manifest['bytes']}")


if __name__ == "__main__":
    main()
