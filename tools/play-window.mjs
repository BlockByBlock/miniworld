// The game that tools/play.mjs keeps open. It answers one request at a time, on the
// address it is given:  node tools/play-window.mjs <address> <scene> [options]
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect, parseArgs } from 'node:util';
import { withBrowserPage } from '../tests/browser/harness.mjs';
import { RUN_OPTIONS, openScene, sceneProblem, summaryOf } from './scene-page.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const IDLE_MS = 20 * 60_000;
const GAME_FILES = ['index.html', 'public', 'src', 'tests/browser', 'tests/support', 'tools'];

const [address, ...args] = process.argv.slice(2);
const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { ...RUN_OPTIONS, window: { type: 'string' } } });
const problem = sceneProblem(positionals) ?? (positionals.length > 1 ? 'Open one scene at a time.' : null);
if (problem) {
  console.error(problem);
  process.exit(1);
}
const [scene] = positionals;

const newestIn = (path) => (statSync(path).isDirectory()
  ? Math.max(0, ...readdirSync(path).map((name) => newestIn(join(path, name))))
  : statSync(path).mtimeMs);
const lastChange = () => Math.max(...GAME_FILES.map((path) => newestIn(join(ROOT, path))));

// One expression, or whole statements.
function compile(code) {
  const AsyncFunction = (async () => {}).constructor;
  try {
    return new AsyncFunction('game', 'page', `return (${code}\n);`);
  } catch {
    return new AsyncFunction('game', 'page', code);
  }
}

const version = lastChange();
await withBrowserPage(async ({ page, origin }) => {
  const { game, problems } = await openScene({ page, origin }, scene, values);
  const does = {
    state: () => undefined,
    run: ([code]) => compile(code)(game, page),
    async picture([name = scene]) {
      mkdirSync(join(ROOT, 'dist'), { recursive: true });
      await game.screenshot(join(ROOT, 'dist', `${name}.png`));
      return `dist/${name}.png`;
    },
  };
  async function answer({ what, about }) {
    const reply = {};
    try {
      const result = await does[what](about);
      if (result !== undefined) reply.result = inspect(result, { depth: 6, maxArrayLength: 200 });
    } catch (error) {
      reply.error = error.message;
    }
    try {
      reply.state = await summaryOf(game);
    } catch (error) {
      reply.error ??= error.message;
    }
    reply.problems = problems.splice(0);
    reply.isOld = lastChange() > version;
    return reply;
  }

  await new Promise((close, giveUp) => {
    const idle = setTimeout(close, IDLE_MS);
    let turn = Promise.resolve();
    const server = createServer((socket) => {
      let line = '';
      socket.setEncoding('utf8');
      // Whoever asked may be gone before the answer comes.
      socket.on('error', () => {});
      socket.on('data', async (part) => {
        line += part;
        if (!line.endsWith('\n')) return;
        const request = JSON.parse(line);
        // Does not wait for its turn, so it also ends a `run` that never comes back.
        if (request.what === 'close') {
          socket.end('{}');
          server.close();
          close();
          return;
        }
        idle.refresh();
        turn = turn.then(() => answer(request));
        socket.end(JSON.stringify(await turn));
        idle.refresh();
      });
    });
    server.on('error', giveUp);
    // Whoever can reach it can run code here, so nobody else on this computer may.
    process.umask(0o077);
    server.listen(address);
  });
}, { peek: true });
process.exit();
