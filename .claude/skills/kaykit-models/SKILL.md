---
name: kaykit-models
description: Build and verify new 3D models in Blender that match Forgotten Crypt's bundled KayKit assets (heroes, NPCs, skeletons, weapons, props, buildings). Use whenever creating or revising GLB models for the game.
---

# Create KayKit-Style Models in Blender

Follow this workflow whenever creating a new character, enemy, weapon, prop, or building so it matches the bundled KayKit packs in `public/assets/models/` and passes the game's performance budget.

Read `docs/models/kaykit-style.md` first for exact measured proportions, material finish, color ramps, and pitfalls across all five KayKit packs in the game.

## Prerequisites

- `npm ci` (provides `three`'s `MeshoptDecoder`; `public/basis/` provides the KTX2 transcoder).
- `blender` (4.0+ headless: `blender --background --python ...`).

No extra npm packages are needed: `tools/kaykit/unpack-ref.mjs` unpacks any bundled GLB (meshopt, KTX2 Basis textures, and `extras.mapFrom`) using only Node built-ins and the repo's own dependencies.

## Step 1: Pick the Matching In-Game KayKit Reference

Pick the closest bundled KayKit asset so scale, silhouette, and rig stay locked 1:1:

- **Hero or living NPC (23-bone `Rig_Medium`):** `shared/heroes/mage.glb` (robed), `knight.glb` (armored), `ranger.glb` / `rogue_hooded.glb` (hooded/light), `barbarian.glb`, `druid.glb`.
- **Skeleton enemy:** `creatures/undead/skeleton_warrior.glb` (23-bone), `skeleton_mage.glb` (41-bone), `skeleton_golem.glb` (giant boss).
- **Weapon (grip at origin, blade/head up `+Z`):** `shared/weapons/sword_1handed.glb`, `axe_2handed.glb`, `staff.glb`, `shield_square.glb`, `crossbow_2handed.glb`.
- **Dungeon / Halloween prop or tile (1/2/4 m grid):** `shared/props/chest.glb`, `themes/crypt/wall.glb`, `barrel_small_stack.glb`, `arch_gate.glb`, `gravestone.glb`.
- **Village hex building:** `themes/village/hex_home_a.glb`, `hex_tavern.glb`, `hex_blacksmith.glb`, `hexr_church.glb`.

Inspect any reference directly in Blender by unpacking it to a temp path:

```sh
node tools/kaykit/unpack-ref.mjs shared/heroes/mage.glb dist/tmp/ref_mage.glb --png dist/tmp/ref_mage.png
```

## Step 2: Assemble From the Modular Base + Swappable Parts (or Add a Part)

Prefer the modular character assembler (`tools/kaykit/assemble.py`) so every character shares the same KayKit base body, automatic body-zone masking (`nose`/`mouth`/`ears`/`brows`/`thighs`), hat/hood hair tucking, layered outfit clearances, and semantic palette roles:

```sh
# 1. Inspect available swappable parts (instant, no Blender needed):
python3 tools/kaykit/assemble.py --list-parts

# 2. Validate a ~30-line JSON recipe (see tools/kaykit/recipes/outlaw.json, town_guard.json, herbalist.json):
python3 tools/kaykit/assemble.py --recipe tools/kaykit/recipes/my_char.json --validate

# 3. Assemble into a 1-draw-call GLB (+ optional pre-join editable .blend and manifest):
blender --background --python tools/kaykit/assemble.py -- \
  --recipe tools/kaykit/recipes/my_char.json \
  --out dist/tmp/my_char.glb \
  --blend dist/tmp/my_char.blend \
  --manifest dist/tmp/my_char.manifest.json
```

Useful modes in `assemble.py`:
- **Quick CLI swaps:** `--set headgear=wizard_hat --set hand_r=staff --color primary=#2e6b4e`
- **Clean base mannequin for sculpting:** `--base-only --out dist/tmp/base.glb --blend dist/tmp/base.blend`
- **Standalone weapon export (grip at origin, blade `+Z`):** `--weapon cutlass --out dist/tmp/cutlass.glb`
- **Hybrid GLB kitbashing:** add an `"attachments": [{"glb": "shared/weapons/staff.glb", "bone": "handslot.r", "loc": [...], "rot": [...], "scale": 1.0}]` array to any recipe.
- **New reusable wardrobe/gear:** if a character needs a piece not yet in `tools/kaykit/parts/`, register a new `@register_part(...)` builder in `parts/hair.py`, `parts/headgear.py`, `parts/outfits.py`, `parts/accessories.py`, or `parts/weapons.py` using `tools/kaykit/kaykit_kit.py` primitives so future models can reuse it too!

Rules to preserve KayKit's look:

1. **Shading:** Keep organic and cylindrical shapes smooth (`split_deg=None` or `50–55°`) and let `EdgeSplit` (`40–48°`) sharpen true bevels, buckles, trims, and caps. Never flat-shade an entire character.
2. **Faces:** Let `parts/base_body.py` (or `add_kaykit_head`) build faces (matte charcoal oval eyes, smooth skin-toned button nose, subtle warm-tan mouth, open forehead). Declare `hides_zones` on masks/helmets instead of pushing cloth outward. Do not add anime eye sparkle dots, pink blush ovals, or thick black mouth lines.
3. **Chunky silhouettes:** Avoid spindly thin wires or tiny spikes; keep decorative bars, trims, and weapons bold enough to read from the isometric camera.
4. **Single material when possible:** Match KayKit's `roughness = 0.5, metallic = 0.0` gradient-atlas look (`1` draw call). Only add a second `Glow` material if a glowing core/eye is required.
5. **Palette sharing when shipping into the repo:** If the model belongs to the shared custom palette from PR #32, map UVs to `vale.glb`'s `16×16` chart (`cols=16, rows=16`) and pack it with `tools/kaykit/pack-model.mjs --map-from /assets/models/shared/villagers/vale.glb`. Standalone models may carry their own `8×4` KayKit-style vertical-gradient atlas if total embedded textures remain well within `PERFORMANCE_BUDGET`.

## Step 3: Run Automated Budget & Rig Checks

```sh
node tools/kaykit/check-model.mjs dist/tmp/my_hero.glb --rig hero --kind hero
```

Confirm zero `FAIL` lines:

- Triangles `<= 10,000` (target `5,500–8,800` for heroes/enemies, `250–1,500` for weapons, `40–2,200` for props).
- File size `<= 1 MB` (compressed GLB in `public/` should be `~40–150 KB`).
- Exact 23-bone `Rig_Medium` match (`--rig hero` or `--rig skeleton23`), 41-bone match (`--rig skeleton41`), or `--rig static`.
- `1–2` draw calls, `metallic = 0`, `roughness` in `0.45–0.60`.

## Step 4: Visually Compare 1:1 Against an In-Game KayKit Model

Always render a side-by-side comparison and **open every PNG to inspect it**:

```sh
blender --background --python tools/kaykit/compare-render.py -- \
  --model dist/tmp/my_hero.glb \
  [--model-weapon dist/tmp/my_weapon.glb] \
  --ref shared/heroes/mage.glb \
  --ref-weapon shared/weapons/staff.glb \
  --out dist/kaykit-compare
```

`compare-render.py` automatically unpacks compressed or `extras.mapFrom` GLBs for both `--model` and `--ref`, so you can verify both raw Blender exports and final packed files in `public/assets/models/`.

Inspect all three renders (`front.png`, `back.png`, `closeup.png`):

- **Proportions & scale:** Head height/width, shoulder height, wrist/hand alignment, and grounded feet (`z = 0`) match the reference 1:1.
- **Face & silhouette:** Expression, nose, brows, forehead clearance, and chunky bevel rhythm feel like the same pack in `closeup.png`.
- **Clean back & seams:** No hair clipping through ribbons/hoods, no trim poking through capes, no coplanar z-fighting.

Fix any defects and re-render before finishing.

## Step 5: Shipping a Model Into the Game

When adding a finished model under `public/assets/models/`:

1. Pack and compress it with `tools/kaykit/pack-model.mjs` (pass `--compress` when `gltf-transform` or `GLTF_TRANSFORM_BIN` is available, `--map-from` if sharing a palette, and `--clips-from` if linking clips) and re-run `node tools/kaykit/check-model.mjs` on the final file:
   ```sh
   node tools/kaykit/pack-model.mjs dist/tmp/my_hero.glb public/assets/models/creatures/raiders/my_hero.glb --compress
   node tools/kaykit/check-model.mjs public/assets/models/creatures/raiders/my_hero.glb --rig hero --kind hero
   ```
2. Add matching attribution entries in `ASSET_CREDITS.md` and `THIRD_PARTY_NOTICES.md` (recording that the mesh is original and which KayKit skeleton it uses, if any).
3. Record waiting models in `docs/models/README.md`, or wire active ones into `src/data/assets.json`, run `npm run sync:assets`, and wire them into `src/asset-order.js`.
4. Run `npm run test:changed -- tests/*.test.mjs`, `npm run lint`, and follow `.claude/skills/verify/SKILL.md` in the real browser if the game loads the model.
