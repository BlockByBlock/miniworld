import { withBrowserPage } from '/home/user/miniworld/.claude/worktrees/agent-a0f8f4c691e1df38d/tests/browser/harness.mjs';
import { openGame } from '/home/user/miniworld/.claude/worktrees/agent-a0f8f4c691e1df38d/tests/browser/player.mjs';
const shots = `/tmp/claude-0/s/137143294820/scratchpad/druid3/shots/t`;
await withBrowserPage(async ({ page, origin }) => {
  const game = await openGame(page, `${origin}/?e2e&scene=shoreHarbor&hero=druid&branch=Nature&difficulty=heroic&ultimate=none&version=2`);
  await game.frames(10); await page.keyboard.press('1'); await game.frames(8);
  const hurt = async () => { let v; for (let i = 0; i < 200; i++) { v = await game.view(); if (v.playerHp < v.playerMaxHp * 0.29) break; await page.evaluate(() => window.__cryptTest.damagePlayer(3)); } return v; };
  await hurt(); await game.frames(8); let v = await game.view(); console.log(JSON.stringify(v.companions), v.playerHp, v.enemies.filter((e) => e.awake).map((e) => e.hp));
  await page.evaluate(() => window.__cryptTest.damageBeasts(900)); 
  for (let i = 0; i < 6; i++) { await game.frames(1); await game.screenshot(`${shots}-crash${i}.png`); }
  v = await game.view(); console.log('crashed', JSON.stringify(v.companions), v.playerHp, v.enemies.filter((e) => e.awake).map((e) => e.hp));
  await hurt(); await game.frames(2); v = await game.view(); console.log('again', v.companions.length, v.playerHp, v.hero.effects.treeWait, v.windowRuntimeErrors);
}, { peek: true });
