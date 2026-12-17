import { medications, type Medication } from "./items/Item.ts";
import type { Player } from "./entities/Player.ts";

type Treatment = Medication | "Seal Patch" | "Bandage";

// track the selected injury and the treatments available for it.
export class MedicalMenu {
  open = false;
  index = 0;
  treatment?: number;
  private player: Player;

  constructor(player: Player) {
    this.player = player;
  }

  // include carried kit supplies and hide treatments that cannot help here.
  get options() {
    const { health, inventory } = this.player;
    const part = health.parts[this.index];
    const available: { name: Treatment; count: number }[] = [];

    if (part.rate && inventory.patches.length)
      available.push({ name: "Seal Patch", count: inventory.patches.length });

    for (const name of medications) {
      if (
        name === "Nu-Flesh" &&
        (health.regrowth || (!part.rate && !part.sealed))
      )
        continue;

      if (name === "Re-Blood" && (health.infusion || this.player.blood >= 5000))
        continue;

      const count = inventory.supplies.filter(
        (i) => i.kind === "medicine" && i.name === name,
      ).length;

      if (count) available.push({ name, count });
    }

    if (part.bleeding) available.push({ name: "Bandage", count: Infinity });

    return available;
  }

  // start at the current treatment or the most serious wound.
  show() {
    const { health } = this.player;
    this.open = true;
    this.treatment = undefined;
    this.index = health.parts.indexOf(health.care?.part ?? health.worst);
  }

  // select a body part first, then choose a treatment.
  input(key: string) {
    if (
      (key === "Escape" && this.treatment !== undefined) ||
      key === "ArrowLeft"
    ) {
      this.treatment = undefined;
      return;
    }

    if (key === "Escape" || key === "KeyM") {
      this.open = false;
      return;
    }

    const { health, inventory } = this.player;
    if (health.care) return;

    const part = health.parts[this.index];

    if (key === "KeyB") {
      this.treatment = undefined;
      return health.start(part, false, inventory);
    }

    const delta = ["ArrowUp", "KeyK", "Numpad8"].includes(key)
      ? -1
      : ["ArrowDown", "KeyJ", "Numpad2"].includes(key)
        ? 1
        : 0;

    const enter = key === "Enter" || key === "NumpadEnter";

    if (this.treatment === undefined) {
      if (enter || key === "ArrowRight") {
        if (!this.options.length) return "No available treatment.";
        this.treatment = 0;
      } else
        this.index =
          (this.index + delta + health.parts.length) % health.parts.length;

      return;
    }

    const options = this.options;

    if (!options.length) {
      this.treatment = undefined;
      return;
    }

    this.treatment = (this.treatment + delta + options.length) % options.length;

    if (!enter) return;

    const { name } = options[this.treatment];
    this.treatment = undefined;

    if (name === "Seal Patch" || name === "Bandage")
      return health.start(part, name === "Seal Patch", inventory);

    return health.use(name, inventory, part);
  }
}
