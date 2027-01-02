// Guards what each way to fight is good at, and how safe it is, in hundreds of whole games. So
// this runs with `npm test`, and not with every change. `npm run balance` shows the numbers.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { WORLD_DATA } from '../../src/world-data.js';
import { rolesOf } from '../support/build-roles.mjs';
import { BUILDS, playAll } from '../support/crypt-player.mjs';

const { roster } = WORLD_DATA.heroes;
const branches = Object.values(roster).flatMap(({ tree }) => tree);
const namesOf = (challenge) => branches.filter((branch) => branch.challenge === challenge).map(({ name }) => name);
const EASY = namesOf('easy');
const EXPERT = namesOf('expert');

// Crypts differ a lot: in some nobody falls, in others a quarter of them do. So what counts
// lost games, or puts the ways to fight in order, needs a dozen.
async function playedOn(difficulty, crypts) {
  const runs = Array.from({ length: crypts }, (_, index) => index + 1).flatMap((seed) => BUILDS.map((build) => ({ ...build, difficulty, seed })));
  const results = await playAll(runs);
  return { runs, results, roles: rolesOf(runs, results) };
}

test('on standard only an expert way to fight can lose, and each is good at its own thing', async () => {
  const { runs, results, roles } = await playedOn('standard', 12);
  results.forEach(({ problem, learned }, index) => {
    const { name, heroId, label, seed } = runs[index];
    if (problem && EXPERT.includes(name)) return;
    assert.equal(problem, undefined, `${label} in crypt ${seed}: ${problem}`);
    // Animals take the place of skills.
    assert.ok(learned >= (roster[heroId].forms ? 5 : 9), `${label} in crypt ${seed} learned only ${learned} skills`);
  });
  for (const name of EXPERT) assert.ok(roles[name].lost <= 0.25, `${name} loses ${roles[name].lost} of its games`);

  const count = Object.keys(roles).length;
  const isAmong = (name, field, most) => assert.ok(roles[name][field] <= most, `${name} is number ${roles[name][field]} in ${field}, not among the first ${most}`);
  for (const name of ['Time', 'Sniper', 'Master Assassin']) isAmong(name, 'bossPlace', 4);
  for (const name of ['Aqua Master', 'Fire', 'Earthshaker']) isAmong(name, 'crowdPlace', 5);
  assert.ok(roles.Duelist.crowdPlace > count - 4, 'the Duelist is slow against a crowd');
  assert.ok(roles.Sniper.crowdPlace > count / 3, 'the Sniper is no good against a crowd');
  assert.equal(roles.Blood.hurtPlace, count, 'nobody bleeds like Blood');
  for (const name of EASY) {
    isAmong(name, 'hurtPlace', 7);
    assert.ok(roles[name].drafts <= 6, `${name} drinks ${roles[name].drafts} drafts`);
  }
});

test('heroic is a real test, but every way to fight can win it, and the easy ones seldom lose', async () => {
  const { runs, results, roles } = await playedOn('heroic', 12);
  for (const [name, { lost }] of Object.entries(roles)) {
    assert.ok(lost < 1, `${name} never wins`);
    if (EASY.includes(name)) assert.ok(lost <= 0.25, `${name} loses ${lost} of its games`);
  }
  const harder = results.filter((_, index) => !EASY.includes(runs[index].name));
  const share = harder.filter(({ problem }) => problem).length / harder.length;
  assert.ok(share > 0.08 && share < 0.45, `${share} of the games are lost with the others`);
});
