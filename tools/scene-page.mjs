// What `npm run scene` and `npm run play` share: which run a scene opens in, and what
// they say about it.
import { SCENES } from '../src/game/scenes.js';
import { openGame } from '../tests/browser/player.mjs';

export const RUN_OPTIONS = {
  hero: { type: 'string' }, branch: { type: 'string' }, version: { type: 'string' }, ultimate: { type: 'string' }, difficulty: { type: 'string' }, seed: { type: 'string' }, champions: { type: 'boolean' },
};

// What is wrong with these names, or null.
export function sceneProblem(names) {
  const unknown = names.filter((name) => !SCENES.includes(name));
  if (names.length > 0 && unknown.length === 0) return null;
  return `${unknown.length > 0 ? `No scene is called ${unknown.join(', ')}. ` : ''}Choose from: ${SCENES.join(', ')}.`;
}

// `problems` collects every error of the page, for as long as it is open.
export async function openScene({ page, origin }, name, run) {
  const problems = [];
  page.on('pageerror', ({ message }) => problems.push(message));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  const address = new URLSearchParams({ e2e: '', scene: name });
  for (const key of ['hero', 'branch', 'version', 'ultimate', 'difficulty', 'seed']) if (run[key]) address.set(key, run[key]);
  if (run.champions) address.set('champions', '');
  return { game: await openGame(page, `${origin}/?${address}`), problems };
}

export async function summaryOf(game) {
  const { mode, roomId, position, playerHp, enemies, objectives, toast } = await game.view({ onlyHere: true });
  return { mode, roomId, position, playerHp, foes: enemies.filter(({ dead }) => !dead).length, objective: objectives.title, toast };
}
