import { distance, same, type Point } from "../../world/geometry.ts";
import type { RelayHall } from "../../world/RelayHall.ts";
import type { Game } from "../Game.ts";
import { Human } from "../entities/Human.ts";
import { Zombie } from "../entities/Zombie.ts";
import { ticksPerSecond } from "../timing.ts";
import {
  barracks,
  conflictLayout,
  placeCivilians,
  rotunda,
  sideRooms,
} from "./Conflict.ts";

const waves = [
  { tick: 15 * ticksPerSecond, groups: 4 },
  { tick: 75 * ticksPerSecond, groups: 5 },
  { tick: 135 * ticksPerSecond, groups: 6 },
];
const rushTick = 180 * ticksPerSecond;
const survivalMinutes = 4;
const unlockTick = survivalMinutes * 60 * ticksPerSecond;

// retain the main hall lamps and the two lights outside the north and south approaches.
export function zombieLayout(hall: RelayHall) {
  conflictLayout(hall);
  hall.exit = { ...rotunda };

  for (const tile of hall.tiles) {
    if (!tile.object?.light) continue;
    const hallway = tile.y === 28 && [26, 38, 70, 82].includes(tile.x);
    const approach = tile.x === 54 && (tile.y === 13 || tile.y === 43);
    if (!hallway && !approach) tile.object = undefined;
  }
}

// draw without replacement so actors, posts and groups cannot overlap.
function draw<T>(pool: T[]) {
  return pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
}

// collect walkable spawn tiles inside each room, excluding occupants and furniture.
function rooms(game: Game) {
  const rooms: Point[][] = [];
  const add = (x: number, y: number, width: number, height: number) => {
    const floor: Point[] = [];
    for (let row = y; row < y + height; row++) {
      for (let col = x; col < x + width; col++) {
        const p = { x: col, y: row };
        if (!game.hall.at(p).blocked && !game.occupied(p)) floor.push(p);
      }
    }
    if (floor.length >= 5) rooms.push(floor);
  };

  for (const x of barracks) add(x, 19, 14, 19);
  for (const y of [3, 46]) for (const x of sideRooms) add(x - 5, y, 11, 8);

  return rooms;
}

// switch from timed waves to continuous groups before extraction.
export class ZombieMadness {
  readonly unlockTime = `${survivalMinutes}:00`;
  wave = 0;
  unlocked = false;
  private nextGroup = rushTick;

  constructor(game: Game) {
    game.player.position = { ...rotunda };
    placeCivilians(game);

    const posts = game.hall.tiles.filter(
      (t) => !t.blocked && distance(t, rotunda) <= 12 && !game.occupied(t),
    );
    const starts = posts.filter((t) => distance(t, rotunda) <= 5);

    for (let i = 0; i < 10; i++) {
      const start = draw(starts);
      const post = draw(posts);
      const guard = new Human(
        game.hall,
        { x: start.x, y: start.y },
        {
          side: "Security",
          post: { x: post.x, y: post.y },
        },
      );
      game.humans.push(guard);
    }

    game.log(`Survive for ${survivalMinutes} minutes.`);
  }

  step(game: Game) {
    if (game.player.dead || game.end) return;

    if (!this.unlocked && game.tick >= unlockTick) {
      this.unlocked = true;
      game.log(
        same(game.player.position, game.hall.exit)
          ? "Central airlock open. Press G to escape."
          : "Central airlock open. Move onto > to escape.",
      );
    }

    if (game.tick >= rushTick) {
      if (game.tick >= this.nextGroup) {
        this.spawn(game, 1);
        this.nextGroup = game.tick + 5 * ticksPerSecond;
      }
      return;
    }

    const next = waves[this.wave];
    if (!next || game.tick < next.tick) return;

    this.spawn(game, next.groups);
    this.wave++;
  }

  // each group shares one room, with a fresh selection for every arrival.
  private spawn(game: Game, groups: number) {
    const available = rooms(game);
    for (let group = 0; group < groups; group++) {
      // reuse a room only if extensive map edits have blocked the other spawns.
      if (!available.length) available.push(...rooms(game));
      if (!available.length) break;

      const floor = draw(available);
      for (let i = 0; i < 5; i++)
        game.humans.push(new Zombie(game, draw(floor)));
    }
  }
}
