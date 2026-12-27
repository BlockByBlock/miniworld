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
  signature: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4.5 13.5C5.2 17.5 8.5 20 12.6 20C16.8 20 19.8 17.1 19.8 13.2C19.8 9.7 17.3 7.2 13.8 6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M19.5 10.5C18.8 6.5 15.5 4 11.4 4C7.2 4 4.2 6.9 4.2 10.8C4.2 14.3 6.7 16.8 10.2 17.5" fill="none" stroke="#fff2d2" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M9.5 9.5L14.5 14.5M14.5 9.5L9.5 14.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`,
};

export const SIGNATURE_ICONS = {
  whirlwind: ABILITY_ICONS.signature,
  pyroclasm: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="13.5" r="7.2" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.5"/>
    <path d="M12 3L14.3 9.2L20.5 10.5L15.4 14.3L16.8 20.4L12 17L7.2 20.4L8.6 14.3L3.5 10.5L9.7 9.2Z" fill="currentColor" fill-opacity="0.34" stroke="#ffe5b5" stroke-width="1.35" stroke-linejoin="round"/>
  </svg>`,
  glacialNova: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3.2 2"/>
    <path d="M12 3.2V20.8M3.2 12H20.8M5.8 5.8L18.2 18.2M18.2 5.8L5.8 18.2" stroke="#e8f9ff" stroke-width="1.45" stroke-linecap="round"/>
    <polygon points="12,8 16,12 12,16 8,12" fill="currentColor" stroke="#fff" stroke-width="1.1"/>
  </svg>`,
};

export const OATH_ICONS = {
  vanguard: ABILITY_ICONS.sword,
  pyromancy: ABILITY_ICONS.fire,
  rimeguard: ABILITY_ICONS.freeze,
};

export const SKILL_NODE_ICONS = {
  vigor: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.2C12 20.2 4.5 15.2 4.5 9.6C4.5 6.8 6.6 4.8 9.1 4.8C10.7 4.8 11.6 5.7 12 6.6C12.4 5.7 13.3 4.8 14.9 4.8C17.4 4.8 19.5 6.8 19.5 9.6C19.5 15.2 12 20.2 12 20.2Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  stride: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 15.5L11 11L9 7.5L15.5 4.5L14 10.5L19.5 9.5L13 19.5L13.5 14L4.5 15.5Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  relic: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2.8 19.6,12 12,21.2 4.4,12" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.4" fill="#fff5df"/></svg>`,
  cadence: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.6"/><path d="M12 7.2V12.2L15.6 14.4" stroke="#fff3d6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  stance: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2L18.8 6.4V12.2C18.8 16.4 15.8 19.5 12 20.8C8.2 19.5 5.2 16.4 5.2 12.2V6.4L12 3.2Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/><path d="M12 3.2V20.8" stroke="#fff1cf" stroke-width="1.3"/></svg>`,
  conduit: ABILITY_ICONS.buff,
  cleave: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 18.5C7 10 12.5 5.5 19.5 4.5C18.5 11.5 14 17 5.5 19.5" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M8.5 15.5L16.5 7.5" stroke="#fff5df" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  sword: ABILITY_ICONS.sword,
  rhythm: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17L10 12L14 16L19.5 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19.5" cy="7.5" r="2" fill="#fff3d6"/></svg>`,
  march: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12H18M13 6L19.5 12L13 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.5 8L10.5 12L6.5 16" fill="none" stroke="#fff3d6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  tempo: SIGNATURE_ICONS.whirlwind,
  riposte: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L18.5 6V11.8C18.5 15.8 15.6 19 12 20.4C8.4 19 5.5 15.8 5.5 11.8V6L12 3Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.5"/><path d="M8.5 15.5L15.5 8.5M12.5 8.5H15.5V11.5" fill="none" stroke="#fff3d6" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  execute: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18L18 6M18 18L6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="3.4" fill="currentColor" fill-opacity="0.3" stroke="#ffe4c4" stroke-width="1.4"/></svg>`,
  keystone_vanguard: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2.2 20.5,7.1 20.5,16.9 12,21.8 3.5,16.9 3.5,7.1" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 16.5L16.5 7.5M16.5 16.5L7.5 7.5" stroke="#fff5de" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  burn: ABILITY_ICONS.fire,
  splash: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1.5"/><path d="M12 3V6.2M12 17.8V21M3 12H6.2M17.8 12H21M5.6 5.6L7.9 7.9M16.1 16.1L18.4 18.4M18.4 5.6L16.1 7.9M7.9 16.1L5.6 18.4" stroke="#ffe7bd" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  haste: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3L5.5 13.5H12L11 21L18.5 10.5H12L13 3Z" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  surge: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16C7.5 9.5 11.5 6 19 5C17.5 12.5 14 17 7.5 19.5" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="15.5" cy="8.5" r="2.2" fill="#fff0bf"/></svg>`,
  flame: SIGNATURE_ICONS.pyroclasm,
  cauterize: ABILITY_ICONS.heal,
  overload: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.8" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6"/><path d="M12 5.2L14 10.2L19 12L14 13.8L12 18.8L10 13.8L5 12L10 10.2Z" fill="#fff0c8"/></svg>`,
  keystone_pyromancy: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2.2 20.5,7.1 20.5,16.9 12,21.8 3.5,16.9 3.5,7.1" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6"/><path d="M12.4 5.8C13.6 8.6 16.4 10.2 16.4 13.6C16.4 16.3 14.5 18.2 12 18.2C9.5 18.2 7.6 16.3 7.6 13.6C7.6 11.4 8.9 9.7 10.3 8.6C10.2 10 10.9 10.9 11.6 11.2C11.1 9.2 11.6 7.1 12.4 5.8Z" fill="#fff0be"/></svg>`,
  shatter: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,3 17,9 14,20 7,15 8,8" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 3L11 11L17 9M11 11L7 15" stroke="#e9faff" stroke-width="1.3"/></svg>`,
  interrupt: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 16.5L16.5 7.5M12 7.5V12.5" stroke="#fff3c4" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  frost: ABILITY_ICONS.freeze,
  aegis: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L19 6.2V12C19 16.4 16 19.6 12 21C8 19.6 5 16.4 5 12V6.2L12 3Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.6"/><path d="M12 7.5V16.5M8.2 9.8L15.8 14.2M15.8 9.8L8.2 14.2" stroke="#e8f9ff" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  heart: ABILITY_ICONS.heal,
  fortress: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V7H8V10H10.5V7H13.5V10H16V7H19V19H5Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M10 19V14.5H14V19" stroke="#e9faff" stroke-width="1.4"/></svg>`,
  snap: SIGNATURE_ICONS.glacialNova,
  keystone_rimeguard: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2.2 20.5,7.1 20.5,16.9 12,21.8 3.5,16.9 3.5,7.1" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.6"/><path d="M12 6.2L16.5 8.5V12.6C16.5 15.6 14.5 17.7 12 18.8C9.5 17.7 7.5 15.6 7.5 12.6V8.5L12 6.2Z" fill="#e8f9ff" fill-opacity="0.88"/></svg>`,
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
