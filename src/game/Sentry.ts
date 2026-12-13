import type { Fluid } from "../world/Fluids.ts";
import { distance, ray, type Point } from "../world/geometry.ts";
import type { Game } from "./Game.ts";

export class Sentry {
  readonly name: string = "Sentry";
  readonly glyph: string = "d";
  position: Point;
  fluid: Fluid | undefined = "oil";
  leakRate = 0;
  spillOnDeath = 8;

  private energy: boolean;

  constructor(position: Point, energy = false) {
    this.energy = energy;
    this.position = position;
  }

  step(game: Game) {
    const { player, hall, tick } = game;
    const range = distance(this.position, player.position);
    if (range > 21) return;

    if (range <= 13 && hall.clear(this.position, player.position)) {
      if (tick % 70 === 0) this.attack(game);
      return;
    }

    if (tick % 14) return;

    const next = ray(this.position, player.position)[0];
    if (
      !next ||
      !hall.canMove(this.position, next, true) ||
      game.occupied(next)
    )
      return;

    if (hall.setDoor(next, true)) return;
    this.position = next;
  }

  private attack(game: Game) {
    game.emit(this.energy ? "energy" : "rifle", this.position);
    game.flash = 5;
    const roll = Math.random();
    const cover = game.hall.firstCover(this.position, game.player.position);
    const coverChance = cover?.projectileBlock ?? 0;
    const intercepted = cover && roll >= 1 - coverChance;
    game.trace = ray(this.position, intercepted ? cover : game.player.position);
    const until = game.tick + 5;
    game.sight.flash([this.position], 8, until);
    if (this.energy) game.sight.flash(game.trace, 5, until);

    if (intercepted) {
      game.incoming ??= "miss";
      game.log("Sentry hit " + cover.material + ".");
      game.damageObject(cover);
      return;
    }

    if (roll >= 0.5 * (cover ? 1 - coverChance : 1)) {
      game.incoming ??= "miss";
      return game.log("Sentry missed.");
    }

    game.incoming = "hit";

    game.player.stress = 55;
    const part = game.player.health.gunshot();
    game.log("Wounded! " + part.name + "   [B] BANDAGE   [M] MEDICAL");
  }
}
