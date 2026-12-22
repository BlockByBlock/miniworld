# Forgotten Crypt

Three.js/Vite game with a rendered browser client and a deterministic headless
simulation. `README.md` covers play, setup, and which file owns what.

## What the code does not show

- Shared gameplay decisions go in `src/game/world-rules.js`. The client and the
  headless core both read it, and a rule written in only one of them drifts.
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

## Checks

- While working, run the tests for what you changed, once.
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
