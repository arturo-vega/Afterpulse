import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/game/Game.ts";
import { Dummy } from "../src/game/entities/Dummy.ts";
import { Keyboard } from "../src/input/Keyboard.ts";
import { bindings, help } from "../src/input/bindings.ts";
import { SystemView } from "../src/render/SystemView.ts";
import { MapView } from "../src/render/MapView.ts";

function press(game, ...codes) {
  for (const code of codes) game.action(code);
}

test("objects occupy one slot, preserve floor state and have independent traits", () => {
  const g = new Game(undefined, "relay");
  const { hall } = g;
  const p = { x: 11, y: 14 };
  const t = hall.at(p);
  t.floor.material = "concrete";
  t.spill("blood", 5);

  assert.equal(hall.place(p, "+"), true);
  assert.equal(hall.place(p, "#"), false);
  assert.equal(t.hp, 2);
  assert.equal(t.opaque, false);
  assert.ok(t.blocked);
  assert.equal(t.projectileBlock, 0.25);

  hall.damage(p, 2);

  assert.equal(t.object, undefined);
  assert.equal(t.floor.material, "concrete");
  assert.equal(t.amount("blood"), 5);

  hall.place(p, "F");

  assert.ok(hall.canMove({ x: 10, y: 14 }, p));
  assert.equal(t.projectileBlock, 0);
  assert.equal(t.object.light.radius, 12);

  hall.destroy(p);
  hall.place(p, "L");

  assert.equal(t.object.light.radius, 24);

  hall.setPower(p, false);

  assert.equal(t.object.light, undefined);

  hall.setPower(p, true);

  assert.ok(t.object.light);

  hall.damage(p);

  assert.equal(t.object.light, undefined);
  assert.equal(t.hp, 1);
  assert.equal(hall.destroy({ x: 0, y: 1 }), false);
});

test("destruction queues one blast per volatile object and debug removal is inert", () => {
  const game = new Game(undefined, "relay");
  const a = { x: 20, y: 14 },
    b = { x: 21, y: 14 };
  game.hall.place(a, "!");
  game.hall.destroy(a);

  assert.equal(game.explosions.fuses.length, 0);

  game.hall.place(a, "!");
  game.hall.place(b, "!");
  game.damageObject(a);
  game.step();

  assert.equal(game.hall.at(b).object, undefined);

  game.step();

  assert.equal(game.explosions.bursts.length, 2);
  assert.equal(game.explosions.fuses.length, 0);
});

test("blood stains survive treatment and revisiting, then stop spreading", () => {
  const game = new Game(undefined, "relay");
  game.enemies = [];
  game.player.health.hit(40);

  const start = game.hall.at(game.player.position);
  game.move(1, 0);
  game.wait();

  assert.ok(start.amount("blood"));

  game.action("KeyB");
  game.wait();

  assert.equal(game.player.wound, 0);

  const pooled = game.hall.at(game.player.position).amount("blood");

  assert.ok(pooled > start.amount("blood"));

  game.move(1, 0);
  game.wait();

  assert.equal(game.hall.at(game.player.position).amount("blood"), 0);

  const stains = [];

  new MapView({
    getContext: () => ({
      fillRect(x, y) {
        if (this.fillStyle === "#d63540") stains.push([x, y]);
      },
    }),
  }).draw(game);

  assert.equal(stains.length, 2);

  game.move(-1, 0);
  game.wait();

  assert.equal(game.hall.at(game.player.position).amount("blood"), pooled);
});

test("map menu pauses pending actions and restart creates a clean game", (t) => {
  globalThis.window = {};
  t.after(() => delete globalThis.window);

  const input = new Keyboard(undefined, false, "relay");
  const old = input.game;

  const key = (code) => {
    window.onkeydown({ code, preventDefault() {} });
    window.onkeyup({ code });
  };

  key("KeyG");
  key("KeyF");
  key("Enter");

  assert.ok(old.system.open);
  assert.equal(old.caster.charge, 6);

  input.step();

  assert.equal(old.tick, 0);

  key("Enter");

  assert.equal(old.system.page, "keys");

  assert.deepEqual(
    new Set(help.map(([code]) => code)),
    new Set(Object.keys(bindings)),
  );

  const labels = [];

  new SystemView({
    getContext: () => ({
      fillRect() {},
      fillText(text) {
        labels.push(text);
      },
    }),
  }).draw(old);

  assert.ok(labels.includes("KEYBINDS"));

  key("Escape");
  key("ArrowUp");
  key("Enter");

  assert.notEqual(input.game, old);
  assert.equal(input.game.system.open, false);
  assert.equal(input.game.inventory.active, undefined);
});

