#!/usr/bin/env node
// Plays the whole game with every hero, without a browser, and prints how balanced they
// are. The same data always gives the same numbers, so whatever changes in them comes
// from the change to the game.
//   npm run balance                               everyone, every branch first, in two crypts
//   npm run balance -- --hero=druid --seeds=4     one hero, in four crypts
//   npm run balance -- --build=Blood              one way to fight
//   npm run balance -- --difficulty=heroic
//   npm run balance -- --mixed                    those who learn the first row of every branch early
//   npm run balance -- --save                     remember these numbers; later runs show the difference
// Heroes notice two marks on the floor out of three, and furniture is missing. So this
// compares heroes, skills, and rooms with each other; it does not say how hard the game is.
// They drink a draft below half of their health, so the drafts say more than the health does.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { WORLD_DATA } from '../src/world-data.js';
import { rolesOf } from '../tests/support/build-roles.mjs';
import { BUILDS, MIXED_BUILDS, playAll } from '../tests/support/crypt-player.mjs';

const SAVED = fileURLToPath(new URL('../node_modules/.cache/balance.json', import.meta.url));
const ROOMS_SHOWN = 8;
const { roster } = WORLD_DATA.heroes;
const { difficulties } = WORLD_DATA.raw;

const { values } = parseArgs({
  options: {
    hero: { type: 'string' }, build: { type: 'string' }, difficulty: { type: 'string', default: 'standard' }, seeds: { type: 'string', default: '2' }, save: { type: 'boolean', default: false }, mixed: { type: 'boolean', default: false },
  },
});
const seeds = Number(values.seeds);
const problem = (values.hero && !roster[values.hero] && `There is no hero ${values.hero}. There are: ${Object.keys(roster).join(', ')}.`)
  || (values.build && !BUILDS.some(({ name }) => name === values.build) && `There is no build ${values.build}. There are: ${[...new Set(BUILDS.map(({ name }) => name))].join(', ')}.`)
  || (!difficulties[values.difficulty] && `There is no difficulty ${values.difficulty}. There are: ${Object.keys(difficulties).join(', ')}.`)
  || (!(Number.isInteger(seeds) && seeds > 0) && '--seeds takes a whole number, such as 4.');
if (problem) {
  console.error(problem);
  process.exit(1);
}

const mean = (numbers) => numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
const minutes = (seconds) => (Number.isFinite(seconds) ? `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}` : '-');
const tenths = (number) => (Number.isFinite(number) ? Number(number.toFixed(1)) : '-');
const percent = (share) => `${Math.round(share * 100)}%`;
// How far a number is from the one that was saved, or nothing when it is the same.
const change = (now, before) => {
  const share = now / before - 1;
  return Number.isFinite(share) && Math.abs(share) >= 0.005 ? `${share > 0 ? '+' : ''}${(share * 100).toFixed(1)}%` : '';
};

function summaryOf(runs, results) {
  const groups = new Map();
  runs.forEach((run, index) => groups.set(run.label, [...groups.get(run.label) ?? [], results[index]]));
  return Object.fromEntries([...groups].map(([label, played]) => {
    const won = played.filter((result) => !result.problem);
    const fights = won.flatMap((result) => result.fights);
    const closest = fights.reduce((least, fight) => (fight.lowest < least.lowest ? fight : least), { lowest: 1, roomId: '-' });
    return [label, {
      heroId: label.split('/')[0], seconds: mean(won.map((result) => result.seconds)), drafts: fights.reduce((sum, fight) => sum + fight.drafts, 0) / won.length, closest, losses: played.filter((result) => result.problem).map((result) => result.problem),
    }];
  }));
}

// Averages over everyone who fought there.
function roomsOf(results) {
  const rooms = new Map();
  for (const { fights = [] } of results) for (const fight of fights) rooms.set(fight.roomId, [...rooms.get(fight.roomId) ?? [], fight]);
  return Object.fromEntries([...rooms].map(([roomId, fights]) => [roomId, {
    seconds: mean(fights.map(({ seconds }) => seconds)), drafts: mean(fights.map(({ drafts }) => drafts)), lowest: mean(fights.map(({ lowest }) => lowest)),
  }]));
}

