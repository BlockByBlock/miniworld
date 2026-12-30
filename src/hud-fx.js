import * as THREE from 'three';
import { SKILL_ICONS } from './skill-icons.js';

// Vector icons named by world.json, so the action bar needs no image requests and
// looks the same on every system.
export const ABILITY_ICONS = {
  ...SKILL_ICONS,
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
  ward: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.8L19.4 5.8V11.8C19.4 16.5 16.1 19.8 12 21.3C7.9 19.8 4.6 16.5 4.6 11.8V5.8L12 2.8Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 7.2L13.7 10.6L17.2 12L13.7 13.4L12 16.8L10.3 13.4L6.8 12L10.3 10.6Z" fill="#f5ebff"/>
  </svg>`,
  whirlwind: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4.5 13.5C5.2 17.5 8.5 20 12.6 20C16.8 20 19.8 17.1 19.8 13.2C19.8 9.7 17.3 7.2 13.8 6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M19.5 10.5C18.8 6.5 15.5 4 11.4 4C7.2 4 4.2 6.9 4.2 10.8C4.2 14.3 6.7 16.8 10.2 17.5" fill="none" stroke="#fff2d2" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M9.5 9.5L14.5 14.5M14.5 9.5L9.5 14.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`,
  pyroclasm: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="13.5" r="7.2" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.5"/>
    <path d="M12 3L14.3 9.2L20.5 10.5L15.4 14.3L16.8 20.4L12 17L7.2 20.4L8.6 14.3L3.5 10.5L9.7 9.2Z" fill="currentColor" fill-opacity="0.34" stroke="#ffe5b5" stroke-width="1.35" stroke-linejoin="round"/>
  </svg>`,
  glacialNova: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3.2 2"/>
    <path d="M12 3.2V20.8M3.2 12H20.8M5.8 5.8L18.2 18.2M18.2 5.8L5.8 18.2" stroke="#e8f9ff" stroke-width="1.45" stroke-linecap="round"/>
    <polygon points="12,8 16,12 12,16 8,12" fill="currentColor" stroke="#fff" stroke-width="1.1"/>
  </svg>`,
  stride: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 15.5L11 11L9 7.5L15.5 4.5L14 10.5L19.5 9.5L13 19.5L13.5 14L4.5 15.5Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  cleave: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 18.5C7 10 12.5 5.5 19.5 4.5C18.5 11.5 14 17 5.5 19.5" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M8.5 15.5L16.5 7.5" stroke="#fff5df" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  march: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12H18M13 6L19.5 12L13 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.5 8L10.5 12L6.5 16" fill="none" stroke="#fff3d6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  execute: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18L18 6M18 18L6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="3.4" fill="currentColor" fill-opacity="0.3" stroke="#ffe4c4" stroke-width="1.4"/></svg>`,
  splash: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1.5"/><path d="M12 3V6.2M12 17.8V21M3 12H6.2M17.8 12H21M5.6 5.6L7.9 7.9M16.1 16.1L18.4 18.4M18.4 5.6L16.1 7.9M7.9 16.1L5.6 18.4" stroke="#ffe7bd" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  surge: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16C7.5 9.5 11.5 6 19 5C17.5 12.5 14 17 7.5 19.5" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="15.5" cy="8.5" r="2.2" fill="#fff0bf"/></svg>`,
  shatter: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,3 17,9 14,20 7,15 8,8" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 3L11 11L17 9M11 11L7 15" stroke="#e9faff" stroke-width="1.3"/></svg>`,
  bash: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5l7-2 7 2v6c0 5-3 8-7 10-4-2-7-5-7-10z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M20 8l2-1M20.5 12H23M20 16l2 1" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  axe: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 4c4-1.5 7 0 8 3.5-2.500.2-4 1.300-5 3.500l-5-5z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M4 20L15 9" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/><path d="M15 6l3 3" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  skullcrack: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4c4.500 0 7 3 7 6.500 0 2.500-1.200 4-2.500 5V19h-9v-3.500C6.200 14.500 5 13 5 10.500 5 7 7.500 4 12 4z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 4l-1 4 2.500 2-1.500 4" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  bloodthirst: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3.500 4.500 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 2.500-6.500 6-11z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 11v6M9 14h6" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  frenzy: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L5 13h6l-1.500 9L19 10h-6z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M3 6l2.500 1.500M3 18l2.500-1.500" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  leap: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18C6 9 13 6 19 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M15 5l5 4-5.500 3z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M3 21h7" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  crossbow: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6c5-3 11 3 9 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M5 6l9 9M4 20L19 5" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/><path d="M15.500 4.500H20V9z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  silence: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 17L17 7M9 10h.01M15 10h.01" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  pack: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9L4 4l4 2.500h8L20 4l-1 5c.500 5-3 10-7 11-4-1-7.500-6-7-11z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 11.500h.01M15 11.500h.01M10.500 15.500h3" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  bite: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6c5 3 11 3 16 0-1 4-1.500 5-1.500 5l-2.500-2-2 3.500-2-3-2 3-2-3.500-2.500 2S5 10 4 6z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 19l2-3 3 2.500 3-2.500 2 3" fill="none" stroke="#fff2d2" stroke-width="1.5" stroke-linecap="round"/></svg>`,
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
  tidecutter: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7.4 16.6C12.8 15.4 17.6 10.8 19.6 3.6C20.8 10.8 16.4 17.8 9.4 18.8Z" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M5.4 14.2C8.6 14.8 10 16.4 10.4 19.8M7.4 17.4L4 20.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M11.6 16C14.6 14.2 16.8 11.6 18.2 8.4" fill="none" stroke="#e4fffb" stroke-width="1.3" stroke-linecap="round"/>
  </svg>`,
  barnacleShell: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 20.4C7.4 20 3.8 16.8 3.4 11.8C5.4 6.6 8.6 4 12 4C15.4 4 18.6 6.6 20.6 11.8C20.2 16.8 16.6 20 12 20.4Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 19.6V7M12 19.6L7 9.4M12 19.6L17 9.4" stroke="#fff0e6" stroke-width="1.3" stroke-linecap="round"/>
  </svg>`,
  powderHorn: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 6.4L9 3.8C9.4 9.4 12.6 13.6 20 16.6C12.2 19.6 4.4 14.8 4 6.4Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M5.2 9.4L9.8 7.4M7.4 13L11.4 10.2" stroke="#fff1d0" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M18.6 11.8L19.2 9.8L21 9.2L19.2 8.6L18.6 6.6L18 8.6L16.2 9.2L18 9.8Z" fill="currentColor"/>
  </svg>`,
  widowLamp: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7.4 9H16.6L18 18.6H6Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M8.6 9C8.6 4.4 15.4 4.4 15.4 9M5 20.8H19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M12 11C13.6 12.6 14 13.8 14 14.8C14 16.2 13.2 17 12 17C10.8 17 10 16.2 10 14.8C10 13.8 10.4 12.6 12 11Z" fill="#f2f8ff"/>
  </svg>`,
  fathomPearl: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="11" r="6.4" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.6"/>
    <circle cx="9.8" cy="8.8" r="1.7" fill="#eaf4ff"/>
    <path d="M3.6 15.4C6 21.4 18 21.4 20.4 15.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
  </svg>`,
  slagHeart: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 20.5L5.2 13.8C3.2 11.7 3.2 8.2 5.4 6.2C7.3 4.5 10.1 4.9 12 7C13.9 4.9 16.7 4.5 18.6 6.2C20.8 8.2 20.8 11.7 18.8 13.8Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 8.4L10.3 12.2L13.1 13.6L11.4 17.5" fill="none" stroke="#fff0c8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  greedTooth: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7.2 4.2C11.8 4.4 16.8 6.4 18.8 10.6C16.2 12.8 13.8 16.2 12.6 20.4C9.2 16.8 6.8 12.2 6.2 7.2Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M9.6 7.4C11.4 9.6 12.4 12.4 12.6 15.8" fill="none" stroke="#fff4cc" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`,
  broodFang: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4.6 4.8L10.8 7.2L8.4 18.2Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M19.4 4.8L13.2 7.2L15.6 18.2Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="8.4" cy="20.6" r="1.2" fill="#e6ffd0"/>
    <circle cx="15.6" cy="20.6" r="1.2" fill="#e6ffd0"/>
  </svg>`,
  gulperGullet: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 9.6C5 6.4 8.2 5 12 5C15.8 5 19 6.4 21 9.6C20.6 15.8 17 20.2 12 20.2C7 20.2 3.4 15.8 3 9.6Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="7.4" cy="4.8" r="1.7" fill="currentColor"/>
    <circle cx="16.6" cy="4.8" r="1.7" fill="currentColor"/>
    <path d="M16.4 12.2C16 9.8 13.8 8.8 11.8 9C9.2 9.2 7.6 11.2 7.9 13.4C8.2 15.6 10.2 16.8 12.1 16.4C13.8 16 14.6 14.5 14.1 13.2C13.7 12.2 12.5 11.9 11.7 12.5" fill="none" stroke="#e0fbff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  thornGlaive: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20.4 3.2C14.6 3.4 10.8 6 9.6 11.2L12.8 14.4C18 13.2 20.6 9.4 20.4 3.2Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M11.2 12.8L3.8 20.2M7.6 12.4L5.8 10.4M11.6 16.4L13.6 18.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M18 5.8L12.6 11.4" fill="none" stroke="#f4ffd8" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  wreckersHook: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M13.4 3.2C19.4 3.6 21.6 9.8 18 13.6C15.4 16.4 11 15.4 10.2 12.2C12.4 13.6 15 12.8 15.6 10.4C16.2 7.8 14.6 5.8 12 5.8Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12.6 4.6L4.4 19.6M3.2 17.4L7 19.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M16.6 6C18.4 7.8 18.6 10.4 17 12.4" fill="none" stroke="#fff0dc" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  burialShroud: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 3C8.6 3 7 5.4 7 8.2C7 10 5.4 11.6 4.6 14.4L4 20.4L8 19L12 21L16 19L20 20.4L19.4 14.4C18.6 11.6 17 10 17 8.2C17 5.4 15.4 3 12 3Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M9.6 9.6C10.8 10.8 13.2 10.8 14.4 9.6M9 14.6L12 16.4L15 14.6" fill="none" stroke="#fffdf0" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  barkhideVest: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7.6 3.4L4 6.2L5.6 10.4V20H18.4V10.4L20 6.2L16.4 3.4C15.4 6.4 8.6 6.4 7.6 3.4Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M9.4 9.4V17.4M12 8.4V13.2M12 15.6V18M14.6 9.4V17.4" fill="none" stroke="#f0ffd6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  drownedMail: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7.6 3.4L4 6.2L5.6 10.4V20H18.4V10.4L20 6.2L16.4 3.4C15.4 6.4 8.6 6.4 7.6 3.4Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M7.6 11C8.6 9.8 9.6 9.8 10.6 11C11.6 12.2 12.6 12.2 13.6 11C14.6 9.8 15.6 9.8 16.4 11M7.6 15.4C8.6 14.2 9.6 14.2 10.6 15.4C11.6 16.6 12.6 16.6 13.6 15.4C14.6 14.2 15.6 14.2 16.4 15.4" fill="none" stroke="#e2f8ff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  tyrantPlate: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 3.2L4.4 6V11.6C4.4 16 7.6 19.4 12 21C16.4 19.4 19.6 16 19.6 11.6V6Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 7.4C13.8 9.4 15 11 15 13.2C15 15.2 13.8 16.6 12 16.6C10.2 16.6 9 15.2 9 13.2C9 11 10.2 9.4 12 7.4Z" fill="none" stroke="#ffe2c4" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  captainsCoat: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8.4 3.2L4.2 5.8L3.4 13.6L6.2 14V20.6H17.8V14L20.6 13.6L19.8 5.8L15.6 3.2L12 8.6Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 8.6V20.2" fill="none" stroke="#fff3cf" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="9.4" cy="12" r="1" fill="#fff3cf"/>
    <circle cx="14.6" cy="12" r="1" fill="#fff3cf"/>
    <circle cx="9.4" cy="16" r="1" fill="#fff3cf"/>
    <circle cx="14.6" cy="16" r="1" fill="#fff3cf"/>
  </svg>`,
  twinClapper: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 4.4C5.8 5.4 5.4 7.8 5 11L3.4 14.4H12.6L11 11C10.6 7.8 10.2 5.4 8 4.4Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M16.6 9C14.8 9.8 14.4 11.8 14.2 14.2L13 17H20.4L19 14.2C18.8 11.8 18.4 9.8 16.6 9Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="8" cy="17" r="1.7" fill="#fff6d2"/>
    <circle cx="16.7" cy="19.6" r="1.5" fill="#fff6d2"/>
  </svg>`,
  runnersFlask: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12.6 4.6H17.4V8C19.6 9.2 20.8 11.2 20.8 13.6C20.8 17.2 18.2 19.6 15 19.6C11.8 19.6 9.2 17.2 9.2 13.6C9.2 11.2 10.4 9.2 12.6 8Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M2.8 9.6H6.8M3.8 13.4H6.8M2.8 17.2H7.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M12 13.4H18" fill="none" stroke="#e6ffee" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  winterPhial: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9.8 3.4H14.2V8.4L18.6 17C19.4 18.8 18.4 20.6 16.4 20.6H7.6C5.6 20.6 4.6 18.8 5.4 17L9.8 8.4Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 11V18.4M8.8 12.9L15.2 16.5M15.2 12.9L8.8 16.5" fill="none" stroke="#f2fbff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  fourthKnell: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 3.4C8 4.2 7 7.4 6.8 11.6L4.6 16H19.4L17.2 11.6C17 7.4 16 4.2 12 3.4Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="12" cy="18.8" r="2" fill="currentColor"/>
    <path d="M8.8 9.4V13M11 8.4V13M13.2 8.4V13M15.4 9.4V13" fill="none" stroke="#f8ecff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  galePlume: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M19.8 3.4C11 4 5.6 9 5.8 16.6C13.8 17 19.4 12 19.8 3.4Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M3.6 20.4L8 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M8 15.4L16.2 7.2M10.4 9.8L11 12.4L14.6 12.8" fill="none" stroke="#eafff9" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
};

// What a slot looks like that holds nothing yet: the outline of a sword, a
// breastplate, and a rune stone.
export const KIND_ICONS = {
  weapon: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 1.8L14 4.8V14.4H10V4.8ZM12 5.4V12M7.4 16.2V14.4H16.6V16.2M11 14.4V19H13V14.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="12" cy="20.6" r="1.6" fill="none" stroke="currentColor" stroke-width="1.6"/>
  </svg>`,
  armour: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 3.4L4 5.4L5.2 10.2L6.8 11.2V17.8C8.2 19.6 10 20.6 12 20.6C14 20.6 15.8 19.6 17.2 17.8V11.2L18.8 10.2L20 5.4L16 3.4C15 6 9 6 8 3.4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 8.4V17.4M8.8 11.4C10 12.6 11.2 12.6 12 11.6C12.8 12.6 14 12.6 15.2 11.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>
  </svg>`,
  relic: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9.2 2.8L15.6 3.6L19 8.6L18.4 16.8L14.6 21.2H8.6L5 16.2L5.4 8Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 7L14.8 10.2L12 13.4L9.2 10.2ZM12 13.4V17.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>
  </svg>`,
};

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
    slot.maxLife = kind === 'ultimate' ? 1.9 : kind === 'boss' ? 1.4 : kind === 'damage' ? 0.98 : 1.1;
    slot.life = slot.maxLife;
    slot.driftX = spread;
    slot.riseSpeed = kind === 'damage' ? 0.92 : kind === 'boss' ? 0.55 : 0.72;
    slot.baseScale = kind === 'boss' || kind === 'ultimate' ? 1.24 : kind === 'damage' ? 1.08 : 0.96;

    const el = slot.element;
    el.textContent = text;
    el.style.color = color;
    el.className = `combat-text is-${kind}`;
  }

  function update(delta, camera, { width, height }) {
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
