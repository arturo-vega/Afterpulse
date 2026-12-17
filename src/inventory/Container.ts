import { weight, type Item } from "../game/items/Item.ts";

// store items within both the total volume and individual size limits.
export class Container {
  readonly capacity: number;
  readonly maxItem: number;
  private contents: Item[] = [];

  constructor(capacity: number, maxItem: number, contents: Item[] = []) {
    this.contents = contents;
    this.capacity = capacity;
    this.maxItem = maxItem;
  }

  get items(): readonly Item[] {
    return this.contents;
  }

  get volume() {
    return this.contents.reduce((sum, item) => sum + item.volume, 0);
  }

  get grams() {
    return this.contents.reduce((sum, item) => sum + weight(item), 0);
  }

  // check available space before merging stacks or adding another item.
  add(item: Item) {
    if (item.volume > this.maxItem) return "Item too large.";
    if (this.volume + item.volume > this.capacity)
      return "Not enough free volume.";
    if (this.contents.includes(item)) return "Already stored.";

    if (
      item.kind === "ammo" ||
      item.kind === "shells" ||
      item.kind === "casing"
    ) {
      for (const stack of this.contents) {
        if (stack.kind !== item.kind || stack.name !== item.name) continue;
        if (stack.volume + item.volume > this.maxItem) continue;

        stack.rounds += item.rounds;
        return;
      }
    }

    this.contents.push(item);
  }

  remove(item: Item) {
    const index = this.contents.indexOf(item);
    if (index < 0) return false;

    this.contents.splice(index, 1);

    return true;
  }

  // remove the original only after the destination accepts it.
  transfer(item: Item, destination: Container) {
    if (!this.contents.includes(item)) return "Item unavailable.";

    const error = destination.add(item);
    if (error) return error;

    this.remove(item);
  }
}
