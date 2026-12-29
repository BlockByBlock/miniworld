import { strict as assert } from 'node:assert';
import test from 'node:test';

import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

test('low-compute QoL features: practice target, pause tabs/settings, click-to-move, auto-loot, interrupts, and death recap', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    // In this crypt, a Grave Ringer waits in the first room.
    const game = await openGame(page, `${origin}/?e2e&seed=7`);

    // 1. Click-to-move in town (right-click ground) + WASD cancel.
    const startPos = (await game.view()).position;
    await page.mouse.click(640, 420, { button: 'right' });
    await game.frames(12);
    const afterWalkPos = (await game.view()).position;
    const walkedDist = Math.hypot(afterWalkPos.x - startPos.x, afterWalkPos.z - startPos.z);
    assert.ok(walkedDist > 0.25, `expected right-click walk to move player, moved ${walkedDist.toFixed(3)}`);
    // The view opens on the hero, so a click beside them is a short walk.
    assert.ok(walkedDist < 1.2, `the camera was still on its way, and the walk went ${walkedDist.toFixed(3)}`);
    await page.keyboard.down('w');
    await game.frames(2);
    await page.keyboard.up('w');
    assert.equal(await page.evaluate(() => window.__cryptTest.isClickMoving()), false, 'WASD must cancel click-to-move');

    // 2. Town Practice Target (select, test key 1 + key 2 for live DPS, then clean handoff into crypt).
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

    // From across the yard, with nothing selected, one press is enough.
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__cryptTest.placeAt(0, 12));
    await game.frames(2);
    await page.keyboard.press('1');
    await game.frames(50);
    const { target, position: beside } = await game.view();
    assert.equal(target, 'Archery Target');
    assert.ok(Math.hypot(beside.x - 8.1, beside.z - 10.2) < 4, `the hero stopped at (${beside.x}, ${beside.z})`);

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
    assert.match(journalText, /Crypt Warden/);
    assert.match(journalText, /Gloamwing/);
    assert.match(journalText, /Rimebound Rune/);
    assert.match(journalText, /Berserker/);

    await page.locator('[data-pause-tab="deeds"]').click();
    assert.equal(await page.locator('#deeds-list .deed-item').count(), 7);

    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#pause-screen').isHidden(), true);

    // 4. Entering the crypt cleanly resets town practice cooldowns and target.
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(2);
    const afterEnter = await game.view();
    assert.equal(afterEnter.mode, 'dungeon');
    assert.equal(afterEnter.target, null);
    assert.equal(afterEnter.ready.includes('interrupt'), true, 'practice cooldowns must reset upon entering the crypt');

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
      window.__cryptTest.placeAt(0, 14);
      window.__cryptTest.placeAt(-9.4, 13.6);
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

    // 6. Interruptible cast bar + interrupt feedback in westGate.
    await page.evaluate(() => {
      window.__cryptTest.placeAt(0, 12);
      window.__cryptTest.openGateById('west-corridor');
      window.__cryptTest.placeAt(-26.5, 9.2);
    });
    // Advance frames so westGate enemies become visible, then select the Ringer.
    await game.frames(2);
    const selected = await page.evaluate(() => window.__cryptTest.selectEnemyByName('Grave Ringer'));
    assert.equal(selected, true, 'expected to select Grave Ringer');
    await game.frames(1);
    const sawInterruptible = await page.evaluate(() => window.__play.until(() => (
      document.querySelector('#target-status .status-chip.is-interruptible') !== null
      && document.querySelector('.enemy-cast.is-interruptible:not(.is-hidden)') !== null
    ), { frames: 220 }));
    assert.equal(sawInterruptible, true, 'expected Grave Ringer to show interruptible cast highlight');
    // A person needs about 0.3 s to notice the prompt and press the key.
    await game.frames(6);
    await page.keyboard.press('2');
    await game.frames(20);
    const statsAfterInterrupt = await page.evaluate(() => window.__cryptTest.getRunStats());
    assert.ok(statsAfterInterrupt.castsInterrupted >= 1, `expected interrupt count >= 1, got ${JSON.stringify(statsAfterInterrupt)}`);

    // 7. Death Recap & End-of-Run Breakdown on defeat.
    await page.evaluate(() => {
      window.__cryptTest.damagePlayer(20, 'Grave Ringer', { attackLabel: 'DEATH PULSE', isBossTelegraph: false });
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

test('one press finds an enemy, walks there, and strikes, and holding the key goes on', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await page.keyboard.press('1');
    await game.frames(2);
    assert.match((await game.view()).toast, /no enemy here/i);
    await page.evaluate(() => {
      window.__cryptTest.openGateById('entry-corridor');
      window.__cryptTest.placeAt(0, 12);
      window.__cryptTest.openGateById('west-corridor');
      window.__cryptTest.placeAt(-20.5, 9);
    });
    await game.frames(4);
    const hurt = async () => (await game.view()).enemies.filter(({ roomId, hp, maxHp }) => roomId === 'westGate' && hp < maxHp);
    assert.equal((await game.view()).target, null);
    await page.keyboard.press('1');
    for (let step = 0; step < 30 && (await hurt()).length === 0; step += 1) await game.frames(4);
    const [first] = await hurt();
    assert.ok(first, 'one press never reached an enemy');
    assert.equal((await game.view()).target, first.name);

    // Holding the key keeps hitting, about as fast as the ability allows.
    await page.keyboard.down('1');
    await game.frames(60);
    await page.keyboard.up('1');
    const { attack } = WORLD_DATA.heroes.roster.knight.abilities;
    const wounded = await hurt();
    const lost = wounded.reduce((sum, { hp, maxHp }) => sum + maxHp - hp, 0);
    assert.ok(lost > attack.damage * 5, `three seconds of holding did ${lost} damage`);

    // Letting go stops, and steering away calls off a walk to an enemy.
    await game.frames(20);
    const after = (await hurt()).map(({ hp }) => hp);
    await game.frames(20);
    assert.deepEqual((await hurt()).map(({ hp }) => hp), after);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('a full backpack can be emptied, and what was dropped stays on the floor until asked for', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);
    const items = () => page.evaluate(() => [...document.querySelectorAll('[data-inventory-slot]')].map((slot) => slot.getAttribute('aria-label').split('.')[0]));
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await page.keyboard.press('s');
    await page.evaluate(() => {
      for (const itemId of ['ossuaryEdge', 'emberCharm', 'frostRune', 'healingDraft', 'healingDraft', 'healingDraft', 'healingDraft']) {
        window.__cryptTest.createLootAtPlayer(itemId);
      }
    });
    await game.frames(30);
    assert.equal((await items()).filter((item) => item.startsWith('Empty')).length, 0, 'the backpack is not full');
    await page.keyboard.press('e');
    await game.frames(2);
    assert.match((await game.view()).toast, /backpack is full.*drop/i);

    // The equipped relic goes too, and the waiting draft takes its place.
    await page.locator('[data-inventory-slot="0"]').click();
    assert.match(await page.locator('#equipped-item').textContent(), /Ossuary Edge/);
    await page.locator('[data-drop-slot="0"]').click();
    assert.match((await game.view()).toast, /Ossuary Edge dropped/);
    assert.match(await page.locator('#equipped-item').textContent(), /No relic/);
    await game.frames(30);
    assert.deepEqual((await items())[0], 'Gravebloom Draft');

    // A right-click drops as well. Nothing comes back by itself, but E takes one.
    await page.locator('[data-inventory-slot="1"]').click({ button: 'right' });
    await game.frames(40);
    assert.match((await items())[1], /^Empty/);
    await page.keyboard.press('e');
    await game.frames(4);
    assert.match((await items())[1], /Ember Charm|Ossuary Edge/);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('pointing at an item on the floor says what it is', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=hub`);
    const label = page.locator('.drop-label');
    const pointAt = async (itemId) => {
      const { x, y } = await page.evaluate((id) => window.__cryptTest.whereIs(id), itemId);
      await page.mouse.move(x, y);
      await game.frames(3);
    };
    // Items that were dropped stay on the floor until somebody presses E.
    for (const [itemId, spot] of [['ossuaryEdge', { x: 3, z: 12 }], ['healingDraft', { x: 3, z: 15 }]]) {
      await game.walkTo(spot);
      await page.evaluate((id) => window.__cryptTest.createLootAtPlayer(id), itemId);
      await game.frames(12);
      await page.locator('[data-inventory-slot="0"]').click({ button: 'right' });
    }
    await game.walkTo({ x: 0, z: 13.5 });
    await game.frames(20);
    assert.equal(await label.isVisible(), false);

    for (const itemId of ['ossuaryEdge', 'healingDraft']) {
      const { name, rarity, description } = WORLD_DATA.items[itemId];
      await pointAt(itemId);
      assert.equal(await label.isVisible(), true, itemId);
      assert.equal(await label.locator('.drop-label-name').textContent(), name);
      assert.equal(await label.locator('.drop-label-rarity').textContent(), rarity);
      assert.equal(await label.locator('.drop-label-text').textContent(), description);
      assert.equal(await label.locator('.drop-label-icon svg').count(), 1, `${itemId} icon`);
    }
    assert.equal(await page.locator('#scene').getAttribute('data-hover'), 'interact');

    // The mouse rests, but the hero and the view move on.
    await page.keyboard.down('w');
    await game.frames(16);
    await page.keyboard.up('w');
    assert.equal(await label.isVisible(), false, 'nothing is under the mouse any more');

    await pointAt('healingDraft');
    assert.equal(await label.isVisible(), true);
    await page.keyboard.press('p');
    assert.equal(await label.isVisible(), false, 'the pause screen covers the floor');
    await page.keyboard.press('p');

    await game.walkTo({ x: 3, z: 15 });
    await pointAt('healingDraft');
    assert.equal(await label.isVisible(), true);
    await game.pressUntil('e', ({ draftSlot }) => draftSlot >= 0, 'pick up the draft');
    assert.equal(await label.isVisible(), false, 'nothing is left to describe');
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('a click opens a chest, from afar as well, but not in the middle of a fight', { timeout: 60_000 }, async () => {
  const clickOn = async (page, chestId) => {
    const { x, y } = await page.evaluate((id) => window.__cryptTest.whereIs(id), chestId);
    await page.mouse.click(x, y);
  };
  const isOpen = ({ chests }, chestId) => chests.find(({ id }) => id === chestId).opened;
  await Promise.all([
    withBrowserPage(async ({ page, origin }) => {
      const game = await openGame(page, `${origin}/?e2e&scene=hub`);
      await game.walkTo({ x: -5, z: 14.6 });
      await game.frames(30);
      const { interactionCount } = await game.view();
      await clickOn(page, 'hub-cache');
      await game.frames(2);
      assert.equal(isOpen(await game.view(), 'hub-cache'), false, 'the hero has to walk there first');
      await game.frames(50);
      const view = await game.view();
      assert.equal(isOpen(view, 'hub-cache'), true);
      assert.equal(view.interactionCount, interactionCount + 1);
      assert.match(view.toast, /restores vitality/);
      assert.deepEqual(view.windowRuntimeErrors, []);
    }),
    withBrowserPage(async ({ page, origin }) => {
      const game = await openGame(page, `${origin}/?e2e&scene=westOssuary`);
      await game.frames(20);
      const { position } = await game.view();
      await clickOn(page, 'ashen-cache');
      await game.frames(4);
      const view = await game.view();
      assert.equal(isOpen(view, 'ashen-cache'), false);
      assert.match(view.toast, /Clear this chamber/);
      assert.deepEqual(view.position, position, 'nobody walks into a fight for a chest that stays shut');
    }),
  ]);
});
