import { strict as assert } from 'node:assert';

import { DRAFT_HEAL_PCT, MOST_DRAFTS } from '../../src/game/gear.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';
import test from './side-by-side.mjs';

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

    // Nobody can heal in town, where nothing hurts.
    await game.chooseHero('mage');
    await game.frames(2);
    assert.equal(await page.locator('[data-ability="extra"]').evaluate((el) => el.classList.contains('is-unusable')), true, 'Heal should be unusable in town');
    await game.chooseHero('knight');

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
    assert.equal(afterAutoLoot.drafts, 1, 'the draft should be in the hero\'s bag');
    assert.equal(await page.locator('#draft-count').textContent(), '×1');

    // A better sword goes on by itself, and a weaker one stays on the floor.
    for (const value of [0.1, 0.12, 0.09]) {
      await page.evaluate((strength) => window.__cryptTest.createLootAtPlayer('ossuaryEdge', strength), value);
      await game.frames(12);
    }
    const armed = await game.view();
    const edges = armed.loot.filter(({ itemId }) => itemId === 'ossuaryEdge');
    assert.deepEqual(edges.map(({ collected }) => collected), [true, true, false], 'auto-loot should leave a weaker sword');
    assert.deepEqual(armed.gear.weapon, { itemId: 'ossuaryEdge', value: 0.12 });
    assert.match(await page.locator('#interaction').textContent(), /Ossuary Edge \+9%: no better than your \+12%/);

    // A weaker sword on the floor must not block opening a nearby chest with E.
    await page.evaluate(() => {
      window.__cryptTest.openGateById('entry-corridor');
      window.__cryptTest.placeAt(0, 14);
      window.__cryptTest.clearRoom();
      window.__cryptTest.placeAt(-9.4, 13.6);
      window.__cryptTest.createLootAtPlayer('ossuaryEdge', 0.09);
    });
    await game.frames(12);
    await page.keyboard.press('e');
    await game.frames(2);
    const afterCacheInteract = await game.view();
    assert.equal(
      afterCacheInteract.chests.find(({ id }) => id === 'hub-cache')?.opened,
      true,
      'E should open Bell Hub cache instead of picking up a weaker sword',
    );
    const leftSwords = afterCacheInteract.loot.filter(
      ({ itemId, collected }) => itemId === 'ossuaryEdge' && !collected,
    );
    assert.equal(leftSwords.length, 2, 'weaker swords should stay where they are when opening the cache');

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
      window.__cryptTest.clearRoom();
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

