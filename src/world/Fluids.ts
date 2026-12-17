import type { Tile } from "./Tile.ts";
import type { Point } from "./geometry.ts";
import type { RelayHall } from "./RelayHall.ts";

export interface Palette {
  pool: string;
  center: string;
  drop: string;
  speck: string;
}

export const fluids = {
  blood: {
    pool: "#60151d",
    center: "#d63540",
    drop: "#bc2530",
    speck: "#991923",
  },
  oil: {
    pool: "#111326",
    center: "#827da9",
    drop: "#485678",
    speck: "#414661",
  },
  ichor: {
    pool: "#315710",
    center: "#c1fc49",
    drop: "#86cd26",
    speck: "#5d9518",
  },
  bile: {
    pool: "#625013",
    center: "#edb431",
    drop: "#bb8423",
    speck: "#91651b",
  },
} satisfies Record<string, Palette>;

export type Fluid = keyof typeof fluids;
export type Stains = ReadonlyMap<Fluid, number>;

type BloodTracker = (tile: Tile, amount: number) => void;

export interface FluidSource {
  onBlood?: BloodTracker;
  position: Point;
  fluid?: Fluid;
  leakRate: number;
  dripDelay?: number;
}

// space out wound drips while allowing other leaks to mark every step.
export function leaveTrail(hall: RelayHall, source: FluidSource, from?: Point) {
  const { fluid, position, leakRate } = source;
  if (!fluid || leakRate <= 0) return;

  if (source.dripDelay !== undefined) {
    if (source.dripDelay) return;

    source.dripDelay = 14 + Math.floor(Math.random() * 10);

    hall
      .at(from ?? position)
      .spill(fluid, from ? 0.6 : Math.max(0.5, leakRate / 12), source.onBlood);

    return;
  }

  if (!from) return hall.at(position).spill(fluid, leakRate / 200);

  hall.at(from).spill(fluid, 1);
  hall.at(position).spill(fluid, 1);
}

// spread impact stains in a narrow fan beyond the target.
export function splatter(
  hall: RelayHall,
  origin: Point,
  point: Point,
  fluid: Fluid,
  reach: number,
  onBlood?: BloodTracker,
) {
  hall.at(point).spill(fluid, 2, onBlood);

  const dx = point.x - origin.x,
    dy = point.y - origin.y;
  const length = Math.hypot(dx, dy);
  if (!length || Math.random() >= 0.45) return;

  for (const offset of [0, Math.random() * 0.85 - 0.425]) {
    const n = offset === 0 ? reach : Math.ceil(reach * 0.7);

    for (let i = 1; i <= n; i++) {
      const p = {
        x: point.x + Math.round((i * (dx - dy * offset)) / length),
        y: point.y + Math.round((i * (dy + dx * offset)) / length),
      };

      if (!hall.contains(p) || hall.at(p).solid || !hall.clear(point, p)) break;

      hall.at(p).spill(fluid, 1.5 / i, onBlood);
    }
  }
}

// scatter a dense stain around a destroyed body within sight of the impact.
export function gore(
  hall: RelayHall,
  center: Point,
  fluid: Fluid,
  onBlood?: BloodTracker,
) {
  for (let y = center.y - 3; y <= center.y + 3; y++)
    for (let x = center.x - 3; x <= center.x + 3; x++) {
      const p = { x, y };
      const range = Math.hypot(x - center.x, y - center.y);

      if (
        range > 3 ||
        !hall.contains(p) ||
        hall.at(p).solid ||
        !hall.clear(center, p)
      )
        continue;

      if (range > 1.5 && Math.random() > 0.55) continue;

      hall
        .at(p)
        .spill(
          fluid,
          range === 0 ? 24 : (3 + Math.random() * 6) / range,
          onBlood,
        );
    }
}
