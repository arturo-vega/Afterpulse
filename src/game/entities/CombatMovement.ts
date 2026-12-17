import { distance, ray, type Point } from "../../world/geometry.ts";
import type { Game } from "../Game.ts";
import { ticksPerSecond } from "../timing.ts";

// stay put between independent two-second chances to change firing position.
export class CombatMovement {
  private nextRoll?: number;
  private path: Point[] = [];

  reset() {
    this.nextRoll = undefined;
    this.path = [];
  }

  // use short, unobstructed paths and recheck each stride as actors move.
  step(
    game: Game,
    position: Point,
    target: Point,
    range: number,
    ready: boolean,
  ) {
    const valid = (p: Point, from: Point) =>
      game.hall.canMove(from, p) &&
      !game.occupied(p) &&
      distance(p, target) <= range &&
      game.hall.clear(p, target);

    const interval = 2 * ticksPerSecond;
    this.nextRoll ??= game.tick + interval;

    if (game.tick >= this.nextRoll) {
      this.nextRoll = game.tick + interval;
      this.path = [];

      if (Math.random() < 0.5) {
        const choices: Point[][] = [];

        for (let y = position.y - 2; y <= position.y + 2; y++) {
          for (let x = position.x - 2; x <= position.x + 2; x++) {
            const path = ray(position, { x, y });
            if (
              path.length &&
              path.every((p, i) => valid(p, path[i - 1] ?? position))
            )
              choices.push(path);
          }
        }

        if (choices.length)
          this.path = choices[Math.floor(Math.random() * choices.length)];
      }
    }

    if (!ready || !this.path.length) return;
    const next = this.path.shift()!;
    if (valid(next, position)) return next;

    this.path = [];
  }
}
