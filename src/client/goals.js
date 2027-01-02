// What the panel in the corner says to do next.
import { setText } from '../ui/dom.js';
import { hasBranchSeals, isSafe } from '../game/world-rules.js';
import { WORLD_DATA } from '../world-data.js';
import { objective, objectiveDetail, threatValue } from './page.js';
import { ENEMY_PROFILES, regionOf, ZONE_BY_ID } from './world.js';
import { enemies, settings, state } from './session.js';
import { isOpened } from './zones.js';
import { guardiansInBranch } from './targeting.js';
import { isAtBell, lesson } from './gear.js';
import { livingIn } from './places.js';
import { sayBreaker } from './hud.js';

// Objective ladder, first match wins. Each row is the full rule for one
// stage of the delve; adding a stage is a row, not another else-if.
const foundSoFar = () => `${state.openedChests} of ${WORLD_DATA.chests.length} caches found.`;
export const DEFEATS = {
  crypt: { title: 'The crypt wins', last: 'The lanterns go dark.' },
  shore: { title: 'The sea keeps you', last: 'The tide comes in.' },
  ravenrest: { title: 'Ravenrest falls', last: 'The last window goes dark.' },
};
export const DEFEAT_ART = {
  crypt: '/assets/images/scenes/defeat-crypt.webp',
  shore: '/assets/images/scenes/defeat-shore.webp',
  ravenrest: '/assets/images/scenes/defeat-ravenrest.webp',
};
const OUTCOMES = [
  {
    when: () => state.finished,
    title: 'The crown is back',
    detail: () => 'Both halves lie in the Warden\'s grave again, and nothing walks.',
  },
  {
    when: () => state.failed,
    title: () => DEFEATS[state.chapter].title,
    detail: () => 'Take a breath, then try the route again.',
  },
];
const isKeeperUp = () => enemies.some(({ teaches, profileKey, dead }) => teaches && ENEMY_PROFILES[profileKey].treasure && !dead);
const CRYPT_LADDER = [
  {
    when: () => !state.started,
    title: 'Enter the crypt',
    detail: () => 'A seal lies at the end of the western wing, and another in the east. Take them in any order.',
  },
  {
    when: () => isAtBell() && livingIn(state.currentRoomId) > 0,
    title: () => (isKeeperUp() ? 'Defeat the Bell Keeper' : 'Defeat those the bell wakes'),
    detail: () => (isKeeperUp()
      ? 'It stands before the bell, all alone, and it is worth a skill point.'
      : 'They are weak, and come five at a time. Each time is worth another skill point.'),
  },
  {
    when: () => isAtBell() && lesson === 'learn',
    title: 'Learn a skill',
    detail: () => 'Press K, or click on the glowing button at the top. Skills change how you fight.',
  },
  {
    when: () => isAtBell() && lesson === 'pick-up',
    title: 'Pick up what it dropped',
    detail: () => (settings.autoLoot ? 'Walk over it. Weapons and armour go on by themselves if they are better.' : 'Stand next to it and press E. A weapon goes on at once.'),
  },
  {
    when: () => isAtBell() && lesson === 'look',
    title: 'Look at your gear',
    detail: () => 'Press I, or click on the glowing weapon in the corner. It also says what your drafts are for.',
  },
  {
    when: () => !hasBranchSeals(state.seals),
    title: 'Claim the two seals',
    detail: () => {
      const wing = (branch) => (state.seals[branch] ? 'seal claimed' : `${guardiansInBranch(branch)} guardians`);
      const second = state.seals.west !== state.seals.east ? ' The wing you left for last has woken up.' : ' Pick a wing. The other one grows stronger.';
      return `West: ${wing('west')}. East: ${wing('east')}.${second}`;
    },
  },
  {
    when: () => !state.archiveKey,
    title: () => (livingIn('northLibrary') > 0 ? 'Reach the Silent Archive' : 'Claim the Archive key'),
    detail: () => (livingIn('northLibrary') > 0
      ? 'The northern gate in the Bell Hub is open. The Archive lies west of the crossing.'
      : 'It lies in the cache at the far end of the Archive.'),
  },
  {
    when: () => livingIn('northEcho') > 0,
    title: 'Cross the Hall of Echoes',
    detail: () => 'The key opens the Archive\'s eastern door. Watch the spikes in the floor.',
  },
  {
    when: () => livingIn('wardenKeep') > 0,
    title: 'Defeat the Crypt Warden',
    detail: () => sayBreaker('Step out of the marks on the floor, and break its casts with key 2.'),
  },
  {
    when: () => !isOpened('warden-spoils'),
    title: 'Claim the Warden\'s spoils',
    detail: () => 'The reliquary beside the stairs is no longer sealed.',
  },
  {
    when: () => regionOf(state.currentRoomId) === 'crypt',
    title: 'Climb out of the crypt',
    detail: () => 'The stairs behind the Warden\'s throne lead up into the Gloamwood.',
  },
  {
    when: () => livingIn('forestStones') > 0,
    title: 'Find the road through the Gloamwood',
    detail: () => (livingIn('forestGlade') + livingIn('forestCamp') > 0
      ? 'The road home runs past the raiders\' camp. Somebody rested by the stairs here, long before you.'
      : 'Gloamwing nests among the old stones. There is no way around it.'),
  },
  {
    when: () => true,
    title: 'Go home',
    detail: () => `${foundSoFar()} Ravenrest's lights are at the end of the road.`,
  },
];

