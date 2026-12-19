import { Human } from "./entities/Human.ts";
import type { Game } from "./Game.ts";
import { distance, same, type Point } from "../world/geometry.ts";

// attach only to hostile scenarios. each guard walks its corridor in both directions.
export class Security {
  private deaths = 0;
  private patrols = new WeakMap<
    Human,
    { index: number; step: number; row?: number }
  >();
  private route: Point[];
  private arrivals: Point[];

  constructor(route: Point[], arrivals: Point[]) {
    this.route = route;
    this.arrivals = arrivals;
  }

  get level() {
    return this.deaths >= 16 ? "high" : this.deaths >= 6 ? "medium" : "low";
  }

  // resolve a whole tick of casualties before adding the reinforcement wave.
  casualties(game: Game, count: number) {
    const before = this.level;
    this.deaths += count;
    if (before === this.level) return;

    game.log("Security raised to " + this.level + ".");
    if (this.level !== "high") return;

    let remaining = 12;
    for (const { x, y } of this.arrivals) {
      const p = { x, y };
      if (
        game.hall.at(p).blocked ||
        same(p, game.hall.exit) ||
        game.occupied(p)
      )
        continue;

      game.humans.push(new Human(game.hall, p, true));
      if (!--remaining) break;
    }

    game.log("Reinforcements arriving at the docks.");
  }

  // resume the same circuit after combat or investigation.
  destination(guard: Human, post: Point) {
    if (this.level === "low") return post;

    let patrol = this.patrols.get(guard);
    if (!patrol) {
      const index = this.route.reduce(
        (best, p, i) =>
          Math.abs(p.x - post.x) < Math.abs(this.route[best].x - post.x)
            ? i
            : best,
        0,
      );
      const row =
        Math.abs(post.y - this.route[index].y) > 8 ? post.y : undefined;
      patrol = { index, step: post.x < this.route[index].x ? 1 : -1, row };
      this.patrols.set(guard, patrol);
    }

    const waypoint = (index: number) => ({
      x: this.route[index].x,
      y: patrol.row ?? this.route[index].y,
    });

    if (distance(guard.position, waypoint(patrol.index)) <= 3) {
      if (!this.route[patrol.index + patrol.step]) patrol.step *= -1;
      patrol.index += patrol.step;
    }

    return waypoint(patrol.index);
  }
}
