import type { Game } from "../game/Game.ts";
import { families, kg, liters, type Item } from "../game/items/Item.ts";
import { uiFont, Drawing, Black, Bright, Green, Dim, Rule } from "./Drawing.ts";

const visibleRows = 12;

// keep the warranty warning visible across storage, ground piles and inspection.
function unauthorized(item: Item) {
  return item.kind === "magazine" && item.unauthorized;
}

// summarize an item's contents and how it is carried.
function description(item: Item, body: boolean, aiming: boolean) {
  if (item.kind === "armor")
    return item.name + " + helmet " + item.condition + "%";
  if (item.kind === "ammo" || item.kind === "shells" || item.kind === "casing")
    return item.name + "   x" + item.rounds;
  if (item.kind === "cell" || item.kind === "magazine")
    return item.name + "   " + item.rounds + "/" + item.capacity;
  if (item.kind !== "gun") return item.name;

  const carry = body && !aiming ? " (" + item.carry + ")" : "";

  if (item.breech)
    return (
      item.name +
      carry +
      "  [" +
      item.breech.rounds +
      "/" +
      item.breech.capacity +
      (item.breech.open ? " open" : "") +
      "]"
    );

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

// draw storage columns and the selected item's inspection screen.
export class InventoryView extends Drawing {
  draw(game: Game) {
    this.ink.font = uiFont;
    this.ink.textAlign = "left";
    this.ink.textBaseline = "top";

    const inspected = game.menu.inspecting;
    if (inspected)
      return this.inspect(
        inspected,
        game.inventory.itemLoad(inspected),
        game.system,
      );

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
        Bright,
      );

      this.line(
        game.system.hints(
          "[P] BODY/PACK   [TAB] SIDE   [ENTER] MOVE   [R/U] LOAD/UNLOAD   [?] INSPECT   [ESC] CLOSE",
        ),
        20,
        580,
      );

      return;
    }

    const selected = game.inventory[game.menu.side].items[game.menu.index];
    let hint = "Only gear on the body is ready for use.";

    if (selected?.kind === "medkit")
      hint = "[R] PACK ONE   [U] REMOVE LAST   [?] CONTENTS";

    if (selected?.kind === "armor") hint = "[/] WEAR ARMOR AND HELMET";
    if (selected?.kind === "magazine")
      hint = "[U] UNLOAD ONE ROUND   [R] LOAD ONE ROUND";

    if (
      selected?.kind === "gun" &&
      selected.family !== "energy" &&
      !selected.tube &&
      !selected.breech
    )
      hint = selected.magazine ? "[U] EJECT MAGAZINE" : "[R] FIT MAGAZINE";

    this.line(
      game.menu.message ||
        (selected?.kind === "gun"
          ? families[selected.family] + "    " + hint
          : game.system.hints(hint)),
      20,
      552,
      game.menu.message ? Bright : Dim,
    );

    this.line(
      game.system.hints(
        "[TAB] SIDE   [UP/DOWN] SELECT   [ENTER] TRANSFER   [D] DROP   [?] DESCRIPTION   [I/ESC] CLOSE",
      ),
      20,
      580,
    );
  }

  // show item details and the remaining stock of each medical supply.
  private inspect(item: Item, grams: number, system: Game["system"]) {
    this.line(
      item.name.toUpperCase(),
      40,
      42,
      unauthorized(item) ? "#ffffff" : Bright,
    );

    this.line(
      item.kind === "gun" ? families[item.family] : item.kind.toUpperCase(),
      40,
      70,
      Green,
    );

    this.rect(32, 110, 840, 1, Rule);
    this.ink.fillStyle = Bright;

    this.paragraph(
      system.hints(item.description ?? "No description available."),
      40,
      145,
      808,
      21,
    );

    if (item.kind === "medkit")
      Object.entries(item.limits).forEach(([name, max], index) => {
        this.line(name, 40, 220 + index * 26, Green);

        this.line(
          item.contents.filter((i) => i.name === name).length + " / " + max,
          260,
          220 + index * 26,
          Bright,
        );
      });

    const facts = [
      ["WEIGHT", kg(grams)],
      ["VOLUME", liters(item.volume)],
    ];

    if ("rounds" in item)
      facts.push([
        item.kind === "casing" ? "COUNT" : "ROUNDS",
        String(item.rounds) + ("capacity" in item ? " / " + item.capacity : ""),
      ]);

    if (item.kind === "armor") facts.push(["CONDITION", item.condition + "%"]);
    if (item.kind === "gun") {
      const { damage, recovery } = item.definition.melee;

      this.line("MELEE DAMAGE", 40, 320, Dim);
      this.line(String(damage), 40, 352, Bright);
      this.line("SWING RECOVERY", 318, 320, Dim);
      this.line(recovery * 50 + " ms", 318, 352, Bright);
      facts.push(["MODE", item.fireMode.label]);
    }

    facts.forEach(([label, value], i) => {
      const x = 40 + i * 278;
      this.line(label, x, 414, Dim);
      this.line(value, x, 446, Bright);
    });

    this.rect(32, 536, 840, 1, Rule);
  }

  // scroll the active list while keeping its selection visible.
  private column(game: Game, side: "body" | "pack", x: number) {
    const { inventory, menu } = game;
    const slot = menu.pile && side === "body" ? menu.destination : side;
    const container = inventory[slot];
    const active = menu.side === side;
    const body = slot === "body";
    const pile = side === "pack" && menu.pile;

    const title = pile
      ? "GROUND / " + pile.x + "," + pile.y
      : body
        ? "BODY / UNIFORM"
        : !inventory.packGrams
          ? "NO RUCKSACK"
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
      const mass = body ? container.grams : inventory.packLoad;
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

      const warning = unauthorized(item);

      if (selected) this.rect(x - 4, y - 5, 420, 26, warning ? Rule : Bright);

      const color = warning ? "#ffffff" : selected ? Black : Green;

      this.line(
        description(item, body && !pile, !!game.player.target),
        x,
        y,
        color,
      );

      this.right(kg(inventory.itemLoad(item)), x - 64, y, color);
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
