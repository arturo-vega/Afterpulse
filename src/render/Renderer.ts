import { loadouts } from "../game/Loadouts.ts";
import { SystemView } from "./SystemView.ts";
import { MedicalView } from "./MedicalView.ts";
import { halfWidth, halfHeight } from "../world/Viewport.ts";
import { InventoryView } from "./InventoryView.ts";
import type { Game } from "../game/Game.ts";
import { uiFont, Green, Dim, Drawing, Black, Rule, Bright } from "./Drawing.ts";
import { MapView } from "./MapView.ts";
import { Hud } from "./Hud.ts";

// compose the map, sidebar, and overlays on a shared canvas.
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

  // scale the fixed drawing coordinates to the actual display resolution.
  private resize = () => {
    const screen = this.ink.canvas;
    screen.width = Math.round(screen.clientWidth * window.devicePixelRatio);
    screen.height = Math.round(screen.clientHeight * window.devicePixelRatio);

    this.ink.setTransform(screen.width / 1280, 0, 0, screen.height / 720, 0, 0);
  };

  private examine(game: Game) {
    const p = game.examine!;
    const text = game.observation(p);
    this.ink.font = uiFont;
    this.ink.textAlign = "left";
    this.ink.textBaseline = "top";

    const x = 488,
      y = 16,
      width = 400,
      height = 104;

    this.rect(x, y, width, height, Rule);
    this.rect(x + 1, y + 1, width - 2, height - 2, Black);
    this.ink.fillStyle = Bright;
    this.ink.fillText("EXAMINE   " + p.x + ", " + p.y, x + 14, y + 11);
    this.ink.fillStyle = Bright;
    this.paragraph(text, x + 14, y + 36, width - 28, 19);
  }

  // draw the selection screen before the simulation starts.
  loadout(index: number) {
    this.rect(0, 0, 1280, 720, Black);

    const ctx = this.ink;
    ctx.font = uiFont;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    const line = (text: string, x: number, y: number, color = Green) => {
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    };

    line("A F T E R P U L S E", 240, 152, Bright);
    line("SELECT LOADOUT", 849, 152);
    this.rect(240, 180, 800, 1, Rule);

    loadouts.forEach(({ name, quote, gear }, i) => {
      const y = 196 + i * 101;
      const active = i === index;

      if (active) {
        this.rect(240, y, 800, 96, "#0b2213");
        this.rect(240, y, 3, 96, Bright);
      }

      line(
        (active ? ">  " : "   ") + name.toUpperCase(),
        256,
        y + 32,
        active ? Bright : Green,
      );

      line(quote, 279, y + 60, active ? Bright : Dim);

      gear.forEach((item, j) =>
        line(
          item,
          655,
          y + 48 + (j - (gear.length - 1) / 2) * 20,
          active ? Green : Dim,
        ),
      );
    });

    this.rect(240, 510, 800, 1, Rule);
    line("[UP/DOWN] SELECT", 240, 542);
    line("[ENTER] DEPLOY", 930, 542, Bright);
  }

  // layer the active menus and feedback over the current game state.
  draw(game: Game) {
    const flinch = !game.end && game.player.health.flinchTicks > 0;
    const border = flinch ? "#b33131" : Rule;
    this.rect(0, 0, 1280, 720, Black);
    this.rect(904, 0, 1, 720, border);
    this.rect(16, 608, 888, 1, border);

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

      if (game.examine && !game.system.open) this.examine(game);
    }

    this.hud.draw(game);

    if (game.awaitingComplaint) {
      this.rect(184, 106, 536, 112, Rule);
      this.rect(185, 107, 534, 110, Black);
      this.ink.textAlign = "left";
      this.ink.fillStyle = Bright;
      this.ink.font = uiFont;
      this.ink.fillText("CONNECTION ENDING", 208, 124);
      this.ink.fillStyle = Bright;
      this.ink.fillText("Would you like to file a complaint?", 208, 153);
      this.ink.fillText("[Y] YES     [N] NO", 208, 184);
    }

    if (game.system.open) return this.system.draw(game);

    if (flinch) {
      this.rect(0, 0, 1280, 2, border);
      this.rect(0, 718, 1280, 2, border);
      this.rect(0, 0, 2, 720, border);
      this.rect(1278, 0, 2, 720, border);
    }

    if ((!game.menu.open && !game.medical.open) || !game.incoming) return;

    const tint = game.incoming === "hit" ? "#ff2020" : "#ffe000";
    this.ink.save();
    this.ink.globalAlpha = game.flash * 0.08;
    this.rect(0, 0, 1280, 720, tint);
    this.ink.restore();
  }
}
