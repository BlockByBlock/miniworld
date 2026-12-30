// For finding out why the picture goes black for a moment: open the game with `?flashes`,
// play until it happens, and read the list under Settings on the pause screen. It costs a
// few milliseconds per frame, so nobody else gets it.

const WIDTH = 32;
const HEIGHT = 18;
const MOST_LINES = 14;
const LONG_FRAME_MS = 120;
// This much of the picture has to go dark between two frames.
const DARK_SHARE = 0.2;

const brightnessOf = (pixels, at) => pixels[at] * 0.3 + pixels[at + 1] * 0.59 + pixels[at + 2] * 0.11;

// How much of the picture lost most of its light since the frame before, from 0 to 1. Both
// are lists of red, green, blue, and alpha.
export function darkenedShare(before, after) {
  let dark = 0;
  for (let at = 0; at < after.length; at += 4) {
    const was = brightnessOf(before, at);
    if (was > 40 && brightnessOf(after, at) < was * 0.45) dark += 1;
  }
  return dark / (after.length / 4);
}

export function createFlashLog({ canvas, beside, now = () => performance.now() }) {
  const small = document.createElement('canvas');
  [small.width, small.height] = [WIDTH, HEIGHT];
  const paper = small.getContext('2d', { willReadFrequently: true });
  const list = document.createElement('pre');
  list.id = 'flash-log';
  list.className = 'gpu-status-line';
  beside.after(list);
  const lines = [];
  let before = null;
  let lastFrame = null;

  function note(what) {
    lines.push(`${(now() / 1000).toFixed(1)} s  ${what}`);
    if (lines.length > MOST_LINES) lines.shift();
    list.textContent = lines.join('\n');
  }

  window.addEventListener('error', ({ message }) => note(`error: ${message}`));
  canvas.addEventListener('webglcontextlost', () => note('graphics lost'));
  canvas.addEventListener('webglcontextrestored', () => note('graphics back'));
  note('watching for black flashes');

  return {
    note,
    // Right after a frame was drawn, while the canvas still holds it. `scale` is how much of
    // its width and height was drawn, from the lower left.
    look(scale) {
      const time = now();
      if (lastFrame !== null && time - lastFrame > LONG_FRAME_MS) note(`nothing new for ${Math.round(time - lastFrame)} ms`);
      lastFrame = time;
      const [width, height] = [canvas.width * scale, canvas.height * scale];
      paper.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, WIDTH, HEIGHT);
      const { data } = paper.getImageData(0, 0, WIDTH, HEIGHT);
      const share = before ? darkenedShare(before, data) : 0;
      if (share >= DARK_SHARE) note(`the game drew ${Math.round(share * 100)}% of the picture dark`);
      before = data;
    },
  };
}
