# KayKit Model Style Reference

Measured reference across all 88 KayKit models bundled in `public/assets/models/` (five packs by Kay Lousberg, CC0 1.0 — see `ASSET_CREDITS.md`). Use this alongside `tools/kaykit/` and `.claude/skills/kaykit-models/SKILL.md` so newly created Blender models blend 1:1 with the existing game assets.

## 1. Visual & Material Signature

Every KayKit pack in the game shares the same core craft rules:

- **Hybrid shading (the #1 match factor):**
  - **Organic & curved cloth/wood surfaces are smooth-shaded** (`use_smooth = True`, no sharp edge splits on vertical cylinder seams): head cranium, rounded button nose, ears, eyes, sleeves, tunic, robes, hat cones, boots, capes, staff shafts, and crystal orbs.
  - **Hard edges and bevels stay crisp via `EdgeSplit` (`40°–55°`)**: buckles, metallic clasps, belt straps, trim rims, weapon guards, book covers, armor plates, stone blocks, and wood plank ends.
  - Avoid flat-shading whole characters (`use_smooth = False` everywhere makes them look rigid/blocky) and avoid high-poly smooth tubes/thin wires (makes them look like soft vinyl toys).
- **Single vertical-gradient texture atlas:**
  - KayKit textures are `512×512` grids of clean vertical color ramps (brighter on top, richer shadow on the bottom): `8×4` for Adventurers/Weapons, shared pack atlases for Skeletons (`creatures/undead/skeleton_golem.glb` / `skeleton_mage.glb`), Dungeon (`themes/crypt/barrel_small_stack.glb`), Halloween (`themes/crypt/arch_gate.glb`), and Medieval Hexagon (`themes/village/hex_blacksmith.glb`).
  - Custom models built for PR #32's chapter packs can alternatively UV-map to the shared `16×16` `painted_colors` atlas carried by `shared/villagers/vale.glb` (via `extras.mapFrom`).
- **Principled BSDF finish:**
  - Characters, weapons, and village hex buildings: `roughness = 0.5`, `metallic = 0.0`.
  - Dungeon and Halloween scenery: `roughness = 0.45–0.60`, `metallic = 0.0` (the game replaces static scenery shaders at load time with `src/scenery/stone-finish.js`).
  - Keep **1 draw call** (`1` material) when possible — even KayKit's green Mage staff orb is painted via a bright top-to-bottom gradient swatch rather than a separate emissive material. Add a second `Glow` material only when a glowing eye/rune/lantern is required (like KayKit skeletons' `Eyes` mesh).

## 2. Measured Reference Across All Five Bundled KayKit Packs

All coordinates below are in **Blender Z-up space** (`+Z` up, character facing `-Y`, `+X` character's left, `-X` character's right), which glTF export converts to Three.js Y-up (`+Y` up, facing `+Z`).

### A. Adventurer Heroes (`shared/heroes/`)

Seven models: `knight.glb`, `ranger.glb`, `rogue.glb`, `rogue_hooded.glb`, `mage.glb`, `barbarian.glb`, `druid.glb` (+ clips in `hero_clips.glb`).

