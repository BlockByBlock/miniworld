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

- **Hero or living NPC (23-bone `Rig_Medium`):** `chars/players/mage.glb` (robed), `knight.glb` (armored), `ranger.glb` / `rogue_hooded.glb` (hooded/light), `barbarian.glb`, `druid.glb`.
- **Skeleton enemy:** `chars/enemies/skeleton_warrior.glb` (23-bone), `skeleton_mage.glb` (41-bone), `skeleton_golem.glb` (giant boss).
- **Weapon (grip at origin, blade/head up `+Z`):** `weapons/sword_1handed.glb`, `axe_2handed.glb`, `staff.glb`, `shield_square.glb`, `crossbow_2handed.glb`.
- **Dungeon / Halloween prop or tile (1/2/4 m grid):** `dungeon/chest.glb`, `wall.glb`, `barrel_small_stack.glb`, `arch_gate.glb`, `gravestone.glb`.
- **Village hex building:** `biome/hex_home_a.glb`, `hex_tavern.glb`, `hex_blacksmith.glb`, `hexr_church.glb`.

Inspect any reference directly in Blender by unpacking it to a temp path:

```sh
node tools/kaykit/unpack-ref.mjs chars/players/mage.glb dist/tmp/ref_mage.glb --png dist/tmp/ref_mage.png
```

## Step 2: Build the Model Using `tools/kaykit/kaykit_kit.py`

Write a self-contained Blender generator script that imports `tools/kaykit/kaykit_kit.py`:

```python
import os, sys
sys.path.insert(0, os.path.abspath("tools/kaykit"))
import kaykit_kit as kk

kk.clear_scene()
tex = kk.generate_gradient_atlas("dist/tmp/my_hero_tex.png")
mat = kk.get_material("my_hero", tex)  # roughness=0.5, metallic=0.0
arm = kk.load_rig_from_repo("chars/players/mage.glb")

parts, tags = [], {}
kk.add_kaykit_head(mat, parts, tags, expression="calm")
kk.add_kaykit_arms(mat, parts, tags, sw_sleeve=(1, 0), sw_cuff=(1, 2), sw_cuff_rim=(1, 4))
kk.add_kaykit_boots(mat, parts, tags)
kk.add_kaykit_belt(mat, parts, tags, radius_offset=0.0)  # bump slightly over thick vests/coats
kk.add_kaykit_cape(mat, parts, tags, sw_cape=(1, 2), sw_trim=(1, 4))
# Add character-specific hair, tunic, headgear, and held weapon here...
# See tools/kaykit/models/build_outlaw.py for a complete worked example.

kk.join_and_export("MyHero", parts, tags, arm, "dist/tmp/my_hero.glb", "dist/tmp/my_hero.blend")
```

Rules to preserve KayKit's look:

1. **Shading:** Keep organic and cylindrical shapes smooth (`split_deg=None` or `50–55°`) and let `EdgeSplit` (`40–48°`) sharpen true bevels, buckles, trims, and caps. Never flat-shade an entire character.
2. **Faces:** Use `add_kaykit_head` (matte charcoal oval eyes, smooth skin-toned button nose, subtle warm-tan mouth, open forehead). Do not add anime eye sparkle dots, pink blush ovals, or thick black mouth lines.
3. **Chunky silhouettes:** Avoid spindly thin wires or tiny spikes; keep decorative bars, trims, and weapons bold enough to read from the isometric camera.
4. **Single material when possible:** Match KayKit's `roughness = 0.5, metallic = 0.0` gradient-atlas look (`1` draw call). Only add a second `Glow` material if a glowing core/eye is required.
5. **Palette sharing when shipping into the repo:** If the model belongs to the shared custom palette from PR #32, map UVs to `vale.glb`'s `16×16` chart (`cols=16, rows=16`) and pack it with `tools/kaykit/pack-model.mjs --map-from /assets/models/chars/villagers/vale.glb`. Standalone models may carry their own `8×4` KayKit-style vertical-gradient atlas if total embedded textures remain well within `PERFORMANCE_BUDGET`.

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
  --ref chars/players/mage.glb \
  --ref-weapon weapons/staff.glb \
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
   node tools/kaykit/pack-model.mjs dist/tmp/my_hero.glb public/assets/models/chars/enemies/my_hero.glb --compress
   node tools/kaykit/check-model.mjs public/assets/models/chars/enemies/my_hero.glb --rig hero --kind hero
   ```
2. Add matching attribution entries in `ASSET_CREDITS.md` and `THIRD_PARTY_NOTICES.md` (recording that the mesh is original and which KayKit skeleton it uses, if any).
3. Record waiting models in `docs/models/README.md`, or wire active ones into `src/data/assets.json` and `src/asset-order.js`.
4. Run `npm run test:changed -- tests/*.test.mjs`, `npm run lint`, and follow `.claude/skills/verify/SKILL.md` in the real browser if the game loads the model.
