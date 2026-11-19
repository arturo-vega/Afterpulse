import type { Point } from "./geometry.ts";

export const halfWidth = 32;
export const halfHeight = 17;

export function inView(origin: Point, p: Point) {
  return (
    Math.abs(p.x - origin.x) <= halfWidth &&
    Math.abs(p.y - origin.y) <= halfHeight
  );
}
