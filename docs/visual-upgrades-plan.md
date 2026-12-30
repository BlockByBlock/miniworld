# Forgotten Crypt — Approved Visual Upgrades Plan

This is the plan as it was approved, kept for its reasons and budgets. Its
numbers and file details describe the game at that time, not now.

This plan records the **13 low-compute visual upgrades** (across 6 areas) distilled from a comparison against `levy-street/world-of-claudecraft` and audited against `miniworld`'s existing optimization contracts (`DUNGEON_LIGHT_POOL_SIZE = 5`, room-level zone culling, `MAX_RENDER_PIXELS = 1920×1080`, `20 ms` adaptive resolution controller, and boot-time `compileAsync`).

## Measured Baseline (Before Upgrades)
* **Bundled assets:** 55 GLB models (`5.86 MB` on disk); all static/character materials use `metallicFactor: 0`, `roughnessFactor: 0.45–0.60`, with no `emissive` on `torch_lit.glb`, `candle_triple.glb`, or `skull_candle.glb`.
* **Active combat room:** ~94–102 draw calls, ~51k–65k triangles.
* **Peak boss combat (`wardenKeep` Phase II + 2 thralls):** ~115–125 draw calls, ~70k–75k triangles.
* **Estimated baseline frame time (1080p):** ~7–10 ms iGPU (~1.5–2.5 ms discrete GPU), ~2–3 ms CPU, ~45–75 MB RAM+VRAM.

---

## Approved Upgrade List (13 Sub-Items)

### 1. Living Torches, Candles & Crypt Air (`#5`)
* **#5a — Living Torches & Candles (`Strong Yes`):**
  Instanced animated emissive flames + shared soft additive floor glow pools and flame halos on all 24 wall torches and 9 candle props (`candleTriple`, `skullCandle`), paired with slightly moodier ambient lighting and subtle sinusoidal flicker on active `dungeonLightPool` lights.
  * *Budget:* `+4` instanced draw calls, `+~300` tris, `+~0.12 ms` iGPU, `+~0.01 ms` CPU, `~30 KB` RAM/VRAM.
* **#5b — Single-Draw GPU Room Particles (`Strong Yes`):**
  One vertex-shader `THREE.Points` draw call per visible room emitting branch-themed ambience (torch embers, West bone dust, East damp mist, Archive arcane motes, Warden Phase II soul vortex).
  * *Budget:* `+1` draw call, `~200` points, `+~0.08 ms` iGPU, `+~0.001 ms` CPU, `~65 KB` RAM/VRAM.

### 2. Pooled Shader Combat VFX (`#8`)
* **#8a — Radial-Fill Telegraph Shader (`Strong Yes`):**
  Replace flat `MeshBasicMaterial` discs in `spawnTelegraph` with pooled 2-triangle GLSL quads rendering a cast-progress radial fill, bright wavefront, and crisp outer rim.
  * *Budget:* `+0` draw calls, `−46` tris/telegraph, `+~0.07 ms` iGPU (during cast), net faster CPU, `~15 KB`.
* **#8b — Sword Slash Arc & Relic Blade Feedback (`Strong Yes`):**
  Pooled curved `STEEL_SWEEP_GLSL` slash arc on melee swings tinted by the weapon the hero found. (The glow and sparks on the weapon itself are gone: gear does not change how the hero looks.)
  * *Budget:* `+1–2` draw calls (0.22s burst), `+~48` tris, `+~0.07 ms` iGPU (on swing), `+~0.01 ms` CPU, `~20 KB`.
* **#8c — 3D Frost Cage (`Strong Yes`):**
  Pooled translucent faceted ice base + erupting crystal shards encasing frozen enemies while `frozenTimer > 0`, trembling before thaw and shattering into frost particles on expiry/death.
  * *Budget:* `+1` draw call per frozen enemy (max 1–2 simultaneous), `+~60–140` tris, `+~0.04 ms` iGPU, `+~0.005 ms` CPU, `~15 KB`.
* **#8d — Upgraded Pooled Spell Projectiles (`Strong Yes`):**
  Replace per-cast 6-mesh primitive creation in `createSpellProjectile` with pooled layered Fire/Frostbolt cores + tapered trail ribbons.
  * *Budget:* `−4` draw calls & `−200` tris per active spell, `+~0.04 ms` iGPU, net faster CPU/GC, `~25 KB`.

### 3. Character Feedback & Hostile Reticle (`#9`)
* **#9a — Shared PBR Fresnel Rim Glow (`Strong Yes`):**
  Patch the shared character base material once via `onBeforeCompile` (4 ALU ops) with a branch/phase-tinted `uRimColor` uniform.
  * *Budget:* `+0` draw calls/tris, `+~0.04 ms` iGPU, `+~0.001 ms` CPU, `~2 KB`.
