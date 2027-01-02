// What an item looks like in every panel. Some share a picture, and the color of each one,
// behind it and around it, tells them apart.
import { assetUrl } from '../asset-url.js';
import { KIND_ICONS } from './hud-fx.js';

const SHARED = {
  rustedBlade: 'sword',
  ossuaryEdge: 'sword',
  tidecutter: 'sword',
  thornGlaive: 'glaive',
  wreckersHook: 'glaive',
  greedTooth: 'fang',
  broodFang: 'fang',
  burialShroud: 'coat',
  barkhideVest: 'coat',
  captainsCoat: 'coat',
  drownedMail: 'mail',
  tyrantPlate: 'mail',
  twinClapper: 'bell',
  fourthKnell: 'bell',
  galePlume: 'trophies',
  gulperGullet: 'trophies',
  barnacleShell: 'trophies',
  powderHorn: 'trophies',
  widowLamp: 'lantern',
};

// Everything else has one of its own.
export const itemPicture = (itemId) => `/assets/images/items/${SHARED[itemId] ?? itemId}.webp`;

function createPicture(src) {
  const picture = new Image();
  picture.alt = '';
  picture.draggable = false;
  picture.decoding = 'sync';
  picture.src = assetUrl(src);
  return picture;
}

// Kept, so the browser has them at once whenever a panel wants one.
const kept = new Map();

// Once the game is there, so nobody waits for them.
export function loadItemPictures(itemIds) {
  for (const src of new Set(itemIds.map(itemPicture))) if (!kept.has(src)) kept.set(src, createPicture(src));
}

// Shows an item, or the outline of the `kind` that could be there. The outline also stays
// for as long as the picture is on its way.
export function showItem(node, itemId, kind = null) {
  const picture = itemId ? createPicture(itemPicture(itemId)) : null;
  if (itemId) node.dataset.item = itemId;
  else delete node.dataset.item;
  if (picture?.complete) {
    node.replaceChildren(picture);
    return;
  }
  node.innerHTML = KIND_ICONS[kind] ?? '';
  picture?.addEventListener('load', () => {
    // Something else may be there by now.
    if (node.dataset.item === itemId) node.replaceChildren(picture);
  }, { once: true });
}
