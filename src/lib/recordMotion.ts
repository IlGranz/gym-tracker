/** Gym PR animation. Distances are local logical pixels, time is in ms. */
export type Point = { x: number; y: number };
/** Where the tapped check sits on screen, in window coordinates. */
export type WindowRect = { x: number; y: number; width: number; height: number };
/**
 * Filled by the check's measurement at the moment of the tap. Completing a set remounts
 * its row, so a ref to the old check would measure as zero by the time the banner opens.
 */
export type RecordOrigin = { rect: WindowRect | null };
export const FLIGHT = 710;
export const LIFETIME = 4500;
export const EXIT = 340;
export const MOTION = FLIGHT + 1365;

export function clip(x: number) {
  'worklet';
  return Math.max(0, Math.min(1, x));
}

export function ease(x: number) {
  'worklet';
  return 1 - (1 - clip(x)) ** 3;
}

export function hop(x: number) {
  'worklet';
  const u = clip(x);
  return 4 * u * (1 - u);
}

function cubic(a: number, b: number, c: number, d: number, t: number) {
  'worklet';
  const v = 1 - t;
  return a * v ** 3 + 3 * b * v * v * t + 3 * c * v * t * t + d * t ** 3;
}

// The two curves share the same horizontal velocity at the bottom of the dip.
export function sparkPoint(from: Point, pin: Point, height: number, progress: number): Point {
  'worklet';
  if (progress >= 1) return pin;
  if (progress <= 0) return from;
  const q = progress;
  const x = from.x - 35;
  const y = from.y + Math.min(51, Math.max(0, height - from.y - 12));
  if (q < 0.32) {
    const t = q / 0.32;
    return {
      x: cubic(from.x, from.x + 14, from.x + 3, x, t),
      y: cubic(from.y, from.y + (y - from.y) * 0.52, y, y, t),
    };
  }
  const t = (q - 0.32) / 0.68;
  return {
    x: cubic(x, x - 80.75, pin.x + 83, pin.x, t),
    y: cubic(y, y, pin.y + 12, pin.y, t),
  };
}
