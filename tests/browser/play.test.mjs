import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../tools/play.mjs', import.meta.url));

// A window of its own, so nobody's open game is closed.
const play = (...args) => new Promise((resolve) => {
  execFile(process.execPath, [TOOL, ...args, `--window=test-${process.pid}`], (error, stdout, stderr) => {
    resolve({ code: error?.code ?? 0, stdout, stderr });
  });
});

test('npm run play keeps one game open from command to command', { timeout: 120_000 }, async (t) => {
  t.after(() => play('close'));
  const early = await play('state');
  assert.equal(early.code, 1);
  assert.match(early.stderr, /No game is open/);
  const nowhere = await play('open', 'nowhere');
  assert.equal(nowhere.code, 1);
  assert.match(nowhere.stderr, /No scene is called nowhere/);

  const opened = await play('open', 'hub', '--hero=mage');
  assert.equal(opened.code, 0, opened.stderr);
  assert.match(opened.stdout, /roomId: 'hub'/);
  assert.equal((await play('run', 'await page.evaluate(() => { window.marked = 7; window.__cryptTest.clearRoom(); }); await game.openGate("west-corridor");')).code, 0);
  const later = await play('run', '[await page.evaluate(() => window.marked), (await game.view()).hero.id]');
  assert.match(later.stdout, /\[ 7, 'mage' \]/, 'it is still the same page');

  // A mistake is reported, and the game goes on.
  const lost = await play('run', 'game.walkTo({ x: 999, z: 0 })');
  assert.equal(lost.code, 1);
  assert.match(lost.stderr, /no way on foot/);
  assert.equal((await play('state')).code, 0);

  // Closing works even while something runs that never ends.
  const stuck = play('run', 'new Promise(() => {})');
  assert.match((await play('close')).stdout, /Closed/);
  assert.equal((await stuck).code, 1);
  assert.equal((await play('state')).code, 1);
});
