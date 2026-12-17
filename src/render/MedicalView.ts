import type { Game } from "../game/Game.ts";
import {
  Drawing,
  Black,
  Bright,
  Green,
  Dim,
  Rule,
  Red,
  uiFont,
} from "./Drawing.ts";

// show injuries alongside treatment choices and carried supplies.
export class MedicalView extends Drawing {
  draw({ player, medical, system }: Game) {
    this.ink.font = uiFont;
    this.ink.textBaseline = "top";
    this.ink.textAlign = "left";

    const h = player.health;
    const selected = h.parts[medical.index];
    this.line("WOUNDS", 20, 22, Bright);
    this.line("TREATMENT", 468, 22, Bright);
    this.rect(449, 18, 1, 504, Rule);

    for (const x of [20, 468]) this.rect(x, 52, 412, 1, Rule);

    h.parts.forEach((part, i) => {
      const y = 76 + i * 36;
      const active = i === medical.index && medical.treatment === undefined;

      if (i === medical.index && !active) this.rect(12, y - 4, 3, 22, Bright);
      if (active) this.rect(16, y - 6, 420, 26, Bright);

      this.line(part.name, 20, y, active ? Black : Green);

      this.line(
        part.status,
        186,
        y,
        active
          ? Black
          : part.bleeding
            ? Red
            : part.rate || part.sealed
              ? Green
              : Dim,
      );
    });

    this.rect(20, 332, 412, 1, Rule);
    this.line("ACTIVE EFFECTS", 20, 354, Bright);

    const effects = [
      ["RE-BLOOD", h.infusion],
      ["NU-FLESH", h.regrowth?.ticks ?? 0],
      ["PAINKILLERS", Math.max(0, ...h.painkillers)],
      ["STIMPACK", Math.max(0, ...h.stimulants)],
    ] as const;

    let y = 387;

    for (const [name, ticks] of effects) {
      if (!ticks) continue;

      this.line(name, 20, y);
      this.line(Math.ceil(ticks / 20) + " S", 186, y);

      if (name === "NU-FLESH" && h.regrowth)
        this.line(h.regrowth.part.name, 280, y);

      if (name === "STIMPACK" || name === "PAINKILLERS") {
        const effect = name === "STIMPACK" ? h.stimEffect : h.painkillerEffect;
        this.line(Math.round(100 * effect) + "%", 280, y);
      }

      y += 24;
    }

    if (y === 387) this.line("NONE", 20, y, Dim);

    if (h.overdose) this.line("OVERDOSE   CRITICAL", 20, 494, Red);
    else if (h.stimulants.length || h.painkillers.length)
      this.line("Repeated use risks overdose.", 20, 494, Bright);

    const options = medical.options;

    if (!options.length) this.line("NO AVAILABLE TREATMENT", 468, 76, Dim);

    options.forEach(({ name, count }, i) => {
      const y = 76 + i * 36;
      const active = medical.treatment === i;

      if (active) this.rect(464, y - 6, 420, 26, Bright);

      this.line(
        name.toUpperCase() + (count === Infinity ? "" : "    x" + count),
        468,
        y,
        active ? Black : Green,
      );
    });

    this.rect(20, 535, 860, 1, Rule);

    const kits = player.inventory.body.items.filter((i) => i.kind === "medkit");

    if (kits.length) {
      this.rect(468, 332, 412, 1, Rule);
      this.line("MEDKIT", 468, 354, Bright);

      const stock = kits.flatMap((k) => k.contents);

      const limits = new Map<string, number>();

      for (const kit of kits) {
        for (const [name, limit] of Object.entries(kit.limits))
          limits.set(name, (limits.get(name) ?? 0) + limit);
      }

      Array.from(limits).forEach(([name, max], i) => {
        const x = 468 + Math.floor(i / 3) * 218,
          y = 387 + (i % 3) * 32;
        this.line(name.toUpperCase(), x, y);

        this.line(
          stock.filter((s) => s.name === name).length + " / " + max,
          x + 115,
          y,
          Bright,
        );
      });
    }

    const care = h.care;

    this.line(
      care
        ? care.label +
            " " +
            care.part.name +
            "   " +
            (care.ticks / 20).toFixed(1) +
            " S"
        : selected.name + "   " + selected.status,
      20,
      552,
      Bright,
    );

    this.line(
      medical.treatment === undefined
        ? system.hints(
            "[UP/DOWN] WOUND   [ENTER] TREATMENTS   [B] BANDAGE   [M/ESC] CLOSE",
          )
        : "[UP/DOWN] TREATMENT   [ENTER] USE   [ESC] BACK",
      20,
      580,
    );
  }

  private line(text: string, x: number, y: number, color = Green) {
    this.ink.fillStyle = color;
    this.ink.fillText(text, x, y);
  }
}
