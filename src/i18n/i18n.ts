import { STRINGS, type UiKey } from './strings';

/**
 * Texty UI: t('klíč') vrátí text, {param} nahradí hodnotou z `params`.
 * Hra je jen v angličtině; texty z dat (zbraně, buffy…) jsou přímo v JSON.
 */
export function t(key: UiKey, params?: Record<string, string | number>): string {
  const s: string = STRINGS[key];
  return params
    ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m))
    : s;
}