* **#9b — Hit-Flash & Death Exit (`Yes` — simplified):**
  Swap a brief emissive hit-flash material (2–4 pooled clones, not 38) on impact and end deaths with a smooth ground-sink/fade + pooled ash burst (avoiding Early-Z-breaking `discard` dissolve shaders).
  * *Budget:* `+0` draw calls/tris, `0 ms` extra GPU, `+~0.01 ms` CPU, `~10 KB`.
* **#9c — Hostile Multi-Part Ground Reticle (`Strong Yes`):**
  Replace the purple torus in `ensureTargetMarker` with a crimson/gold hostile ring, rotating inward chevron ticks, and an outer ring on the Crypt Warden.
  * *Budget:* `+1` draw call, `−400` tris vs torus, `+~0.02 ms` iGPU, `+~0.005 ms` CPU, `~10 KB`.

### 4. Animated Warded Gates (`#7a`)
* **#7a — Swinging Gate Doors + Color-Coded Lock Barriers (`Strong Yes`):**
  Animate the built-in `arch_gate_left` and `arch_gate_right` nodes inside `arch_gate.glb` on `openGate` instead of hiding the arch, and render color-coded translucent rune barriers on sealed gates (enemies remaining vs. branch seals vs. Archive Key).
  * *Budget:* `+1–4` draw calls (closed gates in room), `+2–8` tris, `+~0.05 ms` iGPU, `+~0.01 ms` CPU, `~15 KB`.

### 5. East Branch Water & Crypt Floor Landmarks (`#6`)
* **#6a — Expanded East Branch Flooded Water + Caustic GLSL Shader (`Strong Yes`):**
  Fix and expand the currently `1×1` placeholder water boxes in `eastGate` and add flooded pools to `eastFlooded` using a layered-sine caustic + Fresnel GLSL water shader.
  * *Budget:* `+0–2` draw calls (East branch only; `0 ms` in 9 other rooms), `+16–64` tris, `+~0.15 ms` iGPU in East, `~10 KB`.
* **#6b — Remove `GridHelper` + Procedural GLSL Floor Sigils (`Yes` — shader/compact mask only):**
  Remove the full-map `GridHelper` and add procedural GLSL floor sigils in the Hub and Warden's Keep (shifting crimson in Phase II), keeping VRAM near zero (no large `1024×1024` RGBA canvases).
  * *Budget:* `−1` draw call in 9 rooms (`0` net in Hub/Boss), `+~0.08 ms` iGPU in Hub/Boss, `−10 KB` net RAM/VRAM.

### 6. Lean RPG HUD Polish (`#10b`)
* **#10b — Icons, Conic Cooldowns, Cast Bar & Pooled `translate3d` FCT (`Strong Yes`):**
  Replace Unicode ability/item glyphs with 10 custom SVG icons, add CSS `conic-gradient` radial cooldown clock-wipes + a player cast bar, and switch `updateCombatTexts` to a 20-node DOM pool using `transform: translate3d(...)` with horizontal scatter and size/color tiers.
  * *Budget:* `0` WebGL cost, `+~0.03 ms` DOM compositor, net faster CPU (no `left`/`top` layout thrash), `~35 KB`.

---

## Combined Cost Budget (All 13 Items)
* **Draw calls:** `+4 to +8` steady / `+3 to +7` peak (`+3% to +7%`)
* **Triangles:** `−300 to +350` net (`< +0.6%`)
* **GPU frame time:** `+0.42–0.49 ms` steady / `+0.65–0.90 ms` peak on 1080p iGPU (`+0.12–0.22 ms` discrete GPU)
* **CPU frame time:** Neutral to net faster (`−0.1 to −0.3 ms` in combat via pooling)
* **RAM + VRAM:** `~240–400 KB` total (`< +0.6%`)
* **One-time boot cost:** `+3–6 ms` build + `+60–110 ms` `compileAsync` (`~0 ms` runtime "on add")

## Deferred / Rejected Items (Out of Scope)
* **High compute / VRAM:** N8AO + HDR UnrealBloom composer (`#1`), real-time directional shadow maps (`#2`), full triplanar + parallax walk (`#4`), heavy 2K HDRIs (`#3`).
* **Low value / poor trade-off in `miniworld`:** Sky dome / PMREM IBL / roof-darkness ramp (`#3` — camera looks downward and GLBs are `metallicFactor: 0`), wall occlusion fade (`#7b` — Early-Z cost across all walls for a narrow edge case), offscreen 3D portrait renderer (`#10b` — 29 of 36 enemies share `skeletonWarrior.glb`), offscreen target edge arrow (`#9c` — rooms fit in view), B-tier trims (`#2` soft blobs, `#4` detail normals, `#10a` Ravenrest grass).

## Performance Guardrails for Implementation
1. Pre-compile every new custom `ShaderMaterial` inside boot-time `compileAsync` (zero runtime link hitches).
2. Pool all combat visuals and DOM combat-text nodes upfront (zero per-cast geometry/material/DOM churn).
3. Instance torch flames and glow pools (`+4` draws total, matching `blobShadowMesh`).
4. Keep character rim glow on shared materials and pool only 2–4 hit-flash material swaps instead of cloning across all 38 enemies.
