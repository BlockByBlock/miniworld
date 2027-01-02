# Forgotten Crypt

Three.js/Vite game with a rendered browser client and a deterministic headless
simulation. `README.md` covers play, setup, and what each folder is for. To find a
file, run `npm run map`, or `npm run map -- gate` for whatever has to do with gates.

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
- New sections or fields in `src/data/` need a matching check in
  `src/world-data.js` and a test, because nothing else catches bad level data.
- Progression changes go through `DELVE_STEPS` in `src/game/delve-route.js`,
  which the headless and browser delves share.
- A plain page resumes the checkpoint in `localStorage`. `?e2e` pages start
  fresh in town and never touch it, so use those unless you are testing saves.
- Bundled assets need matching entries in `ASSET_CREDITS.md` and
  `THIRD_PARTY_NOTICES.md`, because their licenses follow them into this public
  repo.

## Where things go

`tests/structure.test.mjs` checks most of this.

- One file for one thing, and its first comment says in one sentence what that is.
  `npm run map` shows those sentences. No file may grow past 1,600 lines, and most stay
  under 500: when one gets long, move out the part that can stand alone.
- `src/client/page.js`, `world.js`, `session.js`, and `stage.js` are the ground of the
  client: they import only each other. The other files there may import any file,
  but must not use what they import while they are still being read, only later in a
  function. So no order of imports can break the game.
- A name that is misspelled, missing, or left over fails `npm run lint`.
- A `let` that is exported is changed only in its own file. When another file has to
  change it, export a small function for that.
- What is not part of `src/client` gets what it needs as arguments, and imports nothing
  from there. That is why it can be tested without a browser.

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
  and pool combat VFX, projectiles, bursts, telegraphs, loot
  geometries/materials, scratch vectors/colors, and floating HUD nodes upfront.
  Never call `new THREE.*Geometry`, `new THREE.*Material`, or `.dispose()` on
  every swing, cast, hit, or enemy drop.
- **Effects go through `src/effects/spell-fx.js` and `spell-shapes.js`.** They draw
  every spark, sigil, and volume in four calls, so a new effect is a few lines in
  `src/effects/spell-show.js`, never a new mesh. Mind overdraw: many large, overlapping
  shapes are what slows an integrated GPU.
- **Still things use the finish from `src/scenery/stone-finish.js`,** not the standard
  material their models come with. It costs less per pixel and shares one shader.
- **No mid-run shader compilation.** Keep the dungeon point-light pool fixed at
  `DUNGEON_LIGHT_POOL_SIZE = 5` (zero unused intensities instead of removing
  lights) and prewarm every custom `ShaderMaterial` before anyone can enter the
  crypt, so `renderer.info.programs` never grows during a run.
- **The village opens first.** `buildJourney()` in `src/client/building.js` builds
  whatever lies beyond the village, one journey at a time. It is a generator run by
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

- While working, run `npm run test:changed -- tests/*.test.mjs`. It runs only the
  quick tests that something changed for. The stop check runs the same, and the build.
- Of the browser tests, run only the files for what you touched, such as
  `npm run test:browser -- gates`, or part of one with `--only=<words of a name>`:
  - `heroes` and `skills`: heroes, their skills, and the hero screen
  - `bosses`: bosses and their attacks
  - `gates`: gates and corridors
  - `delve`: rooms, spawns, and the way through them
  - `story`: Wren's notes and the people who are rescued
  - `village`: the village, and loading what comes after it
  - `checkpoint`: saves and reloads
  - `qol`: controls, settings, loot, and chests
  - `presentation`: graphics, layout, and the performance budget
  - `play`: the tools `npm run play` and `npm run scene`
- To look at one part of the game, open its scene: `npm run scene -- shoreHarbor`.
  `src/game/scenes.js` says how scenes work. To try several things there, keep it open
  with `npm run play -- open shoreHarbor`, and open it again after a change to the game.
- When a change touches how strong anybody is, run `npm run balance -- --save` before it and
  `npm run balance` after it. It plays the whole game with every hero, without a browser, and
  shows how much longer or shorter each one takes and what they drink. It compares; it does
  not say how hard the game is. The quick tests only play one game with each hero; whether
  one is far faster than another is checked by `npm test`, which runs `tests/full` as well.
- Start a full run (`bash scripts/check.sh` or `npm run test:playthrough`) only when
  the owner asks for one. Say when one is due, such as before a merge or after a
  change that reaches many areas.
- For anything a player can see or do, follow `.claude/skills/verify/SKILL.md`.
  Tests check few panels, at one window size, and never judge how it looks.
- When creating or revising 3D models in Blender, follow
  `.claude/skills/kaykit-models/SKILL.md` and `docs/models/kaykit-style.md`, using
  `tools/kaykit/` to match the bundled KayKit assets and verify side-by-side renders.
- For documentation-only changes, `git diff --check` is enough.
- If a check looks wrong, say so instead of loosening it. Report what still
  fails and what you could not check.

Commit, push, deploy, or publish only when asked, because the repo is public and
nothing on GitHub checks a push, to a pull request or to `main`. Leave unrelated work
as you found it.
