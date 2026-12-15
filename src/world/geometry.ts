export type Point = { x: number; y: number };

export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);

export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

// sample a line of tiles from just beyond the origin through the endpoint.
export function ray(a: Point, b: Point) {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));

  return Array.from({ length: n }, (_, i) => ({
    x: Math.round(a.x + ((b.x - a.x) * (i + 1)) / n),
    y: Math.round(a.y + ((b.y - a.y) * (i + 1)) / n),
  }));
}
