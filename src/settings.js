// Player preferences persisted in localStorage (bypassed on ?e2e pages).
// Pure and DOM-free so unit tests can exercise validation and defaults directly.

export const SETTINGS_KEY = 'forgotten-crypt:settings';
export const VALID_FPS_CAPS = Object.freeze(['auto', '60', '30']);

export const DEFAULT_SETTINGS = Object.freeze({
  fpsCap: 'auto',
  reducedMotion: false,
  autoLoot: true,
});

export function normalizeSettings(raw, { prefersReducedMotion = false } = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const fpsCap = VALID_FPS_CAPS.includes(source.fpsCap) ? source.fpsCap : DEFAULT_SETTINGS.fpsCap;
  const reducedMotion = typeof source.reducedMotion === 'boolean'
    ? source.reducedMotion
    : Boolean(prefersReducedMotion);
  const autoLoot = typeof source.autoLoot === 'boolean' ? source.autoLoot : DEFAULT_SETTINGS.autoLoot;
  return { fpsCap, reducedMotion, autoLoot };
}

export function readSettings(storage, options = {}) {
  try {
    const raw = JSON.parse(storage?.getItem(SETTINGS_KEY) ?? 'null');
    return normalizeSettings(raw, options);
  } catch {
    return normalizeSettings(null, options);
  }
}

export function writeSettings(storage, settings) {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(normalizeSettings(settings)));
  } catch {
    // Storage can be full, blocked, or unavailable; preferences still hold for this page.
  }
}

export function nextFpsCap(current) {
  const index = VALID_FPS_CAPS.indexOf(current);
  return VALID_FPS_CAPS[(index + 1) % VALID_FPS_CAPS.length];
}

export function fpsCapLabel(fpsCap) {
  if (fpsCap === '30') return '30 FPS (Low power)';
  if (fpsCap === '60') return '60 FPS';
  return 'Auto';
}