| Metric | Measured KayKit Values | Notes |
| --- | --- | --- |
| **Triangles** | `5,800–8,900` (median `7,185`) | Budget cap is `10,000` (`PERFORMANCE_BUDGET.maxSingleModelTriangles`) |
| **Rig** | `Rig_Medium`, **23 bones** | Exact joint names: `root`, `hips`, `spine`, `chest`, `head`, `upperarm/lowerarm/wrist/hand/handslot.{l,r}`, `upperleg/lowerleg/foot/toes.{l,r}` |
| **T-pose wingspan** | `W = 1.94` (`x ∈ [-0.97, +0.97]`) | Identical on all 6 standard heroes (`druid` is `2.06` due to antlers) |
| **Total height** | `2.17–2.75` (`z_min = 0.00`) | `2.17` hooded rogue, `2.40` barbarian, `2.54` knight, `2.65` mage hat, `2.75` druid antlers |
| **Head cranium** | `x ∈ [-0.45, +0.45]`, `y ∈ [-0.45, +0.40]`, `z ∈ [1.22, 1.95]` | Tall, chunky rounded-box cranium (`exp_xy ≈ 0.72`, `exp_z ≈ 0.74`) |
| **Face grammar** | Eyes `x = ±0.184, y = -0.436, z = 1.598`; nose `(0, -0.452, 1.525)`; mouth `z = 1.404`; brows `z = 1.72–1.76` | Matte dark charcoal oval eyes (**no anime highlight dots, no pink blush ovals**); smooth skin-toned rounded button nose; subtle warm-tan lip crease; open forehead framed by clean parted hair |
| **Ears** | `x = ±0.46`, `z = 1.36–1.68` | Tall chunky smooth-rounded ears |
| **Torso & skirt** | `x ∈ [-0.43, +0.43]`, `y ∈ [-0.39, +0.38]`, `z ∈ [0.35, 1.31]` | Thick beveled lower hem (`z = 0.35–0.52`), bold belt (`z = 0.62–0.77`) with chamfered frame buckle, boxy hip pouches/books |
| **Arms & hands** | `z = 1.107`, cuffs `x = ±0.74–0.80`, hands `x = ±0.80–0.97` | Smooth 14-sided sleeves, thick beveled wrist cuffs, **single-piece rounded-mitten hands** (no protruding thumb spheres) |
| **Legs & boots** | `x = ±0.171`, `z = 0.00–0.53`, boot front `y = -0.28` | Rounded smooth leather toes with contoured soles (not flat rectangular slabs) |
| **Cape** | `x ∈ [-0.49, +0.49]`, `z ∈ [0.08, 1.21]` | Smooth curved low-poly shield silhouette reaching near the boots |

### B. Skeletons (`creatures/undead/skeleton_*.glb`)

Five models: `skeleton_warrior.glb`, `skeleton_rogue.glb`, `skeleton_mage.glb`, `skeleton_minion.glb`, `skeleton_golem.glb`.

- **Standard skeletons (`warrior`, `rogue`, `mage`, `minion`):** `4,588–7,017` tris, `W = 1.94`, `H = 2.17–2.61`, `head_x = ±0.42..0.44`, `head_z = 1.30–2.17`, `body_z = 0.38–1.42`.
- **Boss golem (`skeleton_golem.glb`):** `7,156` tris, `W = 5.83`, `H = 4.23` (`~2×` hero height).
- **Rigs:** `warrior`, `rogue`, and `golem` use the **23-bone** skeleton; `mage` and `minion` use the **41-bone** skeleton (extra finger/cloth bones). Separate `Eyes` mesh carries glow, and `Jaw` is a separate lower-skull mesh.

### C. Weapons (`shared/weapons/`)

Seven KayKit weapons: `sword_1handed.glb`, `shield_square.glb`, `axe_2handed.glb`, `crossbow_2handed.glb`, `staff.glb`, `skeleton_staff.glb`, `skeleton_axe.glb`.

- **Origin & orientation:** Grip sits at `(0, 0, 0)`, blade/head points straight up (`+Z` in Blender / `+Y` in glTF), and 1H/2H blades sit **broad-side in the X–Z plane** (facing the `-Y` front camera in Blender T-pose, matching `sword_1handed.glb` and `axe_2handed.glb`). Mounted on `handslot.r` (`handslot.l` for shields/off-hand) in `src/bodies/actor.js`.
- **Dimensions & budgets:**
  - 1H sword (`sword_1handed`): `300` tris, `H = 1.78` (`z = -0.37..+1.41`).
  - 2H axe (`axe_2handed`): `508` tris, `W = 1.24`, `H = 1.72` (`z = -0.43..+1.29`).
  - Staff (`staff`, `skeleton_staff`): `440–1,519` tris, `H = 2.10–2.15` (`z = -0.90..+1.25`).
  - Shield (`shield_square`): `262` tris, `W = 0.88`, `H = 1.19` (`z = -0.60..+0.60`).
  - Crossbow (`crossbow_2handed`): `792` tris, `W = 1.22`, `D = 1.44`, `H = 0.48`.

