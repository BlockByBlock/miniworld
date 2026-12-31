import { readFileSync, readdirSync } from 'node:fs';

const SRC = new URL('../../src/', import.meta.url);

// The code of src/main.js and src/client/, for what can only be read there.
export const clientFiles = () => [
  { name: 'main.js', text: readFileSync(new URL('main.js', SRC), 'utf8') },
  ...readdirSync(new URL('client/', SRC)).sort().map((name) => ({ name: `client/${name}`, text: readFileSync(new URL(`client/${name}`, SRC), 'utf8') })),
];
export const clientSource = () => clientFiles().map(({ text }) => text).join('\n');
