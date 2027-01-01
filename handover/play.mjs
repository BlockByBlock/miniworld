import { withBrowserPage } from '/home/user/miniworld/.claude/worktrees/agent-a0f8f4c691e1df38d/tests/browser/harness.mjs';
import { openGame } from '/home/user/miniworld/.claude/worktrees/agent-a0f8f4c691e1df38d/tests/browser/player.mjs';
const [scene, version, branch = 'Nature', KEY = '5'] = process.argv.slice(2);
const shots = `/tmp/claude-0/s/137143294820/scratchpad/druid3/shots/${scene}-${version}`;
await withBrowserPage(async ({ page, origin }) => {
  const game = await openGame(page, `${origin}/?e2e&scene=${scene}&hero=druid&branch=${branch}&difficulty=heroic&ultimate=none&version=${version}`);
  await game.frames(10);
  const look = async (what) => { const v = await game.view(); const e = v.hero.effects ?? {}; console.log(what, JSON.stringify({ hp: v.playerHp, max: v.playerMaxHp, animal: e.animal, wild: e.wildTimer, as: e.wildAs, tree: e.tree, wait: e.treeWait, comp: (v.companions ?? v.hero.companions ?? []).map?.((c) => [c.kind, c.hp, c.remaining, c.down]), foes: (v.enemies ?? []).filter((x) => !x.dead && x.awake).map((x) => x.hp), err: v.windowRuntimeErrors })); return v; };
  const v = await look('start'); console.log(Object.keys(v).join(' '), JSON.stringify(v.hero).slice(0, 900));
  const metrics = () => page.evaluate(() => window.__cryptTest.renderMetrics());
  const m0 = await metrics();
  await page.keyboard.press('1'); await game.frames(20);
  await page.keyboard.press(KEY); await game.frames(14); await look('animal'); await game.frames(20);
  await page.keyboard.press(KEY); await game.frames(14); await look('human again'); await game.screenshot(`${shots}-wild.png`);
  await page.keyboard.press('1'); 
  for (let i = 0; i < 6; i++) { await game.frames(1); await game.screenshot(`${shots}-strike${i}.png`); } await look('struck');
  for (let i = 0; i < 200; i++) { const { playerHp, playerMaxHp } = await game.view(); if (playerHp < playerMaxHp * 0.3) break; await page.evaluate(() => window.__cryptTest.damagePlayer(6)); await game.frames(1); }
  await game.frames(4); await look('tree grows'); await game.screenshot(`${shots}-tree0.png`);
  await game.frames(14); await look('tree stands'); await game.screenshot(`${shots}-tree1.png`);
  for (let i = 0; i < 7; i++) { await game.frames(16); await look(`tree +${i + 1}`); if (i % 2 === 0) await game.screenshot(`${shots}-later${i}.png`); }
  const m1 = await metrics(); console.log('programs', m0.programs, m1.programs, 'geometries', m0.geometries, m1.geometries, 'calls', m1.calls);
}, { peek: true });
