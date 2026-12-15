import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Keyboard } from "../src/input/Keyboard.ts";
import { Hud } from "../src/render/Hud.ts";

test("Rent's Due is the default and can be reloaded from Levels", (t) => {
  globalThis.window = {};
  t.after(() => delete globalThis.window);

  const input = new Keyboard();
  const initial = input.game;

  assert.equal(initial.level, "rent");
  assert.ok(!initial.logs.some((line) => line.includes("couch")));

  for (const code of [
    "Enter",
    "ArrowDown",
    "Enter",
    "ArrowLeft",
    "ArrowUp",
    "Enter",
  ]) {
    window.onkeydown({ code, preventDefault() {} });
    window.onkeyup({ code });
  }

  const game = input.game;

  assert.notEqual(game, initial);
  assert.equal(game.level, "rent");
  assert.equal(game.humans.filter((h) => h.hostile).length, 4);
  assert.equal(game.humans.filter((h) => h.name === "Civillian").length, 8);
  assert.equal(game.humans.filter((h) => h.name === "Gandere").length, 1);

  for (const actor of game.humans)
    assert.ok(!game.hall.at(actor.position).blocked);
});

// walk each leg in real strides, including the extra action to open a door.
function walk(game, x, y) {
  for (let i = 0; i < 100; i++) {
    const p = game.player.position;
    if (p.x === x && p.y === y) return;

    game.move(Math.sign(x - p.x), Math.sign(y - p.y));

    while (game.player.endurance.moving && !game.end) game.step();
  }

  assert.fail("Route blocked at " + JSON.stringify(game.player.position));
}

// read the objective as it appears on the sidebar.
function labels(game) {
  const text = [];
  const hud = new Hud({
    getContext: () => ({
      fillRect() {},
      measureText: () => ({ width: 0 }),
      fillText: (s) => text.push(s),
    }),
  });

  hud.draw(game);

  return text;
}

test("walk the courtyard and hall, hear Gandere once and escape west", () => {
  const game = new Game(undefined, "rent");
  const tenant = game.humans.find((h) => h.name === "Gandere");

  // isolate navigation from combat and random patrols.
  game.humans = [tenant];
  walk(game, 8, 28);

  assert.equal(game.end, "");
  assert.ok(labels(game).includes("FIND GANDERE [G] EAST"));

  const route = [
    [42, 28],
    [42, 30],
    [51, 30],
    [51, 26],
    [62, 26],
    [62, 30],
    [71, 30],
    [71, 26],
    [81, 26],
    [81, 28],
    [84, 28],
  ];

  for (const [x, y] of route) walk(game, x, y);

  assert.ok(!game.rent.entered);
  walk(game, 85, 28);

  assert.ok(game.rent.entered);
  const reply = 'Gandere says "I litererally paid rent last week"';
  assert.ok(game.logs.some((line) => line.endsWith(reply)));
  assert.ok(labels(game).includes("KILL GANDERE [G]"));
  assert.equal(game.humans.filter((h) => h.hostile).length, 3);

  for (const p of [
    { x: 43, y: 24 },
    { x: 59, y: 32 },
    { x: 75, y: 24 },
  ])
    assert.ok(game.hall.at(p).object.open);

  walk(game, 84, 28);
  walk(game, 85, 28);

  assert.equal(game.humans.length, 4);
  assert.equal(game.logs.filter((line) => line.endsWith(reply)).length, 1);

  game.humans = [tenant];
  walk(game, 89, 28);

  for (let strike = 0; strike < 8 && !tenant.dead; strike++) {
    game.move(1, 0);
    while (game.player.endurance.moving) game.step();
  }

  assert.ok(tenant.dead);
  assert.equal(game.objective.name, "Rent Money");
  assert.deepEqual(game.dropsAt(tenant.position), [
    { ...tenant.position, item: game.objective },
  ]);
  assert.ok(labels(game).includes("[G] TAKE RENT MONEY"));

  walk(game, 90, 28);
  game.action("KeyG");

  assert.ok(game.carryingObjective);
  assert.ok(labels(game).includes("EXIT WEST >"));

  for (const [x, y] of route.reverse()) walk(game, x, y);
  walk(game, 8, 28);

  assert.equal(game.end, "EXTRACTED");
});

test("Gandere dying before entry cannot lock the street exit forever", () => {
  const game = new Game(undefined, "rent");
  const tenant = game.humans.find((h) => h.name === "Gandere");
  tenant.blood = 0;
  game.step();

  game.hall.setDoor({ x: 84, y: 28 }, true);
  game.player.position = { x: 84, y: 28 };
  game.move(1, 0);

  assert.ok(game.rent.entered);
  assert.ok(game.logs.some((line) => line.includes("Gandere's dead")));
  assert.ok(!game.logs.some((line) => line.includes("Gandere says")));
});

test("the street requires the cash even after a blast destroys Gandere", () => {
  const game = new Game();
  const tenant = game.humans.find((h) => h.name === "Gandere");
  game.explosions.queue(game.tick, tenant.position);
  game.step();

  const money = game.objective;

  assert.equal(money.name, "Rent Money");
  assert.ok(tenant.destroyed);
  assert.equal(game.items.filter((d) => d.item === money).length, 1);

  game.player.position = { x: 9, y: 28 };
  walk(game, 8, 28);

  assert.equal(game.end, "");
  assert.match(game.logs[0], /need the Rent Money/);

  game.player.position = { ...tenant.position };
  game.action("KeyG");
  game.inventory.body.transfer(money, game.inventory.pack);
  game.inventory.ground = { ...tenant.position };
  game.player.position = { x: 9, y: 28 };
  walk(game, 8, 28);

  assert.equal(game.end, "");
  assert.equal(game.carryingObjective, false);

  game.inventory.ground = undefined;
  walk(game, 9, 28);
  walk(game, 8, 28);

  assert.equal(game.end, "EXTRACTED");
});