const runs = (values.mixed ? MIXED_BUILDS : BUILDS).filter(({ heroId, name }) => (!values.hero || heroId === values.hero) && (!values.build || name === values.build))
  .flatMap((build) => Array.from({ length: seeds }, (_, index) => ({ ...build, difficulty: values.difficulty, seed: index + 1 })));
const results = await playAll(runs);
const now = { builds: summaryOf(runs, results), rooms: roomsOf(results) };

const all = existsSync(SAVED) ? JSON.parse(readFileSync(SAVED, 'utf8')) : {};
// Only the same number of crypts can be compared.
const place = `${values.difficulty}/${seeds}${values.mixed ? '/mixed' : ''}`;
const before = all[place] ?? { builds: {}, rooms: {} };

const builds = Object.entries(now.builds).sort(([, first], [, second]) => first.seconds - second.seconds);
console.log(`${runs.length} runs on ${values.difficulty}. Fastest first; the time is that of a whole game.`);
console.table(Object.fromEntries(builds.map(([label, { seconds, drafts, closest, losses }]) => [label, {
  time: minutes(seconds), change: change(seconds, before.builds[label]?.seconds), drafts: tenths(drafts), 'least health': percent(closest.lowest), in: closest.roomId, lost: losses.length || '',
}])));

const averageOf = (field, heroId, from) => mean(Object.values(from).filter((build) => build.heroId === heroId).map((build) => build[field]));
console.log('Heroes, on average:');
console.table(Object.fromEntries([...new Set(runs.map(({ heroId }) => heroId))].map((heroId) => {
  const seconds = averageOf('seconds', heroId, now.builds);
  return [heroId, { time: minutes(seconds), change: change(seconds, averageOf('seconds', heroId, before.builds)), drafts: tenths(averageOf('drafts', heroId, now.builds)) }];
})));

console.log('What each way to fight is good at: seconds for a boss and for a crowd, and how many times all of their health was lost in a game. The place among them comes first.');
console.table(Object.fromEntries(Object.entries(rolesOf(runs, results)).sort(([, first], [, second]) => first.bossPlace - second.bossPlace).map(([name, role]) => [name, {
  boss: `${role.bossPlace}. ${tenths(role.boss)}`, crowd: `${role.crowdPlace}. ${tenths(role.crowd)}`, hurt: `${role.hurtPlace}. ${tenths(role.hurt)}`, drafts: tenths(role.drafts), lost: percent(role.lost),
}])));

console.log('The rooms that hurt the most, on average:');
console.table(Object.fromEntries(Object.entries(now.rooms).sort(([, first], [, second]) => second.drafts - first.drafts || first.lowest - second.lowest).slice(0, ROOMS_SHOWN)
  .map(([roomId, { seconds, drafts, lowest }]) => [roomId, {
    drafts: tenths(drafts), 'least health': percent(lowest), seconds: Math.round(seconds), change: change(seconds, before.rooms[roomId]?.seconds),
  }])));

const losses = builds.flatMap(([label, build]) => build.losses.map((loss) => `${label}: ${loss}`));
if (losses.length > 0) console.log(`Lost:\n  ${losses.join('\n  ')}`);
const times = builds.map(([, { seconds }]) => seconds).filter(Number.isFinite);
if (times.length > 1) console.log(`The slowest takes ${(times.at(-1) / times[0]).toFixed(2)} times as long as the fastest.`);

if (values.save && (values.hero || values.build)) console.log('Not saved: that takes a run with every hero.');
else if (values.save) {
  mkdirSync(dirname(SAVED), { recursive: true });
  writeFileSync(SAVED, JSON.stringify({ ...all, [place]: now }));
  console.log('Saved. The next runs show the difference from these numbers.');
} else if (!all[place]) console.log('Add --save to compare later runs with this one.');
