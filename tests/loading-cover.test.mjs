import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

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
