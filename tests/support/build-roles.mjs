// Sums up what each way to fight is good at, from the games that crypt-player.mjs played.
import { planRun } from '../../src/game/crypt-plan.js';
import { WORLD_DATA } from '../../src/world-data.js';

// From so many enemies on, a room without a boss is a crowd.
const CROWD = 5;

// Which rooms have somebody big in this crypt, and which a crowd.
function roomsIn(seed) {
  const kinds = new Map();
  for (const { roomId, profileKey, calledBy } of planRun(WORLD_DATA, seed)) {
    if (calledBy) continue;
    const { boss, champion } = WORLD_DATA.enemyProfiles[profileKey];
    const { count = 0, isBig = false } = kinds.get(roomId) ?? {};
    kinds.set(roomId, { count: count + 1, isBig: isBig || boss === true || champion === true });
  }
  return new Map([...kinds].map(([roomId, { count, isBig }]) => [roomId, isBig ? 'boss' : count >= CROWD ? 'crowd' : 'few']));
}

const mean = (numbers) => numbers.reduce((sum, number) => sum + number, 0) / numbers.length;

// For each name: seconds for a boss and for a crowd, how many times all of their health was
// lost and how many drafts it took in a whole game, and the share of games they lost. Then
// the places among all of them, with 1 for the best.
export function rolesOf(runs, results) {
  const seeds = new Map([...new Set(runs.map(({ seed }) => seed))].map((seed) => [seed, roomsIn(seed)]));
  const groups = Map.groupBy(runs.map((run, index) => ({ ...run, ...results[index] })), ({ name }) => name);
  const roles = Object.fromEntries([...groups].map(([name, games]) => {
    const fights = games.flatMap((game) => game.fights.map((fight) => ({ ...fight, kind: seeds.get(game.seed).get(fight.roomId) })));
    const secondsFor = (kind) => mean(fights.filter((fight) => fight.kind === kind).map(({ seconds }) => seconds));
    const won = games.filter(({ problem }) => !problem);
    const inGame = (field) => mean(won.map((game) => game.fights.reduce((sum, fight) => sum + fight[field], 0)));
    return [name, {
      boss: secondsFor('boss'), crowd: secondsFor('crowd'), hurt: inGame('hurt'), drafts: inGame('drafts'), lost: (games.length - won.length) / games.length, games: games.length,
    }];
  }));
  for (const field of ['boss', 'crowd', 'hurt']) {
    const order = Object.keys(roles).sort((first, second) => (roles[first][field] || Infinity) - (roles[second][field] || Infinity));
    order.forEach((name, index) => { roles[name][`${field}Place`] = index + 1; });
  }
  return roles;
}
