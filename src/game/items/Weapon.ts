import type { Play } from "../../audio/Effects.ts";
import { eject, fit, type Overflow } from "./Ammo.ts";
import { ammunition } from "./catalog.ts";
import {
  loadedMagazine,
  casing,
  looseAmmo,
  shells,
  type Magazine,
} from "./Item.ts";
import type { Container } from "../../inventory/Container.ts";
import type { Game } from "../Game.ts";
import type { WeaponDefinition } from "./weaponCatalog.ts";

// hold the changing state of one item independently of its catalog entry.
export class Weapon {
  readonly ammunition;
  readonly kind = "gun";
  readonly definition: WeaponDefinition;
  readonly tube?: { rounds: number; capacity: number };
  readonly launcher?: { active: boolean; loaded: boolean };
  magazine?: Magazine;
  seating?: { magazine: Magazine; remaining: number };
  chambered: boolean;
  phase: "ready" | "empty" | "loose" | "offline" | "fault" = "ready";

  readonly breech?: {
    open: boolean;
    rounds: number;
    spent: number;
    capacity: number;
  };

  get caliber() {
    return this.definition.ammunition;
  }

  heat = 0;
  overheated = false;

  cooking = false;

  // check each shot separately so heat can trigger an involuntary discharge.
  addHeat(count: number) {
    if (this.family !== "caseless") return;

    const heat =
      (this.mode === "auto" ? this.definition.autoHeat : undefined) ??
      this.definition.heat ??
      3.6;

    for (let i = 0; i < count; i++) {
      this.heat = Math.min(100, this.heat + heat);
      if (this.heat >= 76 && Math.random() < (this.heat - 74) / 240)
        this.overheated = this.cooking = true;
    }
  }

  cool() {
    this.heat = Math.max(0, this.heat - 0.36);
    if (this.heat < 58) this.overheated = false;
  }

  // consume only the rounds still available during this tick.
  cookOff() {
    if (!this.cooking) return 0;

    const count = Math.min(2, Number(this.chambered) + this.charge);

    if (this.magazine) this.magazine.rounds -= count - Number(this.chambered);

    this.chambered = false;

    if (!this.charge) this.cooking = false;
    if (count) this.heat = 100;

    return count;
  }

  private modeIndex = 0;
  #body: Container;

  constructor(definition: WeaponDefinition, body: Container) {
    this.definition = definition;
    this.#body = body;
    this.ammunition = ammunition(definition.ammunition);
    if (definition.magazine)
      this.magazine = loadedMagazine(definition.magazine);
    this.chambered = definition.family !== "energy" && !definition.breech;

    if (definition.breech) {
      const capacity = definition.capacity!;
      this.breech = { open: false, rounds: capacity, spent: 0, capacity };
    }

    if (definition.chamberFromMagazine && this.magazine) this.magazine.rounds--;
    if (definition.tube) this.tube = { ...definition.tube };
    if (definition.launcher) this.launcher = { active: false, loaded: false };
  }

  // look for supplies in the new carrier's inventory.
  changeOwner(body: Container) {
    this.#body = body;
  }

  get splatterRange() {
    return this.ammunition.splatterRange;
  }

  get symbol() {
    return this.definition.symbol;
  }

  get description() {
    return this.definition.description;
  }

  get name() {
    return this.definition.name;
  }

  get family() {
    return this.definition.family;
  }

  get grams() {
    return this.definition.grams;
  }

  get volume() {
    return this.definition.volume;
  }

  get carry() {
    return this.definition.carry;
  }

  selectMode(id: string) {
    const index = this.definition.modes.findIndex((mode) => mode.id === id);
    if (index < 0) return false;

    this.modeIndex = index;

    return true;
  }

  get fireMode() {
    return this.definition.modes[this.modeIndex];
  }

  get mode() {
    return this.fireMode.id;
  }

  get equipped() {
    return this.#body.items.includes(this);
  }

  get charge() {
    return this.magazine?.rounds ?? 0;
  }

  get cells() {
    return this.#body.items
      .filter((i) => i.kind === "cell")
      .filter((i) => i.magazineId === this.definition.magazine);
  }

  get spares() {
    return this.#body.items
      .filter((i) => i.kind === "magazine")
      .filter((i) => i.magazineId === this.definition.magazine);
  }

