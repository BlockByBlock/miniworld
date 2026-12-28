import { strict as assert } from 'node:assert';
import test from 'node:test';

import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

test('low-compute QoL features: practice target, pause tabs/settings, click-to-move, auto-loot, interrupts, and death recap', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const game = await openGame(page, `${origin}/?e2e`);

    // 1. Click-to-move in town (right-click ground) + WASD cancel.
    const startPos = (await game.view()).position;
    await page.mouse.click(640, 420, { button: 'right' });
    await game.frames(12);
    const afterWalkPos = (await game.view()).position;
    const walkedDist = Math.hypot(afterWalkPos.x - startPos.x, afterWalkPos.z - startPos.z);
    assert.ok(walkedDist > 0.25, `expected right-click walk to move player, moved ${walkedDist.toFixed(3)}`);
    await page.keyboard.down('w');
    await game.frames(2);
    await page.keyboard.up('w');
    assert.equal(await page.evaluate(() => window.__cryptTest.isClickMoving()), false, 'WASD must cancel click-to-move');

    // 2. Town Practice Target (select, test Sword + Fire for live DPS, then clean handoff into crypt).
    await page.evaluate(() => {
      window.__cryptTest.placeAt(6.2, 10.2);
      window.__cryptTest.selectTownDummy();
    });
    await game.frames(2);
    const targetVisible = await page.locator('#target-card').isVisible();
    const abilityVisible = await page.locator('#ability-strip').isVisible();
    assert.equal(targetVisible, true, 'selecting Archery Target should reveal target card');
    assert.equal(abilityVisible, true, 'selecting Archery Target should reveal action bar');
    assert.equal(await page.locator('#target-name').textContent(), 'Archery Target');

    // Heal & Ward stay disabled in town.
    assert.equal(
      await page.locator('[data-ability="heal"]').evaluate((el) => el.classList.contains('is-unusable')),
      true,
      'Heal should be unusable in town',
    );
    await page.keyboard.press('1');
    await game.frames(16);
    await page.keyboard.press('2');
    await game.frames(16);
    const practice = await page.evaluate(() => window.__cryptTest.getPracticeSummary());
    assert.ok(practice.hits >= 2 && practice.dps > 0, `expected practice hits and DPS, got ${JSON.stringify(practice)}`);

    // 3. Pause modal tabs (Settings / Journal / Deeds) and low-compute toggles.
    await page.keyboard.press('p');
    assert.equal(await page.locator('#pause-screen').isVisible(), true);
    await page.locator('#fps-cap-button').click();
    assert.equal(await page.locator('#fps-cap-button').textContent(), '60 FPS');
    await page.locator('#fps-cap-button').click();
    assert.equal(await page.locator('#fps-cap-button').textContent(), '30 FPS (Low power)');
    await page.locator('#fps-cap-button').click();
    assert.equal(await page.locator('#fps-cap-button').textContent(), 'Auto');

    await page.locator('#reduced-motion-button').click();
    assert.equal(await page.locator('#reduced-motion-button').textContent(), 'On');
    await page.locator('#auto-loot-button').click();
    assert.equal(await page.locator('#auto-loot-button').textContent(), 'Off');
    await page.locator('#auto-loot-button').click();
    assert.equal(await page.locator('#auto-loot-button').textContent(), 'On');

    await page.locator('[data-pause-tab="journal"]').click();
    const journalText = await page.locator('#journal-content').textContent();
    assert.match(journalText, /The Crypt Warden/);
    assert.match(journalText, /Rimebound Rune/);
    assert.match(journalText, /Vanguard/);

    await page.locator('[data-pause-tab="deeds"]').click();
    assert.equal(await page.locator('#deeds-list .deed-item').count(), 6);

    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#pause-screen').isHidden(), true);

    // 4. Entering the crypt cleanly resets town practice cooldowns and target.
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(2);
    const afterEnter = await game.view();
    assert.equal(afterEnter.mode, 'dungeon');
    assert.equal(afterEnter.target, null);
    assert.equal(afterEnter.ready.includes('fire'), true, 'practice cooldowns must reset upon entering the crypt');

    // 5. Walk-over Auto-Loot collects drops after AUTO_LOOT_DELAY without pressing E.
    await page.evaluate(() => {
      window.__cryptTest.placeAt(0, 26.8);
      window.__cryptTest.createLootAtPlayer('healingDraft');
    });
    // Start the dungeon run (auto-loot activates once the delve is underway) and advance > 0.4s.
    await page.keyboard.press('w');
    await game.frames(12);
    const afterAutoLoot = await game.view();
    assert.equal(afterAutoLoot.loot[0]?.collected, true, 'walk-over auto-loot should collect nearby drop after delay');
    assert.ok(afterAutoLoot.draftSlot >= 0, 'auto-looted Gravebloom Draft should appear in backpack');

    // A second copy of a carried relic stays on the floor.
    for (let copy = 0; copy < 2; copy += 1) {
      await page.evaluate(() => window.__cryptTest.createLootAtPlayer('ossuaryEdge'));
      await game.frames(12);
    }
    const edges = (await game.view()).loot.filter(({ itemId }) => itemId === 'ossuaryEdge');
    assert.deepEqual(edges.map(({ collected }) => collected), [true, false], 'auto-loot should leave a duplicate relic');

    // A skipped duplicate relic on the floor must not block opening a nearby chest with E.
    await page.evaluate(() => {
      window.__cryptTest.openGateById('entry-corridor');
      window.__cryptTest.placeAt(0, 12.8);
      window.__cryptTest.createLootAtPlayer('ossuaryEdge');
    });
    await game.frames(12);
    await page.keyboard.press('e');
    await game.frames(2);
    const afterCacheInteract = await game.view();
    assert.equal(
      afterCacheInteract.chests.find(({ id }) => id === 'hub-cache')?.opened,
      true,
      'E should open Bell Hub cache instead of picking up a duplicate relic',
    );
    const uncollectedDuplicates = afterCacheInteract.loot.filter(
      ({ itemId, collected }) => itemId === 'ossuaryEdge' && !collected,
    );
    assert.equal(uncollectedDuplicates.length, 2, 'duplicate relics should remain uncollected when opening the cache');

    // 6. Interruptible cast bar + Frostbolt interrupt feedback in westGate.
    await page.evaluate(() => {
      window.__cryptTest.placeAt(0, 12);
      window.__cryptTest.openGateById('west-corridor');
      window.__cryptTest.placeAt(-20, 9.2);
    });
    // Advance frames so westGate enemies become visible, then select Dustbound Ringer.
    await game.frames(2);
    const selected = await page.evaluate(() => window.__cryptTest.selectEnemyByName('Dustbound Ringer'));
    assert.equal(selected, true, 'expected to select Dustbound Ringer');
    await game.frames(1);
    let sawInterruptible = false;
    for (let step = 0; step < 120; step += 1) {
      await game.frames(1);
      const hasInterruptChip = await page.locator('#target-status .status-chip.is-interruptible').count();
      const hasInterruptBar = await page.locator('.enemy-cast.is-interruptible:not(.is-hidden)').count();
      if (hasInterruptChip > 0 && hasInterruptBar > 0) {
        sawInterruptible = true;
        break;
      }
    }
    assert.equal(sawInterruptible, true, 'expected Dustbound Ringer to show interruptible cast highlight');
    // A person needs about 0.3 s to notice the prompt and press the key.
    await game.frames(6);
    await page.keyboard.press('3');
    await game.frames(20);
    const statsAfterInterrupt = await page.evaluate(() => window.__cryptTest.getRunStats());
    assert.ok(statsAfterInterrupt.castsInterrupted >= 1, `expected Frostbolt interrupt count >= 1, got ${JSON.stringify(statsAfterInterrupt)}`);

    // 7. Death Recap & End-of-Run Breakdown on defeat.
    await page.evaluate(() => {
      window.__cryptTest.damagePlayer(20, 'Dustbound Ringer', { attackLabel: 'DEATH PULSE', isBossTelegraph: false });
      window.__cryptTest.damagePlayer(150, 'Crypt Warden', { attackLabel: 'WARDEN SLAM', isBossTelegraph: true });
    });
    await game.frames(2);
    assert.equal(await page.locator('#end-screen').isVisible(), true);
    assert.equal(await page.locator('#run-summary').isVisible(), true);
    assert.equal(await page.locator('#death-recap').isVisible(), true);
    const recapText = await page.locator('#death-recap-list').textContent();
    assert.match(recapText, /WARDEN SLAM/);
    assert.match(recapText, /INTERRUPTED/);
    assert.deepEqual(errors, []);
  });
});
