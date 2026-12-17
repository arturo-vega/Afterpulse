import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Sentry } from "../src/game/entities/Sentry.ts";
import { tile } from "../src/world/Tile.ts";

const point = (x) => ({ x, y: 14 });

function put(game, x, glyph, y = 14) {
  Object.assign(game.hall.at({ x, y }), tile(x, y, glyph));
  game.hall.revision++;
}

test("low cover blocks walking but transmits light and allows target lock", () => {
  const g = new Game(undefined, "relay");
  g.enemies = [new Sentry(point(16))];
  g.action("KeyG");

  const before = g.sight.level(point(13));

  assert.ok(before > 0);

  put(g, 10, "+");
  put(g, 11, "O");
  g.action("KeyF");

  assert.equal(g.hall.canMove(point(9), point(10)), false);
  assert.equal(g.hall.canMove(point(12), point(11)), false);
  assert.ok(g.hall.clear(point(8), point(16)));
  assert.equal(g.sight.level(point(13)), before);
  assert.deepEqual(g.player.target, point(16));
});

test("adjacent 3x3 block is ignored and separated obstacles penalize only once", () => {
  const g = new Game(undefined, "relay");
  g.player.target = point(20);

  const clear = g.player.accuracy;

  for (let x = 10; x <= 12; x++)
    for (let y = 13; y <= 15; y++) put(g, x, "+", y);

  assert.equal(g.player.accuracy, clear * 0.75);

  put(g, 15, "O");

  assert.equal(g.player.accuracy, clear * 0.75);
  assert.equal(g.player.cover.x, 10);

  g.player.position = point(9);

  assert.equal(g.player.cover.x, 15);

  g.hall.destroy(point(15));

  assert.equal(g.player.cover, undefined);

  g.player.target = point(21);

  assert.equal(g.player.accuracy, clear);
});

test("interception destroys only the first barrel on the visible arrival tick", (t) => {
  t.mock.method(Math, "random", () => 0.9);

  const g = new Game(undefined, "relay");
  g.inventory.body.add(g.rifle);
  g.enemies = [new Sentry(point(18))];
  put(g, 12, "O");
  put(g, 14, "+");
  g.action("KeyF");
  g.action("KeyF");

  const flight = g.flights[0];

  assert.equal(g.hall.at(point(12)).hp, 1);

  for (let i = 0; i < 12 && g.hall.at(point(12)).hp; i++) g.step();

  assert.deepEqual(flight.frame(g.tick), { point: point(12), impact: true });
  assert.equal(g.hall.at(point(12)).glyph, ".");
  assert.equal(g.hall.at(point(14)).hp, 2);
  assert.equal(g.enemies.length, 1);
});

test("a clear roll passes through multiple cover tiles and hits the target", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = new Game(undefined, "relay");
  g.enemies = [new Sentry(point(18))];
  put(g, 12, "O");
  put(g, 14, "+");
  g.action("KeyG");
  g.action("KeyF");
  g.action("KeyF");

  assert.equal(g.enemies.length, 0);
  assert.equal(g.hall.at(point(12)).hp, 1);
  assert.equal(g.hall.at(point(14)).hp, 2);
});
