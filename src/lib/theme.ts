// Dark color palette used across the app.
export const C = {
  bg: '#0E0F12',
  card: '#17191E',
  card2: '#1F2228',
  border: '#2A2E36',
  text: '#F2F3F5',
  muted: '#8A909C',
  faint: '#555B66',
  accent: '#F5A524',
  accentText: '#1A1204',
  success: '#3DD68C',
  successBg: '#15301F',
  danger: '#F05252',
  gold: '#FFD43B',
};

/** One color per routine, picked by its position. */
export const ROUTINE_COLORS = ['#F5A524', '#4EA8FF', '#3DD68C', '#C084FC', '#FF6B8A', '#2DD4BF'];

export function routineColor(position: number | null | undefined): string {
  if (position == null) return C.muted;
  return ROUTINE_COLORS[position % ROUTINE_COLORS.length];
}
