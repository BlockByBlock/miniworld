import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { villageAssets } from '../src/asset-order.js';
import { SEA_MODELS } from '../src/sea-props.js';
import { WORLD_DATA } from '../src/world-data.js';

// A shark whose two parts were joined into one has no white belly.
test('the animals of the sea are loaded in the parts that they came in', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /if \(!inParts\.has\(key\)\) mergeCharacter\(assets\.get\(key\)\.scene\);/);
  const village = villageAssets(WORLD_DATA);
  for (const key of Object.values(SEA_MODELS)) {
    assert.ok(WORLD_DATA.assets[key], key);
    assert.equal(village.has(key), false, 'or it would be joined with those of the village');
  }
});

// A corner drawn while the canvas shows leaves the rest of it black for a moment.
test('nothing is built or drawn in parts while somebody can see the game', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const bodyOf = (name) => main.slice(main.indexOf(`function ${name}(`), main.indexOf('\n}\n', main.indexOf(`function ${name}(`)));
  assert.doesNotMatch(bodyOf('animate'), /job\.run/, 'no frame builds the next journey');
  assert.match(bodyOf('drawParked'), /visibility !== 'hidden'\) drawGame\(\);$/, 'and whatever draws a corner draws all of it again');
  assert.equal(main.match(/building\.job\.finish\(\)/g).length, 1);
  for (const name of ['start', 'waitForJourney']) {
    const body = bodyOf(name);
    assert.ok(body.indexOf("canvas.style.visibility = 'hidden'") < body.indexOf('hurryJourney('), `${name} covers the game first`);
    assert.ok(body.indexOf("canvas.style.visibility = 'hidden'") >= 0);
  }
});
