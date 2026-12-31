---
name: verify
description: Check a change by playing the real game in a headless browser. Use before committing any change to src/, public/, or index.html, and when asked to run or screenshot the game.
---

# Verify a change by playing the game

Passing tests do not finish this. Play the part you changed and look at it.

## Install

```sh
npm ci
npx playwright install chromium   # skip when CHROME_PATH is set or Chrome is installed
```

## Play

Every room is a scene, and so is every stop in the village. This opens some of
them in the middle of a run, with the skills and relics a player would have by
then, prints what is there, and saves a picture of each in `dist/`:

```sh
npm run scene -- shoreHarbor shoreWreck --hero=mage
npm run scene -- shoreCamp --fight --seed=3
```

`tools/scene.mjs` lists the other options. In a normal browser, the address is
`?e2e&scene=shoreHarbor&hero=mage`.

To try several things in one place, keep the game open. Opening takes seconds, and each
command after it a moment:

```sh
npm run play -- open shoreHarbor --hero=mage
npm run play -- run "game.fight()"
npm run play -- picture after-the-fight
npm run play -- close
```

`run` knows the same `game` and `page` as the script below. Open the game again after
every change to its files.

To do more than look, run this from the repo root. It starts its own server on a
free port, needs no screen, and saves nothing. Replace the middle with a route to
what you changed, and start from the scene before it.

```sh
node --input-type=module <<'JS'
import { withBrowserPage } from './tests/browser/harness.mjs';
import { openGame } from './tests/browser/player.mjs';

await withBrowserPage(async ({ page, origin }) => {
  const game = await openGame(page, `${origin}/?e2e&scene=hub`);
  await game.frames(20);

  await game.fight();
  await game.openGate('west-corridor');
  await game.walkTo({ x: -26, z: 9 });
  await game.fight();

  const { roomId, playerHp, windowRuntimeErrors } = await game.view();
  console.log({ roomId, playerHp, windowRuntimeErrors });
  await game.screenshot('dist/verify.png');
}, { peek: true });
JS
```

- `game` plays with real keys and clicks: `walkTo`, `openGate`, `openChest`,
  `fight`, `pressUntil`. Time stands still between calls; `frames(20)` is one
  second of game time. Only `screenshot` draws the scene, so use it for pictures,
  and it needs `peek: true`. Without that a page skips all work on graphics.
- `DELVE_STEPS` in `src/game/delve-route.js` has the route to every room, and
  `src/data/world.json` has the ids and positions.
- `page.evaluate(() => window.__cryptTest.clearRoom())` clears a room at once.
  Fight for real when the change touches combat.
- Every call to the page takes longer than a frame of the game. To watch for
  something, wait inside the page: `window.__play.until(isTrue, { frames: 200 })`.
- `?e2e` pages start fresh in town and never touch the checkpoint. For
  checkpoint changes, use a plain page and drive `page` directly, as
  `tests/browser/checkpoint.test.mjs` does: `game` needs `?e2e`, and it freezes
  the clock, so a reload never finishes.

## For every change

1. Do the thing you changed, the way a player would.
2. Try something that should fail, such as opening a gate before its room is
   clear, and check that the game refuses with the right message.
3. Open the screenshot and look at it. Report what you saw, the printed state,
   and anything you could not check.

Then run the browser tests of that area, as `AGENTS.md` says. A full run waits until
the owner asks for one.
