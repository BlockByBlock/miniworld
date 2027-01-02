// Resolves public asset paths against an optional CDN base URL (VITE_ASSET_BASE).
const rawBase = typeof import.meta !== 'undefined' ? (import.meta.env?.VITE_ASSET_BASE ?? '') : '';
const DEFAULT_BASE = String(rawBase).replace(/\/+$/, '');

export function assetUrl(path, base = DEFAULT_BASE) {
  if (typeof path !== 'string' || path.length === 0) return path;
  if (/^(?:[a-z]+:)?\/\//i.test(path)) return path;
  const cleanBase = String(base ?? '').replace(/\/+$/, '');
  if (!cleanBase) return path;
  return path.startsWith('/') ? `${cleanBase}${path}` : `${cleanBase}/${path}`;
}
