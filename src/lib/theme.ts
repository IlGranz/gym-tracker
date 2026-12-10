import { qClay, qTokens, type QThemeName } from 'quiete';
import { quiete } from 'quiete/tokens';

/** The app's one Quiete theme. It never changes at runtime. */
export const APP_THEME: QThemeName = 'gymBlue';

/**
 * The theme's colors, for module-level StyleSheets. Same values as `useQ().c`
 * inside the QuieteProvider: the theme is fixed, so they can be read statically.
 */
export const C = qTokens.themes[APP_THEME];
/** Spacing (4px grid), radii and durations from the Quiete tokens. */
export const S = qTokens.space;
export const R = qTokens.radius;

/** Clay shadows, split as Quiete's qClay does: `clay.*` is the drop shadow for a style, and
 *  `clayInset.*` the inner light and shade, drawn by a <QClayInset> as the block's first child
 *  (Android repaints inset shadows on every frame unless they sit on their own layer). */
const split = {
  base: qClay(C.shadowClay),
  sm: qClay(C.shadowClaySm),
  accent: qClay(C.shadowClayAccent),
  pressed: qClay(C.shadowClayPressed),
  float: qClay(C.shadowFloat),
};
export const clay = {
  base: { ...split.base.outer },
  sm: { ...split.sm.outer },
  accent: { ...split.accent.outer },
  pressed: { ...split.pressed.outer },
  float: { ...split.float.outer },
} as const;
export const clayInset = {
  base: split.base.inset,
  sm: split.sm.inset,
  accent: split.accent.inset,
  pressed: split.pressed.inset,
  float: split.float.inset,
} as const;

/**
 * One color per routine, picked by its position. These are graphic colors
 * (dots in the calendar and next to routine names), so they start from the
 * Quiete palette (sun, sky) and the theme's success green. The last three are
 * the app's own: like every Quiete color they stay calm (OKLCH chroma <= 0.15
 * and <= 85% of the sRGB maximum at their lightness and hue).
 */
export const ROUTINE_COLORS = [
  quiete.palette.sun,
  quiete.palette.sky,
  C.success,
  '#bb8bed', // lilac
  '#f07a8f', // rose
  '#51d1be', // teal
];

export function routineColor(position: number | null | undefined): string {
  if (position == null) return C.inkMuted;
  return ROUTINE_COLORS[position % ROUTINE_COLORS.length];
}
