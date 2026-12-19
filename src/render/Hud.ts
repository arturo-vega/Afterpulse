import { levels } from "../world/Visibility.ts";
import { kg } from "../game/items/Item.ts";
import type { Game } from "../game/Game.ts";
import { same } from "../world/geometry.ts";
import {
  painColor,
  uiFont,
  Drawing,
  Bright,
  Green,
  Dim,
  Rule,
  Red,
} from "./Drawing.ts";

const left = 922;
const right = 1262;
const lineHeight = 18;

// cycle each digit at its own rate without changing the magazine itself.
function faultyCount(tick: number) {
  const digit = (speed: number) => Math.floor(tick * speed) % 10;

  return `${digit(2 / 3)}${digit(1)}/${digit(4 / 5)}${digit(3 / 5)}`;
}

// show the current run, player condition, equipment, and action prompts.
export class Hud extends Drawing {
  draw(game: Game) {
    this.ink.font = uiFont;
    this.ink.textBaseline = "top";

    const { position } = game.player;
    this.field(1, "TIME", game.time);

    const light = game.sight.level(position);
    this.meter(5, "LIGHT", light / 4, levels[light]);

    const sound = game.acoustics.levelAt(position, game.tick);
    this.meter(4, "SOUND", sound / 60, String(Math.round(sound)));

    const speed = game.player.endurance.speed(
      game.sprintSelected,
      game.inventory.loadFactor,
    );

    this.field(6, "SPEED", speed.toFixed(2) + " TILES/S");

    this.separator(6.5);
    this.vitals(game);
    this.separator(12.5);
    this.equipment(game);

    const ready = game.player.readiness;
    this.meter(3, "READINESS", ready / 100, Math.round(ready) + "%");

    const armor = game.inventory.armor;

    this.field(
      20,
      game.system.hints("ARMOR [/]"),
      armor
        ? armor.name.toUpperCase() + " + HELMET " + armor.condition + "%"
        : "NONE",
    );

    const grenades = game.inventory.body.items.filter(
      (i) => i.kind === "grenade",
    ).length;

    this.field(
      21,
      "GRENADES [G]",
      game.explosions.ready ? "READY" : String(grenades),
    );

    const fuse = game.explosions.nextFuse;

    if (fuse)
      this.field(
        22,
        "FUSE",
        ((fuse.until - game.tick) / 20).toFixed(1) + " S",
        Red,
      );

    this.separator(23);

    const { grams, ground } = game.inventory;
    const loadColor = grams >= 16000 ? Red : grams >= 10000 ? "#ffde54" : Green;
    this.field(24, "WEIGHT", kg(grams), loadColor);

    this.field(
      25,
      "RUCKSACK",
      !game.inventory.packGrams ? "NONE" : ground ? "OFF" : "WORN",
    );

    this.field(26, "[I] INVENTORY", "");

    if (game.player.health.overdose)
      this.field(27, "OVERDOSE", "CRITICAL", Red);

    this.field(28, "[ENTER] MENU", "");

    if (game.zombieMadness) {
      const escape = same(position, game.hall.exit)
        ? "ESCAPE [G]"
        : "ESCAPE VIA CENTER >";
      this.field(
        31,
        "OBJECTIVE",
        game.zombieMadness.unlocked
          ? escape
          : `SURVIVE ${game.zombieMadness.unlockTime}`,
      );
    } else if (game.level === "club") {
      this.field(
        30,
        "DANCE CLUB",
        game.madness ? "MADNESS MODE" : "DJ SET",
        game.madness ? Red : Green,
      );

      this.field(
        31,
        "OBJECTIVE",
        game.madness ? "EXIT EAST >" : "KILL DJ [J] NORTH",
      );
    } else if (game.rent) {
      const collected = game.carryingObjective;
      let objective = "FIND GANDERE [G] EAST";

      if (collected) objective = "EXIT WEST >";
      else if (game.objective) objective = "[G] TAKE RENT MONEY";
      else if (game.rent.entered) objective = "KILL GANDERE [G]";

      this.field(30, "RENT'S DUE", collected ? "COLLECTED" : "UNPAID");
      this.field(31, "OBJECTIVE", objective);
    } else if (game.level === "station") {
      this.field(
        30,
        "SECTION",
        game.hall.at(position).room?.toUpperCase() ?? "BULKHEAD",
      );
      this.field(
        31,
        "SECURITY",
        game.security?.level.toUpperCase() ?? "ALLIED",
      );
    } else if (game.objective) {
      this.field(
        30,
        "SECTION",
        game.hall.at(position).room?.toUpperCase() ?? "BULKHEAD DOOR",
      );

      this.field(
        31,
        "OBJECTIVE",
        game.carryingObjective ? "RETURN TO AIRLOCK" : "BRIDGE FLIGHT RECORDER",
      );
    }

    this.log(game);
  }

