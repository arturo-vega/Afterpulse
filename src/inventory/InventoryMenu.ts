import type { Item } from "../game/items/Item.ts";
import type { Play } from "../audio/Effects.ts";
import {
  manageAmmo,
  type Overflow,
  type SeatingLog,
} from "../game/items/Ammo.ts";
import type { Inventory } from "./Inventory.ts";
import type { Point } from "../world/geometry.ts";

// manage selection and transfers between the body, pack, and ground.
export class InventoryMenu {
  pile?: Point;
  inspecting?: Item;
  destination: "body" | "pack" = "body";
  open = false;
  side: "body" | "pack" = "body";
  index = 0;
  message = "";
  private inventory: Inventory;

  constructor(inventory: Inventory) {
    this.inventory = inventory;
  }

  showPile(position: Point) {
    this.show(true);
    this.destination = "body";
    this.pile = { ...position };
  }

  show(ground = false) {
    this.inspecting = undefined;
    this.pile = undefined;
    this.open = true;
    this.side = ground ? "pack" : "body";
    this.index = 0;
    this.message = "";
  }

  drop() {
    const source = this.inventory[this.side];
    const item = source.items[this.index];
    if (!item) return;

    source.remove(item);
    this.index = Math.max(0, Math.min(this.index, source.items.length - 1));
    this.message = "Dropped " + item.name + ".";

    return item;
  }

  // keep inspection and item actions scoped to the selected column.
  input(
    key: string,
    position: Point,
    overflow: Overflow,
    sound: Play,
    logSeating?: SeatingLog,
  ) {
    const inv = this.inventory;
    const available = !inv.ground || inv.atPack(position);
    this.message = "";

    if (key === "Escape" || key === "KeyI") {
      this.open = false;
      return;
    }

    if (key === "Tab" || key === "ArrowLeft" || key === "ArrowRight") {
      const right =
        key === "ArrowRight" || (key === "Tab" && this.side === "body");

      if (right && !available) {
        this.message = "Rucksack out of reach.";
        return;
      }

      this.side = right ? "pack" : "body";
      this.index = 0;
      return;
    }

    const source = inv[this.side];

    if (key === "Inspect") {
      const item = source.items[this.index];

      if (item) this.inspecting = item;
      else this.message = "No item selected.";

      return;
    }

    if (key === "ArrowUp" || key === "KeyK")
      this.index = Math.max(0, this.index - 1);

    if (key === "ArrowDown" || key === "KeyJ")
      this.index = Math.max(
        0,
        Math.min(this.index + 1, source.items.length - 1),
      );

    if (key === "KeyU" || key === "KeyR") {
      const selected = source.items[this.index];
      if (!selected) return;

      this.message = manageAmmo(
        source,
        selected,
        key === "KeyU",
        overflow,
        sound,
        logSeating,
      );

      this.index = source.items.indexOf(selected);
      return;
    }

    if (!["Enter", "NumpadEnter", "KeyT"].includes(key)) return;

    if (!available) {
      this.message = "Rucksack out of reach.";
      return;
    }

    const item = source.items[this.index];
    if (!item) return;

    const destination = this.side === "body" ? inv.pack : inv.body;
    const error = source.transfer(item, destination);
    this.message = error ?? "Transferred " + item.name + ".";
    this.index = Math.max(0, Math.min(this.index, source.items.length - 1));
  }
}
