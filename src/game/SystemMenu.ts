import { direction, shortcutHints, type Layout } from "../input/bindings.ts";
import type { Game } from "./Game.ts";
import type { LevelId } from "./levels/Levels.ts";
import { DebugMenu } from "./DebugMenu.ts";

const layoutKey = "afterpulse.keyboardLayout";

// storage may be unavailable on embedded or private game pages.
function savedLayout(): Layout {
  try {
    if (globalThis.window?.localStorage?.getItem(layoutKey) === "AZERTY")
      return "AZERTY";
  } catch {
    return "QWERTY";
  }

  return "QWERTY";
}

// track the pause menu, its subpages, and the requested restart level.
export class SystemMenu {
  readonly rows = ["Keybinds", "Debug", "Restart"];
  page: "main" | "keys" | "debug" = "main";
  open = false;
  index = 0;
  debug = new DebugMenu();
  restart = false;
  destination?: LevelId;

  layout = savedLayout();

  hints(text: string) {
    return shortcutHints(text, this.layout);
  }

  // keep the new layout active even when the browser blocks persistence.
  private switchLayout() {
    this.layout = this.layout === "QWERTY" ? "AZERTY" : "QWERTY";

    try {
      globalThis.window?.localStorage?.setItem(layoutKey, this.layout);
    } catch {
      // the keyboard carries this session's selection across restarts.
    }
  }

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
      if (key === "ArrowLeft" || key === "ArrowRight") this.switchLayout();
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