  private label(
    value: string,
    x: number,
    y: number,
    color = Green,
    align: CanvasTextAlign = "left",
  ) {
    this.ink.fillStyle = color;
    this.ink.textAlign = align;
    this.ink.fillText(value, x, y);
  }

  private meter(
    row: number,
    name: string,
    fraction: number,
    value: string,
    color = Green,
  ) {
    this.field(row, name, value);

    for (let i = 0; i < 12; i++)
      this.rect(
        left + 84 + i * 12,
        row * lineHeight + 2,
        9,
        8,
        i < Math.ceil(12 * fraction) ? color : Rule,
      );
  }

  private separator(row: number) {
    this.rect(left, row * lineHeight + 6, right - left, 1, Rule);
  }

  private field(row: number, name: string, value: string, color = Bright) {
    this.label(name, left, row * lineHeight);
    this.label(value, right, row * lineHeight, color, "right");
  }

  private vitals({ player, tick, sprintSelected, system }: Game) {
    const { pressure, blood, wound } = player;
    const blink = tick % 16 < 8 ? Red : "#782525";
    const warning = player.criticalBlood
      ? blink
      : wound || blood < 3500
        ? Red
        : Bright;

    const collapsed = player.endurance.collapsed;

    const pace = collapsed
      ? "COLLAPSED"
      : sprintSelected
        ? "SPRINTING"
        : "WALKING";

    this.field(2, "PACE", pace, collapsed ? blink : Bright);

    const pain = Math.ceil(player.health.effectivePain);
    this.field(7, "PAIN", pain + " / 100", painColor(pain));

    const pulseColor =
      player.pulse >= 180 ? blink : player.pulse >= 160 ? Red : Bright;
    this.field(8, "PULSE", player.pulse + " BPM", pulseColor);

    this.field(
      9,
      "PRESSURE",
      pressure.systolic + "/" + pressure.diastolic + " mmHg",
    );

    // keep simultaneous loss and infusion visible beside the blood total.
    const total = Math.ceil(blood) + " ML";
    const gain = player.infusionRate ? `(+${player.infusionRate} ML/S)  ` : "";
    const loss = wound ? `(-${wound} ML/S)  ` : "";
    const y = 10 * lineHeight;

    this.label("BLOOD", left, y);

    if (loss)
      this.label(
        loss,
        right - this.ink.measureText(gain + total).width,
        y,
        Red,
        "right",
      );

    if (gain)
      this.label(
        gain,
        right - this.ink.measureText(total).width,
        y,
        Green,
        "right",
      );

    this.label(total, right, y, warning, "right");

    const filled = Math.ceil((34 * blood) / 5000);

    for (let i = 0; i < 34; i++) {
      this.rect(
        left + i * 10,
        11 * lineHeight,
        8,
        6,
        i < filled ? warning : Rule,
      );
    }

    this.field(12, system.hints("[M] MEDICAL"), "");
  }

