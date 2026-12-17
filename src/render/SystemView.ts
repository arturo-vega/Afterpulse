import type { Game } from "../game/Game.ts";
import { help, keyLabel, type Layout } from "../input/bindings.ts";
import { uiFont, Drawing, Black, Rule, Bright, Green, Dim } from "./Drawing.ts";

// draw the pause menu, key reference, and debug tools.
export class SystemView extends Drawing {
  draw(game: Game) {
    const menu = game.system;
    this.ink.textAlign = "left";
    this.ink.textBaseline = "top";
    this.ink.font = uiFont;

    if (menu.page === "keys") return this.keys(menu.layout);
    if (menu.page === "debug") return this.debug(game);

    this.panel(292, 192, "PAUSED");

    menu.rows.forEach((row, i) =>
      this.row(row, 326, 261 + i * 29, 252, i === menu.index),
    );

    this.line("[ENTER] SELECT   [ESC] BACK", 326, 365, Dim);
  }

  // keep the layout selector visible above both columns of bindings.
  private keys(layout: Layout) {
    this.panel(866, 536, "KEYBINDS");
    this.line("[LEFT/RIGHT] KEYBOARD", 570, 53, Green);
    this.line("< " + layout + " >", 774, 53, Bright);
    this.rect(452, 97, 1, 416, Rule);

    help.forEach(([key, description, shift], i) => {
      const x = i < 17 ? 40 : 472;
      const y = 100 + (i % 17) * 25;

      this.line(keyLabel(key, layout, shift), x, y, Bright);
      this.line(description, x + 170, y, Green, 230);
    });

    this.line(
      "Directions move or aim. Hold to repeat.     [ESC] BACK",
      40,
      535,
      Dim,
    );
  }

  // switch between the placement cursor and the list of available entries.
  private debug(game: Game) {
    const debug = game.system.debug;

    if (debug.cursor) {
      const { x, y } = debug.cursor;
      const tile = game.hall.at(debug.cursor);

      const enemy = game.enemies.find(
        (e) => e.position.x === x && e.position.y === y,
      );

      const occupant =
        enemy?.name ??
        game.humans.find((h) => h.position.x === x && h.position.y === y)
          ?.name ??
        tile.object?.definition.name ??
        tile.floor.material;

      this.rect(0, 610, 902, 110, Black);

      this.line(
        "DEBUG / " +
          debug.rows[debug.index].toUpperCase() +
          "    " +
          x +
          "," +
          y +
          "    " +
          occupant.toUpperCase(),
        18,
        624,
        Bright,
      );

      const object = tile.object;

      const info = object
        ? [
            object.definition.destructible
              ? object.hp + "/" + object.definition.maxHp + " HP"
              : "INDESTRUCTIBLE",
            tile.material,
            tile.blocked ? "SOLID" : "WALKABLE",
            tile.opaque ? "OPAQUE" : "CLEAR",
            "BLOCK " + Math.round(tile.projectileBlock * 100) + "%",
            object.light ? "LIGHT " + object.light.radius : "",
            object.definition.requiresElectricity ? "ELECTRIC" : "",
            object.definition.explosive ? "EXPLOSIVE" : "",
          ]
            .filter(Boolean)
            .join("  ")
            .toUpperCase()
        : "FLOOR / " + tile.floor.material.toUpperCase();

      this.line(debug.message || info, 18, 655, Bright);

      this.line(
        "[ARROWS] MOVE   [ENTER] APPLY   [DEL] REMOVE   [ESC] BACK",
        18,
        688,
      );

      return;
    }

    this.panel(432, 500, "DEBUG   /   PAUSED");

    debug.tabs.forEach((name, i) =>
      this.line(
        (debug.tab === i ? "> " : "  ") + name,
        256 + i * 80,
        108,
        debug.tab === i ? Bright : Dim,
      ),
    );

    this.rect(256, 134, 392, 1, Rule);

    const first = Math.max(0, debug.index - 12);

    debug.rows
      .slice(first, first + 13)
      .forEach((name, i) =>
        this.row(name, 256, 150 + i * 25, 392, first + i === debug.index),
      );

    this.line(
      debug.message ||
        (debug.tabs[debug.tab] === "CHEATS"
          ? "Enter toggles the selected cheat."
          : debug.tabs[debug.tab] === "LEVELS"
            ? "Enter loads a fresh level."
            : debug.tab
              ? "Select a tool, then move the cursor."
              : "Items drop at your feet."),
      256,
      491,
      Bright,
      390,
    );

    this.line("[TAB] SWITCH   [ENTER] APPLY   [ESC] BACK", 256, 524, Dim);
  }

  private panel(width: number, height: number, title: string) {
    const x = (904 - width) / 2,
      y = (608 - height) / 2;
    this.rect(x + 5, y + 6, width, height, "#000000");
    this.rect(x, y, width, height, Green);
    this.rect(x + 1, y + 1, width - 2, height - 2, Black);
    this.line(title, x + 20, y + 17, Bright);
    this.rect(x + 20, y + 40, width - 40, 1, Rule);
  }

  private row(
    label: string,
    x: number,
    y: number,
    width: number,
    selected: boolean,
  ) {
    if (selected) this.rect(x, y - 4, width, 23, Bright);

    this.line(
      (selected ? "> " : "  ") + label,
      x + 6,
      y,
      selected ? Black : Green,
    );
  }

  private line(
    label: string,
    x: number,
    y: number,
    color = Green,
    width = 860,
  ) {
    this.ink.fillStyle = color;
    this.ink.fillText(label, x, y, width);
  }
}
