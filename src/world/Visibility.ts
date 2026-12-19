import { panelPhase } from "../game/levels/Layouts.ts";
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

// track current light and sight separately from remembered terrain.
export class Visibility {
  private hall: RelayHall;
  private base = new Uint8Array(Width * Height);
  private ambient = this.base.slice();
  private light = this.base.slice();
  private emergency = this.base.slice();
  private glow = this.base.slice();

  private visible = new Uint8Array(Width * Height);
  private rememberedSolid = new Uint8Array(Width * Height);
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

  emergencyAt(p: Point) {
    const i = index(p);
    return (
      this.emergency[i] > 0 &&
      this.emergency[i] >= this.light[i] &&
      !this.glow[i]
    );
  }

  highlight(p: Point) {
    return this.glow[index(p)];
  }

  // check a second observer without changing the player's exploration memory.
  visibleFrom(origin: Point, point: Point) {
    return (
      distance(origin, point) <= reach[this.level(point)] &&
      this.hall.visibleBetween(origin, point)
    );
  }

  sees(p: Point) {
    return !!this.visible[index(p)];
  }

  // aim previews use the last observed state of walls and doors.
  knownSolid(p: Point) {
    return !!this.rememberedSolid[index(p)];
  }

  rememberedStains(p: Point) {
    return this.stainMemory.get(index(p));
  }

  remembered(p: Point) {
    return this.memory.get(index(p));
  }

  // keep a temporary light source active until its expiry tick.
  flash(points: Point[], radius: number, until: number) {
    this.flashes.push({
      points: points.map(({ x, y }) => ({ x, y })),
      radius,
      until,
    });

    this.observer = undefined;
  }

  // refresh lighting and record the tiles the player can currently see.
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
      this.emergency.fill(0);

      for (const lamp of this.hall.tiles) {
        const light = lamp.object?.light;
        if (!light) continue;

        if (lamp.object?.powered) this.shine(this.base, lamp, light.radius);
        else this.shine(this.emergency, lamp, light.radius, 2);
      }
    }

    if (changed || beat !== this.beat) {
      this.ambient.set(this.base);

      if (this.hasPanels) {
        for (const tile of this.hall.tiles) {
          if (tile.floor.material !== "light panel") continue;

          const i = index(tile);

          this.ambient[i] = Math.max(
            this.ambient[i],
            panelPhase(tile.x, tile.y, tick) + 1,
          );
        }
      }

      this.spill(this.ambient);
    }

    this.beat = beat;
    this.observer = { ...origin };
    this.flashes = this.flashes.filter((f) => f.until >= tick);
    this.glow.fill(0);

    for (const flash of this.flashes) {
      for (const point of flash.points)
        this.shine(this.glow, point, flash.radius);
    }

    if (this.flashes.length) this.spill(this.glow);

    for (const tile of this.hall.tiles) {
      const i = index(tile);
      this.light[i] = Math.max(
        this.ambient[i],
        this.glow[i],
        this.emergency[i],
      );

      if (!this.visibleFrom(origin, tile)) {
        if (this.visible[i] && tile.stains)
          this.stainMemory.set(i, new Map(tile.stains));

        this.visible[i] = 0;
        continue;
      }

      this.visible[i] = 1;
      this.rememberedSolid[i] = Number(tile.solid);
      this.memory.set(i, this.symbol(tile));
    }
  }

  symbol(tile: Tile) {
    if (same(tile, this.hall.exit)) return ">";
    if (tile.object?.definition.lightSource && !tile.object.light) return "-";
    return tile.glyph;
  }

  private spill(buffer: Uint8Array) {
    // descending passes let newly lit tiles carry the next, weaker level.
    for (let level = levels.length - 1; level >= 2; level--) {
      for (const source of this.hall.tiles) {
        if (buffer[index(source)] !== level || source.opaque) continue;

        for (
          let y = Math.max(0, source.y - 1);
          y <= Math.min(Height - 1, source.y + 1);
          y++
        ) {
          for (
            let x = Math.max(0, source.x - 1);
            x <= Math.min(Width - 1, source.x + 1);
            x++
          ) {
            const i = y * Width + x;
            if (buffer[i] >= level - 1) continue;
            if (this.hall.visibleBetween(source, this.hall.tiles[i]))
              buffer[i] = level - 1;
          }
        }
      }
    }
  }

  // trace light from a source through the surrounding terrain.
  private shine(
    buffer: Uint8Array,
    source: Point,
    radius: number,
    brightness = 4,
  ) {
    // an impact can light the wall itself without shining through its back.
    if (this.hall.at(source).solid && buffer === this.glow) {
      buffer[index(source)] = 4;
      return;
    }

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
        const level =
          brightness - Math.floor((brightness * distance(source, p)) / radius);
        if (level <= buffer[index(p)] || !this.hall.visibleBetween(source, p))
          continue;

        buffer[index(p)] = level;
      }
    }
  }
}