  // reserve the same rows for the active item's controls and status.
  private equipment({ player, inventory, tick }: Game) {
    const active = inventory.active;

    this.field(
      13,
      "HELD",
      active?.name.toUpperCase() ?? "UNARMED",
      active?.overheated ? (tick % 12 < 6 ? Red : "#802020") : Bright,
    );

    this.field(
      14,
      "TO HIT",
      player.target && !same(player.target, player.position)
        ? (player.accuracy < 0.1 ? "<0.1" : player.accuracy.toFixed(1)) + "%"
        : "--",
    );

    if (active?.breech) {
      const b = active.breech;

      this.field(
        15,
        active.definition.breech!.toUpperCase() + " [C]",
        b.open ? "OPEN" : "CLOSED",
      );

      this.field(16, "LOADED [R]", b.rounds + "/" + b.capacity);
      this.field(17, "SPENT [U]", String(b.spent));

      this.field(
        19,
        "RESERVE",
        String(
          inventory.body.items.reduce(
            (n, i) =>
              n +
              ((active.definition.volley && i.kind === "shells") ||
              (!active.definition.volley &&
                i.kind === "ammo" &&
                i.caliber === active.caliber)
                ? i.rounds
                : 0),
            0,
          ),
        ),
      );
    } else if (active?.tube) {
      const tube = active.tube;
      this.field(15, "MODE [V]", active.fireMode.label);
      this.field(16, "TUBE [R]", tube.rounds + "/" + tube.capacity);

      this.field(
        17,
        "SHELLS",
        String(
          inventory.body.items.reduce(
            (n, i) => n + (i.kind === "shells" ? i.rounds : 0),
            0,
          ),
        ),
      );

      this.field(19, "CHAMBER [C] [U]", active.chambered ? "LOADED" : "EMPTY");
    } else if (active?.launcher?.active) {
      this.field(15, "MODE [T]", "LAUNCHER");

      this.field(
        16,
        "PAYLOAD [R]",
        active.launcher.loaded ? "LOADED" : "EMPTY",
      );

      this.field(
        17,
        "RESERVE",
        String(inventory.body.items.filter((i) => i.kind === "payload").length),
      );
    } else if (active && active.family !== "energy") {
      if (active.launcher)
        this.field(
          18,
          "LAUNCHER [T]",
          active.launcher?.loaded ? "LOADED" : "EMPTY",
        );
      else if (active.family === "caseless" && active.carry === "slung")
        this.field(
          18,
          "HEAT",
          Math.round(active.heat) + "%",
          active.heat >= 76 ? Red : Bright,
        );

      const mag = active.magazine;
      const count = active.spares.length;

      this.field(15, "MODE [V]", active.fireMode.label);

      const faulty = mag?.kind === "magazine" && mag.unauthorized;
      const reading = mag ? mag.rounds + "/" + mag.capacity : "--";

      this.field(
        16,
        mag ? "MAGAZINE [U]" : "MAGAZINE [R]",
        faulty ? faultyCount(tick) : reading,
        faulty ? "#ffffff" : Bright,
      );

      this.field(
        19,
        "CHAMBER [C]",
        active.chambered ? "LOADED" : "EMPTY",
        active.chambered ? Bright : "#ffde54",
      );

      this.field(17, "RESERVE", count + (count === 1 ? " MAG" : " MAGS"));
    } else if (active) {
      const { equipped, phase, charge, cells } = active;
      this.field(15, "LINK", equipped ? phase.toUpperCase() : "--");

      this.field(
        16,
        "CHARGE",
        equipped ? charge + "/" + (active.magazine?.capacity ?? "--") : "--",
      );

      this.field(
        17,
        "RESERVE",
        cells.length + (cells.length === 1 ? " CELL" : " CELLS"),
      );
    }
  }

  private log(game: Game) {
    const entries = game.logEntries.slice().reverse();

    entries.forEach(({ time, message, highlight }, index) => {
      const y = 615 + index * 16;
      const color = message.includes("Wounded") ? Red : Green;

      this.label(time, 16, y, Dim);
      this.label(
        game.system.hints(message),
        72,
        y,
        highlight ? "#ffffff" : color,
      );
    });

    if (
      !game.examine &&
      !game.adjacentPickup &&
      !game.end &&
      game.notice &&
      game.tick < game.notice.until
    ) {
      this.label(
        "> " + game.system.hints(game.notice.message.toUpperCase()),
        16,
        699,
        "#ffffff",
      );
      return;
    }

    const prompt = "> " + game.system.hints(this.prompt(game));
    this.label(prompt, 16, 699, game.end === "SIGNAL LOST" ? Red : Bright);

    if (game.tick % 20 >= 12) return;

    this.rect(22 + this.ink.measureText(prompt).width, 699, 7, 13, Bright);
  }

