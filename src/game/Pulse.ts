import { distance, same, type Point } from "../world/geometry.ts";
import type { Game } from "./Game.ts";
import type { Sentry } from "./Sentry.ts";

import type { Human } from "./Human.ts";

type Direction = { dx: number; dy: number; rise: number };

type Impact = "floor" | "ceiling" | "tile" | "reticle" | Sentry | Human;

export class Pulse {
  readonly path: Point[] = [];
  readonly samples: Point[] = [];
  readonly frames: number[] = [];
  readonly impact: Impact;
  private game: Game;
  private coverHit?: Point;
  private heights: number[] = [];
  private corners = new Map<number, [Point, Point]>();

  constructor(
    game: Game,
    target: Point,
    {
      coverHit,
      direction,
      preview,
      scattered,
      flight,
    }: {
      coverHit?: Point;
      direction?: Direction;
      preview?: boolean;
      scattered?: boolean;
      flight?: boolean;
    } = {},
  ) {
    this.game = game;
    this.coverHit =
      coverHit ?? (game.hall.at(target).cover ? target : undefined);
    const { dx, dy, rise } =
      direction ?? Pulse.aim(game.player.position, target, scattered);

    this.impact = this.travel(
      dx,
      dy,
      rise,
      preview ? target : undefined,
      flight,
      direction ? 3 : 4,
    );
  }

  static volley(
    game: Game,
    target: Point,
    scattered: boolean,
    coverHit?: Point,
  ) {
    const { dx, dy, rise } = Pulse.aim(game.player.position, target, scattered);
    return [-0.24, -0.12, 0, 0.12, 0.24].map(
      (offset) =>
        new Pulse(game, target, {
          flight: true,
          coverHit,
          direction: { dx: dx - dy * offset, dy: dy + dx * offset, rise },
        }),
    );
  }

  private static aim(
    origin: Point,
    target: Point,
    scattered = false,
  ): Direction {
    let dx = target.x - origin.x;
    let dy = target.y - origin.y;
    let rise = 0;

    if (scattered && (dx || dy)) {
      const side = Math.random();
      if (side < 0.5) {
        rise = side < 0.25 ? -0.8 : 0.8;
      } else {
        const offset =
          ((side < 0.75 ? -1 : 1) * 1.5) / distance(origin, target);
        [dx, dy] = [dx - dy * offset, dy + dx * offset];
      }
    }

    return { dx, dy, rise };
  }

  collision(index: number, checkSurface = true) {
    const point = this.path[index];
    const corner = this.corners.get(index);
    if (corner && corner.every((p) => this.game.hall.at(p).solid))
      return { point: corner[0], impact: "tile" as const };

    const tile = this.game.hall.at(point);
    if (
      tile.solid ||
      (tile.cover && this.coverHit && same(point, this.coverHit))
    )
      return { point, impact: "tile" as const };
    if (Math.abs(this.heights[index]) < 0.4) {
      const enemy = this.game.enemies.find((e) => same(e.position, point));
      if (enemy) return { point, impact: enemy };
      const human = this.game.humans.find((h) => same(h.position, point));
      if (human) return { point, impact: human };
    }

    if (
      checkSurface &&
      index === this.path.length - 1 &&
      (this.impact === "floor" || this.impact === "ceiling")
    )
      return { point, impact: this.impact };
  }

  private travel(
    dx: number,
    dy: number,
    rise: number,
    stop?: Point,
    flight = false,
    speed = 4,
  ): Impact {
    const origin = this.game.player.position;
    let { x, y } = origin;
    if (!dx && !dy) return "reticle";

    // follow tile boundaries past the cursor, keeping height in room units
    const length = Math.hypot(dx, dy);
    const stepX = Math.sign(dx);
    const stepY = Math.sign(dy);
    let crossedX = 0;
    let crossedY = 0;

    while (true) {
      const nextX = (crossedX + 0.5) / Math.abs(dx);
      const nextY = (crossedY + 0.5) / Math.abs(dy);
      const time = Math.min(nextX, nextY);
      const height = rise * time;
      if (height <= -1) return "floor";
      if (height >= 1) return "ceiling";

      if (nextX === nextY) {
        const horizontal = { x: x + stepX, y };
        const vertical = { x, y: y + stepY };
        this.corners.set(this.path.length, [horizontal, vertical]);
      }

      if (nextX === time) {
        x += stepX;
        crossedX++;
      }
      if (nextY === time) {
        y += stepY;
        crossedY++;
      }

      const point = { x, y };
      if (!this.game.hall.contains(point)) return "reticle";
      this.path.push(point);
      this.heights.push(height);
      if (flight) {
        // group crossings by distance so distant walls never change the speed
        const frame = Math.max(0, Math.ceil((time * length - 1) / speed));
        this.frames[frame] = this.path.length - 1;
        // keep the visual sample on the ray inside the crossed tile
        const leave = Math.min(
          (crossedX + 0.5) / Math.abs(dx),
          (crossedY + 0.5) / Math.abs(dy),
        );
        const middle = (time + leave) / 2;
        this.samples.push({
          x: origin.x + dx * middle,
          y: origin.y + dy * middle,
        });
        if (
          this.game.hall.at(point).object?.definition.destructible === false &&
          this.game.hall.at(point).solid
        )
          return "tile";
        continue;
      }

      const hit = this.collision(this.path.length - 1, false);
      if (hit) {
        this.path[this.path.length - 1] = hit.point;
        return hit.impact;
      }

      if (stop && same(point, stop)) return "reticle";
    }
  }
}