test('a relic goes on when the player says so, and the one before it stays on the floor', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=hub`);
    await page.evaluate(() => window.__cryptTest.clearRoom());
    const card = page.locator('#find-card');
    const give = async (itemId, value) => {
      await page.evaluate(([id, strength]) => window.__cryptTest.createLootAtPlayer(id, strength), [itemId, value]);
      await game.frames(12);
    };
    await give('frostRune', 0.1);
    assert.deepEqual((await game.view()).gear.relic, { itemId: 'frostRune', value: 0.1 }, 'nothing was worn, so it goes on');
    assert.equal(await card.isVisible(), false);

    await give('emberCharm', 0.16);
    assert.equal((await game.view()).gear.relic.itemId, 'frostRune', 'the player has not chosen yet');
    assert.equal(await card.isVisible(), true);
    assert.match(await card.textContent(), /Rimebound Rune.*10%.*Ember Charm.*16%/s);
    assert.match(await page.locator('#interaction').textContent(), /E to wear Ember Charm instead/);

    await page.keyboard.press('e');
    await game.frames(30);
    const swapped = await game.view();
    assert.deepEqual(swapped.gear.relic, { itemId: 'emberCharm', value: 0.16 });
    assert.deepEqual(swapped.loot.filter(({ collected, itemId }) => !collected && itemId !== 'rustedBlade').map(({ itemId, value }) => ({ itemId, value })), [{ itemId: 'frostRune', value: 0.1 }]);

    // A stronger one of the same kind needs no thought.
    await give('emberCharm', 0.2);
    assert.equal((await game.view()).gear.relic.value, 0.2);
    await game.walkTo({ x: 0, z: 8 });
    await game.frames(4);
    assert.equal(await card.isVisible(), false, 'nothing to choose from here');
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('Put down on the gear screen lays a relic on the floor, so another one can be chosen', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=hub`);
    await page.evaluate(() => window.__cryptTest.clearRoom());
    const give = async (itemId, value) => {
      await page.evaluate(([id, strength]) => window.__cryptTest.createLootAtPlayer(id, strength), [itemId, value]);
      await game.frames(12);
    };
    const screen = page.locator('#gear-screen');
    await page.keyboard.press('i');
    assert.equal(await screen.locator('[data-put-down="relic"]').isDisabled(), true, 'there is nothing to put down');
    await page.keyboard.press('i');
    await give('emberCharm', 0.16);
    await page.keyboard.press('i');
    await screen.getByRole('button', { name: 'Put down Ember Charm' }).click();
    assert.match(await screen.locator('.gear-detail').textContent(), /No relic/);
    await page.keyboard.press('i');
    await game.frames(30);
    const bare = await game.view();
    assert.equal(bare.gear.relic, null, 'it does not jump back');
    assert.match(await page.locator('#interaction').textContent(), /E to pick up Ember Charm/);
    await give('frostRune', 0.1);
    assert.equal((await game.view()).gear.relic.itemId, 'frostRune', 'there is room for the rune');
    await page.keyboard.press('e');
    await game.frames(12);
    assert.equal((await game.view()).gear.relic.itemId, 'emberCharm', 'and E swaps them again');
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('a weapon on the floor is weighed against the weapon, not against the relic', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=hub`);
    await page.evaluate(() => window.__cryptTest.clearRoom());
    const give = async (itemId, value) => {
      await page.evaluate(([id, strength]) => window.__cryptTest.createLootAtPlayer(id, strength), [itemId, value]);
      await game.frames(12);
    };
    await give('emberCharm', 0.16);
    await give('thornGlaive', 0.3);
    await page.keyboard.press('i');
    await page.locator('#gear-screen [data-put-down="weapon"]').click();
    await page.keyboard.press('i');
    await game.frames(30);
    assert.match(await page.locator('#interaction').textContent(), /E to pick up Thorn Glaive/);
    const card = await page.locator('#find-card').textContent();
    assert.match(card, /YOU WEAR.*none.*ON THE FLOOR.*Thorn Glaive/s);
    assert.doesNotMatch(card, /Ember Charm/);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('Q drinks a draft without a wait, and I shows the gear while the game stands still', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=hub`);
    await page.evaluate(() => window.__cryptTest.clearRoom());
    const screen = page.locator('#gear-screen');
    await page.keyboard.press('q');
    assert.match((await game.view()).toast, /None left/);
    await page.evaluate((count) => {
      for (let draft = 0; draft < count; draft += 1) window.__cryptTest.createLootAtPlayer('healingDraft');
    }, MOST_DRAFTS + 1);
    await game.frames(20);
    const full = await game.view();
    assert.equal(full.drafts, MOST_DRAFTS);
    assert.equal(full.loot.filter(({ collected, itemId }) => !collected && itemId === 'healingDraft').length, 1, 'one too many stays on the floor');
    assert.match(await page.locator('#interaction').textContent(), new RegExp(`You carry ${MOST_DRAFTS} drafts`));
    await page.keyboard.press('q');
    assert.match((await game.view()).toast, /already full/);

    await game.walkTo({ x: 0, z: 9 });
    await page.evaluate(() => window.__cryptTest.damagePlayer(105));
    const hurt = await game.view();
    await page.keyboard.press('q');
    await page.keyboard.press('q');
    const better = await game.view();
    assert.equal(better.drafts, MOST_DRAFTS - 2);
    const healed = better.playerHp - hurt.playerHp;
    assert.ok(Math.abs(healed - 2 * DRAFT_HEAL_PCT * better.playerMaxHp) <= 1, `${healed} back`);

    await page.keyboard.press('i');
    assert.equal(await screen.isVisible(), true);
    assert.match(await screen.textContent(), /Plain clothes/);
    // Whatever is pointed at, or reached with Tab, says all about itself.
    await screen.locator('[data-piece="relic"]').focus();
    assert.match(await screen.locator('.gear-detail').textContent(), /No relic/);
    await screen.locator('[data-piece="armour"]').hover();
    assert.match(await screen.locator('.gear-detail').textContent(), /Plain clothes/);
    await page.keyboard.down('w');
    await game.frames(10);
    await page.keyboard.up('w');
    assert.deepEqual((await game.view()).position, better.position, 'the game waits');
    await screen.getByRole('button', { name: 'Drink one' }).click();
    assert.equal((await game.view()).drafts, MOST_DRAFTS - 3);
    // One screen at a time, and Escape closes whichever it is.
    await page.keyboard.press('k');
    assert.equal(await screen.isVisible(), false);
    assert.equal(await page.locator('#hero-screen').isVisible(), true);
    await page.keyboard.press('i');
    assert.equal(await page.locator('#hero-screen').isVisible(), false);
    await page.keyboard.press('Escape');
    assert.equal(await screen.isVisible(), false);
    await page.locator('[data-gear="relic"]').click();
    assert.equal(await screen.isVisible(), true, 'a click on what the hero wears opens it as well');
    await page.keyboard.press('i');
    assert.equal(await screen.isVisible(), false);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('changing from one screen to another does not start the journey behind them', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);
    await page.evaluate(() => window.__cryptTest.talkToNpcByRole('Hunter'));
    await page.keyboard.press('k');
    // The hero would have set out by now.
    await game.frames(20);
    for (const [key, id] of [['i', '#gear-screen'], ['k', '#hero-screen'], ['i', '#gear-screen']]) {
      await page.keyboard.press(key);
      assert.equal(await page.locator(id).isVisible(), true);
      assert.equal(await page.evaluate((root) => document.querySelector(root).contains(document.activeElement), id), true, `${id} has the focus`);
      assert.equal((await game.view()).mode, 'town', 'the journey waits');
    }
    await page.keyboard.press('Escape');
    assert.equal((await game.view()).mode, 'dungeon', 'and starts once nothing covers the game');
  });
});

