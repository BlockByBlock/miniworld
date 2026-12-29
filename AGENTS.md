# Forgotten Crypt

Three.js/Vite game with a rendered browser client and a deterministic headless
simulation. `README.md` covers play, setup, and which file owns what.

## What the code does not show

- Shared gameplay decisions go in `src/game/world-rules.js`, and what abilities and
  companions do goes in `src/game/combat.js`. The client and the headless core both
  read them, and a rule written in only one of them drifts.
- A passing headless delve does not prove that a person can finish the game,
  because the simulation ignores furniture and simplifies combat. Misplaced
  columns once blocked the only way north while every headless check passed.
- `clearRoom()` stands in for combat to keep tests fast. Use `useAction`, or
  `npm run test:playthrough`, when combat itself is what changed.
- A gate closes only after the actor is fully inside the destination room, not
  when it crosses the center. Movement and progression depend on that order.
- New sections or fields in `src/data/world.json` need a matching check in
  `src/world-data.js` and a test, because nothing else catches bad level data.
- Progression changes go through `DELVE_STEPS` in `src/game/delve-route.js`,
  which the headless and browser delves share.
- A plain page resumes the checkpoint in `localStorage`. `?e2e` pages start
  fresh in town and never touch it, so use those unless you are testing saves.
- Bundled assets need matching entries in `ASSET_CREDITS.md` and
  `THIRD_PARTY_NOTICES.md`, because their licenses follow them into this public
  repo.

## Performance budget (10-year-old PC target)

Forgotten Crypt must load quickly and hold smooth frame pacing on a ~2016 PC
(integrated GPU such as Intel HD 520/530/620, dual-core CPU, 4–8 GB shared RAM,
ANGLE/D3D11 WebGL2). `PERFORMANCE_BUDGET` in `src/optimization-contracts.js` is
the single source of truth and is enforced by
`tests/optimization-contracts.test.mjs` and `tests/browser/presentation.test.mjs`.

- **No offscreen post-processing or real-time shadow maps.** Do not add
  `EffectComposer`, HDR bloom, N8AO, full-screen grading passes, or enable
  `renderer.shadowMap.enabled`. Keep the forward render path, tone mapping,
  instanced additive halos, and single instanced blob-shadow pass.
- **Zero runtime GPU/DOM allocations in frame and combat loops.** Pre-allocate
  and pool combat VFX, projectiles, bursts, telegraphs, Ward shells, loot
  geometries/materials, scratch vectors/colors, and floating HUD nodes upfront.
  Never call `new THREE.*Geometry`, `new THREE.*Material`, or `.dispose()` on
  every swing, cast, hit, or enemy drop.
- **Effects go through `src/spell-fx.js` and `src/spell-shapes.js`.** They draw every
  spark, sigil, and volume in four calls, so a new effect is a few lines in
  `src/spell-show.js`, never a new mesh. Mind overdraw: many large, overlapping
  shapes are what slows an integrated GPU.
- **Still things use the finish from `src/stone-finish.js`,** not the standard
  material their models come with. It costs less per pixel and shares one shader.
- **No mid-run shader compilation.** Keep the dungeon point-light pool fixed at
  `DUNGEON_LIGHT_POOL_SIZE = 5` (zero unused intensities instead of removing
  lights) and prewarm every custom `ShaderMaterial` before anyone can enter the
  crypt, so `renderer.info.programs` never grows during a run.
- **The village opens first.** `buildCrypt()` in `src/main.js` builds everything
  below the hill while the player is still in the village. It is a generator run by
  `src/in-steps.js`, a few milliseconds per frame, so `yield` between pieces of
  work, and add what a run needs there instead of to `buildVillage()`. A model that
  the village shows has to be listed in `src/asset-order.js`.
- **No layout-thrashing DOM writes in hot loops.** Position moving HUD overlays
  and nameplates via GPU-composited `transform: translate3d(...)`, never
  `style.left` / `style.top`.
- **Stay inside asset and frame ceilings.** Keep bundled GLB disk size, single
  file size, per-model triangle counts, embedded textures, active draw calls,
  and frame triangles within `PERFORMANCE_BUDGET`. Instance or merge repeated
  geometry, keep room-level `VisibilityGroup` culling intact, and never loosen
  budget caps to mask a regression.

## Checks

- While working, run `npm run test:changed`. It skips every test file that passed
  before and uses nothing that changed since. Add a path to narrow it down, such
  as `-- tests/browser`.
- To look at one part of the game, open its scene: `npm run scene -- shoreHarbor`.
  `src/game/scenes.js` says how scenes work.
- When done, run `bash scripts/check.sh` once. It runs everything CI requires
  except `npm run test:playthrough`, which fights every room; run that too when
  combat, rooms, or spawns change.
- For anything a player can see or do, follow `.claude/skills/verify/SKILL.md`.
  Tests check few panels, at one window size, and never judge how it looks.
- For documentation-only changes, `git diff --check` is enough.
- If a check looks wrong, say so instead of loosening it. Report what still
  fails and what you could not check.

Commit, push, deploy, or publish only when asked, because the repo is public and
each push to an open pull request runs GitHub Actions. Nothing checks a push to
`main`. Leave unrelated work as you found it.
