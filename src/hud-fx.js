import * as THREE from 'three';

// Crisp cross-platform fantasy vector icons for the 5 abilities and 5 items,
// replacing OS-dependent Unicode symbols with zero image requests.
export const ABILITY_ICONS = {
  sword: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M19.5 3.5L13.2 5.4L6.4 12.2L11.8 17.6L18.6 10.8L20.5 4.5Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M18.2 5.8L9.6 14.4" stroke="#fff7e2" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M5.2 11.4L12.6 18.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M7.6 16.4L4.2 19.8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="3.8" cy="20.2" r="1.3" fill="currentColor"/>
  </svg>`,
  fire: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12.6 2.8C13.6 6.2 17.8 8.3 17.8 13.3C17.8 17.2 15.1 20.5 11.8 20.5C8.3 20.5 5.8 17.7 5.8 14C5.8 11.2 7.2 9.2 8.7 7.8C8.5 9.6 9.3 10.7 10.3 11.1C9.5 7.9 10.7 4.7 12.6 2.8Z" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12.1 11.4C13.5 13 14.4 14.4 14.4 16.1C14.4 17.9 13.3 19.1 11.9 19.1C10.4 19.1 9.5 17.9 9.5 16.3C9.5 14.8 10.4 13.3 12.1 11.4Z" fill="#fff0be"/>
  </svg>`,
  freeze: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.6L15 8.5L21 12L15 15.5L12 21.4L9 15.5L3 12L9 8.5Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M12 4.5V19.5M4.8 12H19.2M7.2 7.2L16.8 16.8M16.8 7.2L7.2 16.8" stroke="#e4f7ff" stroke-width="1.25" stroke-linecap="round"/>
    <circle cx="12" cy="12" r="2.2" fill="#e4f7ff"/>
  </svg>`,
  heal: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9.5 3.8H14.5V9.5H20.2V14.5H14.5V20.2H9.5V14.5H3.8V9.5H9.5Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 7.2V16.8M7.2 12H16.8" stroke="#ecfff3" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`,
  buff: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.8L19.4 5.8V11.8C19.4 16.5 16.1 19.8 12 21.3C7.9 19.8 4.6 16.5 4.6 11.8V5.8L12 2.8Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 7.2L13.7 10.6L17.2 12L13.7 13.4L12 16.8L10.3 13.4L6.8 12L10.3 10.6Z" fill="#f5ebff"/>
  </svg>`,
};

export const ITEM_ICONS = {
  healingDraft: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9.5 3.5H14.5V6.4L18.2 11.8C19.2 13.3 19.2 15.2 18.2 16.8C17.2 18.4 15.5 19.5 13.5 19.5H10.5C8.5 19.5 6.8 18.4 5.8 16.8C4.8 15.2 4.8 13.3 5.8 11.8L9.5 6.4V3.5Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M7.6 14H16.4C16.2 16.4 14.7 17.8 12 17.8C9.3 17.8 7.8 16.4 7.6 14Z" fill="currentColor"/>
    <path d="M8.5 3.5H15.5" stroke="#eefcf3" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`,
  ossuaryEdge: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M18.8 3.8L13 5.7L7.3 11.4L12.6 16.7L18.3 11L20.2 5.2Z" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M5.6 10.8L13.2 18.4M8 16L4.5 19.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M15.8 7.2L10.6 12.4" stroke="#e9fffb" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`,
  emberCharm: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="13.5" r="6.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6"/>
    <path d="M12.2 8.2C14 10.1 15.4 11.8 15.4 14C15.4 16 14 17.4 12 17.4C10 17.4 8.6 16 8.6 14C8.6 12 10 10.4 12.2 8.2Z" fill="#ffd9a0"/>
    <path d="M9.6 6.2C9.6 4.7 10.7 3.6 12 3.6C13.3 3.6 14.4 4.7 14.4 6.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`,
  frostRune: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <polygon points="12,3 19.5,7.5 19.5,16.5 12,21 4.5,16.5 4.5,7.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 6.4V17.6M7.6 9.5L16.4 14.5M16.4 9.5L7.6 14.5" stroke="#e8f9ff" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`,
  wardenRelic: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <polygon points="12,2.5 20.2,12 12,21.5 3.8,12" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="12,7 16,12 12,17 8,12" fill="#f6e9ff"/>
    <circle cx="12" cy="12" r="1.4" fill="currentColor"/>
  </svg>`,
};