  // show the most urgent available action in the command line.
  private prompt(game: Game) {
    const { player } = game;
    if (game.awaitingComplaint) return "AWAITING RESPONSE";
    if (game.end && !game.canRestart) return game.end;
    if (game.end) return game.end + "   [ENTER] RESTART";

    const care = player.health.care;

    if (care)
      return (
        care.label +
        " " +
        care.part.name +
        "   " +
        (care.ticks / 20).toFixed(1) +
        " S"
      );

    if (game.examine) return "[DIRECTIONS] EXAMINE   [X/ESC] CLOSE";
    if (game.adjacentPickup)
      return "[DIRECTION] ADJACENT   [5/SPACE/G] HERE   [ESC] CANCEL";
    if (game.menu.open && game.menu.inspecting) return "[ESC] BACK";
    if (game.menu.open && game.menu.pile) return "GROUND TRANSFER";
    if (game.medical.open) return "MEDICAL";
    if (game.menu.open)
      return "[/] WEAR / DROP PACK OR ARMOR   [G] PICK UP LOOSE ITEM";

    if (game.explosions.ready)
      return player.target && same(player.position, player.target)
        ? "MOVE RETICLE   [ESC] CANCEL"
        : "[F] THROW    [ESC] CANCEL";

    if (player.endurance.collapsed)
      return "COLLAPSED   [B] BANDAGE   [M] MEDICAL";
    if (game.impact && game.tick < game.impact.until)
      return game.impact.message.toUpperCase();
    if (player.target && same(player.target, player.position))
      return "MOVE RETICLE   [SHIFT] FREE AIM   [ESC] CANCEL";
    if (game.inventory.active?.breech?.open)
      return "[R] LOAD   [U] CLEAR   [C] CLOSE";

    const pile = game.pileSummary(player.position);
    if (pile) return pile + "  [G] TRANSFER";
    if (game.inventory.atPack(player.position))
      return "[G] OPEN RUCKSACK   [/] WEAR";
    if (player.wound) return "[B] BANDAGE   [M] MEDICAL";

    const drop = game.items.find((item) => same(player.position, item));

    if (drop?.item.kind === "armor" && !game.inventory.armor)
      return (
        "[/] WEAR " + drop.item.name.toUpperCase() + " + HELMET   [G] STORE"
      );

    if (drop) return "[G] PICK UP " + drop.item.name.toUpperCase();

    const active = game.inventory.active;
    if (!active) return "FIND WEAPON";

    if (active.breech) {
      if (!active.breech.rounds)
        return active.definition.volley
          ? "[U] EMPTY & OPEN"
          : "[C] OPEN CYLINDER";

      return player.target
        ? "[F] FIRE   [ESC] CANCEL"
        : "[F] AIM   [C] OPEN   [Q] SWITCH";
    }

    if (active.tube) {
      if (!active.chambered)
        return active.tube.rounds ? "[C] CYCLE" : "[R] RELOAD";

      return player.target
        ? "[F] FIRE   [ESC] CANCEL"
        : "[F] AIM   [V] MODE   [R] LOAD";
    }

    if (active.launcher?.active) {
      if (!active.launcher.loaded) return "[R] LOAD   [T] RIFLE";

      return player.target
        ? "[F] LAUNCH   [ESC] CANCEL"
        : "[F] AIM   [T] RIFLE";
    }

    if (active.family !== "energy") {
      if (!active.chambered) {
        if (active.magazine?.rounds) return "[C] CYCLE";
        return active.magazine ? "[U]   [I] INVENTORY" : "[R]   [I] INVENTORY";
      }

      return player.target
        ? "[F] FIRE   [V] MODE   [ESC] CANCEL"
        : "[F] AIM   [V] MODE   [Q] SWITCH";
    }

    if (active.phase === "empty") return "[R] INSERT CELL";
    if (active.phase === "loose") return "[R] LOCK CELL";
    if (active.phase !== "ready") return "[C] SYNC";
    if (!active.charge) return "[U] RELEASE CELL";

    return player.target ? "[F] FIRE   [ESC] CANCEL" : "[F] AIM";
  }
}