test("debug repeats drops and places and removes objects and enemies without closing", () => {
  const game = new Game(undefined, "relay");
  game.enemies = [];

  const n = game.items.length;
  press(game, "Enter", "ArrowDown", "Enter", "Enter", "Enter");

  assert.equal(game.items.length, n + 2);
  assert.notEqual(game.items.at(-1).item, game.items.at(-2).item);
  assert.equal(game.items.at(-1).x, game.player.position.x);
  assert.equal(game.items.at(-1).y, game.player.position.y);

  const debug = game.system.debug;
  press(game, "Tab", "Enter", "Enter");

  assert.equal(debug.message, "Occupied");

  press(game, "ArrowRight", "ArrowRight", "ArrowRight", "Enter");

  const tile = game.hall.at(debug.cursor);

  assert.ok(tile.object);

  press(game, "Delete");

  assert.equal(tile.object, undefined);

  press(game, "Escape", "Tab", "Enter", "Enter");

  assert.ok(game.enemies[0] instanceof Dummy);

  press(game, "Delete");

  assert.equal(game.enemies.length, 0);
  assert.equal(game.lastSeen.size, 0);
  assert.equal(game.system.page, "debug");

  press(game, "Escape", "Escape", "Escape");

  assert.equal(game.system.open, false);
});

test("dummy stays put, never attacks, and can be targeted and destroyed", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = new Game(undefined, "relay");
  g.humans = [];
  g.enemies = [new Dummy({ x: 13, y: 14 })];

  for (let i = 0; i < 300; i++) g.step();

  assert.equal(g.player.wound, 0);
  assert.deepEqual(g.enemies[0].position, { x: 13, y: 14 });

  press(g, "KeyG", "KeyF");

  assert.deepEqual(g.player.target, { x: 13, y: 14 });

  g.action("KeyF");

  assert.equal(g.enemies.length, 0);
  assert.equal(g.impact.message, "Dummy disabled.");
});

test("panning in debug reveals the editor view without adding map memory", () => {
  const g = new Game(undefined, "relay");
  press(g, "Enter", "ArrowDown", "Enter", "Tab", "Enter");

  for (let i = 0; i < 75; i++) g.action("ArrowRight");

  const cursor = g.system.debug.cursor;

  assert.equal(cursor.x, 83);
  assert.equal(g.sight.remembered(cursor), undefined);

  const marks = [];

  const view = new MapView({
    getContext: () => ({
      fillRect() {},
      strokeRect(x, y) {
        marks.push([x, y]);
      },
    }),
  });

  view.draw(g);

  assert.equal(marks.length, 1);
  assert.ok(marks[0][0] > 0 && marks[0][0] < 528);

  press(g, "Escape", "Escape", "Escape");
  view.draw(g);

  assert.equal(g.sight.remembered(cursor), undefined);
  assert.deepEqual(g.player.position, { x: 8, y: 14 });
});

test("different fluids accumulate independently and render together", () => {
  const game = new Game(undefined, "relay");
  const tile = game.hall.at({ x: 11, y: 14 });
  const colors = new Set();

  const view = new MapView({
    getContext: () => ({
      fillRect(x, y) {
        if (x >= 288 && x < 296 && y >= 180 && y < 190)
          colors.add(this.fillStyle);
      },
    }),
  });

  tile.spill("blood", 2);
  tile.spill("oil", 6);
  tile.spill("blood", 4);
  tile.spill("ichor", 1);
  tile.spill("bile", 1);

  assert.equal(tile.amount("blood"), 6);
  assert.equal(tile.amount("oil"), 6);

  view.draw(game);

  for (const color of ["#d63540", "#827da9", "#c1fc49", "#edb431"])
    assert.ok(colors.has(color), color);

  game.player.position = { x: 80, y: 40 };
  game.refreshSight();
  tile.spill("oil", 5);

  assert.equal(game.sight.rememberedStains(tile).get("oil"), 6);
  assert.equal(tile.amount("oil"), 11);
});

test("leaking actors trail their own fluid and only configured actors spill on destruction", () => {
  const g = new Game(undefined, "relay");
  const enemy = g.enemies[0];
  g.enemies = [enemy];
  enemy.fluid = "ichor";
  enemy.leakRate = 40;

  const start = g.hall.at(enemy.position);
  g.tick = 167;
  g.step();

  assert.ok(start.amount("ichor") > 0);

  const end = g.hall.at(enemy.position);

  assert.notEqual(start, end);
  assert.ok(end.amount("ichor") > 0);

  const amount = end.amount("ichor");
  g.disable(enemy);

  assert.equal(end.amount("ichor"), amount + enemy.spillOnDeath);

  const dummy = new Dummy({ x: 10, y: 14 });
  g.enemies.push(dummy);
  g.disable(dummy);

  assert.equal(g.hall.at(dummy.position).stains, undefined);
});

test("disabled sentries leave oil on the floor", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = new Game(undefined, "relay");
  const enemy = g.enemies[0];
  enemy.position = { x: 12, y: 14 };
  press(g, "KeyG", "KeyF", "KeyF");

  assert.ok(g.hall.at(enemy.position).amount("oil") > 0);
  assert.ok(!g.enemies.includes(enemy));
});
