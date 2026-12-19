import { drawTileArt } from "./TileArt.ts";
import { panelPhase } from "../game/levels/Layouts.ts";
import { fluids, type Stains } from "../world/Fluids.ts";
import type { Tile } from "../world/Tile.ts";
import type { Fuse } from "../game/Explosions.ts";
import { inView, halfWidth, halfHeight } from "../world/Viewport.ts";
import { font } from "./font.ts";
import type { Human } from "../game/entities/Human.ts";
import { Dummy } from "../game/entities/Dummy.ts";
import type { Game } from "../game/Game.ts";

import { Pulse } from "../game/entities/Pulse.ts";
import { same, type Point } from "../world/geometry.ts";
import {
  Drawing,
  Black,
  Bright,
  Gold,
  Cyan,
  Green,
  Red,
  Yellow,
} from "./Drawing.ts";

// keep role letters stable while color shows allegiance to the player.
const humanGlyphs: Record<Human["name"], string> = {
  Guard: "H",
  Security: "H",
  Rebel: "H",
  Zombie: "Z",
  Civillian: "C",
  Dancer: "D",
  DJ: "J",
  Gandere: "G",
};

const faded = {
  pool: "#282828",
  center: "#515151",
  drop: "#444444",
  speck: "#393939",
};

const decks = ["#030403", "#040705", "#07100a", "#0c1a10", "#152718"];
const floor = ["#383838", "#48504b", "#627864", "#8caa93", "#c3e6ca"];
const glow = ["", "#232319", "#403820", "#69572a", "#a38240"];
const wall = ["#626462", "#748379", "#89a898", "#afcdbd", "#dbf6e6"];

function aimColor(accuracy: number) {
  if (accuracy >= 85) return "#599cff";
  if (accuracy >= 60) return Green;
  if (accuracy >= 35) return Yellow;

  return Red;
}

// draw the visible map, remembered terrain, actors, and transient effects.
export class MapView extends Drawing {
  private origin = { x: 0, y: 0 };

  // translate a world tile into a position relative to the camera.
  private screen(p: Point) {
    return {
      x: p.x - this.origin.x + halfWidth,
      y: p.y - this.origin.y + halfHeight,
    };
  }

  private inside(p: Point) {
    return inView(this.origin, p);
  }

