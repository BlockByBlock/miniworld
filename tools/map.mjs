#!/usr/bin/env node
// Lists every file of the game with its length and what it is for, which is the first
// sentence of its first comment. So this can never be out of date.
//   npm run map                 everything
//   npm run map -- ui hero      only files with one of these words in their path or their sentence
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const words = process.argv.slice(2).map((word) => word.toLowerCase());

export function purposeOf(text) {
  const [block = ''] = text.match(/^\/\/(?!!).*(?:\n\/\/.*)*/m) ?? text.match(/^\/\*[\s\S]*?\*\//m) ?? [];
  const sentence = block.replace(/^\/\/ ?/gm, '').replace(/^\/\*\*? ?|\s*\*\/$/g, '').replace(/\s+/g, ' ').trim();
  return sentence.match(/^.*?[.?](?= |$)/)?.[0] ?? sentence;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let folder = null;
  for (const path of ['src', 'tools'].flatMap((top) => readdirSync(new URL(top, ROOT), { recursive: true })
    .map((name) => `${top}/${name}`)).filter((name) => /\.(m?js|css|json)$/.test(name))
    .sort((first, second) => first.split('/').length - second.split('/').length || first.localeCompare(second))) {
    const text = readFileSync(new URL(path, ROOT), 'utf8');
    const purpose = path.endsWith('.json') ? '' : purposeOf(text);
    if (words.length > 0 && !words.some((word) => `${path} ${purpose}`.toLowerCase().includes(word))) continue;
    const inFolder = path.slice(0, path.lastIndexOf('/') + 1);
    if (inFolder !== folder) console.log(`\n${inFolder}`);
    folder = inFolder;
    console.log(`  ${path.slice(inFolder.length).padEnd(27)}${String(text.split('\n').length - 1).padStart(5)}  ${purpose}`);
  }
}
