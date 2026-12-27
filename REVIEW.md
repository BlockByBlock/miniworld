# Review instructions

Failure in this repo means a player cannot finish the delve, or loses a
checkpoint. Either one is always Important.

- A claim about behavior needs a file and a line as evidence.
- When a rule changes in `src/main.js` or `src/game/game-core.js`, check the
  other one. They have drifted apart before, and shared decisions belong in
  `src/game/world-rules.js`.
- When room props, spawns, corridors, or colliders change, check that the player
  can still walk through. The headless simulation ignores furniture, so its
  delve passing proves nothing here.
- When a checkpoint field changes, check that a save written by the previous
  version still loads or is discarded whole.
- If a bug is part of a pattern, say so, so every case gets fixed.
- Skip `package-lock.json`, what is inside `public/`, and anything
  `scripts/check.sh` covers. A new file in `public/` still needs entries in
  `ASSET_CREDITS.md` and `THIRD_PARTY_NOTICES.md`, which no check enforces.
- Treat any regression against the 10-year-old PC rules in `AGENTS.md` as
  Important: flag `EffectComposer`/post-FX, `shadowMap.enabled = true`,
  per-cast/per-frame `THREE.*Geometry`/`Material` creation or `.dispose()`,
  un-prewarmed `ShaderMaterial`s, dynamic light additions past the fixed pool,
  `style.left`/`style.top` positioning in update loops, or loosened caps in
  `PERFORMANCE_BUDGET`.
- Style and naming are a Nit. Report five of those at most.
