import { Weapon } from "./Weapon.ts";
import { weapons } from "./weaponCatalog.ts";
import { attack } from "./Sentry.ts";
import { Player } from "./Player.ts";
import type { Game } from "./Game.ts";
import type { RelayHall } from "../world/RelayHall.ts";
import { inView } from "../world/Viewport.ts";
import { distance, same, type Point } from "../world/geometry.ts";
import { leaveTrail } from "../world/Fluids.ts";

const directions = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// Chance on a perception check, from pitch black through fully lit.
export function spotChance(light: number, range: number) {
  if (range < 2) return 1;
  if (light === 0) return range <= 3 ? 0.08 : 0;
  if (light === 4) return 1;
  return (
    [0, 0.28, 0.65, 0.94][light] * Math.exp(-(range - 2) / [1, 4, 9, 20][light])
  );
}

export class Human extends Player {
  readonly name: string;
  readonly hostile: boolean;
  state: "dancing" | "frightened" | "patrolling" | "investigating" | "alert" =
    "dancing";
  private calmAt = 0;
  private home: Point;
  private nextMove: number;
  private careDelay = 15;
  private lastContact?: Point;
  private searchUntil = 0;
  private nextLook = 0;
  private previousLight = -1;
  private route: Point[] = [];

  constructor(hall: RelayHall, position: Point, hostile = false) {
    super(hall);
    this.hostile = hostile;
    if (hostile) {
      this.state = "patrolling";
      const body = this.inventory.body;
      body.add(
        new Weapon(
          Math.random() < 0.5 ? weapons.plainRifle : weapons.shotgun,
          body,
        ),
      );
    }
    this.name = hostile ? "Guard" : "Dancer";
    this.position = this.home = position;
    this.nextMove = 60 + ((position.x * 7 + position.y) % 80);
  }

  protected override get unarmoredLoss() {
    return this.hostile ? 42 : 82;
  }

  woundMessage(rate: number) {
    const part = this.health.randomPart();
    this.health.hit(rate, part);
    return this.name + " hit in the " + part.name.toLowerCase() + ".";
  }

  hear(tick: number, origin: Point) {
    if (!this.hostile) return this.frighten(tick);
    if (this.dead || this.target || same(origin, this.position)) return;
    // Remember a neighborhood, not a live reference to the sound source.
    const area = {
      x: Math.round(origin.x / 4) * 4,
      y: Math.round(origin.y / 4) * 4,
    };
    this.searchUntil = tick + 240;
    if (
      this.state === "investigating" &&
      this.lastContact &&
      same(area, this.lastContact)
    )
      return;
    this.lastContact = area;
    this.state = "investigating";
    this.nextMove = tick + 6;
    this.route = [];
  }

  frighten(tick: number) {
    if (this.hostile) {
      this.stress = 55;
      return;
    }
    this.state = "frightened";
    this.calmAt = tick + 180;
    this.nextMove = tick;
    this.stress = 55;
  }