  draw(game: Game) {
    const edit = game.system.open ? game.system.debug.cursor : undefined;
    const player = game.player.position;

    this.origin = edit
      ? {
          x: Math.min(
            edit.x + halfWidth - 2,
            Math.max(player.x, edit.x - halfWidth + 2),
          ),
          y: Math.min(
            edit.y + halfHeight - 2,
            Math.max(player.y, edit.y - halfHeight + 2),
          ),
        }
      : (game.examine ?? player);

    const sight = game.sight;
    const reveal = edit || game.system.debug.fullBright;
    game.refreshSight();

    this.rect(
      8,
      10,
      (2 * halfWidth + 1) * 8,
      (2 * halfHeight + 1) * 10,
      game.player.health.flinchTicks && !game.end ? "#210505" : "#000000",
    );

    for (let y = 0; y <= 2 * halfHeight; y++) {
      for (let x = 0; x <= 2 * halfWidth; x++) {
        const p = {
          x: this.origin.x + x - halfWidth,
          y: this.origin.y + y - halfHeight,
        };

        if (!game.hall.contains(p)) continue;

        const tile = game.hall.at(p);
        const symbol = reveal ? sight.symbol(tile) : sight.remembered(p);
        if (!symbol) continue;

        // anchor stars to vacuum tiles so they stay still while the camera moves.
        if (symbol === " ") {
          if (game.level === "station" && (reveal || game.canSee(p))) {
            const hash = (p.x * 31 + p.y * 53) % 17;
            if (hash < 4)
              this.rect(x * 8 + 10 + hash, y * 10 + 12 + hash, 1, 1, "#97aca9");
          }

          continue;
        }

        const visible = !!edit || game.canSee(p);
        const level = reveal ? Math.max(2, sight.level(p)) : sight.level(p);
        const flash = visible && sight.highlight(p);
        const emergency = visible && sight.emergencyAt(p);
        const deck = emergency
          ? level === 2
            ? "#531419"
            : "#2d0e12"
          : flash
            ? glow[flash]
            : visible
              ? decks[level]
              : "#070707";
        const px = (x + 1) * 8,
          py = (y + 1) * 10;

        if (symbol === ".") {
          this.rect(px, py, 8, 10, deck);

          // mark the seams between concrete slabs in the courtyard.
          if (visible && tile.floor.material === "concrete") {
            if (p.x % 4 === 0) this.rect(px, py, 1, 10, decks[0]);
            if (p.y % 3 === 0) this.rect(px, py, 8, 1, decks[0]);
          }

          if (visible && tile.room) {
            const plate = emergency
              ? "#691f22"
              : ["#101517", "#151f23", "#233136", "#304348", "#40565a"][level];

            this.rect(px, py, 7, 1, plate);
            this.rect(px, py, 1, 9, plate);

            if ((p.x + p.y) % 4 === 0) this.rect(px + 5, py + 7, 1, 1, plate);
          }

          if (visible && tile.floor.material === "light panel") {
            const phase = panelPhase(tile.x, tile.y, game.tick);

            this.rect(
              px,
              py,
              7,
              9,
              ["#192136", "#283b63", "#594072", "#28746e"][phase],
            );
          }

          this.rect(
            px + 3,
            py + 4,
            1,
            1,
            flash ? "#fff5cf" : visible ? floor[level] : "#343434",
          );

          const stains = visible ? tile.stains : sight.rememberedStains(p);

          if (stains) this.stain(px, py, tile, stains, visible);

          continue;
        }

        if (symbol === "X") {
          this.rect(px, py, 7, 9, visible ? wall[level] : "#484848");

          this.rect(
            px + 1,
            py + 1,
            5,
            7,
            flash ? glow[flash] : visible ? "#263a36" : "#202020",
          );

          continue;
        }

        this.rect(px, py, 8, 10, deck);

        if (drawTileArt(this.ink, symbol, px, py, level, visible)) continue;

        const colors: Record<string, string> = {
          "+": Gold,
          O: "#ff9461",
          "=": Cyan,
          ">": Cyan,
          L: "#fff59c",
          F: "#a4f3ff",
          S: "#e493c2",
          P: "#b0a3ff",
          D: "#b4c5d2",
          "/": "#7891a3",
          "!": "#ff6e44",
        };

        this.glyph(
          { x, y },
          symbol,
          emergency
            ? Red
            : visible
              ? (colors[symbol] ?? wall[level])
              : "#595959",
          deck,
        );
      }
    }

    const draw = (p: Point, symbol: string, color: string) => {
      if (this.inside(p) && (edit || game.canSee(p)))
        this.glyph(this.screen(p), symbol, color);
    };

    const overlay = (p: Point, symbol: string, color: string) => {
      if (!this.inside(p) || (!edit && !game.canSee(p))) return;
      const { x, y } = this.screen(p);
      this.text(symbol, x + 1, y + 1, color);
    };

    for (const drop of game.items)
      if (drop.item !== game.objective) overlay(drop, drop.item.symbol, Gold);

    if (game.inventory.ground) overlay(game.inventory.ground, "R", Cyan);

    for (const body of game.corpses) {
      if (!this.inside(body) || (!edit && !game.canSee(body))) continue;

      const pos = this.screen(body);
      const x = (pos.x + 1) * 8,
        y = (pos.y + 1) * 10;
      this.rect(x, y + 5, 8, 3, "#65252a");
      this.rect(x, y + 3, 2, 2, "#ebc2a2");
      this.rect(x + 2, y + 4, 3, 2, "#b29b90");
      this.rect(x + 3, y + 3, 2, 1, "#d6b8ad");
      this.rect(x + 5, y + 4, 3, 1, "#a58f89");
      this.rect(x + 5, y + 6, 2, 1, "#a58f89");
    }

    // keep mission items visible over bodies and other drops.
    if (game.objective) {
      const drop = game.items.find((d) => d.item === game.objective);
      if (drop) draw(drop, drop.item.symbol, Gold);
    }

    if (!edit)
      for (const [enemy, point] of game.lastSeen) {
        if (this.inside(point) && !game.canSee(point))
          this.glyph(this.screen(point), enemy.glyph, "#878787", "#070707");
      }

    for (const human of game.humans) {
      const color = human.hostile ? Red : human.friendly ? Green : Yellow;
      draw(human.position, humanGlyphs[human.name], color);
    }

    for (const enemy of game.enemies)
      draw(enemy.position, enemy.glyph, enemy instanceof Dummy ? Yellow : Red);

    if (edit) {
      if (this.inside(player))
        this.glyph(this.screen(player), "@", Black, Bright);

      const p = this.screen(edit);
      this.ink.strokeStyle = Bright;
      this.ink.strokeRect((p.x + 1) * 8 - 1, (p.y + 1) * 10 - 1, 10, 12);
      return;
    }

    const target = game.player.target;
    let endpoint = target;

    if (target) {
      const cover = game.player.cover;
      const preview = new Pulse(game, target, {
        preview: true,
        visibleOnly: true,
      });

      endpoint = preview.path.at(-1) ?? target;

      // space dots along the straight line, one per eight-direction step.
      const dx = endpoint.x - player.x;
      const dy = endpoint.y - player.y;
      const steps = Math.max(Math.abs(dx), Math.abs(dy));

      for (let i = 1; i <= steps; i++) {
        const point = {
          x: player.x + (dx * i) / steps,
          y: player.y + (dy * i) / steps,
        };

        const { x, y } = this.screen(point);
        const accuracy = game.player.accuracyAt(point, cover);

        this.rect(
          Math.round(x * 8 + 11),
          Math.round(y * 10 + 14),
          2,
          2,
          aimColor(accuracy),
        );
      }
    }

    if (game.flash && game.pulseTrace?.path === game.trace) {
      for (const [i, tile] of game.trace.entries()) {
        if (!this.inside(tile) || !game.canSee(tile)) continue;

        const p = this.screen(game.pulseTrace.samples[i]);

        this.rect(
          Math.round(p.x * 8 + 11),
          Math.round(p.y * 10 + 14),
          2,
          2,
          Gold,
        );
      }
    } else if (game.flash) for (const p of game.trace) draw(p, "*", Gold);

    this.drawIncoming(game);

    for (const flight of game.flights) {
      const frame = flight.frame(game.tick);
      if (!frame) continue;

      if (!flight.launcherOrigin)
        for (const { tile, position } of flight.trail()) {
          if (!this.inside(tile) || !game.canSee(tile)) continue;

          const dot = this.screen(position);

          this.rect(
            Math.round(dot.x * 8 + 11),
            Math.round(dot.y * 10 + 14),
            2,
            2,
            position.z > 0.38
              ? "#b2c9ff"
              : position.z < -0.38
                ? "#d59367"
                : "#98b8c9",
          );
        }

      if (!this.inside(frame.point) || !game.canSee(frame.point)) continue;

      const p = this.screen(flight.visualPosition() ?? frame.point);
      const x = Math.round(p.x * 8 + 11),
        y = Math.round(p.y * 10 + 14);

      if (flight.launcherOrigin) {
        this.grenade(x, y, 2, frame.impact ? Red : Gold);
        continue;
      }

      this.rect(x - 2, y - 2, 6, 6, Black);
      this.rect(x - 1, y - 1, 4, 4, "#ffffff");

      if (!frame.impact) continue;

      this.rect(x - 4, y, 2, 2, "#ffffff");
      this.rect(x + 4, y, 2, 2, "#ffffff");
      this.rect(x, y - 4, 2, 2, "#ffffff");
      this.rect(x, y + 4, 2, 2, "#ffffff");
    }

    for (const fuse of game.explosions.fuses) this.drawFuse(game, fuse);

    for (const burst of game.explosions.bursts) {
      for (const point of burst.area)
        draw(point, "*", game.tick % 2 ? Gold : Red);
    }

    if (!game.player.dead && this.inside(player))
      this.glyph(this.screen(player), "@", Black, Bright);

    for (const actor of [game.player, ...game.humans]) {
      if (
        actor.dead ||
        !actor.endurance.collapsed ||
        !this.inside(actor.position) ||
        !game.canSee(actor.position)
      )
        continue;

      const p = this.screen(actor.position);
      const x = (p.x + 2) * 8 - 2,
        y = (p.y + 1) * 10 - 2;
      this.rect(x - 1, y - 1, 4, 9, Black);
      this.rect(x, y, 2, 4, Red);
      this.rect(x, y + 5, 2, 2, Red);
    }

    if (game.examine) return this.cursor(game.examine, Bright);
    if (!target || !endpoint) return;

    this.cursor(endpoint, Cyan);
    if (!same(endpoint, target)) this.cursor(target, Red);
  }

