// The shadows and the bombs that a Rogue sees on the right of the screen.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { heroCounters } from '../src/game/hero-counters.js';
import { isTimeForBombs } from '../src/game/delve-route.js';
import { normalizeLearned } from '../src/game/skill-tree.js';
import { SKILL_ICONS } from '../src/ui/skill-icons.js';
import {
  arena, foe, heroes, upTo,
} from './support/arena.mjs';

const { roster } = heroes;
const shown = (fight) => heroCounters(fight.kit, fight.state.combat);
const byId = (fight) => Object.fromEntries(shown(fight).map((counter) => [counter.id, counter]));

test('only a Rogue has them, each for what their skills gather', () => {
  for (const heroId of Object.keys(roster).filter((id) => id !== 'rogue')) {
    for (const { skills: [first] } of roster[heroId].tree) assert.deepEqual(shown(arena(first ? upTo(heroId, first.id) : { heroId, learned: [] }, [])), []);
  }
  const ids = (entry) => shown(arena(entry ? upTo('rogue', entry) : { heroId: 'rogue', learned: [] }, [])).map(({ id }) => id);
  assert.deepEqual([ids(null), ids('throw_down'), ids('stolen_shadow'), ids('dagger_mastery')], [[], [], ['shadows'], ['bombs']]);
  // A key skill of another path brings its counter along, but bombs are for the Assassin alone.
  const dancer = upTo('rogue', 'throw_down', 3).learned;
  const both = arena({ heroId: 'rogue', learned: normalizeLearned(roster.rogue, [...upTo('rogue', 'shadow_realm', 1).learned, ...upTo('rogue', 'assassinate', 1).learned, ...dancer]) }, []);
  assert.equal(both.kit.style.name, 'Shadow');
  assert.equal(both.kit.abilities.skill4.kind, 'assassinate');
  assert.deepEqual(shown(both).map(({ id }) => id), ['shadows']);
});

test('the shadows can be clicked once there is something to spend them on', () => {
  const plain = arena(upTo('rogue', 'stolen_shadow'), []);
  plain.state.combat.shadows = 4;
  const { shadows } = byId(plain);
  assert.deepEqual([shadows.count, shadows.most, shadows.slot, shadows.isArmed], [4, 10, null, false]);

  const ready = arena(upTo('rogue', 'dark_end'), [foe(0, 3)]);
  assert.equal(byId(ready).shadows.isArmed, false, 'not with nothing in it');
  ready.state.combat.shadows = 4;
  const { slot, key, isArmed } = byId(ready).shadows;
  assert.deepEqual([ready.kit.abilities[slot].kind, key, isArmed], ['darkEnd', ready.kit.keys[slot], true]);
});

test('the bombs can be clicked as soon as one lies there, and there is no most', () => {
  const fight = arena(upTo('rogue', 'assassinate'), [foe(0, 3, { hp: 9e4, maxHp: 9e4 })]);
  assert.deepEqual([byId(fight).bombs.count, byId(fight).bombs.isArmed, fight.combat.setOffBombs()], [0, false, 'no-bombs']);
  fight.state.combat.bombs.push({ id: 1, x: 0, z: 3 }, { id: 2, x: 0, z: 3 });
  const { count, most, key, isArmed } = byId(fight).bombs;
  assert.deepEqual([count, most, key, isArmed], [2, null, 'F', true]);
  assert.equal(fight.combat.setOffBombs(), null);
  assert.equal(byId(fight).bombs.count, 0);
});

test('every counter has a picture', () => {
  const fight = arena({ heroId: 'rogue', learned: [...upTo('rogue', 'dark_end').learned, ...upTo('rogue', 'assassinate').learned] }, []);
  for (const { icon } of shown(fight)) assert.ok(SKILL_ICONS[icon], icon);
});

test('the player of the balance run waits for a pile, or for a bomb that is enough', () => {
  const { kit } = arena(upTo('rogue', 'dagger_mastery'), []);
  const bombsAt = (count, x = 0) => Array.from({ length: count }, () => ({ x, z: 0 }));
  const view = (bombs, hp, boss = false) => ({ effects: { bombs }, standing: [{ x: 0, z: 0, hp, boss }] });
  assert.equal(isTimeForBombs(kit, view([], 1)), false);
  assert.equal(isTimeForBombs(kit, view(bombsAt(1), 9e4)), false, 'one is not worth it');
  assert.equal(isTimeForBombs(kit, view(bombsAt(1), 1)), true, 'but when it kills');
  assert.equal(isTimeForBombs(kit, view(bombsAt(12), 9e4, true)), true);
  assert.equal(isTimeForBombs(kit, view(bombsAt(12, 20), 9e4, true)), false, 'nobody stands there');
});

test('a Knight who saved the game before Encore was called Bravo still has it', () => {
  const learned = upTo('knight', 'bravo').learned;
  const old = learned.map((entry) => entry.replace(/^bravo/, 'encore'));
  assert.ok(old.includes('encore'));
  assert.deepEqual(normalizeLearned(roster.knight, old), learned);
});
