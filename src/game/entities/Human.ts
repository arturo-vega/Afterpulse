import type { Assignment } from "../levels/Conflict.ts";
import { Dummy } from "./Dummy.ts";
import { CombatMovement } from "./CombatMovement.ts";
import { ticksPerSecond } from "../timing.ts";
import { Weapon } from "../items/Weapon.ts";
import { weapons } from "../items/weaponCatalog.ts";
import { Pulse } from "./Pulse.ts";
import { Player } from "./Player.ts";
import type { Game } from "../Game.ts";
import type { RelayHall } from "../../world/RelayHall.ts";
import { inView } from "../../world/Viewport.ts";
import { distance, same, type Point } from "../../world/geometry.ts";
import { leaveTrail } from "../../world/Fluids.ts";

const retreatRange = 2;
const guardFireDelay = 3.5 * ticksPerSecond;

// compound independent tick rolls to match the requested chance over one second.
export function fireChance(aggression: number) {
  const chance = Math.max(0, Math.min(100, aggression)) / 100;

  return 1 - (1 - chance) ** (1 / ticksPerSecond);
}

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
  readonly assignment?: Assignment;
  private opponent?: Player;
  readonly name:
    | Assignment["side"]
    | "Dancer"
    | "Guard"
    | "Civillian"
    | "DJ"
    | "Gandere"
    | "Zombie";
  destroyed = false;
  readonly hostile: boolean;
  aggression = 50;
  threatenedByPlayer = false;
  private noiseOrigin?: Point;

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

  protected combatMovement = new CombatMovement();
  private nextShot = 0;
  private nextLook = 0;
  private previousLight = -1;
  private route: Point[] = [];

  constructor(
    hall: RelayHall,
    position: Point,
    role:
      Assignment | boolean | "Civillian" | "DJ" | "Gandere" | "Zombie" = false,
  ) {
    super(hall);
    if (typeof role === "object") this.assignment = role;
    this.name =
      this.assignment?.side ??
      (typeof role === "string" ? role : role ? "Guard" : "Dancer");
    this.hostile = role === true || role === "Zombie" || this.name === "Rebel";

    if (role === "Gandere") this.state = "waiting";
    if (role === "DJ") this.state = "mixing";
    if (role === "Civillian") this.state = "wandering";

    if (role === true || this.assignment) {
      this.state = "patrolling";

      const body = this.inventory.body;

      body.add(
        new Weapon(
          Math.random() < 0.5 ? weapons.plainRifle : weapons.shotgun,
          body,
        ),
      );
    }

    this.position = position;
    this.home = this.assignment?.post ?? position;
    this.nextMove =
      role === "Zombie" || this.assignment
        ? 0
        : 60 + ((position.x * 7 + position.y) % 80);
  }

  get friendly() {
    return this.name === "Security";
  }

  get onBlood() {
    return this.assignment?.blood;
  }

  override get dead() {
    return this.destroyed || super.dead;
  }

  protected override get unarmoredLoss() {
    return this.hostile || this.assignment ? 42 : 82;
  }

  woundMessage(rate: number) {
    const part = this.health.randomPart();
    this.health.hit(rate, part);
    return this.name + " hit in the " + part.name.toLowerCase() + ".";
  }

  // discard pursuit and search paths immediately without interrupting faction combat.
  forgetPlayer(player: Player) {
    this.threatenedByPlayer = false;

    if (this.assignment && this.opponent !== player) return;

    if (this.hostile) {
      this.opponent = undefined;
      this.target = undefined;
      this.lastContact = undefined;
      this.route = [];
      this.nextLook = 0;
      this.previousLight = -1;
      this.combatMovement.reset();
      if (this.name !== "Zombie") this.state = "patrolling";
    }

    if (this.state === "frightened") {
      this.noiseOrigin = undefined;
      this.calmAt = 0;
    }
  }

  // give guards a place to investigate and send bystanders running.
  hear(tick: number, origin: Point) {
    if (this.assignment) return;
    if (!this.hostile) {
      this.noiseOrigin = { ...origin };
      return this.frighten(tick);
    }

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

    if (this.hostile || this.assignment) {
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

  // only the victim remembers the player as a threat after the noise dies away.
  private visibleDangers(game: Game) {
    const dangers: Point[] = [];

    const consider = (p: Point) => {
      if (
        distance(this.position, p) <= 13 &&
        game.sight.visibleFrom(this.position, p)
      )
        dangers.push(p);
    };

    for (const human of game.humans) {
      if (human !== this && human.hostile && !human.dead)
        consider(human.position);
    }

    for (const enemy of game.enemies) {
      if (!(enemy instanceof Dummy)) consider(enemy.position);
    }

    if (
      !game.system.debug.invisible &&
      this.threatenedByPlayer &&
      !game.player.dead
    )
      consider(game.player.position);

    return dangers;
  }

  // look ahead for an escape route around walls and through doors.
  private escape(game: Game, dangers: Point[]) {
    const clearance = (p: Point) =>
      Math.min(...dangers.map((danger) => distance(p, danger)));

    const queue = [{ p: this.position, first: this.position, steps: 0 }];
    const visited = new Set([game.hall.at(this.position)]);
    let best = queue[0];
    let farthest = clearance(this.position);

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

        const range = clearance(p);

        if (range > farthest) {
          best = next;
          farthest = range;
        }
      }
    }

    return best.steps ? best.first : undefined;
  }

  // civilians suspend treatment near a visible player. guards also roll to detect.
  private noticesPlayer(game: Game) {
    if (game.system.debug.invisible) return false;
    if (this.hostile) return this.spot(game);

    const p = game.player.position;
    const range = distance(this.position, p);

    return (
      range <= 13 &&
      (range < 2 || game.sight.level(p) > 0) &&
      game.hall.visibleBetween(this.position, p)
    );
  }

  // space out perception checks while the lighting stays the same.
  private spot(game: Game) {
    const p = game.player.position;

    if (
      this.endurance.collapsed ||
      !inView(p, this.position) ||
      (game.examine && !inView(game.examine, this.position)) ||
      !game.hall.visibleBetween(this.position, p)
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

  protected walk(game: Game, next: Point, sprint: boolean) {
    this.endurance.stride(sprint, this.inventory.loadFactor);

    if (game.hall.at(next).blocked) return;

    const from = this.position;
    this.position = next;
    leaveTrail(game.hall, this, from);
  }

  // an unsuccessful roll leaves the shooter eligible on the next tick.
  protected wantsToFire() {
    return Math.random() < fireChance(this.aggression);
  }

  // scan independently of the camera, using real illumination and guard perception.
  private findOpponent(game: Game, requireShot = false) {
    if (this.endurance.collapsed) return;

    const candidates: Player[] = game.humans.filter((h) =>
      game.zombieMadness
        ? h.name === "Zombie"
        : h.assignment && h.assignment.side !== this.assignment?.side,
    );
    if (this.hostile && !game.system.debug.invisible)
      candidates.push(game.player);

    // once on station, close distant gaps between squads on opposite rims.
    const onStation = distance(this.position, this.home) <= 2;
    const scanRange =
      !game.zombieMadness && (onStation || this.target) ? 24 : 13;
    const visible = (actor: Player) =>
      !actor.dead &&
      distance(this.position, actor.position) <=
        (actor === game.player ? 13 : scanRange) &&
      game.hall.visibleBetween(this.position, actor.position);

    if (!requireShot && game.tick < this.nextLook) {
      if (
        this.opponent &&
        candidates.includes(this.opponent) &&
        visible(this.opponent)
      )
        return this.opponent;

      // replace a fallen zombie immediately so switching targets preserves aim time.
      if (!game.zombieMadness || !this.opponent) return;
    }

    if (!requireShot) this.nextLook = game.tick + 10;

    let closest: Player | undefined;
    let nearest = Infinity;

    for (const actor of candidates) {
      if (!visible(actor)) continue;
      const range = distance(this.position, actor.position);
      if (range >= nearest) continue;
      if (requireShot && !this.clearShot(game, actor)) continue;

      // keep tracking a close threat through the retreat, including the firing tick.
      const tracked =
        actor === this.opponent && (range <= retreatRange + 2 || requireShot);
      if (game.zombieMadness && (range <= retreatRange || tracked)) {
        closest = actor;
        nearest = range;
        continue;
      }

      const chance = spotChance(game.sight.level(actor.position), range);
      const threshold = actor === this.opponent ? Math.sqrt(chance) : chance;
      if (Math.random() >= threshold) continue;

      closest = actor;
      nearest = range;
    }

    return closest;
  }

  // preview the centerline with the same actor radius and corners as a live shot.
  private clearShot(game: Game, actor: Player) {
    if (distance(this.position, actor.position) > 13) return false;

    const preview = new Pulse(game, actor.position, {
      shooter: this,
      preview: true,
    });
    return preview.impact === (actor === game.player ? "player" : actor);
  }

  // both evasive steps and firing adjustments can use diagonals.
  private openSteps(game: Game) {
    const steps: Point[] = [];
    const { x, y } = this.position;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;

        const tile = { x: x + dx, y: y + dy };
        if (game.hall.canMove(this.position, tile) && !game.occupied(tile))
          steps.push(tile);
      }
    }

    return steps;
  }

  // leave melee reach without giving up the next shot or walking into another zombie.
  private retreat(game: Game, threats: Human[]) {
    this.combatMovement.reset();
    this.route = [];
    if (this.endurance.moving) return;

    const clearance = (p: Point) =>
      Math.min(...threats.map((h) => distance(p, h.position)));
    let best = clearance(this.position);
    let destination: Point | undefined;

    for (const step of this.openSteps(game)) {
      const gap = clearance(step);
      if (gap <= best) continue;

      best = gap;
      destination = step;
    }

    if (destination) this.walk(game, destination, false);
  }

  // try another hostile before spending a single stride to clear the line.
  private firingTarget(game: Game, opponent: Player) {
    // a closer zombie can cross the line between regular perception checks.
    const retarget = game.zombieMadness && this.assignment;
    if (!retarget && this.clearShot(game, opponent)) return opponent;

    const alternate = this.assignment && this.findOpponent(game, true);
    if (alternate) return alternate;
    if (!this.readyToMove(game.tick)) return;

    const steps = this.openSteps(game);
    if (!steps.length) return;
    this.combatMovement.reset();
    this.walk(game, steps[Math.floor(Math.random() * steps.length)], false);

    if (this.clearShot(game, opponent)) return opponent;
    if (this.assignment) return this.findOpponent(game, true);
  }

  // pursue visible targets and search the last known area after losing sight.
  private guard(game: Game, opponent?: Player) {
    if (opponent) {
      const p = opponent.position;

      // reacquiring a lost target starts a fresh wait. tracking movement does not.
      if (!this.target) this.nextShot = game.tick + guardFireDelay;

      if (!this.target || !same(p, this.target)) {
        this.route = [];
        this.nextMove = game.tick;
      }

      this.state = "alert";
      this.target = this.lastContact = { ...p };
      this.searchUntil = game.tick + 200;

      if (distance(p, this.position) > 13) {
        this.combatMovement.reset();

        // preserve the opening pause for distant pursuit only.
        if (game.tick >= 8 * ticksPerSecond) this.follow(game, p, true);
        return;
      }

      // suspend pursuit while in range, even during the initial firing delay.
      this.route = [];
      const next = this.combatMovement.step(
        game,
        this.position,
        p,
        13,
        this.readyToMove(game.tick),
      );
      if (next) this.walk(game, next, false);

      const weapon = this.inventory.active;
      if (!weapon || game.tick < this.nextShot) return;

      if (!this.wantsToFire()) return;
      const target = this.firingTarget(game, opponent);

      // a blocked firing opportunity costs the usual delay but no ammunition.
      if (!target) {
        this.nextShot = game.tick + guardFireDelay;
        return;
      }

      if (target !== opponent) {
        this.opponent = target;
        this.target = this.lastContact = { ...target.position };
      }

      if (
        weapon.definition === weapons.plainRifle ||
        weapon.definition === weapons.rifle
      )
        weapon.selectMode(Math.random() < 0.2 ? "burst" : "semi");

      const fired =
        target === game.player
          ? game.fireAtPlayer(this, weapon)
          : game.fireAt(this, weapon, target.position);
      if (fired) this.nextShot = game.tick + guardFireDelay;

      return;
    }

    this.target = undefined;
    this.combatMovement.reset();

    if (!this.assignment && this.lastContact && game.tick < this.searchUntil) {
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

    const destination =
      this.name === "Guard" && game.security
        ? game.security.destination(this, this.home)
        : this.home;

    if (distance(this.position, destination) > 2)
      return this.follow(game, destination, false);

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

    const armed = !!this.inventory.active;
    const dangers = armed ? [] : this.visibleDangers(game);
    const threats = !armed
      ? []
      : game.humans.filter(
          (h) =>
            h.name === "Zombie" &&
            !h.dead &&
            distance(this.position, h.position) <= retreatRange + 2 &&
            game.hall.clear(this.position, h.position),
        );
    const nearby =
      dangers.length > 0 ||
      threats.some((h) => distance(this.position, h.position) <= retreatRange);
    if (nearby && this.assignment) this.nextLook = 0;

    const opponent = this.assignment ? this.findOpponent(game) : undefined;
    this.opponent = opponent;

    const seesThreat = this.assignment ? !!opponent : this.noticesPlayer(game);

    if ((nearby || seesThreat) && !this.endurance.collapsed) {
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
      (!(nearby || seesThreat) || this.endurance.collapsed) &&
      !this.health.care &&
      !this.endurance.moving
    ) {
      if ((!this.hostile && !this.assignment) || --this.careDelay <= 0) {
        this.careDelay = 30;
        if ((!this.hostile && !this.assignment) || Math.random() < 0.55)
          this.health.start(this.health.worst, false, this.inventory);
      }
    }

    if (this.endurance.collapsed || this.health.care) {
      this.combatMovement.reset();
      this.target = undefined;
      return;
    }

    if (dangers.length) return this.flee(game, dangers);
    if (nearby) this.retreat(game, threats);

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

    const weapon = this.inventory.active;
    if (weapon) game.reloadEnemy(this, weapon);

    if (this.assignment) return this.guard(game, opponent);
    if (this.hostile)
      return this.guard(game, seesThreat ? game.player : undefined);

    if (this.state === "frightened" && game.tick >= this.calmAt) {
      this.state = this.name === "Civillian" ? "wandering" : "dancing";
      this.home = this.position;
      this.noiseOrigin = undefined;
    }

    if (this.state !== "frightened") return this.wander(game);
    if (!this.readyToMove(game.tick)) return;

    if (this.noiseOrigin) this.flee(game, [this.noiseOrigin]);
    else if (!game.system.debug.invisible)
      this.flee(game, [game.player.position]);
  }

  // sprint through doors and around obstacles as soon as a stride is available.
  private flee(game: Game, dangers: Point[]) {
    if (this.endurance.moving) return;

    this.route = [];
    this.combatMovement.reset();
    this.target = undefined;

    const next = this.escape(game, dangers);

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
