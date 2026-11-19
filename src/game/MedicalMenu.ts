import type { Player } from "./Player.ts";

export class MedicalMenu {
  open = false;
  index = 0;
  private player: Player;

  constructor(player: Player) {
    this.player = player;
  }

  show() {
    const { health } = this.player;
    this.open = true;
    this.index = health.parts.indexOf(health.care?.part ?? health.worst);
  }

  input(key: string) {
    if (key === "Escape" || key === "KeyM") {
      this.open = false;
      return;
    }

    const { health, inventory } = this.player;
    if (health.care) return;
    const count = health.parts.length;
    if (["ArrowUp", "KeyK", "Numpad8"].includes(key))
      this.index = (this.index + count - 1) % count;
    if (["ArrowDown", "KeyJ", "Numpad2"].includes(key))
      this.index = (this.index + 1) % count;
    if (["KeyB", "Enter", "NumpadEnter"].includes(key))
      return health.start(health.parts[this.index], key !== "KeyB", inventory);
  }
}
