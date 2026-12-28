import { useSyncExternalStore } from 'react';
import { qClay, qTokens, type QColors } from 'quiete';
import { quiete } from 'quiete/tokens';
import { getSetting, setSetting } from './repo';

/**
 * The app's two Quiete themes, picked in Altro > Tema. Blue is the default.
 *
 * The screens read colors through module-level `C`, `clay`, `clayInset` and `themed()`
 * StyleSheets. These are live: every read returns the value for the current theme, so a
 * component picks up a new theme as soon as it renders again. The root and tab layouts make
 * that happen when the theme changes (see `screenLayout` there).
 */
export type AppThemeName = 'gymBlue' | 'gymYellow';
export const APP_THEMES: { name: AppThemeName; label: string }[] = [
  { name: 'gymBlue', label: 'Blu' },
  { name: 'gymYellow', label: 'Giallo' },
];
const DEFAULT_THEME: AppThemeName = 'gymBlue';

// The user's own tint: boxes a touch bluer than Quiete's gymBlue (#14171a and #1d2125). Set on the shared
// tokens, before anything reads a color, so that Quiete's components get it too.
Object.assign(qTokens.themes.gymBlue, { surface: '#14181d', surfaceRaised: '#1d2228' });
const KEY = 'theme';

let current: AppThemeName | null = null;
const listeners = new Set<() => void>();

// Read lazily: the database is opened by the root layout after its imports, so nothing may
// read a color at module level.
export function getAppTheme(): AppThemeName {
  if (current == null) {
    const saved = getSetting(KEY);
    current = APP_THEMES.some((t) => t.name === saved) ? (saved as AppThemeName) : DEFAULT_THEME;
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppTheme(): AppThemeName {
  return useSyncExternalStore(subscribe, getAppTheme);
}

export function setAppTheme(name: AppThemeName) {
  if (name === getAppTheme()) return;
  current = name;
  setSetting(KEY, name === DEFAULT_THEME ? null : name);
  listeners.forEach((l) => l());
}

/** An object whose properties always come from `pick(current theme)`. */
function live<T extends object>(pick: (theme: AppThemeName) => T): T {
  return new Proxy({} as T, {
    get: (_, key) => Reflect.get(pick(getAppTheme()), key),
    has: (_, key) => Reflect.has(pick(getAppTheme()), key),
    ownKeys: () => Reflect.ownKeys(pick(getAppTheme())),
    getOwnPropertyDescriptor: (_, key) => {
      const d = Reflect.getOwnPropertyDescriptor(pick(getAppTheme()), key);
      return d ? { ...d, configurable: true } : undefined;
    },
  });
}

/** Builds a value once per theme, on first use, and keeps it. */
function perTheme<T>(make: (theme: AppThemeName) => T): (theme: AppThemeName) => T {
  const cache = new Map<AppThemeName, T>();
  return (theme) => {
    let value = cache.get(theme);
    if (value === undefined) {
      value = make(theme);
      cache.set(theme, value);
    }
    return value;
  };
}

/** The current theme's colors (same values as `useQ().c` inside the QuieteProvider). */
export const C: QColors = live((theme) => qTokens.themes[theme]);
/** Spacing (4px grid), radii and durations from the Quiete tokens. */
export const S = qTokens.space;
export const R = qTokens.radius;

/** Clay shadows, split as Quiete's qClay does: `clay.*` is the drop shadow for a style, and
 *  `clayInset.*` the inner light and shade, drawn by a <QClayInset> as the block's first child
 *  (Android repaints inset shadows on every frame unless they sit on their own layer). */
const clayFor = perTheme((theme) => {
  const c = qTokens.themes[theme];
  const split = {
    base: qClay(c.shadowClay),
    sm: qClay(c.shadowClaySm),
    accent: qClay(c.shadowClayAccent),
    pressed: qClay(c.shadowClayPressed),
    float: qClay(c.shadowFloat),
    // Raised and floating at once (the PR banner over the workout).
    raisedFloat: qClay(`${c.shadowClay}, ${c.shadowFloat}`),
  };
  type Key = keyof typeof split;
  const keys = Object.keys(split) as Key[];
  return {
    outer: Object.fromEntries(keys.map((k) => [k, { ...split[k].outer }])) as { [K in Key]: (typeof split)[K]['outer'] },
    inset: Object.fromEntries(keys.map((k) => [k, split[k].inset])) as { [K in Key]: (typeof split)[K]['inset'] },
  };
});
export const clay = live((theme) => clayFor(theme).outer);
export const clayInset = live((theme) => clayFor(theme).inset);

/**
 * A module-level StyleSheet that follows the theme: `make` runs once per theme, the first time
 * a style is read while that theme is on, and reads `C` and `clay` as usual.
 *   const styles = themed(() => StyleSheet.create({ ... }));
 */
export function themed<T extends object>(make: () => T): T {
  return live(perTheme(() => make()));
}

/**
 * One color per routine, picked by its position. These are graphic colors
 * (dots in the calendar and next to routine names), so they start from the
 * Quiete palette (sun, sky) and the theme's success green. The last three are
 * the app's own: like every Quiete color they stay calm (OKLCH chroma <= 0.15
 * and <= 85% of the sRGB maximum at their lightness and hue).
 */
const ROUTINE_COLORS = [
  quiete.palette.sun,
  quiete.palette.sky,
  'success', // the theme's own green
  '#bb8bed', // lilac
  '#f07a8f', // rose
  '#51d1be', // teal
];

export function routineColor(position: number | null | undefined): string {
  if (position == null) return C.inkMuted;
  const color = ROUTINE_COLORS[position % ROUTINE_COLORS.length];
  return color === 'success' ? C.success : color;
}
