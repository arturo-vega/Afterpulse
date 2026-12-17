import { gore } from "../world/Fluids.ts";
import { Zombie } from "./entities/Zombie.ts";
import type { Game } from "./Game.ts";
import { distance, same, type Point } from "../world/geometry.ts";
import { shotDirection } from "./Aim.ts";
import { Pulse } from "./entities/Pulse.ts";
import { ProjectileFlight } from "./entities/ProjectileFlight.ts";

const throwRange = 20;

// keep the rounded landing tile inside the throw radius.
function landingTile(origin: Point, offset: Point) {
  const length = Math.hypot(offset.x, offset.y) || 1;
  const tileAt = (range: number) => ({
    x: origin.x + Math.round((offset.x / length) * range),
    y: origin.y + Math.round((offset.y / length) * range),
  });

  const tile = tileAt(Math.min(length, throwRange));
  if (distance(origin, tile) <= throwRange) return tile;

  // allow for rounding by half a tile on both axes.
  return tileAt(throwRange - Math.SQRT1_2);
}

// trace one leg and keep solid impact tiles out of the visible path.
function traceThrow(game: Game, path: Point[], target: Point) {
  const pulse = new Pulse(game, target, {
    origin: path.at(-1)!,
    preview: true,
  });

  const hit = pulse.path.at(-1);
  if (pulse.impact === "tile") pulse.path.pop();
  path.push(...pulse.path);

  if (pulse.impact !== "reticle") return hit;
}

// turn vertical aim error into a long or short throw on the deck.
function throwPath(game: Game, target: Point) {
  const { position, spread } = game.player;
  const aimDistance = distance(position, target);
  const range = Math.min(throwRange, aimDistance);
  const { dx, dy, rise } = shotDirection(position, target, spread);
  const drift = (rise * range) / aimDistance;
  const destination = landingTile(position, {
    x: dx * range + (target.x - position.x) * drift,
    y: dy * range + (target.y - position.y) * drift,
  });

  const path = [{ ...position }];
  const hit = traceThrow(game, path, destination);
  if (!hit || same(hit, destination)) return path;

  // keep half the unused distance, reversing both axes on actors and corners.
  const last = path.at(-1)!;
  const reverse = same(last, hit);
  const reflectX = reverse || hit.x !== last.x;
  const reflectY = reverse || hit.y !== last.y;
  const remaining = distance(hit, destination) / 2;
  const scale = remaining / distance(position, destination);
  const offsetX = destination.x - position.x;
  const offsetY = destination.y - position.y;
  const travelX = Math.sign(offsetX) * Math.round(Math.abs(offsetX) * scale);
  const travelY = Math.sign(offsetY) * Math.round(Math.abs(offsetY) * scale);

  traceThrow(game, path, {
    x: last.x + (reflectX ? -travelX : travelX),
    y: last.y + (reflectY ? -travelY : travelY),
  });

  return path;
}

export interface Fuse {
  path: Point[];
  start: number;
  landing: number;
  position: Point;
  until: number;
}

// track thrown items, delayed detonations, and visible blast areas.
export class Explosions {
  ready = false;
  fuses: Fuse[] = [];
  bursts: { area: Point[]; until: number }[] = [];

  // spend a carried grenade and delay the restart until the blast clears.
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

  // use the preview path to find where the grenade can land.
  throw(game: Game, target: Point) {
    const body = game.inventory.body;
    const item = body.items.find((i) => i.kind === "grenade");
    if (!item) return;

    if (same(target, game.player.position))
      return game.feedback("Move the reticle first.");

    const path = throwPath(game, target);
    const position = path.at(-1)!;
    body.remove(item);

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

    const direction = shotDirection(
      game.player.position,
      target,
      game.player.spread,
    );

    const coverHit = game.hall.intercepted(
      game.player.position,
      target,
      Math.random(),
    );

    const pulse = new Pulse(game, target, {
      flight: true,
      coverHit,
      direction,
    });

    game.flights.push(
      new ProjectileFlight(pulse, game.tick + 1, { ...game.player.position }),
    );

    game.sight.flash([game.player.position], 8, game.tick + 1);
  }

  // decide whether the projectile traveled far enough to detonate.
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

  // defer secondary explosions until the next tick.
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

  // resolve damage against the cover that existed at detonation.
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

    for (let i = game.corpses.length - 1; i >= 0; i--) {
      const body = game.corpses[i];

      if (
        body.name === "Player" ||
        !affected(body) ||
        distance(center, body) > 2
      )
        continue;

      game.corpses.splice(i, 1);
      gore(
        hall,
        body,
        "blood",
        game.conflict?.owns(body) ? game.conflict.blood : undefined,
      );
    }

    for (const human of game.humans) {
      if (!affected(human.position)) continue;

      const range = distance(center, human.position);

      if (range <= 2) {
        human.destroyed = true;
        continue;
      }

      if (human instanceof Zombie) {
        human.damage(175 - range * 30);
        continue;
      }

      human.blood -= Math.round(3200 - range * 600);

      const wound = human.woundMessage(100);

      if (game.sight.sees(human.position)) game.log(wound);

      human.frighten(game.tick);
    }

    if (
      !game.system.debug.godMode &&
      !player.dead &&
      affected(player.position)
    ) {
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
