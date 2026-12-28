import { strict as assert } from 'node:assert';
import test from 'node:test';

import {
  exportSkillBuild,
  getClassSkillTree,
  presetAllocation,
} from '../../src/game/skill-tree.js';
import { CHECKPOINT_KEY, CHECKPOINT_VERSION } from '../../src/save-game.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

const tree = getClassSkillTree(WORLD_DATA);

async function seedCheckpoint(page, origin, value) {
  await page.route(`${origin}/skill-cp-fixture`, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(`${origin}/skill-cp-fixture`);
  await page.evaluate(([key, text]) => localStorage.setItem(key, text), [CHECKPOINT_KEY, JSON.stringify(value)]);
}

test('town Skill Tree sandbox: NPC hooks, Oath switching, dormant refund, Base64 share, and Heroic toggle', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const game = await openGame(page, `${origin}/?e2e`);

    // 1. Default new game auto-equips Vanguard Duelist (15/15 pts, 130 Max HP, Key 6 = Whirlwind Cleave).
    const initial = await game.view();
    assert.equal(initial.skills.oath, 'vanguard');
    assert.equal(initial.skills.spent, 15);
    assert.equal(initial.skills.signature, 'whirlwind');
    assert.equal(initial.playerMaxHp, 130);
    assert.equal(await page.locator('[data-ability="signature"] small').textContent(), 'Whirlwind');
    assert.equal(await page.locator('#skills-unspent-badge').isHidden(), true);

    // 2. Key 6 Signature works on the town Archery Target from frame 1.
    await page.evaluate(() => {
      window.__cryptTest.placeAt(6.2, 10.2);
      window.__cryptTest.selectTownDummy();
    });
    await game.frames(2);
    await page.keyboard.press('6');
    await game.frames(16);
    const practice = await page.evaluate(() => window.__cryptTest.getPracticeSummary());
    assert.ok(practice.hits >= 1 && practice.dps > 0, `expected Key 6 hit on dummy, got ${JSON.stringify(practice)}`);

    // 3. Guard Elin opens the Skill Tree modal via inline dialogue action.
    const talkedElin = await page.evaluate(() => window.__cryptTest.talkToNpcByRole('Town guard'));
    assert.equal(talkedElin, true);
    await page.locator('[data-dialogue-action="open-skills"]').waitFor({ state: 'visible' });
    await page.locator('[data-dialogue-action="open-skills"]').click();
    await page.locator('#skill-tree-screen').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-st-branch]').count(), 4);
    assert.equal(await page.locator('[data-st-node]').count(), 30);

    // 4. Switch Oath to Pyromancy -> auto-refunds Vanguard T3-5 (11/15) & offers 1-click preset prompt.
    await page.locator('[data-st-oath="pyromancy"]').click();
    assert.equal(await page.locator('[data-st-points]').getAttribute('data-st-points'), '11/15');
    await page.locator('[data-st-action="load-oath-preset"]').waitFor({ state: 'visible' });
    await page.locator('[data-st-action="load-oath-preset"]').click();
    assert.equal(await page.locator('[data-st-points]').getAttribute('data-st-points'), '15/15');
    await page.locator('[data-st-action="apply"]').click();

    const afterPyro = await game.view();
    assert.equal(afterPyro.skills.oath, 'pyromancy');
    assert.equal(afterPyro.skills.signature, 'pyroclasm');
    assert.equal(await page.locator('[data-ability="signature"] small').textContent(), 'Pyroclasm');

    // 5. Dormant-not-destroyed workflow: refunding pyro_burn marks downstream Pyromancy nodes dormant and blocks Apply.
    for (let i = 0; i < 3; i += 1) {
      await page.locator('[data-st-node="pyro_burn"]').click({ button: 'right' });
    }
    const dormantCount = await page.locator('[data-st-state="dormant"]').count();
    assert.ok(dormantCount > 0, 'removing root prerequisite should mark dependent nodes dormant');
    assert.equal(await page.locator('[data-st-action="apply"]').isDisabled(), true);
    await page.locator('[data-st-action="refund-dormant"]').waitFor({ state: 'visible' });
    await page.locator('[data-st-action="refund-dormant"]').click();
    assert.equal(await page.locator('[data-st-state="dormant"]').count(), 0);
    assert.equal(await page.locator('[data-st-action="apply"]').isDisabled(), false);

    // Applying a valid partial build shows the unspent point badge on the HUD Skills button.
    await page.locator('[data-st-action="apply"]').click();
    const afterPartial = await game.view();
    assert.ok(afterPartial.skills.unspent > 0, 'partial build should retain unspent points');
    assert.equal(await page.locator('#skills-unspent-badge').isVisible(), true);
    assert.equal(await page.locator('#skills-unspent-badge').textContent(), String(afterPartial.skills.unspent));

    // 6. Import / Export Base64 build string (malformed rejected, valid Rimeguard accepted).
    await page.locator('[data-st-action="toggle-share"]').click();
    const exported = await page.locator('[data-st-input="export-string"]').inputValue();
    assert.ok(exported.length > 12, 'export string should be populated');

    await page.locator('[data-st-input="import-string"]').fill('not-a-valid-build!!!');
    await page.locator('[data-st-action="import-string"]').click();
    await page.locator('[data-st-error="share"]').waitFor({ state: 'visible' });

    const rimeCode = exportSkillBuild(presetAllocation(tree, 'rimeguard'));
    await page.locator('[data-st-input="import-string"]').fill(rimeCode);
    await page.locator('[data-st-action="import-string"]').click();
    await page.locator('[data-st-action="apply"]').click();

    const afterRime = await game.view();
    assert.equal(afterRime.skills.oath, 'rimeguard');
    assert.equal(afterRime.skills.signature, 'glacialNova');
    assert.equal(afterRime.skills.spent, 15);
    assert.equal(await page.locator('#skills-unspent-badge').isHidden(), true);

    // 7. Close with Escape and toggle Heroic Crypt via Tinker Vale's dialogue card.
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#skill-tree-screen').isHidden(), true);

    const talkedVale = await page.evaluate(() => window.__cryptTest.talkToNpcByRole('Artificer'));
    assert.equal(talkedVale, true);
    await page.locator('[data-dialogue-action="toggle-heroic"]').waitFor({ state: 'visible' });
    await page.locator('[data-dialogue-action="toggle-heroic"]').click();
    assert.equal(await page.locator('[data-dialogue-action="toggle-heroic"]').textContent(), 'Heroic Crypt: ON');
    assert.equal((await game.view()).difficulty, 'heroic');

    assert.deepEqual(errors, []);
  });
});

