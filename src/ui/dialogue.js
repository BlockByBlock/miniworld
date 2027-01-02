// The card for whatever somebody says, or has written down.

const PORTRAITS = {
  Wren: '/assets/images/npcs/wren.webp',
  'Ranger Rowan': '/assets/images/npcs/rowan.webp',
  'Guard Elin': '/assets/images/npcs/elin.webp',
  'Tinker Vale': '/assets/images/npcs/vale.webp',
};

// `showPicture(image, src)` changes a picture without showing the last one first, and
// `canTalk()` says whether anybody is there to talk to.
export function createDialogue({ card, name, copy, actions: buttons, portrait, chart: sheet, showPicture, canTalk }) {
  let timeout;
  let shown = null;

  function hide() {
    window.clearTimeout(timeout);
    shown = null;
    card.classList.add('is-hidden');
  }

  function buttonFor(action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `dialogue-action-btn${action.className ? ` ${action.className}` : ''}`;
    if (action.id) button.dataset.dialogueAction = action.id;
    button.textContent = action.label;
    button.addEventListener('click', () => action.onClick?.(button));
    return button;
  }

  function show(npcName, words, duration = 2400, actions = [], { chart = false, note = false } = {}) {
    if (!canTalk()) return;
    const face = PORTRAITS[npcName];
    if (face) showPicture(portrait, face);
    portrait.classList.toggle('is-hidden', !face);
    const picture = chart ? '/assets/images/scenes/chart.webp' : note ? '/assets/images/scenes/torn-note.webp' : null;
    if (picture) {
      showPicture(sheet, picture);
      sheet.alt = chart
        ? "Wren's chart marking the Old Harbor and a split crown"
        : "Wren's torn parchment note with a wax seal and a ripped sketch of a crown";
    }
    sheet.classList.toggle('is-hidden', !picture);
    card.classList.toggle('has-chart', Boolean(picture));
    name.textContent = npcName;
    shown = words;
    copy.textContent = words;
    buttons.replaceChildren(...actions.map(buttonFor));
    buttons.classList.toggle('is-hidden', actions.length === 0);
    card.classList.remove('is-hidden');
    window.clearTimeout(timeout);
    timeout = window.setTimeout(hide, duration);
  }

  // `words()` is what the card says right now, or null.
  return { show, hide, words: () => shown };
}