### D. Dungeon Remastered & Halloween Bits (`themes/crypt/*.glb`, `themes/village/*.glb`, `themes/forest/*.glb`, `shared/props/*.glb`)

Fifty-eight models (`44–2,212` tris, median `390`), built on a **1.0 / 2.0 / 4.0 m modular grid**:

- **Walls & gates:** `wall.glb` (`4.00 × 1.00 × 4.00`, `494` tris), `wall_corner.glb` (`443` tris), `arch_gate.glb` (`4.22 × 0.77 × 4.41`, `868` tris), `column.glb` (`0.70 × 0.70 × 1.40`, `44` tris).
- **Large props & structures:** `crypt.glb` (`6.00 × 8.00 × 8.00`, `952` tris), `bookcase_double.glb` (`4.00 × 0.50 × 3.00`, `236` tris), `table_long_decorated_a.glb` (`2.06 × 4.00 × 1.89`, `1,961` tris), `tree_pine_orange_large.glb` (`4.76 × 4.16 × 7.48`, `318` tris).
- **Medium props:** `chest.glb` & `chest_mimic.glb` (`1.70 × 1.45 × 1.30`, `728–1,072` tris), `barrel_small_stack.glb` (`1.85 × 1.00 × 1.77`, `1,149` tris), `gravestone.glb` (`1.40 × 0.40 × 1.60`, `271` tris), `pumpkin_orange.glb` (`1.00 × 1.00 × 0.70`, `306` tris), `skull.glb` (`0.92 × 0.91 × 0.90`, `344` tris).
- **Texture sharing:** Dungeon Remastered shares `dungeon_texture` from `themes/crypt/barrel_small_stack.glb`; Halloween Bits shares `halloweenbits_texture` from `themes/crypt/arch_gate.glb`.

### E. Medieval Hexagon Pack (`themes/village/hex_*.glb`, `hexr_*.glb`, `themes/shore/hex_ship_blue.glb`)

Eleven village buildings (`156–3,819` tris, median `1,601`), built at **miniature hex-tile scale** (`W ≈ 0.65–1.29`, `H ≈ 0.83–1.65`; `hex_ship_blue.glb` is `1.00 × 2.26 × 2.24`), `roughness = 0.5`, `metallic = 0.0`, all sharing `hexagons_medieval` from `themes/village/hex_blacksmith.glb`.

## 3. Core Color Ramps (Sampled From Bundled KayKit Atlases)

| Material | Top (Lit) | Bottom (Shadow) | Reference |
| --- | --- | --- | --- |
| Adventurer skin | `#f5ccab` | `#f2a87e` | `mage_texture` `(0, 0)` |
| Matte eye charcoal | `#393139` | `#0b0b0e` | `mage_texture` `(0, 1)` |
| Subtle mouth crease | `#e69f79` | `#c87b58` | `mage_texture` `(3, 6)` |
| Steel / silver | `#adb6be` | `#5a6262` | `mage_texture` `(0, 3)` |
| Warm brown leather | `#b2704f` | `#763928` | `mage_texture` `(0, 6)` |
| Crisp white cloth | `#f7f6f2` | `#bcc5cc` | `mage_texture` `(2, 0)` |
| Arcane purple | `#706899` | `#1d1d36` | `mage_texture` `(1, 0)` |
| Magenta cloak | `#ce186b` | `#781d4f` | `mage_texture` `(1, 2)` |
| Burnished gold | `#fbd262` | `#b87424` | `mage_texture` `(3, 2)` |
| Arcane green orb | `#c8d854` | `#268999` | `mage_texture` `(2, 6)` |

## 4. Common Style Pitfalls to Avoid

