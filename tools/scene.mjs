#!/usr/bin/env node
// Opens the game somewhere in the middle of a run, takes a picture, and says what
// is there. Scenes are the rooms of src/data/world.json and the stops in the village.
//   npm run scene -- shoreHarbor
//   npm run scene -- shoreHarbor shoreWreck --hero=mage --difficulty=heroic
//   npm run scene -- shoreHarbor --hero=knight --branch=Banner --version=2    skills from there first, in their second version
//   npm run scene -- wardenKeep --ultimate=none    before an ultimate unlocks
//   npm run scene -- shoreHarbor --at=60,-262 --at=70,-250    a picture from each spot
//   npm run scene -- shoreHarbor --bare          without anything written over it
//   npm run scene -- shoreCamp --fight           fight the room first, for real
//   npm run scene -- shoreDunes --frames=60      three seconds later
// To try several things in one place, tools/play.mjs keeps the game open instead.
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { withBrowserPage } from '../tests/browser/harness.mjs';
import { RUN_OPTIONS, openScene, sceneProblem, summaryOf } from './scene-page.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    ...RUN_OPTIONS,
    at: { type: 'string', multiple: true }, bare: { type: 'boolean' }, frames: { type: 'string', default: '40' }, fight: { type: 'boolean' }, out: { type: 'string', default: 'dist' },
  },
});
const problem = sceneProblem(positionals);
if (problem) {
  console.error(problem);
  process.exit(1);
}

mkdirSync(values.out, { recursive: true });
let failed = false;
async function show(name) {
  await withBrowserPage(async ({ page, origin }) => {
    const { game, problems } = await openScene({ page, origin }, name, values);
    if (values.bare) await page.addStyleTag({ content: '#app > :not(canvas), body > :not(#app) { visibility: hidden !important; }' });
    if (values.fight) await game.fight();
    const pictures = [];
    for (const spot of values.at ?? [null]) {
      if (spot) await page.evaluate(([x, z]) => window.__cryptTest.placeAt(x, z), spot.split(',').map(Number));
      await game.frames(Number(values.frames));
      pictures.push(`${values.out}/${name}${spot ? `@${spot}` : ''}.png`);
      await game.screenshot(pictures.at(-1));
    }
    const { calls, triangles, programs } = await page.evaluate(() => window.__cryptTest.renderMetrics());
    console.log({
      name, pictures, ...await summaryOf(game), calls, triangles, programs, problems,
    });
    failed ||= problems.length > 0;
  }, { peek: true });
}

// Two at a time is as fast as four small processors go.
const waiting = [...positionals];
await Promise.all([1, 2].map(async () => {
  while (waiting.length > 0) await show(waiting.shift());
}));
if (failed) process.exitCode = 1;
