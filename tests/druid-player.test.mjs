// The player that stands in for a person in the Druid's games changes bodies like one would.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { fight, runDelve } from '../src/game/delve-route.js';
import { createGameCore } from '../src/game/game-core.js';
import { BUILDS } from './support/crypt-player.mjs';
import { playDruid } from './support/druid-player.mjs';

const planOf = (name) => BUILDS.find((build) => build.name === name).plan;

// Fights everyone in the old harbor on Heroic, and notes the body behind everything that happens. The
// player only gets to know what is in `core`, so a renamed field fails here as well.
function inTheHarbor(name) {
  const plan = planOf(name);
  const core = createGameCore({ seed: 2 });
  core.startNewGame();
  core.setHero('druid');
  core.setDifficulty('heroic');
  runDelve(core, { plan, champions: true, until: ({ room }) => room === 'shoreHarbor' });
  const notes = [];
  const seconds = { human: 0, animal: 0 };
  const bodyNow = () => core.describe().effects.animal;
  const shareNow = () => { const { player } = core.describe(); return player.hp / player.maxHp; };
  const { core: druid, rest } = playDruid({
    ...core,
    tick(delta) {
      seconds[bodyNow() === null ? 'human' : 'animal'] += delta;
      return core.tick(delta);
    },
    changeForm(body) {
      const from = { body: bodyNow(), share: shareNow() };
      const outcome = core.changeForm(body);
      if (outcome.ok) notes.push({ what: 'changes', from, body: bodyNow(), share: shareNow() });
      return outcome;
    },
    useAction(slot, targetId) {
      const outcome = core.useAction(slot, targetId);
      if (outcome.ok) notes.push({ what: slot, body: bodyNow() });
      return outcome;
    },
    drink() {
      const { effects: { animal, vitality, changeWait } } = core.describe();
      const share = shareNow();
      const outcome = core.drink();
      if (outcome.ok) notes.push({ what: 'drinks', share, isStuck: changeWait > 0, human: animal === null ? 0 : vitality.human ?? 1 });
      return outcome;
    },
  }, plan);
  assert.ok(fight(druid, 'shoreHarbor'), `${name} wins`);
  return { core, notes, rest, seconds };
}

test('a hurt Druid goes back to two feet to plant a grove, and on as an animal', () => {
  const { notes, seconds } = inTheHarbor('Predator');
  const planted = notes.flatMap(({ what }, index) => (what === 'extra' ? [index] : []));
  assert.ok(planted.length > 0, 'there is a grove');
  for (const index of planted) assert.equal(notes[index].body, null, 'only a human can plant it');
  const { from, what } = notes[planted[0] - 1];
  assert.deepEqual([what, from.body !== null, from.share < 0.65], ['changes', true, true], 'it is the first thing a hurt animal does on two feet');
  assert.ok(notes.slice(planted[0]).some((note) => note.what === 'changes' && note.body !== null), 'and then it goes on');
  assert.ok(seconds.animal > seconds.human, 'a Predator is an animal at heart');
});

test('Nature fights on two feet, but not only', () => {
  const { seconds } = inTheHarbor('Nature');
  assert.ok(seconds.human > seconds.animal && seconds.animal > 0, JSON.stringify(seconds));
});

test('nobody drinks who could go on in a healthier body, and everybody rests on two feet', () => {
  for (const name of ['Nature', 'Predator', 'Guardian']) {
    const { core, notes, rest } = inTheHarbor(name);
    for (const { what, share, human, isStuck } of notes) {
      if (what === 'drinks') assert.ok(human < 0.5 || (isStuck && share < 0.3), `${name} drank with ${share} left, and ${human} as a human`);
    }
    core.tick(3);
    rest();
    const { player, effects } = core.describe();
    assert.deepEqual([effects.animal, player.hp >= player.maxHp * 0.75], [null, true], name);
  }
});
