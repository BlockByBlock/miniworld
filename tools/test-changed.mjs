#!/usr/bin/env node
// Runs only the tests that a change can touch: those whose files, or anything they
// import or read, are not what they were when the test last passed.
//   npm run test:changed                       every test file
//   npm run test:changed -- tests/browser      only those under this path
// `npm test` and `scripts/check.sh` still run everything.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RECORD = join(ROOT, 'node_modules/.cache/passed-tests.json');
// A test in a browser plays the whole game.
const GAME = ['src', 'public', 'index.html', 'tests/browser/autoplay.js'];
const asked = process.argv.slice(2).map((path) => resolve(path));

const filesIn = (path) => (statSync(path).isDirectory()
  ? readdirSync(path).sort().flatMap((name) => filesIn(join(path, name)))
  : [path]);

const digests = new Map();
function digestOf(file) {
  if (!digests.has(file)) digests.set(file, createHash('md5').update(readFileSync(file)).digest('hex'));
  return digests.get(file);
}

// Whatever a file names by a relative path, whether it imports or reads it. The
// part of a path that is only known later is left off, which leaves its folder.
function namedIn(file) {
  if (!/\.m?js$/.test(file)) return [];
  return [...readFileSync(file, 'utf8').matchAll(/['"`](\.{1,2}\/[^'"`$]*)/g)]
    .map(([, path]) => resolve(dirname(file), path))
    .filter((path) => path.startsWith(ROOT) && path !== resolve(ROOT) && existsSync(path));
}

function inputsOf(testFile) {
  const known = new Set();
  const open = [testFile, ...(testFile.includes('/browser/') ? GAME.map((path) => join(ROOT, path)) : [])];
  while (open.length > 0) {
    for (const file of filesIn(open.pop())) {
      if (known.has(file)) continue;
      known.add(file);
      open.push(...namedIn(file));
    }
  }
  return [...known].sort();
}

const common = ['package-lock.json', 'package.json', 'tools/test-changed.mjs'].map((name) => digestOf(join(ROOT, name))).join() + process.version;
function fingerprint(testFile) {
  const hash = createHash('md5').update(common);
  for (const file of inputsOf(testFile)) hash.update(relative(ROOT, file)).update(digestOf(file));
  return hash.digest('hex');
}

const testFiles = ['tests', 'tests/full', 'tests/browser'].flatMap((folder) => readdirSync(join(ROOT, folder))
  .filter((name) => name.endsWith('.test.mjs')).map((name) => join(ROOT, folder, name)))
  .filter((file) => asked.length === 0 || asked.some((path) => file === path || file.startsWith(`${path}/`)));
const passed = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : {};
const prints = new Map(testFiles.map((file) => [relative(ROOT, file), fingerprint(file)]));
const files = testFiles.filter((file) => passed[relative(ROOT, file)] !== prints.get(relative(ROOT, file)));

console.log(`${testFiles.length - files.length} of ${testFiles.length} test files passed before and nothing they use has changed.`);
if (files.length > 0) {
  const failed = new Set();
  const tests = run({ files, concurrency: true });
  tests.on('test:fail', ({ file }) => failed.add(relative(ROOT, file ?? '')));
  tests.on('end', () => {
    for (const file of files.map((path) => relative(ROOT, path))) {
      // Without knowing which file a failure came from, none is taken as passed.
      if (failed.has(file) || failed.has('')) delete passed[file];
      else passed[file] = prints.get(file);
    }
    mkdirSync(dirname(RECORD), { recursive: true });
    writeFileSync(RECORD, JSON.stringify(passed, null, 1));
    if (failed.size > 0) process.exitCode = 1;
  });
  tests.compose(spec).pipe(process.stdout);
}
