import type { Point } from "./geometry.ts";

export const halfWidth = 32;
export const halfHeight = 17;

// check whether a world position fits inside the current camera bounds.
export function inView(origin: Point, p: Point) {
  return (
    Math.abs(p.x - origin.x) <= halfWidth &&
    Math.abs(p.y - origin.y) <= halfHeight
  );
}