test('pointing at an item on the floor says what it is', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=hub`);
    await page.evaluate(() => window.__cryptTest.clearRoom());
    const label = page.locator('.drop-label');
    const pointAt = async (itemId) => {
      const { x, y } = await page.evaluate((id) => window.__cryptTest.whereIs(id), itemId);
      await page.mouse.move(x, y);
      await game.frames(3);
    };
    // What the hero has no use for right now stays on the floor.
    const give = (itemId, value) => page.evaluate(([id, strength]) => window.__cryptTest.createLootAtPlayer(id, strength), [itemId, value]);
    await give('ossuaryEdge', 0.12);
    for (let draft = 0; draft < MOST_DRAFTS; draft += 1) await give('healingDraft');
    await game.frames(20);
    for (const [itemId, value, spot] of [['ossuaryEdge', 0.09, { x: 3, z: 12 }], ['healingDraft', 0, { x: 3, z: 15 }]]) {
      await game.walkTo(spot);
      await give(itemId, value);
      await game.frames(12);
    }
    await game.walkTo({ x: 0, z: 13.5 });
    await game.frames(20);
    assert.equal(await label.isVisible(), false);

    for (const [itemId, kind, text] of [['ossuaryEdge', 'weapon', 'Main attack damage +9%.'], ['healingDraft', 'draft', "Restore 35% of your vitality, and of your beasts'."]]) {
      const { name, rarity } = WORLD_DATA.items[itemId];
      await pointAt(itemId);
      assert.equal(await label.isVisible(), true, itemId);
      assert.equal(await label.locator('.drop-label-name').textContent(), name);
      assert.equal(await label.locator('.drop-label-rarity').textContent(), `${rarity} ${kind}`);
      assert.equal(await label.locator('.drop-label-text').textContent(), text);
      assert.equal(await label.locator('.drop-label-icon img').count(), 1, `${itemId} picture`);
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
    await page.evaluate(() => window.__cryptTest.damagePlayer(40));
    await page.keyboard.press('q');
    await game.frames(12);
    assert.equal((await game.view()).drafts, MOST_DRAFTS, 'there was room for the one on the floor again');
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
      await page.evaluate(() => window.__cryptTest.clearRoom());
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

test('a Master Assassin sets off their bombs with F or a click, and hears when there are none', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=forestCamp&hero=rogue&branch=Master%20Assassin`);
    await game.frames(2);
    const counter = page.locator('[data-counter="bombs"]');
    const bombs = async () => Number(await counter.locator('strong').textContent());
    assert.equal(await page.locator('[data-counter="shadows"]').isVisible(), false, 'shadows are for another path');
    // It says that it is disabled then, but a click still gets an answer.
    await counter.click({ force: true });
    await game.frames(2);
    assert.match((await game.view()).toast, /No bombs lie here yet/);

    // Key 1 walks up to somebody, and key 4 always drops one.
    const drop = () => page.evaluate(() => window.__play.until(() => {
      window.__cryptTest.restoreHero();
      for (const slot of ['attack', 'skill4']) window.__cryptTest.useAction(slot);
      return document.querySelector('[data-counter="bombs"] strong').textContent !== '0';
    }, { frames: 300 }));
    for (const setOff of [() => page.keyboard.press('f'), () => counter.click()]) {
      assert.ok(await drop());
      // A blow that is still under way may drop another one.
      await game.frames(30);
      assert.ok(await bombs() > 0);
      const { position } = await game.view();
      await setOff();
      await game.frames(1);
      assert.equal(await bombs(), 0);
      const after = await game.view();
      assert.ok(Math.hypot(after.position.x - position.x, after.position.z - position.z) < 1, 'a click there is no click on the floor');
      await game.frames(30);
    }
  });
});

