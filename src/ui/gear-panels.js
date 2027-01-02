import { assetUrl } from '../asset-url.js';
import { element, setLabel, setText } from './dom.js';
import { GEAR_KINDS, MOST_DRAFTS, itemText, pieceNumber, pieceText } from '../game/gear.js';
import { showItem } from './item-pictures.js';

// Three ways to look at what the hero wears and drinks: the row of slots in the
// corner, the card that weighs a relic on the floor against the one they wear, and
// the gear screen.

export const KIND_NAMES = { weapon: 'Weapon', armour: 'Armour', relic: 'Relic' };
// What hangs to the left of the hero on the gear screen. Everything else is to the right.
const ON_THE_LEFT = ['weapon'];
const NOTHING = { weapon: 'Bare steel', armour: 'Plain clothes', relic: 'No relic' };

// The picture of an item, or the outline of what could be worn there.
function itemIcon(itemId, kind) {
  const node = element('span', 'item-icon');
  node.setAttribute('aria-hidden', 'true');
  showItem(node, itemId, kind);
  return node;
}

const isSame = (piece, other) => piece?.itemId === other?.itemId && piece?.value === other?.value;

// The slots in the corner. Each says how strong its piece is, and the draft how many
// are left.
export function createGearCard({
  slots, draftSlot, draftCount, items, isCalm,
}) {
  const shown = new Map(slots.map((slot) => {
    const icon = itemIcon(null, slot.dataset.gear);
    const number = element('b', '', '');
    slot.replaceChildren(icon, number);
    return [slot.dataset.gear, { slot, icon, number, piece: undefined }];
  }));

  function showPiece(kind, piece) {
    const view = shown.get(kind);
    if (view.piece !== undefined && isSame(view.piece, piece)) return;
    // Whatever has just been put on lights up for a moment.
    const isNew = view.piece !== undefined && piece !== null;
    view.piece = piece;
    const item = piece && items[piece.itemId];
    showItem(view.icon, piece?.itemId, kind);
    view.number.textContent = item ? pieceNumber(item, piece.value) : '–';
    view.slot.classList.toggle('is-empty', !item);
    view.slot.style.setProperty('--item-color', item?.color ?? '#857f8c');
    const text = item ? `${item.name}. ${pieceText(item, piece.value)}` : NOTHING[kind];
    view.slot.title = text;
    setLabel(view.slot, `${KIND_NAMES[kind]}: ${text} Press I to look at your gear.`);
    if (isNew && !isCalm()) view.slot.animate?.([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  }

  return {
    refresh({ gear, drafts }) {
      for (const kind of GEAR_KINDS) showPiece(kind, gear[kind]);
      setText(draftCount, `×${drafts}`);
      draftSlot.classList.toggle('is-empty', drafts === 0);
      setLabel(draftSlot, `${items.healingDraft.name}: ${drafts} of ${MOST_DRAFTS}. ${items.healingDraft.description} Press Q to drink.`);
    },
  };
}

// A piece with its name, its rarity, and what it does.
function describePiece(items, piece, kind) {
  const item = piece && items[piece.itemId];
  const node = element('div', 'gear-piece');
  node.style.setProperty('--item-color', item?.color ?? '#857f8c');
  node.classList.toggle('is-empty', !item);
  const title = element('div', 'gear-piece-title', null, element('strong', '', item?.name ?? NOTHING[kind]));
  if (item) title.append(element('small', '', `${item.rarity} ${kind}`));
  node.append(
    element('div', 'gear-piece-head', null, itemIcon(piece?.itemId, kind), title),
    element('p', '', item ? pieceText(item, piece.value) : 'You wear none.'),
  );
  return node;
}

// Weighs what lies on the floor against what the hero wears.
export function createFindCard({ root, items }) {
  let last = {};
  return {
    show(found, worn) {
      if (isSame(last.found, found) && isSame(last.worn, worn)) {
        root.classList.remove('is-hidden');
        return;
      }
      last = { found: { ...found }, worn: worn && { ...worn } };
      const side = (label, piece) => element('div', 'find-side', null, element('span', 'eyebrow', label), describePiece(items, piece, items[found.itemId].kind));
      root.replaceChildren(side('YOU WEAR', worn), side('ON THE FLOOR', found));
      root.classList.remove('is-hidden');
    },
    hide() {
      root.classList.add('is-hidden');
    },
  };
}

// Everything the hero wears, around a picture of them, while the game waits.
export function createGearScreen({
  root, items, getContext, onDrink, onPutDown, onClose,
}) {
  const button = (className, text, onClick) => {
    const node = element('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  };
  const close = button('hero-close', 'Close', onClose);
  const title = element('h2', '', 'Your gear');
  title.id = 'gear-screen-title';
  // One picture for each kind. What it does stands below, for the one that was pointed
  // at, reached with Tab, or tapped last. They stay, so the focus does too.
  const detail = element('div', 'gear-detail');
  let shownKind = null;
  const tiles = new Map(GEAR_KINDS.map((kind) => {
    const picture = element('span', 'gear-tile-picture');
    const [name, number] = [element('strong'), element('b')];
    const tile = button('gear-tile', '', () => showDetail(kind));
    tile.dataset.piece = kind;
    tile.append(element('span', 'eyebrow', KIND_NAMES[kind].toUpperCase()), picture, name, number);
    tile.addEventListener('pointerenter', () => showDetail(kind));
    tile.addEventListener('focus', () => showDetail(kind));
    // It lies on the floor then, so another one can take its place.
    const drop = button('gear-put-down', 'Put down', () => {
      onPutDown(kind);
      showDetail(kind);
      tile.focus({ preventScroll: true });
    });
    drop.dataset.putDown = kind;
    return [kind, { tile, picture, name, number, drop, node: element('div', 'gear-place', null, tile, drop) }];
  }));
  const side = (isHere) => element('div', 'gear-side', null, ...GEAR_KINDS.filter(isHere).map((kind) => tiles.get(kind).node));
  const left = side((kind) => ON_THE_LEFT.includes(kind));
  const right = side((kind) => !ON_THE_LEFT.includes(kind));
  const portrait = element('img');
  // The name below says who it is.
  portrait.alt = '';
  [portrait.width, portrait.height] = [525, 570];
  const heroName = element('strong');
  const figure = element('div', 'gear-hero', null, portrait, heroName);
  const drink = button('gear-drink', 'Drink one', onDrink);
  const drafts = element('strong');
  const note = element('small', 'gear-drink-note');
  root.append(element(
    'div', 'hero-shell gear-shell', null,
    element('header', 'hero-header', null, element('div', '', null, title, element(
      'p', '', 'Every room you clear leaves one piece. Better weapons and armour go on by themselves. Relics are your choice: stand next to one and press E to swap. What you put down stays on the floor until you press E for it.',
    )), close),
    element('div', 'gear-pieces', null, left, figure, right),
    detail,
    element('div', 'gear-drafts', null, itemIcon('healingDraft'), element(
      'div', '', null, drafts, element('p', '', `${items.healingDraft.description} You can carry ${MOST_DRAFTS}. Press Q to drink one at any time in a fight.`),
    ), element('div', 'gear-drink-side', null, drink, note)),
  ));

  const rangeOf = (piece) => `Can be: ${itemText(items[piece.itemId])}`;

  function showDetail(kind) {
    shownKind = kind;
    const piece = getContext().gear[kind];
    const node = describePiece(items, piece, kind);
    if (piece) node.append(element('small', 'gear-range', rangeOf(piece)));
    detail.replaceChildren(node);
    for (const [each, { tile }] of tiles) tile.classList.toggle('is-shown', each === kind);
  }

  function showTile(kind, piece, canPutDown) {
    const { tile, picture, name, number, drop } = tiles.get(kind);
    const item = piece && items[piece.itemId];
    picture.replaceChildren(itemIcon(piece?.itemId, kind));
    name.textContent = item?.name ?? NOTHING[kind];
    number.textContent = item ? pieceNumber(item, piece.value) : '';
    tile.classList.toggle('is-empty', !item);
    tile.style.setProperty('--item-color', item?.color ?? '#857f8c');
    setLabel(tile, `${KIND_NAMES[kind]}: ${item
      ? `${item.name}, ${item.rarity}. ${pieceText(item, piece.value)} ${rangeOf(piece)}`
      : `${NOTHING[kind]}. You wear none.`}`);
    drop.disabled = !item || !canPutDown;
    drop.title = item && !canPutDown ? 'You can put it down once you have left the village.' : '';
    setLabel(drop, item ? `Put down ${item.name}` : 'Put down');
  }

  return {
    refresh({ focus = false } = {}) {
      const { hero, gear, drafts: draftsLeft, drinkBlock, canPutDown } = getContext();
      if (heroName.textContent !== hero.name) {
        heroName.textContent = hero.name;
        portrait.src = assetUrl(hero.portrait);
        figure.style.setProperty('--hero-color', hero.color);
      }
      for (const kind of GEAR_KINDS) showTile(kind, gear[kind], canPutDown);
      showDetail(shownKind ?? GEAR_KINDS.find((kind) => gear[kind]) ?? GEAR_KINDS[0]);
      drafts.textContent = `${items.healingDraft.name} ×${draftsLeft}`;
      drink.disabled = drinkBlock !== null;
      note.textContent = drinkBlock ?? '';
      if (focus) close.focus({ preventScroll: true });
    },
  };
}
