import { relayLayout } from "../game/levels/Layouts.ts";
import { objects, WorldObject, type ObjectId } from "./Objects.ts";
import { type Point } from "./geometry.ts";
import { tile, type Tile, type Glyph } from "./Tile.ts";

export const Width = 109,
  Height = 57;

// own the level grid and its movement, visibility, and collision rules.
export class RelayHall {
  readonly pulsingLamps = new Set<Tile>();
  revision = 0;
  acousticRevision = 0;
  exit = { x: 102, y: 42 };

  tiles = Array.from({ length: Width * Height }, (_, i) =>
    tile(i % Width, Math.floor(i / Width), "."),
  );

  constructor(layout: (hall: RelayHall) => void = relayLayout) {
    this.box(0, 0, Width, 1, "X");
    this.box(0, Height - 1, Width, 1, "X");
    this.box(0, 0, 1, Height, "X");
    this.box(Width - 1, 0, 1, Height, "X");
    layout(this);
    this.markExterior();

    for (const tile of this.tiles)
      if (tile.object?.definition.pulsing) this.pulsingLamps.add(tile);
  }

  // only shell connected to the outside can be vacuum. keep the hull skin,
  // including diagonal neighbors, around every deck and interior partition.
  private markExterior() {
    const exterior = new Set<Tile>();

    for (const t of this.tiles)
      if (
        (t.x === 0 || t.y === 0 || t.x === Width - 1 || t.y === Height - 1) &&
        t.glyph === "X"
      )
        exterior.add(t);

    const empty: Tile[] = [];

    for (const t of exterior) {
      let skin = false;

      for (
        let y = Math.max(0, t.y - 1);
        y <= Math.min(Height - 1, t.y + 1);
        y++
      )
        for (
          let x = Math.max(0, t.x - 1);
          x <= Math.min(Width - 1, t.x + 1);
          x++
        ) {
          const neighbor = this.tiles[y * Width + x];
          if (neighbor.glyph !== "X") {
            if (neighbor.object?.definition !== objects.reinforced) skin = true;
          } else if (x === t.x || y === t.y) exterior.add(neighbor);
        }

      if (!skin) empty.push(t);
    }

    for (const t of empty) {
      t.object = undefined;
      t.floor = { glyph: " ", material: "vacuum" };
    }
  }

  // fill a rectangular section of the map during level construction.
  box(x: number, y: number, w: number, h: number, g: Glyph = "#") {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        this.tiles[j * Width + i] = tile(i, j, g);
      }
    }
  }

  contains(p: Point) {
    return p.x >= 0 && p.x < Width && p.y >= 0 && p.y < Height;
  }

  // check the destination and both sides of a diagonal crossing.
  canMove(from: Point, to: Point, opensDoors = false) {
    if (!this.contains(to)) return false;

    const tile = this.at(to);
    if (tile.blocked && !(opensDoors && tile.object?.definition.door))
      return false;
    if (from.x === to.x || from.y === to.y) return true;

    return (
      !this.at({ x: to.x, y: from.y }).blocked ||
      !this.at({ x: from.x, y: to.y }).blocked
    );
  }

  place(p: Point, id: ObjectId) {
    if (
      !this.contains(p) ||
      this.at(p).vacuum ||
      this.at(p).object ||
      id === "X"
    )
      return false;

    this.at(p).object = new WorldObject(id);

    if (this.at(p).object?.definition.pulsing)
      this.pulsingLamps.add(this.at(p));

    this.acousticRevision++;
    this.revision++;

    return true;
  }

  // invalidate sight and sound paths when a door changes state.
  setDoor(p: Point, open: boolean) {
    const door = this.at(p).object;
    if (!door?.definition.door || door.open === open) return false;

    door.open = open;
    this.revision++;
    this.acousticRevision++;

    return true;
  }

  setPower(p: Point, powered: boolean) {
    const object = this.at(p).object;
    if (!object?.definition.requiresElectricity || object.powered === powered)
      return;

    object.powered = powered;

    if (object.definition.speaker) this.acousticRevision++;

    this.revision++;
  }

  damage(p: Point, amount = 1) {
    const object = this.at(p).object;
    if (!object?.definition.destructible || amount <= 0) return;

    object.hp = Math.max(0, object.hp - amount);

    if (!object.hp) {
      this.destroy(p);
      return object.definition;
    }

    if (object.definition.lightSource) this.revision++;
    if (object.definition.speaker) this.acousticRevision++;
  }

  destroy(p: Point) {
    const t = this.at(p);
    if (!t.object?.definition.destructible) return false;

    this.pulsingLamps.delete(t);
    t.object = undefined;
    this.acousticRevision++;
    this.revision++;

    return true;
  }

  at(p: Point) {
    return this.tiles[p.y * Width + p.x];
  }

  clear(a: Point, b: Point) {
    return !this.obstruction(a, b);
  }

  // let transparent barriers stop projectiles without casting shadows.
  visibleBetween(a: Point, b: Point) {
    return !this.obstruction(a, b, "vision");
  }

  intercepted(a: Point, b: Point, roll: number) {
    const cover = this.firstCover(a, b);
    if (cover && roll >= 1 - cover.projectileBlock) return cover;
  }

  firstCover(a: Point, b: Point) {
    const obstacle = this.obstruction(a, b, "cover");
    if (obstacle?.cover) return obstacle;
  }

  private touches(origin: Point, start: Tile) {
    const group = new Set([start]);

    for (const t of group) {
      if (Math.max(Math.abs(t.x - origin.x), Math.abs(t.y - origin.y)) <= 1)
        return true;

      for (const offset of [-1, 1, -Width, Width]) {
        const next = this.tiles[t.y * Width + t.x + offset];
        if (next?.cover) group.add(next);
      }
    }

    return false;
  }

  // a line grazing either solid face cannot pass through the corner.
  cornerBlocker(a: Point, b: Point) {
    const first = this.at(a);
    if (first.solid) return first;

    const second = this.at(b);
    if (second.solid) return second;
  }

  // walk tile boundaries until a blocking surface interrupts the line.
  private obstruction(
    a: Point,
    b: Point,
    mode: "vision" | "cover" | "solid" = "solid",
  ): Tile | undefined {
    let { x, y } = a;
    const dx = Math.abs(b.x - x),
      dy = Math.abs(b.y - y);
    const sx = Math.sign(b.x - x),
      sy = Math.sign(b.y - y);
    let ix = 0,
      iy = 0;

    // compare boundary crossings without allocating a ray for each tile
    while (ix < dx || iy < dy) {
      const nextX = (2 * ix + 1) * dy;
      const nextY = (2 * iy + 1) * dx;

      if (nextX === nextY) {
        const across = this.tiles[y * Width + x + sx];
        const down = this.tiles[(y + sy) * Width + x];

        if (mode === "vision") {
          if (across.opaque) return across;
          if (down.opaque) return down;
        } else {
          const blocker = this.cornerBlocker(across, down);
          if (blocker) return blocker;
        }
      }

      if (nextX <= nextY) {
        x += sx;
        ix++;
      }

      if (nextY <= nextX) {
        y += sy;
        iy++;
      }

      if (x === b.x && y === b.y) return;

      const current = this.tiles[y * Width + x];
      if (mode === "vision" ? current.opaque : current.solid) return current;
      if (mode === "cover" && current.cover && !this.touches(a, current))
        return current;
    }
  }
}
