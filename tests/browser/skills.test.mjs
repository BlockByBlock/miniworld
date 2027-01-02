import { strict as assert } from 'node:assert';
import test, { describe } from 'node:test';
import { newSlotOf } from '../../src/game/heroes.js';
import { pathTo } from '../../src/game/skill-tree.js';
import { PERFORMANCE_BUDGET, evaluateFrameBudget } from '../../src/optimization-contracts.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { PAGES_AT_ONCE } from './side-by-side.mjs';
import { openGame } from './player.mjs';

// The skills that put a new ability on the bar.
const NEW_SLOTS = ['skill1', 'skill2', 'skill3', 'skill4'];

// Whether its key does nothing while another way to fight leads.
const sleepsElsewhere = ({ onlyWith, elsewhere }) => Boolean(onlyWith && !elsewhere);

// What this hero learns here, and every key that is new with it. A Druid learns animals
// instead, and each of those has keys 1 and 2 to itself.
function lessonsOf(hero) {
  const animals = hero.tree.flatMap(({ forms = [] }) => forms).filter(({ egg }) => !egg);
  if (animals.length > 0) {
    return { entries: animals.map(({ body }) => body), uses: animals.flatMap(({ body, key }) => [key, '1', '2'].map((pressed) => ({ key: pressed, body }))) };
  }
  // A key that sleeps in any other way to fight needs its branch to lead: it comes first, and
  // goes all the way down. A branch may also have two new keys.
  const taught = hero.tree.map(({ skills }) => ({ skills, keys: skills.filter((skill) => NEW_SLOTS.includes(newSlotOf(skill))) }))
    .sort((first, second) => Number(sleepsElsewhere(second.keys[0])) - Number(sleepsElsewhere(first.keys[0])));
  return {
    entries: taught.flatMap(({ skills, keys }) => {
      const path = pathTo(hero, (sleepsElsewhere(keys[0]) ? skills : keys).at(-1).id);
      return [...path, ...keys.map(({ id }) => id).filter((id) => !path.includes(id))];
    }),
    uses: taught.flatMap(({ keys }) => keys).map((skill) => ({ slot: newSlotOf(skill) })),
  };
}

describe('new skills', { concurrency: PAGES_AT_ONCE }, () => {
  for (const [heroId, hero] of Object.entries(WORLD_DATA.heroes.roster)) {
    const { entries, uses } = lessonsOf(hero);
    // Every shader is compiled for real here, or a broken one would go unnoticed.
    test(`the skills a ${hero.name} learns draw nothing that startup did not prepare`, { timeout: 120_000 }, async () => {
      await withBrowserPage(async ({ page, origin }) => {
        const problems = [];
        page.on('pageerror', (error) => problems.push(error.message));
        page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
        const game = await openGame(page, `${origin}/?e2e`);
        const learned = await page.evaluate(([id, skills]) => {
          window.__cryptTest.setHero(id);
          window.__cryptTest.enterDungeon();
          // The whole crypt is worth more points than this takes.
          for (const [x, z] of [[-26, 9], [-47, 5], [-47, -8], [-47, -29], [26, 9], [50, 9], [53, -9], [53, -29], [0, -19], [-27, -30], [0, -39], [27, -39], [0, 8], [0, -60]]) {
            window.__cryptTest.placeAt(x, z);
            window.__cryptTest.clearRoom();
          }
          window.__cryptTest.placeAt(28, -6);
          return skills.map((skillId) => window.__cryptTest.learnSkill(skillId).ok);
        }, [heroId, entries]);
        assert.ok(learned.every(Boolean), `learned ${learned}`);
        await game.frames(40);
        const metrics = () => page.evaluate(() => window.__cryptTest.renderMetrics());
        const before = await metrics();
        for (const { slot, key, body } of uses) {
          if (key) {
            await page.keyboard.press(key);
            await game.frames(20);
            // The way back stands under the key of the animal that the hero is now.
            assert.equal(await page.locator(`[data-form="${body}"] strong`).textContent(), 'BACK', `after key ${key} the hero is no ${body}`);
          } else {
            const isUsed = await page.evaluate((name) => window.__play.until(() => {
              window.__cryptTest.useAction(name);
              return document.querySelector(`[data-ability="${name}"]`).classList.contains('is-cooling');
            }, { frames: 200 }), slot);
            assert.ok(isUsed, `${slot} never went off`);
          }
          await game.frames(20);
          const after = await metrics();
          const verdict = evaluateFrameBudget({
            ...after,
            programGrowth: after.programs - before.programs,
            geometryGrowth: after.geometries - before.geometries,
          }, PERFORMANCE_BUDGET);
          assert.equal(verdict.ok, true, `${slot ?? `key ${key}`} budget violations: ${verdict.violations.join('; ')}`);
        }
        assert.deepEqual(problems, []);
      }, { peek: true });
    });
  }
});
