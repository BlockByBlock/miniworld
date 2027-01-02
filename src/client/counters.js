// The shadows and the bombs of a Rogue, as buttons on the right of the screen, and key F.
import { setLabel, setText } from '../ui/dom.js';
import { ABILITY_ICONS } from '../ui/hud-fx.js';
import { heroCounters } from '../game/hero-counters.js';
import { isRunUnderWay } from '../game/world-rules.js';
import { counterButtons, countersRoot } from './page.js';
import { kit, state } from './session.js';
import { useAction } from './actions.js';
import { combat } from './combat-effects.js';
import { setToast } from './messages.js';
import { updateActionUi } from './hud.js';

const parts = new Map();
const partsOf = (button) => {
  if (!parts.has(button)) {
    const [icon, name, value, key] = ['.counter-icon', '.counter-name', '.counter-value', 'kbd'].map((part) => button.querySelector(part));
    parts.set(button, { icon, name, value, key, shown: '', before: 0, isOdd: false });
  }
  return parts.get(button);
};

// Shows what there is to count, and nothing for everybody else.
export function updateCounters() {
  const counters = isRunUnderWay(state) ? heroCounters(kit, state.combat) : [];
  countersRoot.classList.toggle('is-hidden', counters.length === 0);
  for (const button of counterButtons) {
    const counter = counters.find(({ id }) => id === button.dataset.counter);
    button.classList.toggle('is-hidden', !counter);
    if (!counter) continue;
    const part = partsOf(button);
    const { name, count, most, icon, color, key, isArmed, title } = counter;
    if (part.shown !== icon) {
      part.icon.innerHTML = ABILITY_ICONS[icon];
      button.style.setProperty('--ability-color', color);
      part.shown = icon;
    }
    setText(part.name, name);
    setText(part.value, `${count}`);
    setText(part.key, key ?? '');
    part.key.classList.toggle('is-hidden', !key);
    button.classList.toggle('is-armed', isArmed);
    button.classList.toggle('is-full', most !== null && count >= most);
    button.setAttribute('aria-disabled', String(!isArmed));
    setLabel(button, `${name}: ${count}${most ? ` of ${most}` : ''}. ${title}${key ? ` Press ${key}.` : ''}`);
    // The number jumps whenever there is more. Two names for one movement start it over.
    if (count > part.before) {
      part.isOdd = !part.isOdd;
      part.value.classList.toggle('is-up', part.isOdd);
      part.value.classList.toggle('is-up-again', !part.isOdd);
    }
    part.before = count;
  }
}

// Whether the hero has bombs at all, and so something else on key F than a Duelist.
export const hasBombs = () => heroCounters(kit, state.combat).some(({ id }) => id === 'bombs');

export function setOffBombs() {
  if (combat.setOffBombs() === 'no-bombs') setToast('No bombs lie here yet. Critical hits drop them.', 1600);
  updateCounters();
  updateActionUi();
}

// A click does what the key does.
export function useCounter(id) {
  if (id === 'bombs') {
    setOffBombs();
    return;
  }
  const { slot } = heroCounters(kit, state.combat).find((counter) => counter.id === id) ?? {};
  if (slot) useAction(slot);
}
