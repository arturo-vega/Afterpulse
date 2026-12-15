import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";

test("bleeding progresses without input and sealing stops it", () => {
  const game = new Game(undefined, "relay");
  game.humans = [];
  game.enemies = [];
  game.player.health.hit(100);

  const accuracy = game.player.accuracy;

  for (let i = 0; i < 300; i++) game.step();

  assert.equal(game.player.blood, 3500);
  assert.ok(game.player.accuracy < accuracy);

  game.action("KeyM");
  game.action("Enter");
  game.action("Enter");

  for (let i = 0; i < 41; i++) game.step();

  assert.equal(game.player.wound, 0);
  assert.equal(game.player.patches, 1);
});

test("pickup, focus, discharge, swap and drop", (t) => {
  t.mock.method(Math, "random", () => 0.2);

  const game = new Game(undefined, "relay");
  game.action("KeyG");
  game.action("KeyF");

  const accuracy = game.player.accuracy;

  for (let i = 0; i < 30; i++) game.step();

  assert.ok(game.player.accuracy > accuracy);

  const before = game.enemies.length;
  game.action("KeyF");

  assert.equal(game.enemies.length, before - 1);

  for (const k of ["U", "R", "R", "C"]) game.action("Key" + k);

  assert.equal(game.caster.phase, "ready");

  assert.deepEqual(
    game.caster.cells.map((cell) => cell.rounds),
    [5],
  );

  game.action("KeyD");

  assert.equal(game.caster.equipped, false);
});

test("crate becomes walkable after two impacts", (t) => {
  t.mock.method(Math, "random", () => 0.4);

  const game = new Game(undefined, "relay");
  game.action("KeyG");
  game.player.target = { x: 11, y: 11 };

  for (let i = 0; i < 2; i++) {
    game.action("KeyF");

    for (let j = 0; j < 8; j++) game.step();
  }

  assert.equal(game.hall.at(game.player.target).hp, 0);
});

test("moving the target leaves the player in place", () => {
  const game = new Game(undefined, "relay");
  game.action("KeyG");
  game.action("KeyF");

  game.move(0, 1);

  assert.deepEqual(game.player.target, { x: 25, y: 15 });
  assert.deepEqual(game.player.position, { x: 8, y: 14 });

  game.action("Escape");
  game.move(0, 1);

  assert.deepEqual(game.player.position, { x: 8, y: 15 });
});

test("extraction freezes movement and the clock", () => {
  const game = new Game(undefined, "relay");
  game.humans = [];
  game.enemies = [];

  game.player.position = { x: game.hall.exit.x - 2, y: game.hall.exit.y };

  for (let i = 0; i < 30 && !game.end; i++) {
    game.move(1, 0);
    game.step();
  }

  const extractionTick = game.tick;

  assert.equal(game.end, "EXTRACTED");

  game.step();
  game.move(-1, 0);

  assert.equal(game.tick, extractionTick);
  assert.deepEqual(game.player.position, game.hall.exit);
});