const SHORE_LADDER = [
  {
    when: () => livingIn('shoreCamp') > 0,
    title: 'Follow Wren\'s chart',
    detail: () => 'The coves lead west along the dunes, then back past the wreckers\' camp. Mother Gall lets nobody through for free.',
  },
  {
    when: () => livingIn('shoreHarbor') > 0,
    title: 'Reach the Old Harbor',
    detail: () => 'The cross on the chart is here. One ship still lies at the docks, and so does whatever sank the others.',
  },
  {
    when: () => livingIn('shoreWreck') > 0,
    title: 'Win back the other half',
    detail: () => 'Captain Pell has Wren\'s half of the crown. Cross the pier, then follow the wrecks west. His bell calls up the crew.',
  },
  {
    when: () => !isOpened('captain-chest'),
    title: 'Open the captain\'s chest',
    detail: () => 'The other half of the crown is inside.',
  },
  {
    when: () => true,
    title: 'Go home',
    detail: () => `${foundSoFar()} The cliff path behind the wreck leads up to Ravenrest.`,
  },
];

const stillOut = () => WORLD_DATA.tales.filter((tale) => tale.gift && !isSafe(tale, livingIn));
const RAVENREST_LADDER = [
  {
    when: () => livingIn('ravenGate') > 0,
    title: 'Get into the village',
    detail: () => 'The dead came for the crown while you were away. Most people are safe at the mill. Rowan, Elin, and Vale are not.',
  },
  {
    when: () => stillOut().length > 0,
    title: 'Bring everyone to safety',
    detail: () => `Still out there: ${stillOut().map(({ name, roomId }) => `${name} (${ZONE_BY_ID.get(roomId).label})`).join(', ')}. Whoever you save helps you.`,
  },
  {
    when: () => livingIn('ravenSquare') > 0,
    title: 'Face the Warden',
    detail: () => 'It has come up for its crown, and it waits in the village square. Everyone you saved is behind you.',
  },
  {
    when: () => !isOpened('crown-rest'),
    title: 'Return the crown',
    detail: () => 'The Warden\'s grave lies open in the middle of the square. Lay both halves of the crown in it.',
  },
  {
    when: () => true,
    title: 'It is over',
    detail: () => 'The crown is back, and every one of the dead lies down.',
  },
];

const VILLAGE_LADDER = [
  {
    when: () => state.chapter === 'crypt',
    title: 'Find the hunter',
    detail: () => 'The dead are walking. Speak with Ranger Rowan at the archery yard to enter the Forgotten Crypt.',
  },
  {
    when: () => state.chapter === 'home',
    title: 'Talk to Wren',
    detail: () => 'They wait by the arch gate. The others have something to say as well.',
  },
  {
    when: () => !state.chartRead,
    title: 'Show Vale what you took',
    detail: () => 'Half a crown and a torn sea chart lay in the Warden\'s chest. Tinker Vale, by the forge, may know what they are.',
  },
  {
    when: () => true,
    title: 'Take the coast road',
    detail: () => 'Spend your skill points with K, then ask Guard Elin to open the road to Saltgrave Shore.',
  },
];

function currentObjective() {
  const ladder = state.mode === 'town' ? VILLAGE_LADDER : { crypt: CRYPT_LADDER, shore: SHORE_LADDER, ravenrest: RAVENREST_LADDER }[state.chapter];
  const { title, detail } = [...OUTCOMES, ...ladder].find((entry) => entry.when());
  return { title: typeof title === 'function' ? title() : title, detail: detail() };
}

export function updateQuestUi() {
  const { title, detail } = currentObjective();
  setText(objective, title);
  setText(objectiveDetail, detail);
  const threats = state.mode === 'town' ? 0 : livingIn(state.currentRoomId);
  setText(threatValue, state.mode === 'town' ? 'SAFE' : threats > 0 ? `${threats} HERE` : 'CLEAR');
}
