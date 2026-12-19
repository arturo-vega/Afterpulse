import type { Game } from "./Game.ts";
import type { Point } from "../world/geometry.ts";
import { direction } from "../input/bindings.ts";

// battery-backed controls remain usable during a blackout.
export class Terminal {
  position?: Point;
  index = 0;

  get open() {
    return !!this.position;
  }

  show(p: Point) {
    this.position = p;
    this.index = 0;
  }

  input(game: Game, key: string) {
    if (key === "Escape") {
      this.position = undefined;
      return;
    }

    const dy = direction(key)?.[1] ?? 0;
    this.index = (this.index + dy + 3) % 3;
    if (key !== "Enter") return;

    if (this.index === 2) {
      this.position = undefined;
      return;
    }

    const powered = this.index === 0;
    for (const tile of game.hall.tiles) game.hall.setPower(tile, powered);
    game.refreshSight();
    game.log(
      powered
        ? "Grid power restored."
        : "Grid offline. Emergency lighting active.",
    );
  }
}