  // outline the centered shot endpoint and any blocked cursor beyond it.
  private cursor(point: Point, color: string) {
    if (!this.inside(point)) return;

    const cursor = this.screen(point);
    this.ink.strokeStyle = color;

    this.ink.strokeRect(
      (cursor.x + 1) * 8 - 0.5,
      (cursor.y + 1) * 10 - 0.5,
      9,
      11,
    );
  }

  // draw one moving bullet or a widening cluster of shotgun pellets.
  private drawIncoming(game: Game) {
    for (const shot of game.incomingShots) {
      const { origin, target, spacing } = shot;
      const progress = (game.tick - shot.start + 1) / shot.duration;
      const dx = (target.x - origin.x) * progress;
      const dy = (target.y - origin.y) * progress;
      const count = spacing ? 2 : 0;
      const size = spacing ? 2 : 4;

      for (let i = -count; i <= count; i++) {
        const offset = i * (spacing ?? 0);
        const point = {
          x: origin.x + dx - dy * offset,
          y: origin.y + dy + dx * offset,
        };

        const tile = { x: Math.round(point.x), y: Math.round(point.y) };
        if (!this.inside(tile) || !game.canSee(tile)) continue;

        const p = this.screen(point);
        const x = Math.round(p.x * 8 + 12 - size / 2);
        const y = Math.round(p.y * 10 + 15 - size / 2);

        this.rect(x - 1, y - 1, size + 2, size + 2, Black);
        this.rect(x, y, size, size, "#ffffff");
      }
    }
  }

