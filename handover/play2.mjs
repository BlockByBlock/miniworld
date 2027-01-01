import { withBrowserPage } from '/home/user/miniworld/.claude/worktrees/agent-a0f8f4c691e1df38d/tests/browser/harness.mjs';
import { openGame } from '/home/user/miniworld/.claude/worktrees/agent-a0f8f4c691e1df38d/tests/browser/player.mjs';
const shots = `/tmp/claude-0/s/137143294820/scratchpad/druid3/shots/g`;
await withBrowserPage(async ({ page, origin }) => {
  const game = await openGame(page, `${origin}/?e2e&scene=shoreHarbor&hero=druid&branch=${process.argv[2]}&difficulty=heroic&ultimate=none&version=2`);
  await game.frames(10); await page.keyboard.press('1'); await game.frames(20);
  for (let n = 0; n < 2; n++) { await page.keyboard.press('6'); await game.frames(40); }
  await page.keyboard.press('6'); await game.frames(40); let v = await game.view(); console.log(v.hero.effects.animal, v.hero.effects.wildTimer, v.hero.effects.wildAs);
  if (v.hero.effects.animal) { await page.keyboard.press('6'); await game.frames(14); v = await game.view(); console.log(v.hero.effects.animal, v.hero.effects.wildTimer, v.hero.effects.wildAs); }
  await page.keyboard.press('1');
  for (let i = 0; i < 6; i++) { await game.frames(1); await game.screenshot(`${shots}-bull${i}.png`); }
  for (let i = 0; i < 200; i++) { v = await game.view(); if (v.companions?.length || v.playerHp < v.playerMaxHp * 0.3) break; await page.evaluate(() => window.__cryptTest.damagePlayer(6)); await game.frames(1); }
  await game.frames(3); v = await game.view(); console.log('tree', JSON.stringify(v.companions), v.playerHp, v.playerMaxHp);
  // A second time right away: it has to wait.
  await page.evaluate(() => window.__cryptTest.clearRoom()); 
  for (let i = 0; i < 24; i++) { await game.frames(1); v = await game.view(); if (!v.hero.effects.tree) { console.log('crash after', i); break; } }
  for (let i = 0; i < 4; i++) { await game.screenshot(`${shots}-crash${i}.png`); await game.frames(2); }
  for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__cryptTest.damagePlayer(4)); await game.frames(1); }
  v = await game.view(); console.log('again? companions', JSON.stringify(v.companions), 'hp', v.playerHp, 'wait', v.hero.effects.treeWait, v.windowRuntimeErrors);
}, { peek: true });
await withBrowserPage(async ({ page, origin }) => {
  for (const version of [1, 2]) {
    const game = await openGame(page, `${origin}/?e2e&scene=shoreHarbor&hero=druid&branch=Nature&difficulty=heroic&ultimate=none&version=${version}`);
    await game.frames(10); await page.keyboard.press('k'); await game.frames(4);
    for (const id of ['still_wild', 'old_tree', 'in_bloom']) {
      await page.locator(`[data-tile="${id}"]`).first().click({ timeout: 9000 }); await game.frames(4); await game.screenshot(`${shots}-panel${version}-${id}.png`);
      console.log(id, await page.locator('.skill-panel').first().evaluate((e) => [e.innerText, e.scrollHeight, e.clientHeight]));
    }
    await page.goto('about:blank');
    break;
  }
}, { peek: true });
