// A way straight to any part of a run, for tests and for trying something out far
// from the village: `?e2e&scene=shoreHarbor` opens the game there. Every room is a
// scene, at the moment the gate shuts behind the hero, and so is every stop in the
// village. Someone gets there by the route in delve-route.js, so the hero knows and
// carries what a player would by then, and a new room needs nothing here.
// Players never load this file.

import { CHECKPOINT_VERSION } from '../save-game.js';
import { WORLD_DATA } from '../world-data.js';
import { runDelve } from './delve-route.js';
import { createGameCore } from './game-core.js';
import { JOURNEYS } from './world-rules.js';

const VILLAGE_SCENES = {
  // Back from the forest, with a chart nobody can read yet.
  'village-chart': ({ chapter, chartRead }) => chapter === 'shore' && !chartRead,
  'village-road': ({ chapter, chartRead }) => chapter === 'shore' && chartRead,
  // The morning after, with only Wren left to talk to.
  'village-end': ({ chapter }) => chapter === 'home',
};

export const SCENES = [...WORLD_DATA.rooms.map(({ id }) => id), ...Object.keys(VILLAGE_SCENES)];

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const championRooms = new Set(WORLD_DATA.corridors.filter(({ sign }) => sign).map(({ connects }) => connects[1]));

// Zero for nothing, and for whatever cannot be worn.
const worthOf = (itemId) => (WORLD_DATA.items[itemId]?.kind === 'equipment' ? 1 + RARITIES.indexOf(WORLD_DATA.items[itemId].rarity) : 0);

function isScene(name, view) {
  if (VILLAGE_SCENES[name]) return view.mode === 'town' && VILLAGE_SCENES[name](view);
  return view.mode === 'dungeon' && view.room === name && !view.gates.some(({ open }) => open);
}

// A saved run, ready to go on from the scene. `champions` are left alone unless
// asked for, or unless the scene is where one waits.
export function sceneSave(name, {
  heroId = WORLD_DATA.heroes.default, difficulty = 'standard', seed = 1, champions = championRooms.has(name), branch, version = 0,
  // Whether the hero has unlocked an ultimate, once it is time.
  hasUltimate = true,
} = {}) {
  if (!SCENES.includes(name)) throw new Error(`There is no scene called ${name}. Choose one of: ${SCENES.join(', ')}.`);
  // Which branch of the skill tree the hero has put their points in first, and
  // which of its two versions each skill has become.
  const names = WORLD_DATA.heroes.roster[heroId].tree.map((entry) => entry.name);
  const first = branch === undefined ? 0 : names.indexOf(branch);
  if (first < 0) throw new Error(`The ${heroId} has no branch called ${branch}. Choose one of: ${names.join(', ')}.`);
  const core = createGameCore({ seed });
  core.startNewGame();
  core.setHero(heroId);
  core.setDifficulty(difficulty);
  const plan = { branches: [0, 1, 2].map((step) => (first + step) % 3), version };
  const view = runDelve(core, { champions, plan, until: (now) => isScene(name, now) });
  if (!isScene(name, view)) throw new Error(`The route never comes to ${name}.`);

  const { player, hero, chapter } = view;
  const inTown = view.mode === 'town';
  // Saves made in the village say where the hero came from.
  const { exit } = Object.values(JOURNEYS).find(({ then }) => then === chapter) ?? JOURNEYS.crypt;
  const best = player.inventory.filter(Boolean).sort((first, second) => worthOf(second) - worthOf(first))[0];
  return {
    version: CHECKPOINT_VERSION,
    seed,
    difficulty,
    chapter,
    chartRead: view.chartRead,
    inTown,
    roomId: inTown ? exit.roomId : view.room,
    position: inTown ? { x: exit.x, z: exit.z } : { x: player.x, z: player.z },
    discoveredRooms: view.discoveredRooms,
    playerHp: player.maxHp,
    heroId: hero.id,
    learned: hero.learned,
    ultimateId: hasUltimate ? hero.ultimateId : null,
    inventory: player.inventory,
    equippedSlot: worthOf(best) > 0 ? player.inventory.indexOf(best) : null,
    seals: view.seals,
    archiveKey: view.archiveKey,
    openedChests: view.chests.filter(({ opened }) => opened).map(({ id }) => id),
    // Whoever lives in the room is still standing, also if a hero who strikes back
    // was quicker than the gate.
    deadEnemies: view.enemies.filter(({ dead, calledBy, roomId }) => dead && !calledBy && roomId !== name).map(({ id }) => id),
    loot: [],
    gates: view.gates.map(({ corridorId, roomIds }) => {
      const wallRoomId = roomIds.includes(view.room) ? view.room : roomIds[0];
      return { corridorId, wallRoomId, visibleFrames: [wallRoomId] };
    }),
  };
}

// From the page's address: scene, hero, branch, version, ultimate, difficulty, seed, champions.
export function sceneFromAddress(params) {
  const name = params.get('scene');
  return name && sceneSave(name, {
    heroId: params.get('hero') ?? undefined,
    branch: params.get('branch') ?? undefined,
    // The first or the second one, as on the hero screen.
    version: params.get('version') === '2' ? 1 : 0,
    hasUltimate: params.get('ultimate') !== 'none',
    difficulty: params.get('difficulty') ?? undefined,
    seed: Number(params.get('seed') ?? 1),
    champions: params.has('champions') || undefined,
  });
}
