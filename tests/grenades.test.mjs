import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { grenade } from "../src/game/items/Item.ts";
import { distance } from "../src/world/geometry.ts";

// clear enough space to isolate each throw from level geometry.
function openRoom() {
  const game = new Game(undefined, "relay");
  game.hall.box(20, 4, 60, 48, ".");
  game.player.position = { x: 45, y: 25 };
  game.enemies = [];
  game.humans = [];

  return game;
}

// return the recorded flight before the fuse starts ticking down.
function toss(game, target) {
  game.inventory.body.add(grenade());
  game.explosions.throw(game, target);

  return game.explosions.fuses.at(-1);
}

test("hand throws reach at most 20 tiles even on diagonals", (t) => {
  const game = openRoom();
  t.mock.method(Math, "random", () => 0);

  const straight = toss(game, { x: 75, y: 25 });
  const diagonal = toss(game, { x: 68, y: 48 });
  const shallow = toss(game, { x: 71, y: 27 });

  assert.deepEqual(straight.position, { x: 65, y: 25 });
  assert.deepEqual(diagonal.position, { x: 59, y: 39 });

  for (const fuse of [straight, diagonal, shallow]) {
    for (const tile of fuse.path)
      assert.ok(distance(game.player.position, tile) <= 20);
  }
});

test("a nearby wall reflects more of a long throw and a second wall stops it", (t) => {
  const game = openRoom();
  game.hall.box(48, 20, 1, 10);
  t.mock.method(Math, "random", () => 0);

  const short = toss(game, { x: 50, y: 25 });
  const long = toss(game, { x: 64, y: 25 });

  assert.equal(short.position.x, 46);
  assert.equal(long.position.x, 39);
  assert.ok(long.path.some((p) => p.x === 47));
  assert.ok(long.path.every((p) => p.x < 48));

  game.hall.box(42, 20, 1, 10);
  const blocked = toss(game, { x: 64, y: 25 });

  assert.equal(blocked.position.x, 43);
  assert.equal(blocked.until, game.tick + 40);
});

test("a glancing throw keeps moving along the wall", (t) => {
  const game = openRoom();
  game.hall.box(48, 20, 1, 20);
  t.mock.method(Math, "random", () => 0);

  const fuse = toss(game, { x: 61, y: 33 });

  assert.ok(fuse.position.x < 45);
  assert.ok(fuse.position.y > 26);
  assert.ok(fuse.path.every((p) => p.x < 48));
});

test("sideways spread moves both throws and launched impacts off aim", (t) => {
  const game = openRoom();
  game.inventory.body.add(game.rifle);
  game.rifle.launcher.loaded = true;
  game.hall.box(58, 10, 1, 30);
  const target = { x: 58, y: 25 };

  const random = t.mock.method(Math, "random", () => 0);
  random.mock.mockImplementationOnce(() => 0.95);
  const thrown = toss(game, { x: 57, y: 25 });

  random.mock.mockImplementationOnce(() => 0.95);
  game.explosions.launch(game, target);

  const flight = game.flights[0];
  let hit;
  for (let tick = 1; tick <= 20 && !hit; tick++) hit = flight.advance(tick);

  assert.ok(thrown.position.y > target.y);
  assert.equal(hit.point.x, target.x);
  assert.ok(hit.point.y > target.y);
});
