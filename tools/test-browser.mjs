#!/usr/bin/env node
// Runs the browser tests, and keeps every processor busy without giving any of them two
// pages to play. One file gets all the processors, and several share them.
//   npm run test:browser                  all of them
//   npm run test:browser -- heroes gates  only these, which is what a change needs
//   npm run test:browser -- heroes --only=Rewind    and of those, only the ones with this in their name
import { readdirSync, statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const FOLDER = fileURLToPath(new URL('../tests/browser', import.meta.url));
const names = readdirSync(FOLDER).filter((name) => name.endsWith('.test.mjs')).map((name) => name.replace('.test.mjs', ''));
const { values, positionals } = parseArgs({ allowPositionals: true, options: { only: { type: 'string' } } });
const unknown = positionals.filter((name) => !names.includes(name));
if (unknown.length > 0) {
  console.error(`There is no ${unknown.join(', ')}. There are: ${names.join(', ')}.`);
  process.exit(1);
}

const pathOf = (name) => join(FOLDER, `${name}.test.mjs`);
// The long ones first, so no processor waits for one of them at the end.
const files = [...new Set(positionals.length > 0 ? positionals : names)].map(pathOf)
  .sort((first, second) => statSync(second).size - statSync(first).size);
const processors = availableParallelism();
const filesAtOnce = Math.max(1, Math.min(files.length, Math.floor(processors / 2)));
process.env.BROWSER_PAGES = Math.max(1, Math.floor(processors / filesAtOnce));

const tests = run({ files, concurrency: filesAtOnce, testNamePatterns: values.only ? [values.only] : undefined });
tests.on('test:fail', () => { process.exitCode = 1; });
tests.compose(spec).pipe(process.stdout);
