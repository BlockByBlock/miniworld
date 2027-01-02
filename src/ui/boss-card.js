// The card that shows who is coming, for a moment, when a boss or a champion wakes. The
// fight waits behind it. The next key or click ends it early, and does in the game what
// it always does.
import { assetUrl } from '../asset-url.js';

export const CARD_SECONDS = Object.freeze({ in: 0.2, hold: 0.8, out: 0.2 });
const ALL_SECONDS = CARD_SECONDS.in + CARD_SECONDS.hold + CARD_SECONDS.out;
// Whoever runs into the room is still pressing keys, and has not seen anything yet.
export const UNSKIPPED_SECONDS = 0.4;

// `root` holds the picture, the name, and the title. `load(src)` fetches a picture ahead.
export function createBossCard({ root, picture, name, title, pictureOf, load = (src) => { new Image().src = assetUrl(src); } }) {
  // How long it has been up, or null.
  let shown = null;
  // Everyone who has been introduced in this run.
  const met = new Set();

  function close() {
    if (shown === null) return;
    shown = null;
    root.classList.add('is-hidden');
  }

  return {
    isOpen: () => shown !== null,
    // Before anybody is met, so that no picture is late.
    prepare(foes) {
      met.clear();
      close();
      for (const foe of foes) load(pictureOf(foe));
    },
    // `foe` has a name, a title, and a color of its own. Nobody is introduced twice.
    show(foe) {
      if (met.has(foe.id)) return;
      met.add(foe.id);
      shown = 0;
      picture(pictureOf(foe));
      name.textContent = foe.name;
      title.textContent = foe.title;
      root.style.setProperty('--boss-color', foe.color);
      root.classList.remove('is-leaving');
      root.classList.remove('is-hidden');
    },
    skip() {
      if (shown >= UNSKIPPED_SECONDS) close();
    },
    close,
    update(delta) {
      if (shown === null) return;
      shown += delta;
      root.classList.toggle('is-leaving', shown >= ALL_SECONDS - CARD_SECONDS.out);
      if (shown >= ALL_SECONDS) close();
    },
  };
}

const STEEL = '#c8ccd8';

// The color of a boss is the one of what it does. Plain steel says nothing about anybody.
export const colorOf = ({ moves }) => moves.map(({ color }) => color).find((color) => color && color !== STEEL) ?? '#e2b45a';
