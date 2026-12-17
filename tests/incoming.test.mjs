import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { attack } from "../src/game/entities/Sentry.ts";
import { MapView } from "../src/render/MapView.ts";

// isolate incoming shots on a lit stretch of the starting corridor.
function scene(t) {
  const game = new Game(undefined, "relay");
  game.humans = [];
  game.enemies = [];
  t.mock.method(Math, "random", () => 0.9);

  return game;
}

// collect the bright projectile heads rendered this frame.
function bullets(game, size) {
  const dots = [];
  const view = new MapView({
    getContext: () => ({
      fillRect(x, y, w, h) {
        if (w === size && h === size && this.fillStyle === "#ffffff")
          dots.push({ x, y });
      },
    }),
  });

  view.draw(game);

  return dots;
}

test("enemy bullets travel independently without drawing a beam", (t) => {
  const game = scene(t);

  attack(game, { x: 18, y: 14 }, game.rifle);
  const first = bullets(game, 4);

  assert.deepEqual(game.trace, []);
  assert.equal(first.length, 1);

  game.step();
  attack(game, { x: 15, y: 14 }, game.rifle);
  const next = bullets(game, 4);

  assert.equal(next.length, 2);
  assert.ok(next[0].x < first[0].x);

  game.step();
  game.step();

  assert.equal(bullets(game, 4).length, 0);
  assert.equal(game.incomingShots.length, 0);
});

test("enemy shotgun pellets spread in flight and energy fire keeps its beam", (t) => {
  const game = scene(t);

  attack(game, { x: 18, y: 14 }, game.shotgun);
  game.step();
  game.step();

  const pellets = bullets(game, 2);

  assert.equal(pellets.length, 5);
  assert.ok(new Set(pellets.map((p) => p.y)).size > 1);
  assert.deepEqual(game.trace, []);

  attack(game, { x: 15, y: 14 }, game.caster);

  assert.equal(game.trace.length, 7);
  assert.equal(game.incomingShots.length, 1);
});

test("incoming bullets stop at intercepted cover and keep their original aim", (t) => {
  const game = scene(t);
  const cover = { x: 12, y: 14 };
  game.hall.place(cover, "+");

  attack(game, { x: 18, y: 14 }, game.rifle);
  game.player.position.y++;

  assert.deepEqual(game.incomingShots[0].target, cover);
  assert.equal(game.incoming, "miss");
});
