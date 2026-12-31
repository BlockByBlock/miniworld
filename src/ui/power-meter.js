// The bar on the right that shows what a hero builds up in a fight, like the counter of a
// combo. src/game/power-meter.js says what is in it, and power-meter.css gives each kind
// a look of its own.
import { element, setShare, setText, setVariable } from './dom.js';

export function createPowerMeter(root) {
  const name = element('span', 'power-name');
  const note = element('em', 'power-note');
  const value = element('strong', 'power-value');
  const track = element('div', 'power-track');
  root.append(name, note, value, track);
  let cells = [];
  let shape = '';
  let before = 0;
  let isOdd = false;

  // Only when the hero fights in another way, never in a fight.
  function build({ kind, steps }) {
    root.dataset.meter = kind;
    cells = Array.from({ length: Math.max(1, steps) }, () => element('i', 'power-cell', null, element('b')));
    track.replaceChildren(...cells);
    before = 0;
  }

  // `meter` is null when there is nothing to show.
  return function update(meter) {
    root.classList.toggle('is-hidden', !meter);
    if (!meter) return;
    const wanted = `${meter.kind} ${meter.steps}`;
    if (shape !== wanted) build(meter);
    shape = wanted;
    setText(name, meter.name);
    setText(note, meter.note);
    setText(value, meter.value);
    const count = Math.max(1, meter.steps);
    cells.forEach((cell, index) => {
      const filled = Math.min(1, Math.max(0, meter.share * count - index));
      cell.classList.toggle('is-on', filled > 0.01);
      setShare(cell.firstChild, filled);
    });
    setVariable(root, '--share', meter.share.toFixed(3));
    root.classList.toggle('is-full', meter.isFull);
    root.classList.toggle('is-empty', meter.isEmpty);
    const label = `${meter.name}: ${meter.value}`;
    if (root.getAttribute('aria-valuetext') !== label) {
      root.setAttribute('aria-valuetext', label);
      root.setAttribute('aria-valuenow', String(Math.floor(meter.share * 100)));
    }
    // The number jumps whenever there is more. Two names for one movement start it over.
    if (meter.share > before + 0.02) {
      isOdd = !isOdd;
      value.classList.toggle('is-up', isOdd);
      value.classList.toggle('is-up-again', !isOdd);
    }
    before = meter.share;
  };
}
