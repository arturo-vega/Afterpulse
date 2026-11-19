import { SystemView } from "./SystemView.ts";
import { MedicalView } from "./MedicalView.ts";
import { halfWidth, halfHeight } from "../world/Viewport.ts";
import { InventoryView } from "./InventoryView.ts";
import type { Game } from "../game/Game.ts";
import { Drawing, Black, Rule } from "./Drawing.ts";
import { MapView } from "./MapView.ts";
import { Hud } from "./Hud.ts";

export class Renderer extends Drawing {
  private map: MapView;
  private inventory: InventoryView;
  private medical: MedicalView;
  private system: SystemView;
  private hud: Hud;

  constructor(screen: HTMLCanvasElement) {
    super(screen);
    this.map = new MapView(screen);
    this.inventory = new InventoryView(screen);
    this.medical = new MedicalView(screen);
    this.system = new SystemView(screen);
    this.hud = new Hud(screen);

    this.resize();
    window.addEventListener("resize", this.resize);
  }

  private resize = () => {
    const screen = this.ink.canvas;
    screen.width = Math.round(screen.clientWidth * window.devicePixelRatio);
    screen.height = Math.round(screen.clientHeight * window.devicePixelRatio);

    this.ink.setTransform(screen.width / 1280, 0, 0, screen.height / 720, 0, 0);
  };

  draw(game: Game) {
    this.rect(0, 0, 1280, 720, Black);
    this.rect(904, 0, 1, 720, Rule);
    this.rect(16, 608, 888, 1, Rule);

    if (game.medical.open) this.medical.draw(game);
    else if (game.menu.open) {
      this.inventory.draw(game);
    } else {
      this.ink.save();
      this.ink.scale(
        904 / ((2 * halfWidth + 3) * 8),
        608 / ((2 * halfHeight + 3) * 10),
      );
      this.map.draw(game);
      this.ink.restore();
    }

    this.hud.draw(game);
    if (game.system.open) return this.system.draw(game);
    if ((!game.menu.open && !game.medical.open) || !game.incoming) return;

    const tint = game.incoming === "hit" ? "#ff2020" : "#ffe000";
    this.ink.save();
    this.ink.globalAlpha = game.flash * 0.08;
    this.rect(0, 0, 1280, 720, tint);
    this.ink.restore();
  }
}
