import { panelPhase } from "./Layouts.ts";
import type { Stains } from "./Fluids.ts";
import { distance, same, type Point } from "./geometry.ts";
import { Height, Width, type RelayHall } from "./RelayHall.ts";
import type { Tile } from "./Tile.ts";

export const levels = [
  "PITCH BLACK",
  "DARK",
  "DIM",
  "PARTIALLY LIT",
  "FULLY LIT",
];
const reach = [2, 5, 10, Infinity, Infinity];
const index = (p: Point) => p.y * Width + p.x;

export class Visibility {
  private hall: RelayHall;
  private base = new Uint8Array(Width * Height);
  private light = this.base.slice();
  private glow = this.base.slice();
  private visible = new Uint8Array(Width * Height);
  private memory = new Map<number, string>();
  private stainMemory = new Map<number, Stains>();
  private hasPanels: boolean;
  private beat = -1;
  private observer?: Point;
  private revision = -1;
  private flashes: { points: Point[]; radius: number; until: number }[] = [];

  constructor(hall: RelayHall) {
    this.hall = hall;
    this.hasPanels = hall.tiles.some((t) => t.floor.material === "light panel");
  }

  level(p: Point) {
    return this.light[index(p)];
  }

  highlight(p: Point) {
    return this.glow[index(p)];
  }

  sees(p: Point) {
    return !!this.visible[index(p)];
  }

  rememberedStains(p: Point) {
    return this.stainMemory.get(index(p));
  }

  remembered(p: Point) {
    return this.memory.get(index(p));
  }

  flash(points: Point[], radius: number, until: number) {
    this.flashes.push({
      points: points.map(({ x, y }) => ({ x, y })),
      radius,
      until,
    });
    this.observer = undefined;
  }

  update(origin: Point, tick: number) {
    const changed = this.revision !== this.hall.revision;
    const expired = this.flashes.some((f) => f.until < tick);
    const beat = this.hasPanels ? Math.floor(tick / 12) : 0;
    if (
      this.beat === beat &&
      !changed &&
      !expired &&
      this.observer &&
      same(origin, this.observer)
    )
      return;

    if (changed) {
      this.revision = this.hall.revision;
      this.base.fill(0);
      for (const lamp of this.hall.tiles) {
        const light = lamp.object?.light;
        if (light) this.shine(this.base, lamp, light.radius);
      }
    }

    this.beat = beat;
    this.observer = { ...origin };
    this.flashes = this.flashes.filter((f) => f.until >= tick);
    this.glow.fill(0);
    for (const flash of this.flashes) {
      for (const point of flash.points)
        this.shine(this.glow, point, flash.radius);
    }

    for (const tile of this.hall.tiles) {
      const i = index(tile);
      const panel =
        tile.floor.material === "light panel"
          ? panelPhase(tile.x, tile.y, tick) + 1
          : 0;
      this.light[i] = Math.max(this.base[i], this.glow[i], panel);
      if (
        distance(origin, tile) > reach[this.level(tile)] ||
        !this.hall.clear(origin, tile)
      ) {
        if (this.visible[i] && tile.stains)
          this.stainMemory.set(i, new Map(tile.stains));
        this.visible[i] = 0;
        continue;
      }

      this.visible[index(tile)] = 1;
      this.memory.set(index(tile), this.symbol(tile));
    }
  }

  symbol(tile: Tile) {
    if (same(tile, this.hall.exit)) return ">";
    if (tile.object?.definition.lightSource && !tile.object.light) return "-";
    return tile.glyph;
  }

  private shine(buffer: Uint8Array, source: Point, radius: number) {
    for (
      let y = Math.max(0, source.y - radius);
      y <= Math.min(Height - 1, source.y + radius);
      y++
    ) {
      for (
        let x = Math.max(0, source.x - radius);
        x <= Math.min(Width - 1, source.x + radius);
        x++
      ) {
        const p = { x, y };
        const level = 4 - Math.floor((4 * distance(source, p)) / radius);
        if (level <= buffer[index(p)] || !this.hall.clear(source, p)) continue;
        buffer[index(p)] = level;
      }
    }
  }
}
