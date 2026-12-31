import { ABILITY_ICONS } from './hud-fx.js';

// The egg of an ancient animal, as a picture for its card on the hero screen. With every
// point it fills up from the bottom, the animal inside shows more, and now and then
// another crack opens. The numbers beside it belong to hero-screen.js.

const SHELL = 'M80 8C124 8 150 78 150 118C150 164 118 188 80 188C42 188 10 164 10 118C10 78 36 8 80 8Z';
const [TOP, BOTTOM] = [8, 188];
// Where the shell comes apart when it hatches.
const BREAK = 'L128 92L112 110L94 88L78 110L60 88L44 108L28 90L0 102';
// In the order in which they open, the last one just before it hatches.
const CRACKS = [
  'M80 8L74 26L85 38L76 54', 'M148 104L130 110L122 98L106 106', 'M13 136L32 130L42 142L58 134',
  'M32 58L48 64L50 80L66 86', 'M134 158L118 152L108 164L94 156', 'M128 52L112 62L116 78L100 84', 'M46 180L54 162L68 160L72 144',
];

// Every picture needs names of its own, or it would be cut out along another one.
let count = 0;

// `share` is how much of it is paid, from 0 to 1. Broken, it is in two halves.
export function eggPicture(body, share, { isBroken = false } = {}) {
  count += 1;
  const id = `egg-${count}`;
  const level = (BOTTOM - (BOTTOM - TOP) * share).toFixed(1);
  const light = share > 0 ? `<path class="egg-light" d="M0 ${level}H160V196H0Z"/>${share < 1 ? `<path class="egg-surface" d="M0 ${level}H160"/>` : ''}` : '';
  const cracks = CRACKS.slice(0, Math.floor(share * CRACKS.length + 1e-9)).join('');
  const inside = ABILITY_ICONS[body].replace('<svg ', `<svg class="egg-inside" x="34" y="62" width="92" height="92" style="opacity:${(0.25 + share * 0.75).toFixed(2)}" `);
  const whole = `<g clip-path="url(#${id})"><path class="egg-shell" d="${SHELL}"/>${light}${inside}<path class="egg-cracks" d="${cracks}"/></g><path class="egg-rim" d="${SHELL}"/>`;
  const half = (name, cut) => `<g class="egg-half is-${name}"><clipPath id="${id}-${name}"><path d="${cut}"/></clipPath><g clip-path="url(#${id}-${name})">${whole}</g></g>`;
  const drawn = isBroken ? half('bottom', `M160 196V102${BREAK}V196Z`) + half('top', `M160 0V102${BREAK}V0Z`) : whole;
  return `<svg class="egg-picture" viewBox="0 0 160 196" aria-hidden="true"><clipPath id="${id}"><path d="${SHELL}"/></clipPath>${drawn}</svg>`;
}
