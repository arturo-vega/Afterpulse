import { actorRadius } from "../Aim.ts";
import { same, type Point } from "../../world/geometry.ts";
import type { Game } from "../Game.ts";
import type { Player } from "./Player.ts";
import type { Sentry } from "./Sentry.ts";
import type { Human } from "./Human.ts";

type Direction = { dx: number; dy: number; rise: number };

type Impact =
  "floor" | "ceiling" | "tile" | "reticle" | "player" | Sentry | Human;

// trace a shot through the map for aiming previews and live collisions.
export class Pulse {
  readonly path: Point[] = [];
  readonly samples: (Point & { z: number })[] = [];
  readonly frames: number[] = [];
  readonly impact: Impact;

  private game: Game;
  private coverHit?: Point;
  private fixture?: Point;
  readonly shooter: Player;
  private visibleOnly: boolean;
  readonly origin: Point;
  private direction: Direction;
  private entries: number[] = [];
  private surfaceTime: number;

  private position(t: number) {
    return {
      x: this.origin.x + this.direction.dx * t,
      y: this.origin.y + this.direction.dy * t,
      z: this.direction.rise * t,
    };
  }

  private corners = new Map<number, [Point, Point]>();

  constructor(
    game: Game,
    target: Point,
    {
      coverHit,
      direction,
      preview,
      shooter = game.player,
      origin = shooter.position,
      visibleOnly = false,
      pellet = false,
      flight,
    }: {
      coverHit?: Point;
      direction?: Direction;
      preview?: boolean;
      origin?: Point;
      shooter?: Player;
      visibleOnly?: boolean;
      pellet?: boolean;
      flight?: boolean;
    } = {},
  ) {
    this.game = game;
    this.shooter = shooter;
    this.visibleOnly = visibleOnly;

    // a scattered throw can aim beyond the hull.
    const tile = game.hall.contains(target) ? game.hall.at(target) : undefined;
    this.coverHit = coverHit ?? (tile?.cover ? target : undefined);
    this.origin = { ...origin };

    // walkable lights only intercept shots deliberately aimed at them.
    if (tile?.object?.definition.lightSource) this.fixture = { ...target };

    this.direction = direction ?? {
      dx: target.x - this.origin.x,
      dy: target.y - this.origin.y,
      rise: 0,
    };

    const { dx, dy, rise } = this.direction;
    this.surfaceTime = rise ? 1 / Math.abs(rise) : Infinity;

    this.impact = this.travel(
      dx,
      dy,
      rise,
      preview ? target : undefined,
      flight,
      pellet ? 3 : 4,
    );
  }

  // spread individual pellet paths around a shared aim direction.
  static volley(
    game: Game,
    target: Point,
    direction: Direction,
    spacing: number,
    shooter: Player,
    coverHit?: Point,
  ) {
    const { dx, dy, rise } = direction;

    return [-2 * spacing, -spacing, 0, spacing, 2 * spacing].map(
      (offset) =>
        new Pulse(game, target, {
          flight: true,
          shooter,
          pellet: true,
          coverHit,
          direction: { dx: dx - dy * offset, dy: dy + dx * offset, rise },
        }),
    );
  }

  // test a path sample against cover and the actors currently on the tile.
  collision(index: number, checkSurface = true) {
    const point = this.path[index];
    const corner = this.corners.get(index);

    // never reveal an unseen corner through the free-aim cursor.
    const wall =
      corner &&
      (this.visibleOnly
        ? corner.find((p) => this.game.sight.knownSolid(p))
        : this.game.hall.cornerBlocker(...corner));

    if (wall) {
      this.samples[index] = this.position(this.entries[index]);
      return { point: { x: wall.x, y: wall.y }, impact: "tile" as const };
    }

    const tile = this.game.hall.at(point);

    const solid = this.visibleOnly
      ? this.game.sight.knownSolid(point)
      : tile.solid;

    if (solid || (tile.cover && this.coverHit && same(point, this.coverHit))) {
      this.samples[index] = this.position(this.entries[index]);
      return { point, impact: "tile" as const };
    }

    const { player, enemies, humans } = this.game;
    const actor =
      this.shooter !== player && same(player.position, point)
        ? "player"
        : (enemies.find((e) => same(e.position, point)) ??
          humans.find((h) => h !== this.shooter && same(h.position, point)));

    if (actor && (!this.visibleOnly || this.game.sight.sees(point))) {
      const { dx, dy, rise } = this.direction;
      const x = point.x - this.origin.x,
        y = point.y - this.origin.y;
      const speed2 = dx * dx + dy * dy + rise * rise;
      const along = x * dx + y * dy;
      const disc = along * along - speed2 * (x * x + y * y - actorRadius ** 2);

      if (disc >= 0) {
        const t = (along - Math.sqrt(disc)) / speed2;

        if (t >= this.entries[index] && t <= this.surfaceTime) {
          this.samples[index] = this.position(t);
          return { point, impact: actor } as const;
        }
      }
    }

    if (
      !actor &&
      this.fixture &&
      same(point, this.fixture) &&
      tile.object?.definition.lightSource
    )
      return { point, impact: "tile" as const };

    if (
      checkSurface &&
      index === this.path.length - 1 &&
      (this.impact === "floor" || this.impact === "ceiling")
    )
      return { point, impact: this.impact };
  }

  // record tile crossings and the frame in which each one occurs.
  private travel(
    dx: number,
    dy: number,
    rise: number,
    stop?: Point,
    flight = false,
    speed = 4,
  ): Impact {
    const origin = this.origin;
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

      if (Math.abs(height) >= 1) {
        if (!this.path.length) {
          this.path.push({ ...origin });
          this.entries.push(0);
          this.samples.push(this.position(this.surfaceTime));
          this.frames.push(0);
        }

        return rise < 0 ? "floor" : "ceiling";
      }

      // normalized directions can differ by a rounding error at exact corners.
      const corner = Math.abs(nextX - nextY) < 1e-10;

      if (corner) {
        const horizontal = { x: x + stepX, y };
        const vertical = { x, y: y + stepY };
        this.corners.set(this.path.length, [horizontal, vertical]);
      }

      if (corner || nextX === time) {
        x += stepX;
        crossedX++;
      }

      if (corner || nextY === time) {
        y += stepY;
        crossedY++;
      }

      const point = { x, y };
      if (!this.game.hall.contains(point)) return "reticle";

      this.path.push(point);
      this.entries.push(time);

      const exit = Math.min(
        (crossedX + 0.5) / Math.abs(dx),
        (crossedY + 0.5) / Math.abs(dy),
        this.surfaceTime,
      );

      this.samples.push(
        this.position(exit === this.surfaceTime ? exit : (time + exit) / 2),
      );

      if (flight) {
        // group crossings by distance so distant walls never change the speed
        const frame = Math.max(0, Math.ceil((time * length - 1) / speed));
        this.frames[frame] = this.path.length - 1;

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
