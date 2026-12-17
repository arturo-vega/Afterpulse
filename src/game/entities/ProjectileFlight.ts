import { defaultRound, type Ballistics } from "../items/catalog.ts";
import type { Point } from "../../world/geometry.ts";
import type { Pulse } from "./Pulse.ts";

// track a moving shot from its first visible frame through impact.
export class ProjectileFlight {
  private pulse: Pulse;
  private start: number;

  private checked = -1;
  private previous = -1;
  private landed?: { tick: number; point: Point };

  readonly round: Ballistics;

  get shooter() {
    return this.pulse.shooter;
  }

  get origin() {
    return this.pulse.origin;
  }

  readonly source: "rifle" | "pellet";
  readonly launcherOrigin?: Point;

  constructor(
    pulse: Pulse,
    start: number,
    origin?: Point,
    source: "rifle" | "pellet" = "rifle",
    round: Ballistics = defaultRound(source),
  ) {
    this.launcherOrigin = origin;
    this.source = source;
    this.round = round;
    this.pulse = pulse;
    this.start = start;
  }

  finished(tick: number) {
    return !!this.landed && tick > this.landed.tick;
  }

  private index(tick: number) {
    const frames = this.pulse.frames;
    if (!this.launcherOrigin)
      return frames[Math.min(tick - this.start, frames.length - 1)];

    const duration = Math.max(3, Math.ceil(this.pulse.path.length / 2));

    return Math.floor(
      ((tick - this.start) / duration) * (this.pulse.path.length - 1),
    );
  }

  // resolve collisions in travel order even when a frame spans several tiles.
  advance(tick: number) {
    if (tick < this.start || this.landed) return;

    // check every crossed tile even if a frame covers several
    this.previous = this.checked;

    const last = Math.min(this.index(tick), this.pulse.path.length - 1);

    while (this.checked < last) {
      const index = ++this.checked;
      const hit = this.pulse.collision(index);
      if (!hit) continue;

      this.landed = { tick, point: hit.point };

      return hit;
    }
  }

  // yield only the part of the path crossed since the previous update.
  *trail() {
    for (let i = Math.max(0, this.previous); i < this.checked; i++) {
      yield { tile: this.pulse.path[i], position: this.pulse.samples[i] };
    }
  }

  visualPosition() {
    return this.pulse.samples[this.checked];
  }

  frame(tick: number) {
    if (tick < this.start || this.finished(tick)) return;
    if (this.landed) return { point: this.landed.point, impact: true };

    const point = this.pulse.path[this.index(tick)];
    if (point) return { point, impact: false };
  }
}
