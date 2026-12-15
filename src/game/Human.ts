import { Weapon } from "./Weapon.ts";
import { enemyRifle, weapons } from "./weaponCatalog.ts";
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

// chance on a perception check, from pitch black through fully lit.
export function spotChance(light: number, range: number) {
  if (range < 2) return 1;
  if (light === 0) return range <= 3 ? 0.08 : 0;
  if (light === 4) return 1;

  return (
    [0, 0.28, 0.65, 0.94][light] * Math.exp(-(range - 2) / [1, 4, 9, 20][light])
  );
}

// share movement, perception, and injury handling across nonplayer roles.
export class Human extends Player {
  readonly name: "Dancer" | "Guard" | "Civillian" | "DJ" | "Gandere" | "Zombie";
  destroyed = false;
  readonly hostile: boolean;

  state:
    | "waiting"
    | "wandering"
    | "mixing"
    | "hunting"
    | "dancing"
    | "frightened"
    | "patrolling"
    | "investigating"
    | "alert" = "dancing";

  private calmAt = 0;
  private home: Point;
  private nextMove: number;
  private pauseUntil = 0;
  private careDelay = 15;

  private lastContact?: Point;
  private searchUntil = 0;

  private nextLook = 0;
  private previousLight = -1;
  private route: Point[] = [];

  constructor(
    hall: RelayHall,
    position: Point,
    role: boolean | "Civillian" | "DJ" | "Gandere" | "Zombie" = false,
  ) {
    super(hall);
    this.name = typeof role === "string" ? role : role ? "Guard" : "Dancer";
    this.hostile = role === true || role === "Zombie";

    if (role === "Gandere") this.state = "waiting";
    if (role === "DJ") this.state = "mixing";
    if (role === "Civillian") this.state = "wandering";

    if (role === true) {
      this.state = "patrolling";

      const body = this.inventory.body;

      body.add(
        new Weapon(Math.random() < 0.5 ? enemyRifle : weapons.shotgun, body),
      );
    }

    this.position = this.home = position;
    this.nextMove =
      role === "Zombie" ? 0 : 60 + ((position.x * 7 + position.y) % 80);
  }

  override get dead() {
    return this.destroyed || super.dead;
  }

  protected override get unarmoredLoss() {
    return this.hostile ? 42 : 82;
  }

  woundMessage(rate: number) {
    const part = this.health.randomPart();
    this.health.hit(rate, part);
    return this.name + " hit in the " + part.name.toLowerCase() + ".";
  }

  // give guards a place to investigate and send bystanders running.
  hear(tick: number, origin: Point) {
    if (!this.hostile) return this.frighten(tick);
    if (this.dead || this.target || same(origin, this.position)) return;

    // remember a neighborhood, not a live reference to the sound source.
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
    if (this.name === "DJ" || this.name === "Gandere") return;

    if (this.hostile) {
      this.stress = 55;
      return;
    }

    this.state = "frightened";
    this.calmAt = tick + 180;
    this.nextMove = tick;
    this.stress = 55;
  }

  private neighbors(game: Game, p: Point, opensDoors = false) {
    return directions
      .map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }))
      .filter(
        (n) =>
          game.hall.contains(n) &&
          !game.occupied(n) &&
          (!game.hall.at(n).blocked ||
            (opensDoors && game.hall.at(n).object?.definition.door)),
      );
  }

  // look ahead for an escape route around walls and through doors.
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

  // space out perception checks while the lighting stays the same.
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

    // a guard who has already spotted someone can follow them more easily.
    return Math.random() < (this.target ? Math.sqrt(chance) : chance);
  }

  // find a reachable tile near the destination, even if the sound came
  // from a blocked tile or across a closed door.
  private plan(game: Game, goal: Point) {
    const queue = [this.position];
    const parents = new Map<Point, Point>();
    const visited = new Set([game.hall.at(this.position)]);
    let best = this.position;

    for (const p of queue) {
      if (distance(p, goal) < distance(best, goal)) best = p;

      if (distance(best, goal) <= 1 || visited.size >= 1200) break;

      for (const next of this.neighbors(game, p, this.name === "Zombie")) {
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

  // changing targets can reset the route timer but should preserve a pause.
  private readyToMove(tick: number) {
    return (
      !this.endurance.moving && tick >= this.nextMove && tick >= this.pauseUntil
    );
  }

  // reuse the planned route until movement is blocked or the goal shifts.
  protected follow(game: Game, goal: Point, sprint: boolean) {
    if (!this.readyToMove(game.tick)) return;

    const destination = this.route[0];

    if (
      !destination ||
      (this.name === "Zombie" && distance(destination, goal) > 4)
    )
      this.plan(game, goal);

    const next = this.route.pop();

    if (next && this.name === "Zombie" && game.hall.setDoor(next, true)) {
      this.route.push(next);
      this.endurance.stride(false, this.inventory.loadFactor);
      return;
    }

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

  // pursue visible targets and search the last known area after losing sight.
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

  // keep idle movement close to the actor's home tile.
  private wander(game: Game) {
    if (!this.readyToMove(game.tick)) return;

    const nearby = this.neighbors(game, this.position).filter(
      (p) => distance(p, this.home) <= 2,
    );

    this.nextMove = game.tick + 60 + Math.floor(Math.random() * 100);

    if (nearby.length && Math.random() < 0.8)
      this.walk(game, nearby[Math.floor(Math.random() * nearby.length)], false);
  }

  // handle survival and treatment before choosing a role-specific action.
  act(game: Game) {
    if (this.dead) return;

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

    const wasMoving = this.endurance.moving;

    this.step();
    leaveTrail(game.hall, this);

    // roll once per completed stride so a pause lasts a predictable six ticks.
    if (wasMoving && !this.endurance.moving && Math.random() >= 0.8)
      this.pauseUntil = game.tick + 6;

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

    if (this.name === "Gandere") return;

    if (this.name === "DJ") {
      // work back and forth across the decks on the lighting beat.
      if (game.tick % 24 === 0) {
        const next = {
          x: this.home.x + [0, 1, 0, -1][(game.tick / 24) % 4],
          y: this.home.y,
        };

        if (distance(this.position, next) === 1 && !game.occupied(next))
          this.walk(game, next, false);
      }

      return;
    }

    if (this.hostile) return this.guard(game, seesPlayer);

    if (this.state === "frightened" && game.tick >= this.calmAt) {
      this.state = this.name === "Civillian" ? "wandering" : "dancing";
      this.home = this.position;
    }

    if (this.state !== "frightened") return this.wander(game);
    if (!this.readyToMove(game.tick)) return;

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