test('in-crypt Heroic scaling, combat respec lock, Glacial Nova freeze + micro-Ward, and post-clear respec', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const game = await openGame(page, `${origin}/?e2e`);

    // Equip Rimeguard and enable Heroic Crypt in town before descending.
    const rimePreset = presetAllocation(tree, 'rimeguard');
    await page.evaluate((alloc) => {
      window.__cryptTest.applySkillBuild(alloc);
      window.__cryptTest.setDifficulty('heroic');
      window.__cryptTest.enterDungeon();
    }, rimePreset);
    await game.frames(4);

    // 1. Heroic scales foe HP by 1.75x (guard base 250 -> 438) and locks difficulty inside the crypt.
    const entered = await game.view();
    assert.equal(entered.mode, 'dungeon');
    assert.equal(entered.difficulty, 'heroic');
    const guard = entered.enemies.find((e) => e.roomId === 'westGate' && e.maxHp === 438);
    assert.ok(guard, `expected Heroic guard with 438 Max HP, saw ${JSON.stringify(entered.enemies.filter((e) => e.roomId === 'westGate'))}`);
    assert.match(await page.locator('#player-status').textContent(), /HEROIC/);

    await page.keyboard.press('k');
    await page.locator('#skill-tree-screen').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-st-action="toggle-difficulty"]').isDisabled(), true);
    await page.keyboard.press('k');
    assert.equal(await page.locator('#skill-tree-screen').isHidden(), true);

    // 2. Move into westGate so guardians wake; combat must lock Skill Tree edits.
    await page.evaluate(() => {
      window.__cryptTest.openGateById('entry-corridor');
      window.__cryptTest.placeAt(0, 12);
      window.__cryptTest.openGateById('west-corridor');
      window.__cryptTest.placeAt(-22.0, 8.4);
    });
    await page.keyboard.press('w');
    await game.frames(10);
    const inCombat = await game.view();
    assert.equal(inCombat.skills.canEdit, false, 'living awake guardians in room must lock skill edits');

    await page.keyboard.press('k');
    await page.locator('#skill-tree-screen').waitFor({ state: 'visible' });
    await page.locator('[data-st-lock-banner]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-st-action="apply"]').isDisabled(), true);
    assert.equal(await page.locator('[data-st-action="reset-all"]').isDisabled(), true);
    await page.keyboard.press('Escape');

    // 3. Cast Key 6 Glacial Nova -> freezes nearby guardians and pulses micro-Ward.
    await game.pressUntil(
      '6',
      ({ enemies }) => enemies.some((e) => e.roomId === 'westGate' && e.frozen),
      'cast Glacial Nova and freeze nearby guardians',
    );
    assert.match(await page.locator('#player-status').textContent(), /WARD/);

    // 4. Clearing the chamber unlocks out-of-combat respec cleanly inside the dungeon.
    await page.evaluate(() => window.__cryptTest.clearRoom());
    await game.frames(4);
    assert.equal((await game.view()).skills.canEdit, true);

    await page.keyboard.press('k');
    await page.locator('#skill-tree-screen').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-st-lock-banner]').count(), 0);
    await page.locator('[data-st-oath="pyromancy"]').click();
    await page.locator('[data-st-action="load-oath-preset"]').click();
    await page.locator('[data-st-action="apply"]').click();
    await page.keyboard.press('Escape');

    const afterClearRespec = await game.view();
    assert.equal(afterClearRespec.skills.oath, 'pyromancy');
    assert.equal(afterClearRespec.skills.signature, 'pyroclasm');
    assert.deepEqual(errors, []);
  });
});

