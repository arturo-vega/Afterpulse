import type { ObjectId } from "./Objects.ts";
import type { RelayHall } from "./RelayHall.ts";
import type { Point } from "./geometry.ts";

// stamp reusable arrangements relative to a clear patch of floor.
const groups = {
  dining: [
    [0, 1, "C"],
    [1, 1, "T"],
    [2, 1, "C"],
  ],
  bar: [
    [0, 0, "counter"],
    [1, 0, "counter"],
    [2, 0, "counter"],
    [0, 1, "C"],
    [2, 1, "C"],
  ],
  retail: [
    [0, 0, "shelf"],
    [0, 1, "shelf"],
    [0, 2, "shelf"],
    [3, 0, "shelf"],
    [3, 1, "shelf"],
    [3, 2, "shelf"],
  ],
  berth: [
    [0, 0, "H"],
    [1, 0, "H"],
    [3, 0, "K"],
    [3, 2, "T"],
  ],
  ward: [
    [0, 0, "H"],
    [1, 0, "H"],
    [0, 2, "H"],
    [1, 2, "H"],
    [3, 1, "W"],
  ],
  desk: [
    [0, 0, "W"],
    [1, 0, "W"],
    [1, 1, "C"],
    [3, 0, "K"],
  ],
  machinery: [
    [0, 0, "A"],
    [2, 0, "J"],
    [3, 0, "E"],
  ],
  freight: [
    [0, 0, "+"],
    [1, 0, "+"],
    [1, 1, "+"],
    [3, 2, "O"],
  ],
} satisfies Record<string, [number, number, ObjectId][]>;

export type Furniture = keyof typeof groups;

export function furnish(hall: RelayHall, origin: Point, group: Furniture) {
  for (const [dx, dy, id] of groups[group])
    hall.place({ x: origin.x + dx, y: origin.y + dy }, id);
}
