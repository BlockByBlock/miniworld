#!/usr/bin/env node
// Keeps the game open between commands. Opening it takes seconds and playing on takes
// moments, so this is the way to try several things in one place.
//   npm run play -- open shoreHarbor --hero=mage      scenes and heroes as in tools/scene.mjs
//   npm run play -- run "game.walkTo({ x: 60, z: -255 })"
//   npm run play -- run "(await game.view()).gear"    prints what comes out
//   npm run play -- picture harbor                    saves dist/harbor.png
//   npm run play -- close
// `run` knows `game`, from tests/browser/player.mjs, and `page`, from Playwright. After
// a change to the game, open it again: an open one goes on with the old files, and says so.
// `--window=other` keeps a second game open beside the first. One that nobody used for
// twenty minutes closes by itself.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const OPEN_MS = 90_000;
const [command, ...rest] = process.argv.slice(2);
// play-window.mjs is stricter about the options, and says what is wrong with them.
const { values, positionals: words } = parseArgs({
  args: rest, allowPositionals: true, strict: false, options: { window: { type: 'string', default: 'main' } },
});
// Every checkout has games of its own.
const id = `forgotten-crypt-${createHash('md5').update(`${import.meta.url}|${values.window}`).digest('hex').slice(0, 12)}`;
const address = process.platform === 'win32' ? `\\\\.\\pipe\\${id}` : join(tmpdir(), `${id}.sock`);
const logFile = join(tmpdir(), `${id}.log`);

function fail(message) {
  console.error(message);
  process.exit(1);
}

// The answer of the open game, or null when there is none.
const ask = (what, about = []) => new Promise((resolve, reject) => {
  let reply = '';
  const socket = connect(address, () => socket.write(`${JSON.stringify({ what, about })}\n`));
  socket.setEncoding('utf8');
  socket.on('error', (error) => (['ENOENT', 'ECONNREFUSED'].includes(error.code) ? resolve(null) : reject(error)));
  socket.on('data', (part) => { reply += part; });
  socket.on('close', () => (reply ? resolve(JSON.parse(reply)) : reject(new Error('The game closed before it answered.'))));
});

async function close() {
  if (!await ask('close')) return false;
  // Its address is free once it is really gone.
  while (await ask('close').catch(() => true)) await wait(50);
  return true;
}

async function open() {
  await close();
  // One that was killed leaves its address behind.
  if (process.platform !== 'win32') rmSync(address, { force: true });
  const log = openSync(logFile, 'w', 0o600);
  const child = spawn(process.execPath, [fileURLToPath(new URL('./play-window.mjs', import.meta.url)), address, ...rest], {
    detached: true, windowsHide: true, stdio: ['ignore', log, log],
  });
  closeSync(log);
  child.unref();
  const giveUp = Date.now() + OPEN_MS;
  while (child.exitCode === null && child.signalCode === null) {
    const reply = await ask('state');
    if (reply) return reply;
    if (Date.now() > giveUp) child.kill();
    await wait(50);
  }
  return fail(readFileSync(logFile, 'utf8').trim() || 'The game did not open in time.');
}

function show(reply) {
  if (!reply) fail('No game is open. Start with: npm run play -- open shoreHarbor');
  const { result, state, problems, error, isOld } = reply;
  if (result !== undefined) console.log(result);
  if (state) console.log(state);
  if (isOld) console.log('This game is older than its files. Open it again to see what changed.');
  if (problems.length > 0) console.error('Errors on the page:', problems);
  if (error) console.error(error);
  if (error || problems.length > 0) process.exitCode = 1;
}

try {
  if (command === 'open') show(await open());
  else if (command === 'close') console.log(await close() ? 'Closed.' : 'No game was open.');
  else if (command === 'state' || command === 'picture' || (command === 'run' && words.length === 1)) show(await ask(command, words));
  else fail('Use one of: open <scene>, run "<code>", picture [name], state, close.');
} catch ({ message }) {
  fail(message);
}
