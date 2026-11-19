import { inView } from "../world/Viewport.ts";
import { distance, same, type Point } from "../world/geometry.ts";
import type { Game } from "./Game.ts";
import type { Sentry } from "./Sentry.ts";
import { Pulse } from "./Pulse.ts";

const range = 21;

export class Targeting {
  private game: Game;
  private locked?: Sentry;

  constructor(game: Game) {
    this.game = game;
  }

  get tracking() {
    return !!this.game.player.target && !!this.locked;
  }

  private visible(enemy: Sentry) {
    if (distance(this.game.player.position, enemy.position) > range)
      return false;

    if (!inView(this.game.player.position, enemy.position)) return false;
    if (!this.game.sight.sees(enemy.position)) return false;
    return (
      new Pulse(this.game, enemy.position, { preview: true }).impact === enemy
    );
  }

  select(direction?: Point, manual = false) {
    const { player, hall, enemies } = this.game;
    this.game.refreshSight();
    const origin = direction && player.target ? player.target : player.position;
    let nearest = Infinity;
    let chosen: Sentry | undefined;

    if (!manual) {
      for (const enemy of enemies) {
        const d = distance(origin, enemy.position);
        if (!d || d >= nearest) continue;
        if (direction && !this.inDirection(origin, enemy.position, direction))
          continue;
        if (!this.visible(enemy)) continue;

        chosen = enemy;
        nearest = d;
      }
    }

    const fallback = direction
      ? { x: origin.x + direction.x, y: origin.y + direction.y }
      : player.position;
    if (!chosen && !hall.contains(fallback)) return;

    if (!chosen && !inView(player.position, fallback)) return;
    this.locked = chosen;
    player.target = { ...(chosen?.position ?? fallback) };
    player.focus = 0;
  }

  private inDirection(from: Point, to: Point, direction: Point) {
    const x = to.x - from.x;
    const y = to.y - from.y;
    const forward = x * direction.x + y * direction.y;
    const sideways = x * direction.y - y * direction.x;

    return forward >= Math.abs(sideways);
  }

  update() {
    const { player, enemies } = this.game;
    if (!player.target || !this.locked) return;

    if (!enemies.includes(this.locked) || !this.visible(this.locked)) {
      this.locked = undefined;
      player.target = { ...player.position };
      player.focus = 0;
      return;
    }

    if (!same(player.target, this.locked.position))
      player.target = { ...this.locked.position };
  }
}
