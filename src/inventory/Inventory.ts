import { same, type Point } from "../world/geometry.ts";
import { Container } from "./Container.ts";
import {
  weight,
  type Item,
  type Supply,
  cell,
  patch,
  type Armor,
  type Weapon,
} from "./Item.ts";

const packedFraction = 0.6;

// distinguish ready equipment from the contents of the rucksack.
export class Inventory {
  readonly body = new Container(8000, 4000);
  pack!: Container;
  packGrams!: number;
  ground?: Point;
  armor?: Armor;
  private selected?: Weapon;

  get weapons() {
    return this.body.items.filter((item) => item.kind === "gun");
  }

  // fall back to the first available weapon if the selection was dropped.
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

  // keep the body container shared with weapons when changing starting gear.
  resetEquipment(rucksack: boolean) {
    for (const item of [...this.body.items]) this.body.remove(item);

    this.selected = undefined;
    this.armor = undefined;
    this.ground = undefined;
    this.pack = rucksack ? new Container(36000, 16000) : new Container(0, 0);
    this.packGrams = rucksack ? 1500 : 0;
  }

  constructor() {
    this.resetEquipment(true);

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

  // apply the carrying discount without changing an item's actual mass.
  itemLoad(item: Item) {
    return weight(item) * (this.pack.items.includes(item) ? packedFraction : 1);
  }

  get packLoad() {
    return this.packGrams + this.pack.grams * packedFraction;
  }

  get grams() {
    return (
      this.body.grams +
      (this.armor?.grams ?? 0) +
      (this.ground ? 0 : this.packLoad)
    );
  }

  // keep the movement baseline at five kilograms.
  get loadFactor() {
    return 1 + (this.grams - 5000) / 62500;
  }

  // expose kit contents alongside loose supplies for the medical menu.
  get supplies() {
    return this.body.items.flatMap((i) =>
      i.kind === "medkit" ? i.contents : [i],
    );
  }

  // remove the exact supply used, including one stored inside a kit.
  consume(item: Supply) {
    if (this.body.remove(item)) return;

    for (const kit of this.body.items) {
      if (kit.kind !== "medkit") continue;

      const index = kit.contents.indexOf(item);

      if (index >= 0) {
        kit.contents.splice(index, 1);
        return;
      }
    }
  }

  get patches() {
    return this.supplies.filter((item) => item.kind === "patch");
  }

  atPack(position: Point) {
    return !!this.ground && same(position, this.ground);
  }

  // leave the rucksack at a fixed map position until it is retrieved.
  wear(position: Point) {
    if (!this.packGrams) return "No rucksack.";

    if (!this.ground) {
      this.ground = { ...position };
      return "Rucksack dropped.";
    }

    if (!this.atPack(position)) return "No rucksack here.";

    this.ground = undefined;

    return "Rucksack worn.";
  }
}