test('a Duelist picks with F or a click what a good parry is used for, and key 1 is that', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=wardenKeep&hero=knight&branch=Duelist`);
    await game.frames(2);
    const lit = () => page.locator('.parry-pick[aria-pressed="true"]').evaluateAll((buttons) => buttons.map(({ dataset }) => dataset.pick));
    assert.deepEqual(await lit(), ['perfect']);
    for (const next of ['spellBreaker', 'shieldSlam', 'perfect']) {
      await page.keyboard.press('f');
      await game.frames(2);
      assert.deepEqual(await lit(), [next]);
    }
    const { position, target } = await game.view();
    await page.locator('[data-pick="shieldSlam"]').click();
    await game.frames(6);
    const after = await game.view();
    assert.deepEqual(await lit(), ['shieldSlam']);
    assert.deepEqual([after.position, after.target], [position, target], 'a click there is no click on the floor');

    // Key 1 walks up to somebody, and key 2 goes up just before a blow lands.
    await page.keyboard.press('1');
    const parry = () => page.evaluate(async () => {
      const see = () => window.__play.view({ onlyHere: true });
      for (let attempt = 0; attempt < 6; attempt += 1) {
        await window.__play.until(() => see().parryWait <= 0 && see().swings.some(({ remaining }) => remaining < 0.3), { frames: 400 });
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2', bubbles: true }));
        if (await window.__play.until(() => see().reward > 0, { frames: 14 })) return true;
      }
      return false;
    });
    assert.equal(await parry(), true);
    await game.frames(1);
    assert.match(await page.locator('#parry-picks').getAttribute('class'), /is-earned/);
    assert.match(await page.locator('[data-ability="attack"]').getAttribute('aria-label'), /^Shield Slam/);
    await page.keyboard.press('1');
    assert.equal(await page.evaluate(() => window.__play.until(() => window.__play.view().reward === 0, { frames: 30 })), true);
  });
  await withBrowserPage(async ({ page, origin }) => {
    // Nobody else has anything to pick.
    await openGame(page, `${origin}/?e2e&scene=wardenKeep&hero=knight&branch=Bastion`);
    assert.equal(await page.locator('#parry-picks').isVisible(), false);
  });
});
