import type { Play } from "../audio/Effects.ts";
import { Game } from "../game/Game.ts";

import { command, direction } from "./bindings.ts";

export class Keyboard {
  game: Game;
  private keys = new Set<string>();
  private shiftToggle?: string;
  private repeat = 0;
  private tapPending = false;
  dirty = false;

  constructor(sound?: Play) {
    this.game = new Game(sound);
    window.onkeydown = this.press;
    window.onkeyup = this.release;
    window.onblur = () => this.reset();
  }

  private reset() {
    this.keys.clear();
    this.game.triggerHeld = false;
    this.shiftToggle = undefined;
    this.tapPending = false;
    this.repeat = 0;
  }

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
    if (this.game.examine) this.repeat = 3;
    else if (this.game.player.target)
      this.repeat = this.game.targeting.tracking ? 8 : 3;
  }

  private press = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (
      e.repeat &&
      !(this.game.system.open && direction(command(e.code) ?? ""))
    )
      return;
    this.dirty = true;

    if (this.game.awaitingComplaint) {
      this.game.action(e.code);
      this.reset();
      return;
    }
    if (this.game.end && !this.game.canRestart) return;
    if (
      this.game.menu.open &&
      (e.key === "?" || (e.code === "Slash" && e.shiftKey))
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
      this.game = new Game(
        this.game.sound,
        this.game.system.destination ?? this.game.level,
      );
      this.reset();
      return;
    }

    if (
      this.game.menu.open ||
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
