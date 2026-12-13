import { same, type Point } from "../world/geometry.ts";
import { Container } from "./Container.ts";
import { cell, patch, type Armor, type Weapon } from "./Item.ts";

export class Inventory {
  readonly body = new Container(8000, 4000);
  readonly pack = new Container(36000, 16000);
  readonly packGrams = 1500;
  ground?: Point;
  armor?: Armor;
  private selected?: Weapon;

  get weapons() {
    return this.body.items.filter((item) => item.kind === "gun");
  }

  get active() {
    if (this.selected && this.body.items.includes(this.selected))
      return this.selected;
    return this.weapons[0];
  }

  equip(weapon: Weapon) {
    this.selected = weapon;
  }

  cycle() {
    const weapons = this.weapons;
    if (!weapons.length) return;

    this.selected =
      weapons[(weapons.indexOf(this.active) + 1) % weapons.length];
    return this.selected.name + " selected.";
  }

  constructor() {
    this.body.add(cell());
    this.body.add(patch());
    this.body.add(patch());
    this.pack.add({
      kind: "cargo",
      name: "Field kit",
      symbol: "K",
      grams: 2500,
      volume: 6000,
    });
  }

  get grams() {
    return (
      this.body.grams +
      (this.armor?.grams ?? 0) +
      (this.ground ? 0 : this.packGrams + this.pack.grams)
    );
  }

  // preserve the existing movement tuning at the starting load
  get loadFactor() {
    return 1 + (this.grams - 5000) / 62500;
  }

  get patches() {
    return this.body.items.filter((item) => item.kind === "patch");
  }

  atPack(position: Point) {
    return !!this.ground && same(position, this.ground);
  }

  wear(position: Point) {
    if (!this.ground) {
      this.ground = { ...position };
      return "Rucksack dropped.";
    }

    if (!this.atPack(position)) return "No rucksack here.";

    this.ground = undefined;
    return "Rucksack worn.";
  }
}
