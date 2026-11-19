import { WorldObject, type ObjectId } from "./Objects.ts";
import { type Point } from "./geometry.ts";
import { tile, type Tile, type Glyph } from "./Tile.ts";

export const Width = 109,
  Height = 57;

export class RelayHall {
  revision = 0;
  exit = { x: 102, y: 42 };
  tiles = Array.from({ length: Width * Height }, (_, i) =>
    tile(i % Width, Math.floor(i / Width), "."),
  );

  constructor() {
    this.box(0, 0, Width, 1, "X");
    this.box(0, Height - 1, Width, 1, "X");
    this.box(0, 0, 1, Height, "X");
    this.box(Width - 1, 0, 1, Height, "X");
    this.box(54, 9, 1, 11, "X");

    for (const x of [15, 30, 44]) {
      this.box(x, 1, 1, 11);
      this.box(x, 17, 1, 11);
      this.box(x, 5, 1, 2, ".");
      this.box(x, 22, 1, 2, ".");
      this.box(x, 9, 1, 2, "=");
      this.box(x, 18, 1, 2, "=");
    }

    for (const x of [1, 16, 31, 45]) {
      this.box(x, 9, 6, 1);
      this.box(x + 4, 19, 5, 1);
      this.box(x + 3, 4, 3, 2, "+");
      this.box(x + 5, 23, 2, 2, "+");
    }

    for (const [x, y] of [
      [12, 17],
      [21, 12],
      [32, 20],
      [42, 16],
      [52, 9],
      [66, 17],
      [82, 13],
      [10, 37],
      [31, 42],
      [63, 48],
      [98, 39],
    ]) {
      this.box(x, y, 1, 1, "O");
    }
    this.box(11, 10, 2, 2, "+");
    this.box(18, 16, 3, 2, "+");
    this.box(27, 11, 2, 3, "+");
    this.box(35, 15, 3, 2, "+");
    this.box(47, 16, 2, 2, "+");

    for (const x of [58, 73, 88, 102]) {
      this.box(x, 1, 1, 26);
      for (const y of [6, 15, 23]) this.box(x, y, 1, 3, ".");
      this.box(x - 5, 10, 3, 2, "+");
      this.box(x - 7, 20, 6, 1);
      this.box(x, 11, 1, 2, "=");
    }

    for (const x of [1, 19, 37, 55, 73, 91]) {
      this.box(x, 28, 14, 1);
      this.box(x + 5, 33, 1, 7);
      this.box(x + 5, 45, 1, 11);
      this.box(x + 6, 36, 7, 1);
      this.box(x + 2, 47, 8, 1);
      this.box(x + 8, 40, 3, 2, "+");
      this.box(x + 12, 50, 3, 3, "+");
    }

    for (const [x, y] of [
      [7, 12],
      [13, 18],
      [24, 12],
      [38, 8],
      [47, 22],
      [50, 13],
      [62, 6],
      [69, 24],
      [80, 12],
      [96, 15],
      [103, 23],
      [8, 34],
      [18, 44],
      [34, 30],
      [39, 49],
      [51, 41],
      [64, 36],
      [72, 51],
      [86, 44],
      [96, 32],
      [103, 41],
    ]) {
      this.box(x, y, 1, 1, "L");
    }
  }

  private box(x: number, y: number, w: number, h: number, g: Glyph = "#") {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        this.tiles[j * Width + i] = tile(i, j, g);
      }
    }
  }

  contains(p: Point) {
    return p.x >= 0 && p.x < Width && p.y >= 0 && p.y < Height;
  }

  canMove(from: Point, to: Point) {
    if (!this.contains(to) || this.at(to).blocked) return false;
    return (
      !this.at({ x: to.x, y: from.y }).blocked ||
      !this.at({ x: from.x, y: to.y }).blocked
    );
  }

  place(p: Point, id: ObjectId) {
    if (!this.contains(p) || this.at(p).object || id === "X") return false;
    this.at(p).object = new WorldObject(id);
    this.revision++;
    return true;
  }

  setPower(p: Point, powered: boolean) {
    const object = this.at(p).object;
    if (!object?.definition.requiresElectricity || object.powered === powered)
      return;
    object.powered = powered;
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
  }

  destroy(p: Point) {
    const t = this.at(p);
    if (!t.object?.definition.destructible) return false;
    t.object = undefined;
    this.revision++;
    return true;
  }

  at(p: Point) {
    return this.tiles[p.y * Width + p.x];
  }

  clear(a: Point, b: Point) {
    return !this.obstruction(a, b);
  }

  intercepted(a: Point, b: Point, roll: number) {
    const cover = this.firstCover(a, b);
    if (cover && roll >= 1 - cover.projectileBlock) return cover;
  }

  firstCover(a: Point, b: Point) {
    const obstacle = this.obstruction(a, b, true);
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

  private obstruction(
    a: Point,
    b: Point,
    includeCover = false,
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
        if (
          includeCover
            ? across.solid && down.solid
            : across.opaque && down.opaque
        )
          return across;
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
      if (includeCover ? current.solid : current.opaque) return current;
      if (includeCover && current.cover && !this.touches(a, current))
        return current;
    }
  }
}
