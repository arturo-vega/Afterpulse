import type { Game } from "./Game.ts";
import { distance, same, type Point } from "../world/geometry.ts";
import { Pulse } from "./Pulse.ts";
import { ProjectileFlight } from "./ProjectileFlight.ts";

export interface Fuse {
  path: Point[];
  start: number;
  landing: number;
  position: Point;
  until: number;
}

export class Explosions {
  ready = false;
  fuses: Fuse[] = [];
  bursts: { area: Point[]; until: number }[] = [];

  dropComplaint(game: Game) {
    const body = game.inventory.body;
    const grenade = body.items.find((i) => i.kind === "grenade");
    if (!grenade) return 0;
    body.remove(grenade);
    const until = game.tick + 40;
    this.fuses.push({
      position: { ...game.player.position },
      path: [],
      start: game.tick,
      landing: game.tick,
      until,
    });
    game.log("Complaint filed.");
    return until;
  }

  prepare(game: Game) {
    if (!game.inventory.body.items.some((i) => i.kind === "grenade"))
      return game.feedback("No hand grenades on body.");

    this.ready = true;
    game.targeting.select();
  }

  throw(game: Game, target: Point) {
    const body = game.inventory.body;
    const item = body.items.find((i) => i.kind === "grenade");
    if (!item) return;

    if (same(target, game.player.position))
      return game.feedback("Move the reticle first.");

    const pulse = new Pulse(game, target, { preview: true });
    const last =
      pulse.impact === "tile" ? pulse.path.length - 2 : pulse.path.length - 1;
    const position = pulse.path[last] ?? { ...game.player.position };
    body.remove(item);
    const path = [
      { ...game.player.position },
      ...pulse.path.slice(0, last + 1),
    ];
    const duration = Math.min(14, 4 + Math.ceil(path.length / 2));
    this.fuses.push({
      position,
      path,
      start: game.tick,
      landing: game.tick + duration,
      until: game.tick + 40,
    });
    game.log("Grenade active.");
    this.ready = false;
    game.player.target = undefined;
  }

  launcherInput(game: Game, key: string) {
    const launcher = game.inventory.active?.launcher;
    if (!launcher) return;
    if (key === "KeyT") {
      launcher.active = !launcher.active;
      return game.feedback(
        launcher.active ? "Launcher selected." : "Rifle selected.",
      );
    }

    if (key !== "KeyR") return;
    if (launcher.loaded) return game.feedback("Launcher full.");

    const body = game.inventory.body;
    const item = body.items.find((i) => i.kind === "payload");
    if (!item) return game.feedback("No rifle grenades on body.");

    body.remove(item);
    launcher.loaded = true;
    game.sound("loadLauncher");
    game.feedback("Launcher ready.");
  }

  launch(game: Game, target: Point) {
    const launcher = game.inventory.active?.launcher;
    if (!launcher) return;
    if (!launcher.loaded) return game.feedback("Launcher empty.");

    launcher.loaded = false;
    game.emit("launcher", game.player.position);
    const coverHit = game.hall.intercepted(
      game.player.position,
      target,
      Math.random(),
    );
    const pulse = new Pulse(game, target, { flight: true, coverHit });
    game.flights.push(
      new ProjectileFlight(pulse, game.tick + 1, { ...game.player.position }),
    );
    game.sight.flash([game.player.position], 8, game.tick + 1);
  }

  impact(game: Game, origin: Point, point: Point) {
    if (distance(origin, point) <= 5) {
      game.log("Thump. No detonation.");
      return;
    }
    this.fuses.push({
      position: { ...point },
      path: [],
      start: game.tick,
      landing: game.tick,
      until: game.tick + 6,
    });
  }

  get nextFuse() {
    return this.fuses.reduce<Fuse | undefined>(
      (next, f) => (!next || f.until < next.until ? f : next),
      undefined,
    );
  }

  queue(tick: number, { x, y }: Point) {
    this.fuses.push({
      position: { x, y },
      path: [],
      start: tick,
      landing: tick,
      until: tick + 1,
    });
  }

  step(game: Game) {
    this.bursts = this.bursts.filter((b) => b.until >= game.tick);
    for (const fuse of this.fuses) {
      if (fuse.until === game.tick) this.blast(game, fuse.position);
    }
    this.fuses = this.fuses.filter((f) => f.until > game.tick);
  }

  private blast(game: Game, center: Point) {
    game.emit("explosion", center);
    const { hall, player } = game;
    // snapshot cover before changing any tiles
    const area = hall.tiles.filter(
      (t) => distance(center, t) <= 4 && hall.clear(center, t),
    );
    const affected = (p: Point) => area.some((t) => same(t, p));

    for (const t of area) {
      if (t.object)
        game.damageObject(t, Math.ceil(9 - distance(center, t) * 1.7));
    }

    for (const enemy of [...game.enemies]) {
      if (
        affected(enemy.position) &&
        game.disable(enemy) &&
        game.sight.sees(enemy.position)
      )
        game.log(enemy.name + " disabled.");
    }
    for (const human of game.humans) {
      if (!affected(human.position)) continue;
      human.blood -= Math.round(3200 - distance(center, human.position) * 600);
      const wound = human.woundMessage(100);
      if (game.sight.sees(human.position)) game.log(wound);
      human.frighten(game.tick);
    }
    if (!player.dead && affected(player.position)) {
      player.blood -= Math.round(
        3200 - distance(center, player.position) * 600,
      );

      player.stress = 55;
      game.incoming = "hit";
      game.flash = 5;
      game.trace = [];
      game.log(player.health.hit(100));
    }

    this.bursts.push({ area, until: game.tick + 3 });
    game.sight.flash([center], 18, game.tick + 4);
  }
}
