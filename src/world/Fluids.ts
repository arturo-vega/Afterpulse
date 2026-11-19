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

export interface FluidSource {
  position: Point;
  fluid?: Fluid;
  leakRate: number;
}

export function leaveTrail(hall: RelayHall, source: FluidSource, from?: Point) {
  const { fluid, position, leakRate } = source;
  if (!fluid || leakRate <= 0) return;
  if (!from) return hall.at(position).spill(fluid, leakRate / 200);

  hall.at(from).spill(fluid, 1);
  hall.at(position).spill(fluid, 1);
}
