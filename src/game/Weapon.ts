import type { Play } from "../audio/Effects.ts";
import { eject, fit, type Overflow } from "../inventory/Ammo.ts";
import { looseAmmo, shells, type Magazine } from "../inventory/Item.ts";
import type { Container } from "../inventory/Container.ts";
import type { Game } from "./Game.ts";
import type { WeaponDefinition } from "./weaponCatalog.ts";

export class Weapon {
  readonly kind = "gun";
  readonly symbol = ")";
  readonly definition: WeaponDefinition;
  readonly tube?: { rounds: number; capacity: number };
  readonly launcher?: { active: boolean; loaded: boolean };
  magazine?: Magazine;
  chambered: boolean;
  phase: "ready" | "empty" | "loose" | "offline" | "fault" = "ready";
  heat = 0;
  overheated = false;

  cooking = false;

  addHeat(count: number) {
    if (this.family !== "caseless") return;
    for (let i = 0; i < count; i++) {
      this.heat = Math.min(100, this.heat + 3.6);
      if (this.heat >= 76 && Math.random() < (this.heat - 74) / 240)
        this.overheated = this.cooking = true;
    }
  }

  cool() {
    this.heat = Math.max(0, this.heat - 0.36);
    if (this.heat < 58) this.overheated = false;
  }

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
    this.magazine = definition.magazine?.();
    this.chambered = definition.family !== "energy";
    if (definition.tube) this.tube = { ...definition.tube };
    if (definition.launcher) this.launcher = { active: false, loaded: false };
  }

  changeOwner(body: Container) {
    this.#body = body;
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
    return this.#body.items.filter((i) => i.kind === "cell");
  }
  get spares() {
    return this.#body.items.filter((i) => i.kind === "magazine");
  }

  input(key: string, game: Game, overflow: Overflow) {
    if (this.launcher && (key === "KeyT" || this.launcher.active))
      return game.explosions.launcherInput(game, key);

    if (key === "KeyV" && this.definition.modes.length > 1) {
      this.modeIndex = (this.modeIndex + 1) % this.definition.modes.length;
      return;
    }

    if (this.family === "energy")
      return game.feedback(this.link(key, overflow));
    if (this.cooking && key === "KeyC") return;
    if (key === "KeyC" || (key === "KeyU" && this.tube))
      return this.cycle(game, key === "KeyC");
    if (key === "KeyU") return game.feedback(eject(this.#body, this, overflow));
    if (key === "KeyR")
      return game.feedback(
        this.tube
          ? this.loadShell(game.sound)
          : fit(this.#body, this, game.sound),
      );
  }

  spend() {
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

  private feed() {
    const supply = this.tube ?? this.magazine;
    if (!supply?.rounds) return;
    supply.rounds--;
    this.chambered = true;
  }

  private cycle(game: Game, feed: boolean) {
    game.sound(this.tube ? "pump" : "rack");
    if (this.chambered) {
      const item = this.tube ? shells(1) : looseAmmo(1);
      game.items.push({ ...game.player.position, item });
      game.log(this.tube ? "Shell dropped." : "Round ejected onto the ground.");
    }
    this.chambered = false;
    if (feed) this.feed();
    if (this.overheated && this.chambered) {
      this.cooking = true;
      game.log("Rifle cook-off!");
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
