import type { Game } from "../Game.ts";
import { Human } from "../entities/Human.ts";
import { ticksPerSecond } from "../timing.ts";
import type { RelayHall } from "../../world/RelayHall.ts";
import type { Tile } from "../../world/Tile.ts";
import type { Point } from "../../world/geometry.ts";

export interface Assignment {
  side: "Security" | "Rebel";
  post: Point;
  blood?: (tile: Tile, amount: number) => void;
}

export const rotunda = { x: 54, y: 28 };
export const barracks = [3, 92];
export const sideRooms = [25, 40, 54, 68, 83];

// both battles share the same bystanders and supplies.
export function placeCivilians(game: Game) {
  for (const [x, y] of [
    [26, 7],
    [69, 7],
    [40, 50],
    [83, 50],
  ])
    game.humans.push(new Human(game.hall, { x, y }, "Civillian"));
}

// connect opposing barracks through a rotunda, with two flanking routes.
export function conflictLayout(hall: RelayHall) {
  hall.box(1, 1, 107, 55, "X");
  hall.exit = { x: 54, y: 52 };
  hall.box(11, 23, 87, 11, ".");

  for (let dy = -12; dy <= 12; dy++) {
    const radius = Math.floor(Math.sqrt(144 - dy * dy));
    hall.box(rotunda.x - radius, rotunda.y + dy, 2 * radius + 1, 1, ".");
  }

  for (const x of barracks) {
    hall.box(x, 19, 14, 19, ".");
    hall.box(x + 6, 28, 1, 1, "L");

    for (const y of [20, 36]) {
      hall.box(x + 2, y, 4, 1, "H");
      hall.box(x + 9, y, 2, 1, "K");
    }
  }

  // leave the center lanes clear and give the perimeter intermittent cover.
  for (const x of [26, 38, 70, 82]) {
    hall.box(x, 28, 1, 1, "L");
    for (const y of [24, 32]) hall.box(x - 1, y, 3, 1, "+");
  }

  for (const north of [true, false]) {
    const corridor = north ? 12 : 42;
    const room = north ? 3 : 46;
    hall.box(20, corridor, 69, 3, ".");

    for (const x of [21, 54, 87]) {
      hall.box(x - 1, north ? 14 : 33, 3, 10, ".");
      hall.box(x, corridor + 1, 1, 1, "L");
    }

    for (const x of sideRooms) {
      hall.box(x - 5, room, 11, 8, ".");
      hall.box(x, north ? 11 : 45, 1, 1, x === 54 ? "." : "D");
      hall.box(x - 4, room + 1, 1, 1, "L");
      hall.box(x + 4, room + 2, 1, 2, "K");
      if (x === 40 || x === 68) {
        hall.box(x - 3, room + 2, 1, 4, "H");
        hall.box(x + 2, room + 5, 2, 1, "H");
      } else {
        hall.box(x - 3, room + 4, 2, 1, "T");
        hall.box(x - 2, room + 3, 1, 1, "C");
      }
    }
  }

  for (const y of [21, 35]) {
    hall.box(54, y, 1, 1, "L");
    for (const x of [48, 59]) hall.box(x, y, 2, 1, "+");
  }

  // overlapping floor lights cover the rotunda independently of ship power.
  for (let dy = -10; dy <= 10; dy += 5) {
    for (let dx = -10; dx <= 10; dx += 5) {
      if (Math.hypot(dx, dy) <= 12) hall.box(54 + dx, 28 + dy, 1, 1, "F");
    }
  }

  for (const y of [20, 36]) {
    for (const x of [46, 62]) hall.box(x, y, 1, 1, "F");
  }
}

// track only this battle's ground objects and blood, even on shared tiles.
export class Conflict {
  private remains = new WeakSet<object>();
  private stains = new Map<Tile, number>();

  constructor(game: Game) {
    game.player.position = { x: 54, y: 49 };
    placeCivilians(game);

    this.reinforce(game);
    game.log("Security holds the west. Rebels approach from the east.");
    game.log("Reinforcements every 30 seconds. Exit to the south.");
  }

  // pick distinct, walkable rally points in each team's half of the rotunda.
  reinforce(game: Game) {
    if (game.tick % (30 * ticksPerSecond)) return;

    for (const side of ["Security", "Rebel"] as const) {
      const west = side === "Security";
      const team = game.humans.filter(
        (h) => h.assignment?.side === side && !h.dead,
      );
      if (team.length >= 5) continue;

      const claimed = new Set(
        team.map((h) => game.hall.at(h.assignment!.post)),
      );
      const posts = game.hall.tiles.filter(
        (t) =>
          !t.blocked &&
          (west ? t.x < 54 : t.x > 54) &&
          Math.hypot(t.x - 54, t.y - 28) <= 12 &&
          !claimed.has(t) &&
          !game.occupied(t),
      );

      let needed = 5 - team.length;
      for (let offset = 7; offset <= 14; offset++) {
        for (const y of [28, 26, 30, 24, 32]) {
          if (!needed || !posts.length) break;
          const position = { x: west ? offset : 108 - offset, y };
          if (game.occupied(position) || game.hall.at(position).blocked)
            continue;

          const [{ x, y: postY }] = posts.splice(
            Math.floor(Math.random() * posts.length),
            1,
          );
          game.humans.push(
            new Human(game.hall, position, {
              side,
              post: { x, y: postY },
              blood: this.blood,
            }),
          );
          needed--;
        }
      }
    }
  }

  // use ground entry identity so looting and dropping an item releases it.
  track(entries: object[], entry: object, limit: number) {
    this.remains.add(entry);
    const owned = entries.filter((e) => this.remains.has(e));
    if (owned.length > limit) entries.splice(entries.indexOf(owned[0]), 1);
  }

  owns(entry: object) {
    return this.remains.has(entry);
  }

  // updating a pool preserves its original position in the cleanup order.
  readonly blood = (tile: Tile, amount: number) => {
    this.stains.set(tile, (this.stains.get(tile) ?? 0) + amount);
    if (this.stains.size <= 70) return;

    const [oldest, contribution] = this.stains.entries().next().value!;
    this.stains.delete(oldest);
    const left = oldest.amount("blood") - contribution;

    if (left > 1e-9) oldest.stains?.set("blood", left);
    else oldest.stains?.delete("blood");
  };
}