  private neighbors(game: Game, p: Point, fleeing = false) {
    return directions
      .map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }))
      .filter(
        (n) =>
          game.hall.contains(n) &&
          !game.occupied(n) &&
          (!game.hall.at(n).blocked ||
            (fleeing && game.hall.at(n).object?.definition.door)),
      );
  }

  // Look several strides ahead so a wall or a doorway off to one side needn't trap the dancer.
  private escape(game: Game) {
    const queue = [{ p: this.position, first: this.position, steps: 0 }];
    const visited = new Set([game.hall.at(this.position)]);
    let best = queue[0];
    let farthest = distance(this.position, game.player.position);
    for (const node of queue) {
      if (node.steps === 8) continue;
      for (const p of this.neighbors(game, node.p, true)) {
        const tile = game.hall.at(p);
        if (visited.has(tile)) continue;
        visited.add(tile);
        const next = {
          p,
          first: node.steps ? node.first : p,
          steps: node.steps + 1,
        };
        queue.push(next);
        const range = distance(p, game.player.position);
        if (range > farthest) {
          best = next;
          farthest = range;
        }
      }
    }
    return best.steps ? best.first : undefined;
  }

  private spot(game: Game) {
    const p = game.player.position;
    if (
      this.endurance.collapsed ||
      !inView(p, this.position) ||
      (game.examine && !inView(game.examine, this.position)) ||
      !game.hall.clear(this.position, p)
    ) {
      this.nextLook = 0;
      return false;
    }
    const light = game.sight.level(p);
    const chance = spotChance(light, distance(this.position, p));
    const changed = light !== this.previousLight;
    this.previousLight = light;
    if (chance === 0 || chance === 1) return chance === 1;
    if (!changed && game.tick < this.nextLook) return !!this.target;
    this.nextLook = game.tick + 10;
    // A guard who has already spotted someone can follow them more easily.
    return Math.random() < (this.target ? Math.sqrt(chance) : chance);
  }

  // Find a reachable tile near the destination, even if the sound came
  // from a blocked tile or across a closed door.
  private plan(game: Game, goal: Point) {
    const queue = [this.position];
    const parents = new Map<Point, Point>();
    const visited = new Set([game.hall.at(this.position)]);
    let best = this.position;
    for (const p of queue) {
      if (distance(p, goal) < distance(best, goal)) best = p;
      if (distance(best, goal) <= 1 || visited.size >= 1200) break;
      for (const next of this.neighbors(game, p)) {
        const tile = game.hall.at(next);
        if (visited.has(tile)) continue;
        visited.add(tile);
        parents.set(next, p);
        queue.push(next);
      }
    }
    this.route = [];
    for (let p = best; p !== this.position; p = parents.get(p)!)
      this.route.push(p);
  }

  private follow(game: Game, goal: Point, sprint: boolean) {
    if (this.endurance.moving || game.tick < this.nextMove) return;
    if (!this.route.length) this.plan(game, goal);
    const next = this.route.pop();
    if (!next || game.hall.at(next).blocked || game.occupied(next)) {
      this.route = [];
      this.nextMove = game.tick + 20;
      return;
    }
    this.walk(game, next, sprint);
  }

  private walk(game: Game, next: Point, sprint: boolean) {
    if (sprint) this.health.breakBandages(0.08);
    this.endurance.stride(sprint, this.inventory.loadFactor);
    if (game.hall.at(next).blocked) return;
    const from = this.position;
    this.position = next;
    leaveTrail(game.hall, this, from);
  }

  private guard(game: Game, seesPlayer: boolean) {
    if (seesPlayer) {
      const p = game.player.position;
      if (!this.target || !same(p, this.target)) {
        this.route = [];
        this.nextMove = game.tick;
      }
      this.state = "alert";
      this.target = this.lastContact = { ...p };
      this.searchUntil = game.tick + 200;
      if (game.tick < 160) return;
      if (distance(p, this.position) > 13) return this.follow(game, p, true);
      const weapon = this.inventory.active;
      if (weapon && game.tick % 70 === 0) {
        attack(game, this.position, weapon, this.accuracyAt(p) / 100);
        this.disturbAim(weapon.fireMode.penalty);
      }
      return;
    }
    this.target = undefined;
    if (this.lastContact && game.tick < this.searchUntil) {
      this.state = "investigating";
      if (distance(this.position, this.lastContact) > 1)
        this.follow(game, this.lastContact, false);
      return;
    }
    if (this.lastContact) {
      this.route = [];
      this.lastContact = undefined;
    }
    this.state = "patrolling";
    if (distance(this.position, this.home) > 2)
      return this.follow(game, this.home, false);
    this.route = [];
    this.wander(game);
  }

  private wander(game: Game) {
    if (this.endurance.moving || game.tick < this.nextMove) return;
    const nearby = this.neighbors(game, this.position).filter(
      (p) => distance(p, this.home) <= 2,
    );
    this.nextMove = game.tick + 60 + Math.floor(Math.random() * 100);
    if (nearby.length)
      this.walk(game, nearby[Math.floor(Math.random() * nearby.length)], false);
  }

  act(game: Game) {
    const range = distance(this.position, game.player.position);
    const seesPlayer = this.hostile
      ? this.spot(game)
      : range <= 13 &&
        (range < 2 || game.sight.level(game.player.position) > 0) &&
        game.hall.clear(this.position, game.player.position);
    if (seesPlayer && !this.endurance.collapsed) {
      this.health.care = undefined;
      this.careDelay = 15;
    }
    this.step();
    leaveTrail(game.hall, this);
    if (this.dead) return;
    if (
      this.wound &&
      (!seesPlayer || this.endurance.collapsed) &&
      !this.health.care &&
      !this.endurance.moving
    ) {
      if (!this.hostile || --this.careDelay <= 0) {
        this.careDelay = 30;
        if (!this.hostile || Math.random() < 0.55)
          this.health.start(this.health.worst, false, this.inventory);
      }
    }
    if (this.endurance.collapsed || this.health.care) {
      this.target = undefined;
      return;
    }
    if (this.hostile) return this.guard(game, seesPlayer);
    if (this.state === "frightened" && game.tick >= this.calmAt) {
      this.state = "dancing";
      this.home = this.position;
    }
    if (this.state !== "frightened") return this.wander(game);
    if (this.endurance.moving || game.tick < this.nextMove) return;
    const next = this.escape(game);
    if (!next) {
      this.nextMove = game.tick + 6;
      return;
    }
    if (game.hall.setDoor(next, true)) {
      this.endurance.stride(true, this.inventory.loadFactor);
      return;
    }
    this.walk(game, next, true);
  }
}
