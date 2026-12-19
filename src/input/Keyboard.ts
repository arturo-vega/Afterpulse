import { deploy, loadouts } from "../game/levels/Loadouts.ts";
import type { Play } from "../audio/Effects.ts";
import { Game } from "../game/Game.ts";
import type { LevelId } from "../game/levels/Levels.ts";

import { command, direction } from "./bindings.ts";

// translate physical key events into discrete commands and held actions.
export class Keyboard {
  game: Game;
  private keys = new Set<string>();
  private shiftToggle?: string;
  private repeat = 0;
  private tapPending = false;
  dirty = false;

  selection = 0;
  choosing = false;
  private showLoadouts: boolean;

  constructor(sound?: Play, showLoadouts = false, level?: LevelId) {
    this.choosing = this.showLoadouts = showLoadouts;
    this.game = new Game(sound, level);
    window.onkeydown = this.press;
    window.onkeyup = this.release;
    window.onblur = () => this.reset();
  }

  // clear held input when control passes to a different screen.
  private reset() {
    this.keys.clear();
    this.game.triggerHeld = false;
    this.shiftToggle = undefined;
    this.tapPending = false;
    this.repeat = 0;
  }

  // finish outstanding movement before accepting a new tap.
  private finishStride() {
    const { player } = this.game;

    while (
      player.endurance.moving &&
      !this.game.end &&
      !this.game.system.open
    ) {
      this.game.step();
    }

    this.dirty = true;
  }

  step() {
    if (this.choosing) return;
    if (--this.repeat <= 0) this.walk();

    this.game.step();

    if (!this.game.player.endurance.moving) this.tapPending = false;
  }

  private walk() {
    let x = 0,
      y = 0;

    for (const key of this.keys) {
      const d = direction(key);
      if (!d) continue;

      x += d[0];
      y += d[1];
    }

    if (!x && !y) return;

    const freeAim = this.keys.has("ShiftLeft");

    this.game.move(
      Math.sign(x),
      Math.sign(y),
      this.game.player.target ? freeAim : this.game.sprintSelected,
    );

    if (this.game.terminal.open) return this.reset();
    if (this.game.examine) this.repeat = 3;
    else if (this.game.player.target)
      this.repeat = this.game.targeting.tracking ? 8 : 3;
  }

  // give the active screen priority over movement and combat shortcuts.
  private press = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    e.preventDefault();

    if (
      e.repeat &&
      !(
        this.game.system.open &&
        this.game.system.page !== "keys" &&
        direction(command(e.code) ?? "")
      )
    )
      return;

    this.dirty = true;

    if (this.choosing) {
      const delta = direction(command(e.code) ?? "")?.[1] ?? 0;
      this.selection =
        (this.selection + delta + loadouts.length) % loadouts.length;

      if (e.code === "Enter" || e.code === "NumpadEnter") {
        deploy(this.game.inventory, this.selection);
        this.choosing = false;
        this.reset();
      }

      return;
    }

    if (this.game.awaitingComplaint) {
      this.game.action(e.code);
      this.reset();
      return;
    }

    if (this.game.end && !this.game.canRestart) return;

    if (
      this.game.menu.open &&
      e.code === "Slash" &&
      (e.shiftKey || e.key === "?")
    ) {
      this.game.action("Inspect");
      return;
    }

    const code = command(e.code);
    if (!code) return;

    if (this.game.system.open) {
      this.game.action(code);
      if (!this.game.system.restart) return;
    }

    if (
      this.game.system.restart ||
      (this.game.canRestart && code === "Enter")
    ) {
      this.choosing = this.showLoadouts;
      const layout = this.game.system.layout;

      this.game = new Game(
        this.game.sound,
        this.game.system.destination ?? this.game.level,
      );
      this.game.system.layout = layout;

      this.reset();
      return;
    }

    if (
      this.game.menu.open ||
      this.game.terminal.open ||
      this.game.medical.open ||
      this.game.adjacentPickup
    ) {
      this.game.action(code);
      return;
    }

    if (["KeyG", "KeyO", "KeyC"].includes(code) && this.keys.has("ShiftLeft")) {
      if (this.shiftToggle)
        this.game.sprintSelected = !this.game.sprintSelected;

      this.shiftToggle = undefined;

      const moving = this.game.player.endurance.moving;

      this.game.action(
        code === "KeyG"
          ? "AdjacentPickup"
          : code === "KeyO"
            ? "OpenDoor"
            : "CloseDoor",
      );

      if (code === "KeyG") this.reset();
      if (code === "KeyO" && !moving && this.game.player.endurance.moving)
        this.finishStride();

      return;
    }

    this.shiftToggle = undefined;

    const firstDirection =
      direction(code) && !Array.from(this.keys).some(direction);
    this.keys.add(code);

    if (code === "ShiftLeft") {
      if (!this.game.player.target) {
        this.game.sprintSelected = !this.game.sprintSelected;
        this.shiftToggle = code;
      }

      return;
    }

    if (code === "Space") {
      if (!this.game.triggerHeld) this.game.wait();
      this.tapPending = false;
      return;
    }

    if (direction(code)) {
      if (firstDirection && !this.game.player.target && !this.game.examine) {
        // a new press can finish the last partial stride of a held walk
        this.finishStride();
        this.walk();
        this.tapPending = this.game.player.endurance.moving;
      } else if (this.repeat <= 0) this.walk();

      return;
    }

    if (code === "KeyF") this.game.pressTrigger();
    else this.game.action(code);

    if (this.game.menu.open || this.game.medical.open || this.game.system.open)
      this.reset();
  };

  // stop repeated actions and settle any movement started by a tap.
  private release = (e: KeyboardEvent) => {
    const code = command(e.code);
    if (!code) return;
    if (this.shiftToggle === code) this.shiftToggle = undefined;

    this.keys.delete(code);

    if (code === "KeyF") this.game.triggerHeld = false;

    if (!direction(code) || Array.from(this.keys).some(direction)) return;

    this.repeat = 0;

    if (!this.tapPending) return;

    // only charge the part of the first stride not already simulated
    this.tapPending = false;
    this.finishStride();
  };
}