1. **Over-cute anime faces:** Do not add white specular dots in the eyes, pink cheek blush ovals, or thick black curved cartoon mouths — they break cohesion next to KayKit heroes.
2. **Sharp pyramid noses or boxy slab boot soles:** KayKit noses and boot toes are smooth rounded superblocks (`use_smooth = True`, skin-colored nose).
3. **Flat-shading curved limbs/hats/robes:** Use smooth shading on cylindrical/organic parts and apply `EdgeSplit` (`40°–55°`) so only true bevels and caps stay sharp.
4. **Spindly thin wires or tiny spikes:** Keep every silhouette feature chunky (`>= 0.03–0.05` thick) so it reads cleanly from the isometric game camera and matches KayKit's tabletop-miniature feel.
5. **Skipping the tight close-up check:** Always inspect a close-up render directly next to an unpacked KayKit reference (`tools/kaykit/compare-render.py`) — seam clipping, bang height, and shading mismatches are obvious at 200% zoom.

## 5. Tooling in `tools/kaykit/`

General-purpose tools for creating, assembling, packing, validating, and visually comparing **any** KayKit-style model (heroes, NPCs, enemies, skeletons, weapons, props, or buildings):

- `python3 tools/kaykit/assemble.py --list-parts` — lists all registered swappable modular parts across `tools/kaykit/parts/` (`base`, `hair`, `facial_hair`, `headgear`, `facewear`, `torso`, `arms`, `legs`, `shoulders`, `waist`, `hips`, `back`, `weapon`) without launching Blender.
- `blender --background --python tools/kaykit/assemble.py -- --recipe <recipe.json> --out <out.glb> [--blend <editable.blend>] [--manifest <manifest.json>] [--pack --compress]` — assembles a 1-draw-call rigged KayKit character from a short declarative JSON recipe (`tools/kaykit/recipes/`), automatically resolving body-zone hiding (`nose`, `mouth`, `ears`, `brows`, `thighs`), hat/hood hair tucking, and layered outfit clearances. Also supports `--base-only` (clean mannequin for Blender sculpting), `--weapon <id>` (standalone weapon export), `--set slot=part`, `--color role=#hex`, and hybrid external `.glb` attachments (`attachments` list in recipe).
- `tools/kaykit/character_builder.py` & `tools/kaykit/parts/` — modular `CharacterContext` (semantic color roles compiled to an `8×4` KayKit vertical-gradient atlas, Blender collections for editable pre-join `.blend` masters, and GLB kitbashing) plus swappable part libraries (`base_body.py`, `hair.py`, `headgear.py`, `outfits.py`, `accessories.py`, `weapons.py`).
- `node tools/kaykit/unpack-ref.mjs <model> <out.glb> [--png <out.png>]` — unpacks any bundled GLB (meshopt + KTX2 + `extras.mapFrom`) for Blender import or inspection with zero extra npm packages.
- `tools/kaykit/kaykit_kit.py` — low-level Blender 4.x geometry, gradient atlas, rig loader, and GLB export primitives underlying the modular part libraries.
- `node tools/kaykit/pack-model.mjs <in.glb> <out.glb> [--map-from /assets/models/...] [--clips-from /assets/models/...] [--compress]` — packs a Blender-exported GLB for `public/assets/models/`, linking shared palettes/clips, compacting buffers, and optionally running meshopt compression (`gltf-transform` / `GLTF_TRANSFORM_BIN`).
- `node tools/kaykit/check-model.mjs <model.glb> [--rig hero|skeleton23|skeleton41|static] [--kind hero|skeleton|weapon|prop|building]` — verifies triangle budget, file size, draw calls, material finish, and skeleton joint match.
- `blender --background --python tools/kaykit/compare-render.py -- --model <new.glb> [--model-weapon <w.glb>] --ref shared/heroes/mage.glb [--ref-weapon shared/weapons/staff.glb] --out dist/kaykit-compare` — auto-unpacks compressed/shared-palette GLBs and renders 1:1 front, back, and close-up comparisons against any bundled KayKit model.
- `tools/kaykit/recipes/` (`outlaw.json`, `town_guard.json`, `herbalist.json`) & `tools/kaykit/models/build_outlaw.py` — declarative character recipes showing how distinct archetypes share the same base body and swappable part catalog.
