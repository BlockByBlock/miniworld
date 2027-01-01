const W = '/home/user/miniworld/.claude/worktrees/agent-a1a2735a825ab88be';
const { withBrowserPage } = await import(`${W}/tests/browser/harness.mjs`);
const { openGame } = await import(`${W}/tests/browser/player.mjs`);
const E = '/tmp/claude-0/s/137143294820/scratchpad/earth2';
for (const version of [1, 2]) await withBrowserPage(async ({ page, origin }) => {
  const game = await openGame(page, `${origin}/?e2e&scene=shoreHarbor&hero=berserker&branch=Earthshaker&version=${version}`);
  await game.frames(20);
  const v = await game.view(); console.log(version, v.roomId, v.hero.learned.filter((e) => /jump|boulder|sky|third|fire|land/.test(e)).join(' '));
  await page.keyboard.press('k'); await game.frames(4);
  for (const size of [[1440, 900], [1280, 720]]) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    for (const id of ['second_jump', 'boulder', 'two_boulders']) { await page.click(`[data-tile="${id}"]`); await game.frames(2); await game.screenshot(`${E}/panel-${id}-v${version}-${size[0]}.png`); if (size[0] === 1440) console.log((await page.locator('.skill-panel').innerText()).replace(/\s+/g, ' ')); }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('Escape'); await game.frames(4);
  // Walk to somebody and hit: how the chain, the landing and the boulder look.
  const near = async () => { const { enemies, position } = await page.evaluate(() => { const w = window.__cryptTest.whereabouts(); return { position: w.position, enemies: window.__play.view({ onlyHere: true }).enemies ?? [] }; }); return { enemies, position }; };
  const chips = () => page.evaluate(() => [...document.querySelectorAll('#player-status .status-chip, .status-chip')].map((c) => c.textContent).join(' | '));
  let shot = 0; let threw = false;
  for (let i = 0; i < 160 && shot < 3; i += 1) {
    const { enemies, position } = await near();
    const e = enemies.filter((x) => !x.dead).sort((a, b) => Math.hypot(a.x - position.x, a.z - position.z) - Math.hypot(b.x - position.x, b.z - position.z))[0];
    if (!e) { console.log('nobody', Object.keys(enemies[0] ?? {})); break; }
    const d = Math.hypot(e.x - position.x, e.z - position.z);
    if (d > 6 && i < 4) { try { await game.walkTo({ x: e.x, z: e.z }); } catch (err) { console.log(err.message); } }
    if (!threw && d < 11) { await page.keyboard.press('5'); await game.frames(12); await game.screenshot(`${E}/boulder-v${version}.png`); threw = true; await page.keyboard.press('5'); await game.frames(1); console.log('boulder again:', (await game.view()).toast); }
    await page.keyboard.press('1'); await game.frames(3);
    const text = await chips();
    if (/SAFE LANDING/.test(text)) { console.log(text); await game.screenshot(`${E}/landing-v${version}-${shot}.png`); shot += 1; await game.frames(6); }
  }
  const { playerHp, windowRuntimeErrors, roomId } = await game.view(); console.log({ playerHp, roomId, windowRuntimeErrors, shot, threw });
}, { peek: true });
