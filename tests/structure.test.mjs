import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { purposeOf } from '../tools/map.mjs';
import { clientFiles } from './support/client-source.mjs';

// What keeps the code easy to find one's way in. See "Where things go" in AGENTS.md.
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SRC = new URL('../src/', import.meta.url);
const CHECKED = ['../src', '../tools', '../tests'].map((folder) => fileURLToPath(new URL(folder, import.meta.url)));
const RULES = fileURLToPath(new URL('../.oxlintrc.json', import.meta.url));
const sources = readdirSync(SRC, { recursive: true }).sort().filter((name) => /\.(js|css|json)$/.test(name))
  .map((name) => ({ name, text: readFileSync(new URL(name, SRC), 'utf8') }));

// Longer than this, and nobody can read a file in one go.
const MOST_LINES = 1600;
// What the rest of src/client stands on. Each of them only needs others from this list.
const GROUND = ['page', 'world', 'session', 'stage'];

test('no name is misspelled, missing, or left over', () => {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['node_modules/oxlint/bin/oxlint', `--config=${RULES}`, ...CHECKED], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(status, 0, stdout + stderr);
});

test('every file can be read in one go, and says what it is for', () => {
  assert.ok(sources.length > 100, `found only ${sources.length}`);
  for (const { name, text } of sources) {
    const lines = text.split('\n').length - 1;
    assert.ok(lines <= MOST_LINES, `src/${name} has ${lines} lines, more than ${MOST_LINES}: move a part that can stand alone into a file of its own`);
    if (!name.endsWith('.json')) assert.ok(purposeOf(text), `src/${name} needs a first comment that says what it is for`);
  }
});

test('nothing outside of the client needs the client', () => {
  const outside = sources.filter(({ name }) => name !== 'main.js' && !name.startsWith('client/'));
  assert.deepEqual(outside.filter(({ text }) => /from '[^']*client\//.test(text)).map(({ name }) => name), []);
});

test('the ground of the client needs nothing that stands on it', () => {
  const files = new Map(clientFiles().map(({ name, text }) => [name, text]));
  for (const name of GROUND) {
    const needs = [...files.get(`client/${name}.js`).matchAll(/from '\.\/([\w-]+)\.js'/g)].map(([, other]) => other);
    for (const other of needs) assert.ok(GROUND.includes(other), `client/${name}.js needs ${other}.js, which needs it in turn, so one of them would be read too early`);
  }
});
