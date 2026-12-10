// The Quiete tokens file ships as plain JS; this declares the part the app reads.
declare module 'quiete/tokens' {
  export const quiete: {
    palette: Record<string, string> & { sun: string; sky: string };
  };
}
