import type { Game } from "../game/Game.ts";
import { families, kg, liters, weight, type Item } from "../inventory/Item.ts";
import { Drawing, Black, Bright, Green, Dim, Rule, Gold } from "./Drawing.ts";

const visibleRows = 12;

function description(item: Item, body: boolean, aiming: boolean) {
  if (item.kind === "ammo" || item.kind === "shells")
    return item.name + "   x" + item.rounds;
  if (item.kind === "cell" || item.kind === "magazine")
    return item.name + "   " + item.rounds + "/" + item.capacity;
  if (item.kind !== "gun") return item.name;

  const carry = body && !aiming ? " (" + item.carry + ")" : "";
  if (item.tube)
    return (
      item.name +
      carry +
      "  [tube " +
      item.tube.rounds +
      "/" +
      item.tube.capacity +
      "]"
    );
  return item.name + carry + (item.magazine ? "  [mag fitted]" : "  [no mag]");
}

export class InventoryView extends Drawing {
  draw(game: Game) {
    this.ink.font =
      '13px "SFMono-Regular", Consolas, "Liberation Mono", monospace';
    this.ink.textAlign = "left";
    this.ink.textBaseline = "top";

    this.column(game, "body", 20);
    this.column(game, "pack", 468);
    this.rect(449, 18, 1, 507, Rule);
    this.rect(20, 535, 860, 1, Rule);

    if (game.menu.pile) {
      this.line(
        game.menu.message ||
          (game.menu.side === "pack"
            ? "Choose an item to take."
            : "Choose an item to put down."),
        20,
        552,
        Gold,
      );
      this.line(
        "[TAB] SIDE   [UP/DOWN] SELECT   [ENTER] TRANSFER   [?] DESCRIPTION   [ESC] CLOSE",
        20,
        580,
      );
      return;
    }
    const selected = game.inventory[game.menu.side].items[game.menu.index];
    let hint = "Only gear on the body is ready for use.";
    if (selected?.kind === "magazine")
      hint = "[U] UNLOAD ONE ROUND   [R] LOAD ONE ROUND";
    if (
      selected?.kind === "gun" &&
      selected.family !== "energy" &&
      !selected.tube
    )
      hint = selected.magazine ? "[U] EJECT MAGAZINE" : "[R] FIT MAGAZINE";

    this.line(
      game.menu.message ||
        (selected?.kind === "gun"
          ? families[selected.family] + "    " + hint
          : hint),
      20,
      552,
      game.menu.message ? Gold : Dim,
    );
    this.line(
      "[TAB] SIDE   [UP/DOWN] SELECT   [ENTER] TRANSFER   [D] DROP   [?] DESCRIPTION   [I/ESC] CLOSE",
      20,
      580,
    );
  }

  private column(game: Game, side: "body" | "pack", x: number) {
    const { inventory, menu } = game;
    const container = inventory[side];
    const active = menu.side === side;
    const body = side === "body";
    const pile = !body && menu.pile;
    const title = pile
      ? "GROUND / " + pile.x + "," + pile.y
      : body
        ? "BODY / UNIFORM"
        : inventory.ground
          ? "RUCKSACK (GROUND)"
          : "RUCKSACK (WORN)";
    this.line((active ? "> " : "  ") + title, x, 22, active ? Bright : Dim);

    if (
      !pile &&
      !body &&
      inventory.ground &&
      !inventory.atPack(game.player.position)
    ) {
      this.line("Out of reach", x, 55, Dim);
      return;
    }

    if (!pile) {
      const mass = container.grams + (body ? 0 : inventory.packGrams);
      this.right(kg(mass), x, 22);
      this.line(
        liters(container.volume) +
          " / " +
          liters(container.capacity) +
          "    MAX ITEM " +
          liters(container.maxItem),
        x,
        51,
      );
    }
    this.rect(x, 78, 412, 1, Rule);

    const items = pile
      ? game.dropsAt(pile).map((d) => d.item)
      : container.items;
    const start = active ? Math.max(0, menu.index - visibleRows + 1) : 0;
    if (!items.length) this.line("(empty)", x, 98, Dim);

    items.slice(start, start + visibleRows).forEach((item, row) => {
      const y = 94 + row * 34;
      const selected = active && row + start === menu.index;
      if (selected) this.rect(x - 4, y - 5, 420, 26, Bright);
      const color = selected ? Black : Green;
      this.line(description(item, body, !!game.player.target), x, y, color);
      this.right(kg(weight(item)), x - 64, y, color);
      this.right(liters(item.volume), x, y, color);
    });

    if (!active || !items.length) return;

    const selected = items[menu.index];
    this.line(
      menu.index +
        1 +
        "/" +
        items.length +
        "    ITEM " +
        liters(selected.volume) +
        (pile
          ? ""
          : "    FREE " + liters(container.capacity - container.volume)),
      x,
      508,
      Dim,
    );
  }

  private right(text: string, x: number, y: number, color = Bright) {
    this.line(text, x + 412 - this.ink.measureText(text).width, y, color);
  }

  private line(text: string, x: number, y: number, color = Green) {
    this.ink.fillStyle = color;
    this.ink.fillText(text, x, y);
  }
}
