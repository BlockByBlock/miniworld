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

Run this from the repo root. It starts its own server on a free port, needs no
screen, and saves nothing. Replace the middle with a route to what you changed.

```sh
node --input-type=module <<'JS'
import { withBrowserPage } from './tests/browser/harness.mjs';
import { openGame } from './tests/browser/player.mjs';

await withBrowserPage(async ({ page, origin }) => {
  const game = await openGame(page, `${origin}/?e2e`);
  await page.evaluate(() => window.__cryptTest.enterDungeon());
  await game.frames(20);

  await game.openGate('entry-corridor');
  await game.walkTo({ x: 0, z: 12.5 });
  await game.openGate('west-corridor');
  await game.walkTo({ x: -26, z: 9 });
  await game.fight();

  const { roomId, playerHp, windowRuntimeErrors } = await game.view();
  console.log({ roomId, playerHp, windowRuntimeErrors });
  await game.screenshot('dist/verify.png');
});
JS
```

- `game` plays with real keys and clicks: `walkTo`, `openGate`, `openChest`,
  `fight`, `pressUntil`. Time stands still between calls; `frames(20)` is one
  second of game time. Only `screenshot` draws the scene, so use it for pictures.
- `DELVE_STEPS` in `src/game/delve-route.js` has the route to every room, and
  `src/data/world.json` has the ids and positions.
- To reach a far room quickly, clear the rooms on the way with
  `page.evaluate(() => window.__cryptTest.clearRoom())`. Fight for real when the
  change touches combat.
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

Then run `bash scripts/check.sh`. If the change touches combat, rooms, or
spawns, run `npm run test:playthrough` too.
