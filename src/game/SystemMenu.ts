import { direction } from "../input/bindings.ts";
import type { Game } from "./Game.ts";
import type { LevelId } from "./levels/Levels.ts";
import { DebugMenu } from "./DebugMenu.ts";

// track the pause menu, its subpages, and the requested restart level.
export class SystemMenu {
  readonly rows = ["Keybinds", "Debug", "Restart"];
  page: "main" | "keys" | "debug" = "main";
  open = false;
  index = 0;
  debug = new DebugMenu();
  restart = false;
  destination?: LevelId;

  show() {
    this.page = "main";
    this.debug = new DebugMenu();
    this.index = 0;
    this.open = true;
  }

  input(game: Game, key: string) {
    if (this.page === "debug" && this.debug.cursor)
      return this.debug.input(game, key);

    if (key === "Escape") {
      if (this.page === "main") this.open = false;
      else this.page = "main";
      return;
    }

    if (this.page === "debug") return this.debug.input(game, key);

    if (this.page === "keys") {
      if (key === "Enter") this.page = "main";
      return;
    }

    const dy = direction(key)?.[1];

    if (dy)
      this.index = (this.index + dy + this.rows.length) % this.rows.length;

    if (key !== "Enter") return;

    if (this.index === 0) this.page = "keys";
    else if (this.index === 1) this.page = "debug";
    else this.restart = true;
  }
}
