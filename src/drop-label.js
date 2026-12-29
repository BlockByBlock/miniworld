import * as THREE from 'three';
import { pieceText } from './game/gear.js';
import { ITEM_ICONS } from './hud-fx.js';

// What lies on the floor, for whoever points the mouse at it.

// The items are small and never still, so close is good enough.
const CLOSE_ENOUGH = 0.55;
const ITEM_HEIGHT = 0.38;
const LABEL_HEIGHT = 0.95;
const MARGIN = 8;

function createLine(tag, className) {
  const line = document.createElement(tag);
  line.className = className;
  return line;
}

// `canSee(drop)` leaves out what was picked up or lies in a room out of sight.
export function createDropLabel({ drops, items, camera, canSee }) {
  const element = createLine('div', 'drop-label is-hidden');
  element.setAttribute('role', 'tooltip');
  const head = createLine('div', 'drop-label-head');
  const icon = createLine('span', 'drop-label-icon');
  icon.setAttribute('aria-hidden', 'true');
  const title = createLine('div', 'drop-label-title');
  const name = createLine('strong', 'drop-label-name');
  const rarity = createLine('small', 'drop-label-rarity');
  title.append(name, rarity);
  head.append(icon, title);
  const description = createLine('span', 'drop-label-text');
  element.append(head, description);
  document.body.append(element);

  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const spot = new THREE.Vector3();
  let isPointing = false;
  let shown = null;
  // Measured once for each drop, because reading it makes the browser lay out the page.
  let halfWidth = 0;
  let height = 0;

  function hide() {
    element.classList.add('is-hidden');
  }

  function dropUnder(ray) {
    let closest = null;
    let reach = CLOSE_ENOUGH ** 2;
    for (const drop of drops) {
      if (!canSee(drop)) continue;
      const distance = ray.distanceSqToPoint(spot.copy(drop.position).setY(ITEM_HEIGHT));
      if (distance >= reach) continue;
      closest = drop;
      reach = distance;
    }
    return closest;
  }

  function describe(drop) {
    if (drop === shown) return;
    shown = drop;
    const { itemId, value } = drop;
    const item = items[itemId];
    element.style.setProperty('--item-color', item.color);
    icon.innerHTML = ITEM_ICONS[itemId] ?? '';
    name.textContent = item.name;
    rarity.textContent = `${item.rarity} ${item.kind}`;
    description.textContent = pieceText(item, value);
    halfWidth = element.offsetWidth / 2;
    height = element.offsetHeight;
  }

  return {
    dropUnder,
    pointAt(clientX, clientY) {
      isPointing = true;
      mouse.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    },
    stopPointing() {
      isPointing = false;
      hide();
    },
    // The mouse can rest while the view moves on, so this looks again every time.
    update() {
      if (!isPointing) return;
      raycaster.setFromCamera(mouse, camera);
      const drop = dropUnder(raycaster.ray);
      if (!drop) {
        hide();
        return;
      }
      element.classList.remove('is-hidden');
      describe(drop);
      spot.copy(drop.position).setY(LABEL_HEIGHT).project(camera);
      const x = THREE.MathUtils.clamp((spot.x * 0.5 + 0.5) * window.innerWidth, halfWidth + MARGIN, window.innerWidth - halfWidth - MARGIN);
      const y = Math.max((-spot.y * 0.5 + 0.5) * window.innerHeight, height + MARGIN);
      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    },
  };
}
