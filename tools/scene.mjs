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
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { SCENES } from '../src/game/scenes.js';
import { withBrowserPage } from '../tests/browser/harness.mjs';
import { openGame } from '../tests/browser/player.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    hero: { type: 'string' }, branch: { type: 'string' }, version: { type: 'string' }, ultimate: { type: 'string' }, difficulty: { type: 'string' }, seed: { type: 'string' }, champions: { type: 'boolean' },
    at: { type: 'string', multiple: true }, bare: { type: 'boolean' }, frames: { type: 'string', default: '40' }, fight: { type: 'boolean' }, out: { type: 'string', default: 'dist' },
  },
});
const unknown = positionals.filter((name) => !SCENES.includes(name));
if (positionals.length === 0 || unknown.length > 0) {
  console.error(`${unknown.length > 0 ? `No scene is called ${unknown.join(', ')}. ` : ''}Choose from: ${SCENES.join(', ')}.`);
  process.exit(1);
}

mkdirSync(values.out, { recursive: true });
let failed = false;
async function show(name) {
  await withBrowserPage(async ({ page, origin }) => {
    const problems = [];
    page.on('pageerror', ({ message }) => problems.push(message));
    page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
    const address = new URLSearchParams({ e2e: '', scene: name });
    for (const key of ['hero', 'branch', 'version', 'ultimate', 'difficulty', 'seed']) if (values[key]) address.set(key, values[key]);
    if (values.champions) address.set('champions', '');
    const game = await openGame(page, `${origin}/?${address}`);
    if (values.bare) await page.addStyleTag({ content: '#app > :not(canvas), body > :not(#app) { visibility: hidden !important; }' });
    if (values.fight) await game.fight();
    const pictures = [];
    for (const spot of values.at ?? [null]) {
      if (spot) await page.evaluate(([x, z]) => window.__cryptTest.placeAt(x, z), spot.split(',').map(Number));
      await game.frames(Number(values.frames));
      pictures.push(`${values.out}/${name}${spot ? `@${spot}` : ''}.png`);
      await game.screenshot(pictures.at(-1));
    }
    const { mode, roomId, position, playerHp, enemies, objectives, toast } = await game.view({ onlyHere: true });
    const { calls, triangles, programs } = await page.evaluate(() => window.__cryptTest.renderMetrics());
    console.log({
      name, pictures, mode, roomId, position, playerHp, foes: enemies.filter(({ dead }) => !dead).length, objective: objectives.title, toast, calls, triangles, programs, problems,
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
