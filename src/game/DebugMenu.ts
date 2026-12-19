import { catalog } from "./items/catalog.ts";
import { direction } from "../input/bindings.ts";
import { objects, type ObjectId } from "../world/Objects.ts";
import { same, type Point } from "../world/geometry.ts";
import { maps, selectableLevels as levels } from "./levels/Levels.ts";
import { Human } from "./entities/Human.ts";
import { Dummy } from "./entities/Dummy.ts";
import { Sentry } from "./entities/Sentry.ts";
import { pickup } from "./items/weaponCatalog.ts";
import type { Game } from "./Game.ts";

// offer every catalog pickup, including new entries added only in JSON.
const drops = Array.from(catalog, ([id, entry]) => {
  let name = entry.name;
  if (entry.kind === "magazine") name += " (" + entry.capacity + ")";
  if (entry.kind === "armor") name += " + helmet";
  if (entry.debugCount) name += " x" + entry.debugCount;

  return {
    name,
    create: (game: Game) => pickup(id, game.inventory.body, entry.debugCount),
  };
});

const props = (Object.keys(objects) as ObjectId[]).filter((id) => id !== "X");

const actors = [
  "Dummy",
  "Sentry",
  "Energy sentry",
  "Dancer",
  "Guard",
  "Civillian",
];

// manage level changes and placement of items, props, and actors.
export class DebugMenu {
  readonly tabs = ["ITEMS", "OBJECTS", "ACTORS", "CHEATS", "LEVELS"];
  fullBright = false;
  godMode = false;
  invisible = false;
  tab = 0;
  index = 0;
  cursor?: Point;
  private lastCursor?: Point;
  message = "";

  // clear transient placement state while preserving cheats for this run.
  resetSelection() {
    this.tab = 0;
    this.index = 0;
    this.cursor = undefined;
    this.lastCursor = undefined;
    this.message = "";
  }

  get rows() {
    if (this.tab === 0) return drops.map(({ name }) => name);
    if (this.tab === 1)
      return [...props.map((id) => objects[id].name), "Remove object"];
    if (this.tabs[this.tab] === "LEVELS")
      return levels.map((id) => maps[id].name);

    if (this.tabs[this.tab] === "CHEATS")
      return [
        "Full bright   " + (this.fullBright ? "ON" : "OFF"),
        "God mode      " + (this.godMode ? "ON" : "OFF"),
        "Invisibility  " + (this.invisible ? "ON" : "OFF"),
      ];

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

    if (this.tabs[this.tab] === "CHEATS") {
      if (this.index === 0) this.fullBright = !this.fullBright;
      else if (this.index === 1) this.godMode = !this.godMode;
      else {
        this.invisible = !this.invisible;

        if (this.invisible)
          for (const human of game.humans) human.forgetPlayer(game.player);
      }
      return;
    }

    if (this.tabs[this.tab] === "LEVELS") {
      game.system.destination = levels[this.index];
      game.system.restart = true;
      return;
    }

    if (this.tab !== 0) {
      this.cursor = { ...(this.lastCursor ?? game.player.position) };
      this.message = "";
      return;
    }

    const { name, create } = drops[this.index];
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