export function hydrateAbilityIcons(abilitySlots) {
  for (const slot of abilitySlots) {
    const iconHost = slot.querySelector('.ability-icon');
    const svg = ABILITY_ICONS[slot.dataset.ability];
    if (iconHost && svg) iconHost.innerHTML = svg;
  }
}

// Fixed DOM node pool for floating combat text using GPU-composited translate3d
// (zero layout thrash and zero per-hit DOM allocations).
export function createCombatTextPool(container = document.body, capacity = 20) {
  const projected = new THREE.Vector3();
  const slots = [];
  let scatterCounter = 0;

  for (let i = 0; i < capacity; i += 1) {
    const element = document.createElement('div');
    element.className = 'combat-text is-hidden';
    container.append(element);
    slots.push({
      element,
      position: new THREE.Vector3(),
      active: false,
      life: 0,
      maxLife: 1,
      driftX: 0,
      riseSpeed: 0.72,
      baseScale: 1,
    });
  }

  function acquireSlot() {
    const free = slots.find((slot) => !slot.active);
    if (free) return free;
    // Evict oldest active floater if pool saturates during dense AoE bursts.
    let oldest = slots[0];
    for (const slot of slots) {
      if (slot.life < oldest.life) oldest = slot;
    }
    return oldest;
  }

  function spawn(position, text, color = '#f3d093', height = 1.55, kind = 'callout') {
    const slot = acquireSlot();
    scatterCounter = (scatterCounter + 1) % 6;
    const side = scatterCounter % 2 === 0 ? 1 : -1;
    const spread = (14 + (scatterCounter % 3) * 11) * side;

    slot.active = true;
    slot.position.set(position.x, position.y + height, position.z);
    slot.maxLife = kind === 'boss' ? 1.4 : kind === 'damage' ? 0.98 : 1.1;
    slot.life = slot.maxLife;
    slot.driftX = spread;
    slot.riseSpeed = kind === 'damage' ? 0.92 : kind === 'boss' ? 0.55 : 0.72;
    slot.baseScale = kind === 'boss' ? 1.24 : kind === 'damage' ? 1.08 : 0.96;

    const el = slot.element;
    el.textContent = text;
    el.style.color = color;
    el.className = `combat-text is-${kind}`;
  }

  function update(delta, camera) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    for (const slot of slots) {
      if (!slot.active) continue;
      slot.life -= delta;
      if (slot.life <= 0) {
        slot.active = false;
        slot.element.classList.add('is-hidden');
        continue;
      }
      const progress = 1 - slot.life / slot.maxLife;
      // Fast initial upward burst that decelerates gracefully.
      slot.position.y += delta * slot.riseSpeed * (1.28 - progress * 0.72);
      projected.copy(slot.position).project(camera);
      const x = (projected.x * 0.5 + 0.5) * width + slot.driftX * (0.4 + progress * 0.6);
      const y = (-projected.y * 0.5 + 0.5) * height;
      const visible = projected.z >= -1 && projected.z <= 1
        && x > -120 && x < width + 120
        && y > -60 && y < height + 60;
      if (!visible) {
        slot.element.classList.add('is-hidden');
        continue;
      }
      slot.element.classList.remove('is-hidden');
      // Punchy pop-in over first 14%, then settle cleanly.
      const pop = progress < 0.14
        ? 0.68 + (progress / 0.14) * 0.54
        : progress < 0.28
          ? 1.22 - ((progress - 0.14) / 0.14) * 0.22
          : 1;
      const alpha = progress > 0.68 ? Math.max(0, 1 - (progress - 0.68) / 0.32) : 1;
      slot.element.style.opacity = `${alpha.toFixed(3)}`;
      slot.element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(slot.baseScale * pop).toFixed(3)})`;
    }
  }

  function clear() {
    for (const slot of slots) {
      slot.active = false;
      slot.element.classList.add('is-hidden');
    }
  }

  return {
    spawn,
    update,
    clear,
  };
}
