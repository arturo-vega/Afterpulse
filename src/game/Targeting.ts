import { inView } from "../world/Viewport.ts";
import { distance, same, type Point } from "../world/geometry.ts";
import type { Game } from "./Game.ts";
import type { Human } from "./entities/Human.ts";
import type { Sentry } from "./entities/Sentry.ts";
import { Pulse } from "./entities/Pulse.ts";

const sentryRange = 21;

// keep the aim cursor and any moving target it follows in sync.
export class Targeting {
  private game: Game;
  private locked?: Sentry | Human;

  constructor(game: Game) {
    this.game = game;
  }

  get tracking() {
    return !!this.game.player.target && !!this.locked;
  }

  // check whether an upright target is visible along the preview path.
  private visible(enemy: Sentry | Human) {
    if ("friendly" in enemy && enemy.friendly) return false;
    if ("endurance" in enemy && (enemy.dead || enemy.endurance.collapsed))
      return false;

    if (
      !("hostile" in enemy && enemy.hostile) &&
      distance(this.game.player.position, enemy.position) > sentryRange
    )
      return false;

    if (!inView(this.game.player.position, enemy.position)) return false;
    if (!this.game.sight.sees(enemy.position)) return false;

    return (
      new Pulse(this.game, enemy.position, { preview: true }).impact === enemy
    );
  }

  // prefer a visible target unless the player is moving the cursor freely.
  select(direction?: Point, manual = false) {
    const { player, hall, enemies } = this.game;
    this.game.refreshSight();

    const origin = direction && player.target ? player.target : player.position;
    let nearest = Infinity;
    let chosen: Sentry | Human | undefined;

    if (!manual) {
      for (const enemy of direction
        ? [...enemies, ...this.game.humans]
        : [
            ...enemies,
            ...this.game.humans.filter(
              (h) =>
                h.hostile || h.name === "DJ" || this.game.rent?.isTarget(h),
            ),
          ]) {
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

    // keep the requested direction even when the shot will stop short.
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

  // follow a moving target or leave the cursor at its last known position.
  update() {
    const { player, enemies, humans } = this.game;
    if (!player.target || !this.locked) return;

    const removed = ![...enemies, ...humans].includes(this.locked);
    const down = "endurance" in this.locked && this.locked.endurance.collapsed;

    if (removed || !this.visible(this.locked)) {
      // release the lock without moving the reticle or seeking another target.
      this.locked = undefined;
      player.focus = 0;

      // losing sight of a moving actor still interrupts fire.
      if (!removed && !down) this.game.triggerHeld = false;

      return;
    }

    if (!same(player.target, this.locked.position))
      player.target = { ...this.locked.position };
  }
}
