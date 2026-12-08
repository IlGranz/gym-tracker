import { qTokens, type QThemeName } from '../ui/quiete/quiete_native';

/** The app's one Quiete theme. It never changes at runtime. */
export const APP_THEME: QThemeName = 'gymYellow';

/**
 * The theme's colors, for module-level StyleSheets. Same values as `useQ().c`
 * inside the QuieteProvider: the theme is fixed, so they can be read statically.
 */
export const C = qTokens.themes[APP_THEME];
/** Spacing (4px grid), radii and durations from the Quiete tokens. */
export const S = qTokens.space;
export const R = qTokens.radius;

/** Clay shadows go through the boxShadow style prop (inset included). */
export const clay = {
  base: { boxShadow: C.shadowClay },
  sm: { boxShadow: C.shadowClaySm },
  accent: { boxShadow: C.shadowClayAccent },
  pressed: { boxShadow: C.shadowClayPressed },
  float: { boxShadow: C.shadowFloat },
} as const;

/**
 * One color per routine, picked by its position. These are graphic colors
 * (dots in the calendar and next to routine names), so they start from the
 * Quiete palette (sun, sky) and the theme's success green.
 */
export const ROUTINE_COLORS = ['#f2cf3c', '#69c3ff', '#5fd08a', '#C084FC', '#FF6B8A', '#2DD4BF'];

export function routineColor(position: number | null | undefined): string {
  if (position == null) return C.inkMuted;
  return ROUTINE_COLORS[position % ROUTINE_COLORS.length];
}