  // route the same controls to the fitted attachment or active mechanism.
  input(key: string, game: Game, overflow: Overflow) {
    if (this.launcher && (key === "KeyT" || this.launcher.active))
      return game.explosions.launcherInput(game, key);

    if (key === "KeyV" && this.definition.modes.length > 1) {
      this.modeIndex = (this.modeIndex + 1) % this.definition.modes.length;
      return;
    }

    if (this.family === "energy")
      return game.feedback(this.link(key, overflow));
    if (this.breech) return this.handleBreech(key, game);
    if (this.cooking && key === "KeyC") return;
    if (key === "KeyC" || (key === "KeyU" && this.tube))
      return this.cycle(game, key === "KeyC");
    if (key === "KeyU") return game.feedback(eject(this.#body, this, overflow));

    if (key === "KeyR")
      return game.feedback(
        this.tube
          ? this.loadShell(game.sound)
          : fit(this.#body, this, game.sound, game.logSeating),
      );
  }

  dropCases(game: Game, count: number) {
    const id = this.ammunition.casing;
    if (!id) return;

    for (let i = 0; i < count; i++)
      game.items.push({
        ...game.player.position,
        item: casing(id),
      });
  }

  // keep live rounds and spent cases separate until the player empties them.
  private handleBreech(key: string, game: Game) {
    const b = this.breech!;
    const hunter = this.definition.volley;
    if (!hunter && key === "KeyU" && !b.open)
      return game.feedback("[C] Open cylinder first.");

    if (key === "KeyC" || key === "KeyU") {
      b.open = key === "KeyU" || !b.open;
      game.sound("rack");

      if (b.open && (hunter || key === "KeyU")) {
        this.dropCases(game, b.spent);

        for (let i = 0; i < b.rounds; i++)
          game.items.push({
            ...game.player.position,
            item: hunter ? shells(1) : looseAmmo(1, this.caliber),
          });

        b.spent = b.rounds = 0;
      }

      return;
    }

    if (key !== "KeyR") return;
    if (!b.open) return game.feedback("[C] Open first.");
    if (b.rounds + b.spent >= b.capacity)
      return game.feedback(b.spent ? "[U] Empty cylinder." : "Full.");

    const stack = this.#body.items.find((i) =>
      hunter
        ? i.kind === "shells"
        : i.kind === "ammo" && i.caliber === this.caliber,
    );

    if (!stack || (stack.kind !== "ammo" && stack.kind !== "shells"))
      return game.feedback("No matching ammunition.");

    stack.rounds--;

    if (!stack.rounds) this.#body.remove(stack);

    b.rounds++;
    game.sound("loadShell");
  }

  // return the number of shots actually available for this action.
  spend() {
    if (this.breech) {
      if (this.breech.open || !this.breech.rounds) return 0;

      this.breech.rounds--;
      this.breech.spent++;

      return 1;
    }

    if (this.family === "energy") {
      if (this.phase !== "ready" || !this.magazine?.rounds) return 0;
      this.magazine.rounds--;
      return 1;
    }

    let count = 0;

    while (this.chambered && count < this.fireMode.count) {
      this.chambered = false;
      if (!this.fireMode.manual) this.feed();
      count++;
    }

    return count;
  }

  // only AI carriers draw from an unlimited reserve between shots.
  reloadEnemy() {
    if (this.chambered) return;

    if (this.breech) {
      if (!this.breech.rounds) {
        this.breech.spent = 0;
        this.breech.rounds = this.breech.capacity;
      }
      return;
    }

    let discarded: Magazine | undefined;
    if (this.tube) {
      if (!this.tube.rounds) this.tube.rounds = this.tube.capacity;
    } else if (this.definition.magazine && !this.charge) {
      discarded = this.magazine;
      this.magazine = loadedMagazine(this.definition.magazine);
    }

    if (this.family !== "energy") this.feed();
    return discarded;
  }

  // roll only against rounds still present and preserve any chambered round.
  prepareEnemyDrop() {
    const supply = this.magazine ?? this.tube ?? this.breech;
    if (supply?.rounds)
      supply.rounds = 1 + Math.floor(Math.random() * supply.rounds);
  }

  private feed() {
    const supply = this.tube ?? this.magazine;
    if (!supply?.rounds) return;

    supply.rounds--;
    this.chambered = true;
  }

  // preserve ejected live ammunition as a recoverable item.
  private cycle(game: Game, feed: boolean) {
    game.sound(this.tube ? "pump" : "rack");

    if (this.chambered) {
      const item = this.tube ? shells(1) : looseAmmo(1, this.caliber);
      game.items.push({ ...game.player.position, item });
      game.log(this.tube ? "Shell dropped." : "Round ejected onto the ground.");
    }

    this.chambered = false;

    if (feed) this.feed();

    if (this.overheated && this.chambered) {
      this.cooking = true;
      game.log(this.name + " cook-off!");
    }
  }

  private loadShell(sound: Play) {
    if (!this.tube || this.tube.rounds >= this.tube.capacity)
      return "Tube full.";

    const stack = this.#body.items.find((i) => i.kind === "shells");
    if (!stack) return "No shells on body.";

    this.tube.rounds++;
    stack.rounds--;

    if (!stack.rounds) this.#body.remove(stack);

    sound("loadShell");

    return "Shell added.";
  }

  // track the connection state separately from the cell's remaining charge.
  private link(key: string, overflow: Overflow) {
    if (key === "KeyU" && this.magazine) {
      eject(this.#body, this, overflow);
      this.phase = "empty";
      return "Cell released. R to insert.";
    }

    if (
      key === "KeyC" &&
      (this.phase === "offline" || this.phase === "fault")
    ) {
      this.phase = "ready";
      return "Link synchronized.";
    }

    if (key !== "KeyR") return;

    if (this.phase === "loose") {
      this.phase = "offline";
      return "C to synchronize.";
    }

    if (this.phase !== "empty") return "Cell already fitted.";

    const next = this.cells.sort((a, b) => b.rounds - a.rounds)[0];
    if (!next?.rounds) return "No charged cells on body.";

    this.#body.remove(next);
    this.magazine = next;
    this.phase = Math.random() < 0.3 ? "loose" : "offline";

    return this.phase === "loose"
      ? "Unstable link. R to lock."
      : "C to synchronize.";
  }
}