test('checkpoint persistence restores custom Oath skill build and Heroic difficulty across reload', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const pyroAlloc = presetAllocation(tree, 'pyromancy');
    const checkpoint = {
      version: CHECKPOINT_VERSION,
      roomId: 'entrance',
      position: { x: 0, z: 26.8 },
      discoveredRooms: ['entrance'],
      playerHp: 100,
      inventory: Array(6).fill(null),
      equippedSlot: null,
      seals: { west: false, east: false },
      archiveKey: false,
      openedChests: [],
      deadEnemies: [],
      livingWardenThralls: [],
      loot: [],
      gates: WORLD_DATA.corridors.map(({ id, connects }) => ({
        corridorId: id,
        wallRoomId: connects[0],
        visibleFrames: [connects[0]],
      })),
      difficulty: 'heroic',
      skillAllocation: pyroAlloc,
    };

    await seedCheckpoint(page, origin, checkpoint);

    async function assertRestoredState() {
      await page.waitForFunction(() => window.__gameReady === true);
      await page.locator('#loading').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('[data-ability="signature"] small').textContent(), 'Pyroclasm');
      assert.match(await page.locator('#player-status').textContent(), /HEROIC/);
      await page.keyboard.press('k');
      await page.locator('#skill-tree-screen').waitFor({ state: 'visible' });
      assert.equal(await page.locator('[data-st-oath="pyromancy"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('[data-st-action="toggle-difficulty"]').isDisabled(), true);
      assert.match(await page.locator('[data-st-action="toggle-difficulty"]').textContent(), /Heroic Crypt \(Locked\)/);
      await page.keyboard.press('Escape');
    }

    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await assertRestoredState();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await assertRestoredState();

    assert.deepEqual(errors, []);
  });
});

test('Undying Bastion pulses Glacial Nova, Firestarter moves Pyroclasm, and the Journal describes each Oath', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);
    const apply = (oath) => page.evaluate((build) => window.__cryptTest.applySkillBuild(build), presetAllocation(tree, oath));

    const journal = await page.locator('#journal-content').textContent();
    assert.doesNotMatch(journal, /undefined/);
    assert.match(journal, /Steelborn Momentum/);

    await apply('pyromancy');
    await page.evaluate(() => {
      window.__cryptTest.placeAt(6.2, 10.2);
      window.__cryptTest.selectTownDummy();
    });
    await game.frames(3);
    await page.keyboard.press('6');
    const { position: start } = await game.view();
    await page.keyboard.down('s');
    await game.frames(6);
    await page.keyboard.up('s');
    const { position: end } = await game.view();
    assert.ok(Math.hypot(end.x - start.x, end.z - start.z) > 0.3, 'Firestarter must allow moving while casting Pyroclasm');
    await game.frames(6);
    assert.ok((await page.evaluate(() => window.__cryptTest.getPracticeSummary())).hits > 0, 'the moving cast must still land');

    await apply('rimeguard');
    await page.evaluate(([x, z]) => {
      window.__cryptTest.enterDungeon();
      window.__cryptTest.placeAt(x, z + 1.6);
    }, WORLD_DATA.enemySpawns.find(({ id }) => id === 'boneguard-captain').position);
    await game.frames(1);
    await page.evaluate(() => window.__cryptTest.damagePlayer(999, 'Test'));
    const saved = await game.view();
    assert.equal(saved.playerHp, 1);
    assert.ok(saved.enemies.some(({ frozen, hp, maxHp }) => frozen && hp < maxHp), 'the free Glacial Nova must hit nearby foes');
  });
});

test('a new game starts with the last applied build', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const ready = async () => {
      await page.waitForFunction(() => window.__gameReady === true);
      await page.locator('#loading').waitFor({ state: 'hidden' });
    };
    const signature = page.locator('[data-ability="signature"] small');
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await ready();
    assert.equal(await signature.textContent(), 'Whirlwind');

    await page.keyboard.press('k');
    await page.locator('[data-st-oath="rimeguard"]').click();
    await page.locator('[data-st-action="load-oath-preset"]').click();
    await page.locator('[data-st-action="apply"]').click();
    await page.keyboard.press('Escape');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready();
    assert.equal(await signature.textContent(), 'Glacial Nova');

    await page.keyboard.press('p');
    await Promise.all([page.waitForEvent('domcontentloaded'), page.locator('#pause-new-game-button').click()]);
    await ready();
    assert.equal(await signature.textContent(), 'Glacial Nova');
  });
});