  // fit overlapping fluids into one tile while preserving their colors.
  private stain(
    x: number,
    y: number,
    tile: Tile,
    stains: Stains,
    visible: boolean,
  ) {
    const flip = (tile.x + tile.y) % 2 === 0 ? 1 : -1;
    let i = 0;

    for (const [fluid, amount] of stains) {
      const color = visible ? fluids[fluid] : faded;
      const size = Math.min(3, 1 + Math.floor(amount / 6));
      // give each fluid a slice of the tile where trails cross
      const left = Math.floor((i * 8) / stains.size);
      const right = Math.floor((++i * 8) / stains.size);
      const center = Math.floor((left + right - 1) / 2);
      const start = Math.max(left, center - size);
      const end = Math.min(right, center + size + 1);
      this.rect(x + start, y + 4 - size, end - start, size * 2 + 1, color.pool);
      this.rect(x + center, y + 4, 2, 2, color.center);

      this.rect(
        x + center + flip * Math.min(3, center - left),
        y + 2,
        1,
        2,
        color.drop,
      );

      this.rect(
        x + center - flip * Math.min(2, center - left),
        y + 7,
        1,
        1,
        color.speck,
      );
    }
  }

  private grenade(x: number, y: number, lift: number, color: string) {
    this.rect(x - 1, y + 2, 4, 1, "#475244");
    this.rect(x - 1, y - lift, 4, 2, color);
    this.rect(x, y - lift - 1, 2, 4, color);
    this.rect(x, y - lift, 1, 1, "#ffffff");
  }

  private drawFuse(game: Game, fuse: Fuse) {
    const age = game.tick - fuse.landing;

    if (age < 0) {
      const progress = (game.tick - fuse.start) / (fuse.landing - fuse.start);
      const step = progress * (fuse.path.length - 1);
      const from = fuse.path[Math.floor(step)];
      const to = fuse.path[Math.ceil(step)];
      const fraction = step - Math.floor(step);

      const point = {
        x: from.x + (to.x - from.x) * fraction,
        y: from.y + (to.y - from.y) * fraction,
      };

      const tile = fuse.path[Math.round(step)];
      if (!this.inside(tile) || !game.canSee(tile)) return;

      const screen = this.screen(point);
      const lift = Math.round(12 * Math.sin(Math.PI * progress));

      this.grenade(
        Math.round(screen.x * 8 + 11),
        Math.round(screen.y * 10 + 14),
        lift,
        Gold,
      );

      return;
    }

    if (!this.inside(fuse.position) || !game.canSee(fuse.position)) return;

    const p = this.screen(fuse.position);
    const x = p.x * 8 + 11,
      y = p.y * 10 + 14;

    if (age < 4) {
      this.grenade(x, y, [0, 3, 1, 0][age], Gold);

      const radius = age + 2;
      this.rect(x - radius, y, 1, 1, "#ffffff");
      this.rect(x + radius, y, 1, 1, "#ffffff");
      return;
    }

    this.glyph(p, "G", game.tick % 6 < 3 ? Red : Gold);
  }

  // draw a single map symbol using the bitmap font.
  private glyph(p: Point, symbol: string, color: string, background = Black) {
    this.rect((p.x + 1) * 8, (p.y + 1) * 10, 8, 10, background);

    if (symbol === "@" && background === Bright) {
      drawTileArt(
        this.ink,
        "astronaut",
        (p.x + 1) * 8,
        (p.y + 1) * 10,
        4,
        true,
      );

      return;
    }

    this.text(symbol, p.x + 1, p.y + 1, color);
  }

  private text(value: string, column: number, row: number, color: string) {
    this.ink.fillStyle = color;

    for (const char of value) {
      const x = column++ * 8 + 1;
      if (char === " ") continue;

      const width = char === "#" || char === "@" ? 1 : 2;
      const glyph = font[char] ?? font["?"];

      for (let y = 0; y < glyph.length; y++) {
        for (let bit = 0; bit < 5; bit++) {
          if (glyph[y] & (16 >> bit))
            this.ink.fillRect(x + bit, row * 10 + 1 + y, width, 1);
        }
      }
    }
  }
}
