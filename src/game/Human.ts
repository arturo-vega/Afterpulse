import { Player } from "./Player.ts";
import type { Game } from "./Game.ts";
import type { RelayHall } from "../world/RelayHall.ts";
import { distance, type Point } from "../world/geometry.ts";
import { leaveTrail } from "../world/Fluids.ts";

const directions = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export class Human extends Player {
  readonly name = "Dancer";
  state: "dancing" | "frightened" = "dancing";
  private calmAt = 0;
  private home: Point;
  private nextMove: number;
  private nextMessage: number;

  constructor(hall: RelayHall, position: Point) {
    super(hall);
    this.position = this.home = position;
    this.nextMove = 60 + ((position.x * 7 + position.y) % 80);
    this.nextMessage = 90 + ((position.y * 23 + position.x * 17) % 260);
  }

  woundMessage(rate: number) {
    const part = this.health.randomPart();
    this.health.hit(rate, part);
    return this.name + " hit in the " + part.name.toLowerCase() + ".";
  }

  frighten(tick: number) {
    this.state = "frightened";
    this.calmAt = tick + 180;
    this.nextMove = tick;
    this.stress = 55;
  }

  private neighbors(game: Game, p: Point) {
    return directions
      .map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }))
      .filter(
        (n) =>
          game.hall.contains(n) &&
          !game.occupied(n) &&
          (!game.hall.at(n).blocked || game.hall.at(n).object?.definition.door),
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
      for (const p of this.neighbors(game, node.p)) {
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

  act(game: Game) {
    this.step(false);
    leaveTrail(game.hall, this);
    if (this.dead) return;
    if (this.state === "frightened" && game.tick >= this.calmAt) {
      this.state = "dancing";
      this.home = this.position;
      this.nextMessage = game.tick + 160;
    }
    const fleeing = this.state === "frightened";
    if (!fleeing && game.tick >= this.nextMessage) {
      if (game.sight.sees(this.position))
        game.log("A dancer is dancing to the beat.");
      this.nextMessage = game.tick + 320 + Math.floor(Math.random() * 320);
    }
    if (
      this.endurance.moving ||
      this.endurance.collapsed ||
      game.tick < this.nextMove
    )
      return;
    let next: Point | undefined;
    if (fleeing) {
      next = this.escape(game);
      if (!next) this.nextMove = game.tick + 6;
    } else {
      const nearby = this.neighbors(game, this.position).filter(
        (p) => distance(p, this.home) <= 2,
      );
      next = nearby[Math.floor(Math.random() * nearby.length)];
      this.nextMove = game.tick + 60 + Math.floor(Math.random() * 100);
    }
    if (!next) return;
    this.endurance.stride(fleeing, this.inventory.loadFactor);
    if (game.hall.setDoor(next, true)) return;
    const from = this.position;
    this.position = next;
    leaveTrail(game.hall, this, from);
  }
}
