/**
 * Sizing camera tiles. Pure, so the sidebar and the floating tiles share it.
 */

export type TileShape = { id: string; aspect: number };
export type PlacedTile = { id: string; width: number; height: number };
export type TileFit = { direction: "column" | "row"; tiles: PlacedTile[]; width: number; height: number };

export const DEFAULT_ASPECT = 16 / 9;

/** Very tall or very wide pictures are cropped to something a tile can show. */
export const clampAspect = (a: number | null | undefined) =>
  a && Number.isFinite(a) && a > 0 ? Math.min(2.4, Math.max(0.5, a)) : DEFAULT_ASPECT;

const round = (v: number) => Math.max(0, Math.floor(v));

/**
 * Largest tiles that fit a box: stacked (each tile as wide as possible) or side
 * by side (equal heights), whichever shows more picture. Aspect ratios are kept.
 */
export function fitTiles(tiles: TileShape[], boxW: number, boxH: number, gap: number): TileFit {
  if (!tiles.length || boxW <= 0 || boxH <= 0) return { direction: "column", tiles: [], width: 0, height: 0 };
  const a = tiles.map((t) => clampAspect(t.aspect));
  const n = tiles.length;

  // Stacked: equal widths w, total height Σ w/aᵢ + gaps ≤ boxH.
  const invSum = a.reduce((s, x) => s + 1 / x, 0);
  const w = Math.min(boxW, (boxH - gap * (n - 1)) / invSum);
  const column = tiles.map((t, i) => ({ id: t.id, width: round(w), height: round(w / a[i]) }));

  // Side by side: equal heights h, total width Σ h·aᵢ + gaps ≤ boxW.
  const sum = a.reduce((s, x) => s + x, 0);
  const h = Math.min(boxH, (boxW - gap * (n - 1)) / sum);
  const row = tiles.map((t, i) => ({ id: t.id, width: round(h * a[i]), height: round(h) }));

  const area = (p: PlacedTile[]) => p.reduce((s, t) => s + t.width * t.height, 0);
  const useRow = n > 1 && area(row) > area(column);
  const placed = useRow ? row : column;
  return {
    direction: useRow ? "row" : "column",
    tiles: placed,
    width: useRow ? placed.reduce((s, t) => s + t.width, 0) + gap * (n - 1) : Math.max(...placed.map((t) => t.width)),
    height: useRow ? Math.max(...placed.map((t) => t.height)) : placed.reduce((s, t) => s + t.height, 0) + gap * (n - 1),
  };
}

/** Height the tiles take at full width, stacked: the most the section ever needs. */
export function naturalHeight(tiles: TileShape[], boxW: number, gap: number): number {
  if (!tiles.length || boxW <= 0) return 0;
  return Math.ceil(tiles.reduce((s, t) => s + boxW / clampAspect(t.aspect), 0) + gap * (tiles.length - 1));
}
