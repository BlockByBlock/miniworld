// Icons for the skills in the hero trees, in the same two tones as the older
// ability icons: solid shapes in the skill's color, and light lines on top.

const icon = (solid, light = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${solid}</g><g fill="none" stroke="#fff2d2" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round">${light}</g></svg>`;
const open = (path) => `<path d="${path}" fill="none"/>`;
const shape = (path) => `<path d="${path}"/>`;

const SHIELD = 'M12 3L19 5.6V11.6C19 16 16 19.4 12 21C8 19.400 5 16 5 11.600V5.600Z';

export const SKILL_ICONS = {
  // Knight
  bladeRush: icon(shape('M21 3L19 9L11 15L9 13L15 5Z') + open('M3 21L9 15'), '<path d="M2 12H7M3 16H6M7 8H10"/>'),
  endlessWhirl: icon(open('M12 3A9 9 0 1 1 4 8M4 3V8H9') + '<circle cx="12" cy="12" r="3"/>', '<path d="M12 7A5 5 0 1 1 7.500 10"/>'),
  ironSkin: icon(shape('M7 4L12 6L17 4L20 8L17 11V20H7V11L4 8Z'), '<path d="M12 9V17M9 12H15"/>'),
  shieldWall: icon(shape('M2 6H8V14L5 18L2 14Z') + shape('M16 6H22V14L19 18L16 14Z') + shape('M8 4H16V15L12 20L8 15Z'), '<path d="M12 8V14"/>'),
  riposte: icon(shape(SHIELD), '<path d="M8 15L16 7M16 7H12M16 7V11"/>'),
  lastStand: icon(shape('M12 20C6 16 3 12.500 3 9A4.500 4.500 0 0 1 12 7A4.500 4.500 0 0 1 21 9C21 12.500 18 16 12 20Z'), '<path d="M12 9V15M9.500 11H14.500"/>'),
  warBanner: icon(open('M6 2V22') + shape('M6 4H19L16 8.500L19 13H6Z'), '<path d="M9 8.500H13"/>'),
  quickBash: icon(shape('M9 4L16 6V11.500C16 15 13 18 9 19.500C5 18 2 15 2 11.500V6Z'), '<path d="M18 7H22M18 12H21M18 17H22M9 9V14"/>'),
  hammerOfDawn: icon(shape('M7 9H17V15H7Z') + open('M12 15V22'), '<path d="M12 2V6M5 3L7 6M19 3L17 6M9.500 12H14.500"/>'),
  // Mage
  flameWall: icon(shape('M5 21C2 18 3 14 5.500 11C6 14 8 14 8 21Z') + shape('M9 21C7 15 10 11 12 6C14 11 17 15 15 21Z') + shape('M16 21C16 14 18 14 18.500 11C21 14 22 18 19 21Z'), '<path d="M12 14V19"/>'),
  meteorShower: icon('<circle cx="7" cy="17" r="3.500"/><circle cx="16" cy="13" r="2.500"/>', '<path d="M10 14L17 5M18 11L21.500 6M4 12L8 6"/>'),
  blizzard: icon(shape('M5 11A4 4 0 0 1 9 5A5 5 0 0 1 18 7A3.500 3.500 0 0 1 18 14H7A3 3 0 0 1 5 11Z'), '<path d="M7 17L6 21M12 16L11 21M17 17L16 21"/>'),
  coldSnap: icon(shape('M12 2L15 8L12 13L9 8Z') + shape('M5 11L7.500 16L5 21L2.500 16Z') + shape('M19 11L21.500 16L19 21L16.500 16Z'), '<path d="M12 15V20"/>'),
  icyDeath: icon(shape('M12 8L15 12L12 16L9 12Z'), '<path d="M12 2V5M12 19V22M2 12H5M19 12H22M5 5L7 7M17 17L19 19M19 5L17 7M5 19L7 17"/>'),
  clearMind: icon(shape('M3 12C6 7 18 7 21 12C18 17 6 17 3 12Z'), '<circle cx="12" cy="12" r="2.600"/><path d="M12 2V5M5 4L7 6M19 4L17 6"/>'),
  blink: icon('<circle cx="16.500" cy="6" r="2.600"/>' + shape('M13 21L14 12L19 12L20 21Z'), '<circle cx="7" cy="6" r="2.600" stroke-dasharray="2 2"/><path d="M4 21L5 12L9 12L10 21" stroke-dasharray="2 2"/>'),
  unstableWard: icon(shape('M12 6L17 8V12C17 15 15 17 12 18.500C9 17 7 15 7 12V8Z'), '<path d="M3 5L5 7M21 5L19 7M2 13H4.500M22 13H19.500M12 2V3.500M5 20L6.500 18.500M19 20L17.500 18.500"/>'),
  echo: icon('<circle cx="8" cy="12" r="4.500"/>', '<path d="M15 7A8 8 0 0 1 15 17M18.500 4.500A12 12 0 0 1 18.500 19.500"/>'),
  // Berserker, Blood
  cut: icon(shape('M4 20C6 11 12 5 21 3C18 11 12 17 4 20Z'), '<path d="M8 16L15 9"/>'),
  devour: icon(shape('M3 4H21L18.500 9L16 6.500L14 10.500L12 7L10 10.500L8 6.500L5.500 9Z') + shape('M3 20H21L18.500 15L16 17.500L14 13.500L12 17L10 13.500L8 17.500L5.500 15Z')),
  heavyCuts: icon(shape('M3 17C5 9 10 4 18 2C16 9 11 15 3 17Z'), '<path d="M12 20H21M16.500 15.500V22"/>'),
  fed: icon(shape('M12 20C6 16 3 12.500 3 9A4.500 4.500 0 0 1 12 7A4.500 4.500 0 0 1 21 9C21 12.500 18 16 12 20Z'), '<path d="M12 15V9M9.500 11.500L12 9L14.500 11.500"/>'),
  goMad: icon('<circle cx="12" cy="12" r="4"/>', '<path d="M12 2V5M12 19V22M2 12H5M19 12H22M4.500 4.500L7 7M17 17L19.500 19.500M19.500 4.500L17 7M7 17L4.500 19.500"/><circle cx="12" cy="12" r="1"/>'),
  thickBlood: icon(shape('M12 2C16 8 19 11 19 15A7 7 0 0 1 5 15C5 11 8 8 12 2Z'), '<path d="M12 11V18M8.500 14.500H15.500"/>'),
  firstBlood: icon(shape('M9 2C12 7 14 9 14 12A5 5 0 0 1 4 12C4 9 6 7 9 2Z'), '<path d="M17 8L19.500 6V18M17 18H22"/>'),
  faster: icon(shape('M3 5L11 12L3 19Z') + shape('M12 5L20 12L12 19Z'), '<path d="M22 5V19"/>'),
  boilingBlood: icon(shape('M4 11H20L18 20H6Z'), '<path d="M8 8C7 6.500 9 5.500 8 3.500M12 8C11 6 13 5 12 2.500M16 8C15 6.500 17 5.500 16 3.500"/>'),
  madness: icon(shape('M12 3C17 3 20 6.500 20 11C20 14 18 15.500 17.500 16V20H6.500V16C6 15.500 4 14 4 11C4 6.500 7 3 12 3Z'), '<path d="M7.500 9.500L10.500 12.500M10.500 9.500L7.500 12.500M13.500 9.500L16.500 12.500M16.500 9.500L13.500 12.500M10 16.500V20M14 16.500V20"/>'),
  bloodlust: icon(shape('M8 3C11 8 12.500 10 12.500 12.500A4.500 4.500 0 0 1 3.500 12.500C3.500 10 5 8 8 3Z') + shape('M17 11C19 14.500 20.500 16 20.500 18A3.500 3.500 0 0 1 13.500 18C13.500 16 15 14.500 17 11Z'), '<path d="M17 3V8M14.500 5.500H19.500"/>'),
  // Berserker, Thrower
  throwAxe: icon(shape('M10 4C15 3 18 6 18 10L12 11Z') + open('M12 8L4 18'), '<path d="M14 15H22M19 12L22 15L19 18"/>'),
  recall: icon(shape('M14 4C9 3 6 6 6 10L12 11Z') + open('M12 8L20 18'), '<path d="M10 16H2M5 13L2 16L5 19"/>'),
  skullSplitter: icon(shape('M5 13C5 8.500 8 6 12 6C16 6 19 8.500 19 13C19 15.500 17.500 17 17 17.500V21H7V17.500C6.500 17 5 15.500 5 13Z'), '<path d="M12 1.500V9L10 12L13.500 14.500L12 18"/>'),
  ironArm: icon(shape('M4 19V13C4 8 7 4 11 3L13 7L10.500 9.500C13 8.500 17 9 19 11.500C21 14 20 18 17 19.500C13 21 8 21 4 19Z'), '<path d="M11.500 14C13 12.500 15.500 12.500 16.500 14.500"/>'),
  axeFrenzy: icon(shape('M9 3C12 2.500 14 4.500 14 7L10 7.500Z') + shape('M18 9C21 8.500 22.500 10.500 22 13L18.500 13Z') + shape('M7 13C10 12.500 12 14.500 12 17L8 17.500Z') + open('M10.500 5.500L5 11M19 11L14 16.500M8.500 15.500L3 21'), '<path d="M17 3H21M16 21H21"/>'),
  quickHands: icon(shape('M8 21V11L6 7.500C5 5.500 7.500 4.500 8.500 6.500L10 9V4C10 2 12.500 2 12.500 4V9C14.500 9 18 10 18 13V16C18 18.500 17 20 16 21Z'), '<path d="M2 14H5M1.500 18H5.500M20 6H22.500"/>'),
  bothHands: icon(shape('M4 5C8 3.500 10.500 6 10 10L6 10.500Z') + shape('M20 5C16 3.500 13.500 6 14 10L18 10.500Z') + open('M7 8L15 20M17 8L9 20')),
  strongCatch: icon(shape('M5 12H9L10 9H14L15 12H19V17C19 20 16 22 12 22C8 22 5 20 5 17Z'), '<path d="M12 1.500V6M9.500 4L12 6.500L14.500 4M9.500 13.500V17M14.500 13.500V17"/>'),
  thirdAxe: icon(open('M3 12H9M9 12L18 5M9 12L19 12M9 12L18 19') + shape('M17 2.500L22 4L18.500 8Z') + shape('M18 10L22.500 12L18 14Z') + shape('M18.500 16L22 20L17 21.500Z')),
  doubleRecall: icon(shape('M16 8L20 12L16 16Z'), '<path d="M3 8H14M14 8L11.500 5.500M14 8L11.500 10.500M14 16H3M3 16L5.500 13.500M3 16L5.500 18.500"/>'),
  lastThrow: icon(shape('M8 2C15 1.500 20 5.500 20 13L11.500 13Z') + open('M12.500 9.500L4 21'), '<path d="M2 6H6M2 10.500H7M16 17L19 20M20 16L22 18"/>'),
  // Berserker, Earthshaker
  axeBash: icon(shape('M13 2L21 8L17 13L9 7Z') + open('M12 10.500L5 20'), '<path d="M14 18H22M16 21.500H20M18 15V16"/>'),
  jump: icon(shape('M9 21H15L18.500 15H5.500Z'), '<path d="M4 12C5 4 16 2 19 9M19 9L15.500 8M19 9L20 5.500"/>'),
  skullBash: icon(shape('M5 14C5 9.500 8 7 12 7C16 7 19 9.500 19 14C19 16 17.500 17.500 17 18V21.500H7V18C6.500 17.500 5 16 5 14Z'), '<path d="M9 13H9.010M15 13H15.010M12 2V4.500M6 3L7.500 5M18 3L16.500 5M10 18V21M14 18V21"/>'),
  rockHard: icon(shape('M6 8L11 3L18 5L21 12L17 20L8 21L3 15Z'), '<path d="M11 3L12 11L21 12M12 11L8 21"/>'),
  boulder: icon('<circle cx="14" cy="13" r="7"/>', '<path d="M2 8H5M1.500 13H4.500M2 18H5M11 10L14 12L13 16M17 11L16 9"/>'),
  headStart: icon(shape('M5 21V3L18 7.500L5 12Z'), '<path d="M14 16L18 19.500L14 23M9 19.500H18"/>'),
  thirdBash: icon(shape('M9 3L17 9L12.500 14L4.500 8Z') + open('M8 11.500L3 18'), '<path d="M14 21V17M17.500 21V14.500M21 21V12"/>'),
  twoBoulders: icon('<circle cx="8" cy="15" r="5.500"/><circle cx="17" cy="8" r="4.500"/>', '<path d="M6 13L8.500 15L7.500 18M16 6.500L18 8"/>'),
  earthquake: icon(open('M2 13H7L9.500 6L13 19L15.500 11L17 13H22'), '<path d="M3 21H9M12 22H15M18 21H21"/>'),
  fullWeight: icon(shape('M7 3H17V9H20L12 17L4 9H7Z'), '<path d="M2 21C6 18.500 18 18.500 22 21"/>'),
  secondJump: icon(open('M2 17C3 9 8 9 10 17C11.500 4 19 4 21.500 14') + shape('M18.500 13L21.500 18L23.500 12.500Z'), '<path d="M2 21H22"/>'),
  // Beastmaster
  throat: icon(shape('M3 5C8 8 16 8 21 5L19 10L16 8.500L14 12L12 9L10 12L8 8.500L5 10Z') + shape('M5 19C8 16 16 16 19 19L16.500 15.500L14.500 17L12 13.500L9.500 17L7.500 15.500Z')),
  alpha: icon(shape('M4 3L8 7H16L20 3L19.500 11C19 16 16 20 12 21.500C8 20 5 16 4.500 11Z'), '<path d="M8.500 12L10.500 13M15.500 12L13.500 13M10.500 17L12 18L13.500 17"/>'),
  thornSnare: icon(open('M3 18C6 10 9 20 12 12C15 4 18 16 21 8') + shape('M8 13L7 8L10.500 11Z') + shape('M15 9L18 5L17.500 10Z'), '<path d="M5 14L3 11M13 16L15.500 18"/>'),
  thickHide: icon(shape('M5 5L9 7H15L19 5L18 12L20 19L14 17.500L12 20L10 17.500L4 19L6 12Z'), '<path d="M9 11H15M9.500 14H14.500"/>'),
  stag: icon(shape('M9 11H15L14 18L12 21L10 18Z'), '<path d="M9.500 11C7 10 5 8 5 3M5 6L2.500 5M6.500 8.500L3.500 9M14.500 11C17 10 19 8 19 3M19 6L21.500 5M17.500 8.500L20.500 9"/>'),
  longShot: icon(open('M4 4C11 5 19 13 20 20M4 4L20 20'), '<path d="M4 20L18 6M18 6H13.500M18 6V10.500"/>'),
  volley: icon(shape('M5 21L3.500 16H6.500Z') + shape('M12 21L10.500 16H13.500Z') + shape('M19 21L17.500 16H20.500Z'), '<path d="M5 15V6M12 15V3M19 15V6"/>'),
  piercingBolt: icon('<circle cx="9" cy="12" r="4"/><circle cx="17" cy="12" r="3"/>', '<path d="M1.500 12H22M22 12L19.500 9.500M22 12L19.500 14.500"/>'),
  huntersMark: icon('<circle cx="12" cy="12" r="7"/>', '<path d="M12 2V7M12 17V22M2 12H7M17 12H22"/><circle cx="12" cy="12" r="1.200"/>'),
  gravityWell: icon('<circle cx="12" cy="12" r="2.800"/>' + open('M12 3A9 9 0 0 1 21 12M12 21A9 9 0 0 1 3 12'), '<path d="M19 5L15.500 8.500M5 19L8.500 15.500M6.500 5.500A8 8 0 0 0 7 13M17.500 18.500A8 8 0 0 0 17 11"/>'),
  // The ultimates
  swordStorm: icon(shape('M12 2L13.500 5V12H10.500V5Z') + shape('M21 18L17.500 18.500L12 14.500L13.500 12Z') + shape('M3 18L6.500 18.500L12 14.500L10.500 12Z'), '<path d="M4 9A9 9 0 0 1 8 4M20 9A9 9 0 0 0 16 4M9 21H15"/>'),
  angel: icon(shape('M11 8C7 3 3 3 2 4C2 10 5 14 11 15Z') + shape('M13 8C17 3 21 3 22 4C22 10 19 14 13 15Z') + open('M12 9V21'), '<path d="M9 3.500A3 1.300 0 0 1 15 3.500A3 1.300 0 0 1 9 3.500M9 18H15"/>'),
  heavenHammer: icon(shape('M4 12H20V20H4Z') + open('M12 12V2'), '<path d="M8 16H16M2 8L5 10M22 8L19 10M8 6L9.500 8M16 6L14.500 8"/>'),
  // Three of them, before one has been picked.
  chooseOne: icon('<path d="M12 2L15 8L12 14L9 8Z"/>', '<path d="M5.500 11L8 16L5.500 21L3 16ZM18.500 11L21 16L18.500 21L16 16Z"/>'),
  skyFalls: icon('<circle cx="10" cy="15" r="6"/>', '<path d="M13 10L20 2M16 13L22 7M8 9L12 3M7.500 15A2.500 2.500 0 0 1 10 12.500"/>'),
  timeStop: icon('<circle cx="12" cy="12" r="9"/>', '<path d="M12 6V12M9.500 15.500V18.500M14.500 15.500V18.500M12 3V4M21 12H20M3 12H4"/>'),
  bloodMoon: icon('<circle cx="12" cy="11" r="8"/>', '<path d="M12 5A6 6 0 0 1 18 11M9 9H9.010M13 13H13.010M9 19.500V22M15 19.500V21.500"/>'),
  giantsAxe: icon(shape('M10.500 5.500C7.500 6 5.500 5 4 3C2 6.500 2 10.500 4 14C5.500 12 7.500 11 10.500 11.500Z') + shape('M13.500 5.500C16.500 6 18.500 5 20 3C22 6.500 22 10.500 20 14C18.500 12 16.500 11 13.500 11.500Z') + open('M12 2V19'), '<path d="M3 21L8 19L12 22L16 19L21 21"/>'),
  worldBreaker: icon(shape('M3 13L9 11L11 15L8 21H3Z') + shape('M21 13L15 11L13 15L16 21H21Z'), '<path d="M12 12V3M9 8L8 4M15 8L16 4M12 20V17"/>'),
  wildHunt: icon(shape('M4 12L6 7L9 9H13L15 7L16 12C16 16 13 19 10 20C7 19 4 16 4 12Z'), '<path d="M17 5L22 3M18 9H22.500M17.500 13L22 15M7.500 13H7.510M12.500 13H12.510"/>'),
  forestWrath: icon(open('M12 21C12 15 11 11 6 8M12 21C12 13 14 9 19 6M12 21C9 18 6 17 3 17M12 21C15 18 18 17 21 17') + '<circle cx="12" cy="5" r="2.500"/>', '<path d="M6 8L6.500 11M19 6L18 9M3 17L5 14.500M21 17L19 14.500"/>'),
  perfectShot: icon(shape('M2 12L16 9.500V14.500Z') + shape('M16 6L23 12L16 18Z'), '<path d="M3 7H11M3 17H11M6 4H9M6 20H9"/>'),
};
