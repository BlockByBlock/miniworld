// The bar for what a hero builds up in a fight: who has one, and what it says.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { powerMeter } from '../src/game/power-meter.js';
import { WORLD_DATA } from '../src/world-data.js';
import { arena, upTo } from './support/arena.mjs';

const { roster } = WORLD_DATA.heroes;
const inBranch = (heroId, name) => arena(upTo(heroId, roster[heroId].tree.find((branch) => branch.name === name).skills[0].id), []);
const shown = (fight, fields = {}) => powerMeter(fight.kit, Object.assign(fight.state.combat, fields));

test('only those who build something up have a bar, and each has a kind of its own', () => {
  const kinds = Object.entries(roster).filter(([, { forms }]) => !forms)
    .flatMap(([heroId, { tree }]) => tree.map(({ name }) => [name, shown(inBranch(heroId, name))?.kind]))
    .filter(([, kind]) => kind);
  assert.deepEqual(Object.fromEntries(kinds), { Bastion: 'force', Paladin: 'light', Time: 'memory', Earthshaker: 'tremor', Sniper: 'aim', 'Aqua Master': 'charge' });
});

test('it says how much there is, when it is full, and when it costs something', () => {
  const paladin = inBranch('knight', 'Paladin');
  const { value, note, isEmpty } = shown(paladin, { light: 0 });
  assert.deepEqual([value, note, isEmpty], ['0%', 'Exposed', true]);
  assert.deepEqual([shown(paladin, { light: 0.5 }).share, shown(paladin, { light: 1 }).isFull], [0.5, true]);
  // Beyond full, the bar has room for all that some can have.
  const bright = shown(arena(upTo('knight', 'radiance'), []), { light: 1 });
  assert.ok(bright.isFull && bright.share < 1);

  const shield = inBranch('knight', 'Bastion');
  assert.deepEqual([shown(shield, { force: 0.459 }).value, shown(shield, { force: 1 }).isFull], ['45%', true]);

  const tremor = shown(inBranch('berserker', 'Earthshaker'), { tremor: 5 });
  assert.deepEqual([tremor.value, tremor.steps, tremor.isFull], ['×5', 5, true]);

  const sniper = inBranch('beastmaster', 'Sniper');
  const { steps } = sniper.kit.style.aim;
  assert.deepEqual([shown(sniper, { aim: 2 }).value, shown(sniper, { aim: 2 }).isFull], [`2 / ${steps}`, false]);
  assert.ok(shown(sniper, { aim: 0, spent: 1 }).isFull, 'open until the last bolt');
  Object.assign(sniper.state.combat, { spent: 0 });

  const charge = shown(inBranch('beastmaster', 'Aqua Master'), { charges: 3 });
  assert.match(charge.note, /^You take \+\d+%$/);

  const time = inBranch('mage', 'Time');
  const { seconds, learns } = time.kit.chain.at(-1);
  assert.equal(shown(time, { rewinds: 2 }).value, `${(seconds + 2 * learns.seconds).toFixed(1)}s`);
  assert.deepEqual([shown(time, { rewinds: 99 }).share, shown(time, { rewinds: 99 }).isFull], [1, true]);
});
