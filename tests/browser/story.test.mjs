import { strict as assert } from 'node:assert';
import test from 'node:test';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

// What nobody needs to finish the game, so no other test would miss it.
const tale = (id) => WORLD_DATA.tales.find((candidate) => candidate.id === id);
const said = (page) => page.evaluate(() => (document.querySelector('.dialogue-card').classList.contains('is-hidden')
  ? null : [document.querySelector('#dialogue-name').textContent, document.querySelector('#dialogue-copy').textContent]));

test('Wren\'s notes can be read on foot, and turned over', { timeout: 60_000 }, async () => {
  await Promise.all(['torn-note', 'torn-strip'].map((id) => withBrowserPage(async ({ page, origin }) => {
    const { roomId, name, position: [x, z], lines } = tale(id);
    const game = await openGame(page, `${origin}/?e2e&scene=${roomId}`);
    await game.walkTo({ x: x + 0.8, z });
    for (const line of [...lines, lines[0]]) {
      const { interactionCount } = await game.view();
      await game.pressUntil('e', (view) => view.interactionCount > interactionCount && view.lastInteraction.id === id, `read ${id}`);
      assert.deepEqual(await said(page), [name, line]);
    }
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  })));
});

test('Wren comes out once the harbor is safe, and the dead there want the crown back', { timeout: 60_000 }, async () => {
  await Promise.all([withBrowserPage(async ({ page, origin }) => {
    const { name, position: [x, z], lines } = tale('wren-harbor');
    const game = await openGame(page, `${origin}/?e2e&scene=shoreHarbor`);
    await game.frames(20);
    assert.notEqual((await said(page))?.[0], name, 'nobody comes out while Old Fathom is there');
    await page.evaluate(() => window.__cryptTest.clearRoom());
    await game.frames(100);
    assert.deepEqual(await said(page), [name, lines[0]]);
    await game.walkTo({ x: x + 0.6, z: z + 1 });
    await game.pressUntil('e', ({ lastInteraction }) => lastInteraction?.id === 'wren-harbor', 'speak with Wren');
    assert.deepEqual(await said(page), [name, lines[1]]);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  }), ...[['westGate', { x: -28, z: 7 }, 'Put it back.'], ['shoreGraveyard', { x: 70, z: -291 }, 'PUT IT BACK']].map(([scene, spot, words]) => withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=${scene}`);
    await game.walkTo(spot);
    const mutter = () => page.evaluate(() => document.querySelector('.combat-text.is-mutter')?.textContent);
    for (let wait = 0; wait < 20 && !(await mutter()); wait += 1) await game.frames(10);
    assert.equal(await mutter(), words, scene);
  }))]);
});

test('whoever is saved from the dead comes out and helps, and the square stays shut until everyone is safe', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const { name, lines, gift } = tale('elin-market');
    const game = await openGame(page, `${origin}/?e2e&scene=ravenMarket`);
    const objective = async () => (await game.view()).objectives.detail;
    await game.frames(20);
    assert.notEqual((await said(page))?.[0], name, 'nobody comes out while the dead are there');
    assert.match(await objective(), /Guard Elin \(.+\), Tinker Vale \(.+\)\./);
    await page.evaluate(() => window.__cryptTest.clearRoom());
    await game.frames(60);
    assert.deepEqual(await said(page), [name, lines[0]]);
    assert.equal(await page.textContent('#toast'), gift.text);
    assert.match(await objective(), /Still out there: Tinker Vale \(/);

    await game.openGate('raven-market');
    await game.walkTo({ x: -10, z: -395 });
    await game.walkTo({ x: 0, z: -406.5 });
    await page.keyboard.press('e');
    await game.frames(2);
    assert.equal(await page.textContent('#toast'), 'Somebody is still out there: Tinker Vale.');
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});
