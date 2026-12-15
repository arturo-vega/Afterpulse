import {
  armor,
  magazine,
  medkit,
  medications,
  medicine,
  cell,
  grenade,
  looseAmmo,
  patch,
  rifleMagazine,
  shells,
  type Item,
} from "../inventory/Item.ts";
import { direction } from "../input/bindings.ts";
import { objects, type ObjectId } from "../world/Objects.ts";
import { same, type Point } from "../world/geometry.ts";
import { maps, type LevelId } from "./Levels.ts";
import { Human } from "./Human.ts";
import { Dummy } from "./Dummy.ts";
import { Sentry } from "./Sentry.ts";
import { Weapon } from "./Weapon.ts";
import { weapons } from "./weaponCatalog.ts";
import type { Game } from "./Game.ts";

const drops: [string, (game: Game) => Item][] = [
  ...Object.values(weapons).map(
    (def) =>
      [def.name, (g: Game) => new Weapon(def, g.inventory.body)] as [
        string,
        (game: Game) => Item,
      ],
  ),
  ["Pulse cell", cell],
  ["Medkit", medkit],
  ["3.0 mm magazine", () => magazine("3.0 mm")],
  ["7.62x39mm magazine", () => magazine("7.62x39mm")],
  [".44 x12", () => looseAmmo(12, ".44")],
  ["3.0 mm x20", () => looseAmmo(20, "3.0 mm")],
  ["7.62x39mm x30", () => looseAmmo(30, "7.62x39mm")],
  ["30-round magazine", () => rifleMagazine(30)],
  ["50-round magazine", () => rifleMagazine(50)],
  ["Loose rounds x30", () => looseAmmo(30)],
  ["Shells x10", () => shells(10)],
  ["Hand grenade", () => grenade()],
  ["Rifle grenade", () => grenade(true)],
  ["Seal patch", patch],
  ...medications.map(
    (name) => [name, () => medicine(name)] as [string, () => Item],
  ),
  ["Kevlar + helmet", () => armor()],
  ["Plates + Kevlar + helmet", () => armor(true)],
  [
    "Relay battery",
    () => ({
      kind: "cargo",
      name: "Relay battery",
      symbol: "B",
      grams: 7200,
      volume: 3700,
    }),
  ],
  [
    "Field kit",
    () => ({
      kind: "cargo",
      name: "Field kit",
      symbol: "K",
      grams: 2500,
      volume: 6000,
    }),
  ],
];

const props = (Object.keys(objects) as ObjectId[]).filter((id) => id !== "X");

const actors = [
  "Dummy",
  "Sentry",
  "Energy sentry",
  "Dancer",
  "Guard",
  "Civillian",
];

const levels = Object.keys(maps) as LevelId[];

// manage level changes and placement of items, props, and actors.
export class DebugMenu {
  readonly tabs = ["ITEMS", "OBJECTS", "ACTORS", "LEVELS"];
  tab = 0;
  index = 0;
  cursor?: Point;
  private lastCursor?: Point;
  message = "";

  get rows() {
    if (this.tab === 0) return drops.map(([name]) => name);
    if (this.tab === 1)
      return [...props.map((id) => objects[id].name), "Remove object"];
    if (this.tab === 3) return levels.map((id) => maps[id].name);

    return [...actors, "Remove actor"];
  }

  input(game: Game, key: string) {
    if (this.cursor) return this.edit(game, key, this.cursor);

    const d = direction(key);
    const change = key === "Tab" ? 1 : d?.[0];

    if (change) {
      this.tab = (this.tab + change + this.tabs.length) % this.tabs.length;
      this.index = 0;
      this.message = "";
      return;
    }

    if (d) {
      this.index = (this.index + d[1] + this.rows.length) % this.rows.length;
      return;
    }

    if (key !== "Enter") return;

    if (this.tab === 3) {
      game.system.destination = levels[this.index];
      game.system.restart = true;
      return;
    }

    if (this.tab !== 0) {
      this.cursor = { ...(this.lastCursor ?? game.player.position) };
      this.message = "";
      return;
    }

    const [name, create] = drops[this.index];
    game.items.push({ ...game.player.position, item: create(game) });

    const count = game.items.filter((item) =>
      same(item, game.player.position),
    ).length;

    this.message = "Dropped " + name + "   /   " + count + " here";
  }

  // keep the placement cursor on the map until the user backs out.
  private edit(game: Game, key: string, p: Point) {
    if (key === "Escape") {
      this.lastCursor = p;
      this.cursor = undefined;
      this.message = "";
      return;
    }

    const d = direction(key);

    if (d) {
      const next = { x: p.x + d[0], y: p.y + d[1] };

      if (game.hall.contains(next)) this.cursor = next;

      this.message = "";
      return;
    }

    if (key !== "Enter" && key !== "Delete") return;

    this.message = this.apply(
      game,
      p,
      key === "Delete" || this.index === this.rows.length - 1,
    );

    game.refreshSight();
    game.targeting.update();
  }

  // check the selected tile before changing its contents.
  private apply(game: Game, p: Point, remove: boolean) {
    const enemy = game.enemies.find((e) => same(e.position, p));

    if (remove) {
      if (this.tab === 1)
        return game.hall.destroy(p) ? "Object removed" : "No removable object";

      const human = game.humans.find((h) => same(h.position, p));

      if (human) {
        game.humans.splice(game.humans.indexOf(human), 1);
        return human.name + " removed";
      }

      if (!enemy) return "No actor here";

      game.lastSeen.delete(enemy);
      game.enemies.splice(game.enemies.indexOf(enemy), 1);

      return "Enemy removed";
    }

    if (
      game.hall.at(p).vacuum ||
      game.occupied(p) ||
      same(p, game.hall.exit) ||
      game.hall.at(p).object
    )
      return "Occupied";

    if (this.tab === 1) {
      if (game.items.some((i) => same(i, p)) || game.inventory.atPack(p))
        return "Gear on floor";

      return game.hall.place(p, props[this.index])
        ? "Object placed"
        : "Occupied";
    }

    if (this.index >= 3) {
      game.humans.push(
        new Human(
          game.hall,
          { ...p },
          this.index === 5 ? "Civillian" : this.index === 4,
        ),
      );

      return actors[this.index] + " placed";
    }

    game.enemies.push(
      this.index === 0
        ? new Dummy({ ...p })
        : new Sentry({ ...p }, this.index === 2),
    );

    return actors[this.index] + " placed";
  }
}
