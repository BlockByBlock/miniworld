// The line of news at the bottom, and the card for what people say.
import { createDialogue } from '../ui/dialogue.js';
import { $, toast } from './page.js';
import { isAwaitingJourney, showPicture } from './journeys.js';

let toastTimeout;
export const waitingToasts = [];

export function setToast(message, duration = 2200) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    toast.classList.remove('is-visible');
    const [next] = waitingToasts.splice(0, 1);
    if (next) setToast(...next);
  }, duration);
}

// For news that can wait: it follows whatever is being shown. Newer news about the
// same thing takes the place of what still waits.
export function queueToast(message, duration, about = 'points') {
  if (!toast.classList.contains('is-visible')) {
    setToast(message, duration);
    return;
  }
  const waiting = waitingToasts.findIndex((entry) => entry[2] === about);
  waitingToasts.splice(waiting < 0 ? waitingToasts.length : waiting, 1, [message, duration, about]);
}

export const { show: showDialogue, hide: hideDialogue, words: wordsShown } = createDialogue({
  card: $('#dialogue-card'),
  name: $('#dialogue-name'),
  copy: $('#dialogue-copy'),
  actions: $('#dialogue-actions'),
  portrait: $('#dialogue-portrait'),
  chart: $('#dialogue-chart'),
  showPicture,
  canTalk: () => !isAwaitingJourney,
});
