import type { Game } from "../game/Game.ts";
import {
  Drawing,
  painColor,
  Black,
  Bright,
  Green,
  Dim,
  Rule,
  Red,
  Gold,
} from "./Drawing.ts";

export class MedicalView extends Drawing {
  draw({ player, medical }: Game) {
    this.ink.font =
      '13px "SFMono-Regular", Consolas, "Liberation Mono", monospace';
    this.ink.textBaseline = "top";
    this.ink.textAlign = "left";
    const { parts, pain, care } = player.health;

    this.line("BODY", 20, 22, Bright);
    this.line("MEDICAL ITEMS / ON BODY", 468, 22, Bright);
    this.line("PAIN   " + Math.ceil(pain) + " / 100", 20, 51, painColor(pain));
    this.line("Select a wound to treat.", 468, 51, Dim);
    this.rect(449, 18, 1, 507, Rule);
    this.rect(20, 78, 412, 1, Rule);
    this.rect(468, 78, 412, 1, Rule);

    parts.forEach((part, i) => {
      const y = 94 + i * 34;
      const selected = medical.index === i;
      const color = part.bleeding ? Red : part.bandage ? Gold : Green;
      if (selected) this.rect(16, y - 5, 420, 26, color);
      this.line(part.name, 20, y, selected ? Black : color);
      this.line(part.status, 208, y, selected ? Black : color);
    });

    this.line(
      "SEAL PATCH    x" + player.patches,
      468,
      94,
      player.patches ? Bright : Dim,
    );
    this.line("Permanently closes the selected wound.", 468, 123, Dim);
    this.line("[B] BANDAGE   UNLIMITED", 468, 191);
    this.line("Stops bleeding for 60 seconds.", 468, 220, Dim);
    this.line("Sprinting or another hit can break it.", 468, 243, Dim);
    this.rect(20, 535, 860, 1, Rule);
    const status = care
      ? (care.seal ? "SEALING " : "BANDAGING ") +
        care.part.name +
        "   " +
        (care.ticks / 20).toFixed(1) +
        " S"
      : parts[medical.index].name + "   " + parts[medical.index].status;
    this.line(status, 20, 552, care ? Gold : Bright);
    this.line(
      "[UP/DOWN] SELECT   [B] BANDAGE   [ENTER] SEAL PATCH   [M/ESC] CLOSE",
      20,
      580,
    );
  }

  private line(text: string, x: number, y: number, color = Green) {
    this.ink.fillStyle = color;
    this.ink.fillText(text, x, y);
  }
}
