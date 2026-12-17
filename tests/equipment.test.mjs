import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Weapon } from "../src/game/items/Weapon.ts";
import { weapons } from "../src/game/items/weaponCatalog.ts";
import { Human } from "../src/game/entities/Human.ts";
import { Sentry } from "../src/game/entities/Sentry.ts";
import { grenade, shells } from "../src/game/items/Item.ts";

function step(game, n) {
  for (let i = 0; i < n; i++) game.step();
}

function armed(kind) {
  const game = new Game(undefined, "relay");
  game.enemies = [];
  const weapon = game[kind] ?? new Weapon(weapons[kind], game.inventory.body);
  game.inventory.body.add(weapon);

  return game;
}

test("shotgun modes, individual shell loads, ejection and empty tube", (t) => {
  t.mock.method(Math, "random", () => 0.3);

  const game = armed("shotgun");
  const item = game.shotgun;
  const { tube } = item;
  const stack = shells(5);
  game.inventory.body.add(stack);

  const initial = game.inventory.grams;
  game.player.target = { x: 18, y: 14 };
  game.action("KeyF");

  assert.equal(game.flights.length, 5);
  assert.equal(item.chambered, true);
  assert.equal(tube.rounds, 4);

  game.action("KeyR");

  assert.equal(stack.rounds, 4);
  assert.equal(tube.rounds, 5);
  assert.equal(game.inventory.grams, initial - 40);

  game.action("KeyV");
  step(game, 9);
  game.action("KeyF");

  assert.equal(item.chambered, false);
  assert.equal(tube.rounds, 5);

  step(game, 9);

  const airborne = [...game.flights];
  game.action("KeyF");

  assert.deepEqual(game.flights, airborne);

  step(game, 10);

  assert.equal(game.flights.length, 0);

  game.action("KeyC");

  assert.equal(tube.rounds, 4);
  assert.equal(item.chambered, true);

  game.action("KeyC");

  assert.equal(tube.rounds, 3);
  assert.equal(game.items.at(-1).item.kind, "shells");

  game.action("KeyU");

  assert.equal(tube.rounds, 3);
  assert.equal(item.chambered, false);

  game.action("KeyV");
  tube.rounds = 1;
  game.action("KeyC");
  game.action("KeyF");

  assert.equal(item.chambered, false);

  game.action("KeyR");

  assert.equal(item.chambered, false);

  game.action("KeyC");

  assert.equal(item.chambered, true);
});

test("hand grenade consumes one item, waits two seconds, damages cover and emits light", (t) => {
  t.mock.method(Math, "random", () => 0);

  const game = new Game(undefined, "relay");
  game.enemies = [new Sentry({ x: 17, y: 14 })];
  game.player.position = { x: 8, y: 13 };
  game.action("KeyG");

  assert.equal(game.inventory.body.items.at(-1).kind, "grenade");

  game.action("KeyG");

  assert.equal(game.explosions.ready, true);

  game.player.target = { x: 18, y: 14 };
  game.action("KeyF");

  assert.equal(game.explosions.ready, false);
  assert.equal(game.explosions.fuses.length, 1);

  step(game, 39);

  assert.equal(game.enemies.length, 1);
  assert.equal(game.hall.at({ x: 18, y: 16 }).glyph, "+");

  game.step();

  assert.equal(game.enemies.length, 0);
  assert.equal(game.hall.at({ x: 18, y: 16 }).glyph, ".");
  assert.equal(game.explosions.bursts.length, 1);
  assert.equal(game.sight.level({ x: 18, y: 14 }), 4);

  step(game, 5);

  assert.equal(game.explosions.bursts.length, 0);
  assert.ok(game.sight.level({ x: 18, y: 14 }) < 4);
});

test("blast can wound the player and destroy lamps while the inventory is open", (t) => {
  t.mock.method(Math, "random", () => 0);

  const game = new Game(undefined, "relay");
  game.inventory.body.add(grenade());
  game.action("Grenade");
  game.player.target = { x: 8, y: 12 };
  game.action("KeyF");
  game.action("KeyI");
  step(game, 40);

  assert.ok(game.player.wound > 0);
  assert.ok(game.player.blood < 5000);
  assert.equal(game.hall.at({ x: 7, y: 12 }).glyph, ".");
  assert.equal(game.incoming, "hit");
});

test("launcher checks distance from the launch tile at impact and preserves the rifle mode", (t) => {
  t.mock.method(Math, "random", () => 0);

  for (const distance of [5, 6]) {
    const game = armed("rifle");
    game.inventory.body.add(grenade(true));
    game.enemies = [new Sentry({ x: 8 + distance, y: 14 })];

    const mass = game.inventory.grams;
    game.action("KeyT");
    game.action("KeyR");

    assert.equal(game.inventory.grams, mass);
    assert.equal(game.rifle.launcher.loaded, true);

    game.action("KeyF");
    game.action("KeyF");

    assert.equal(game.enemies.length, 1);
    assert.equal(game.rifle.launcher.loaded, false);
    assert.equal(game.inventory.grams, mass - 400);

    game.player.position.x = 6;
    step(game, 4);

    assert.equal(game.enemies.length, 1);
    assert.equal(game.explosions.fuses.length, distance === 5 ? 0 : 1);

    step(game, 6);

    assert.equal(game.enemies.length, distance === 5 ? 1 : 0);

    if (distance === 5) assert.match(game.logs[0], /Thump/);

    game.action("KeyT");

    assert.equal(game.rifle.launcher.active, false);
    assert.equal(game.rifle.magazine.rounds, 50);
  }
});

test("launcher landing leaves terrain unchanged until the delayed blast", (t) => {
  t.mock.method(Math, "random", () => 0);

  const game = armed("rifle");
  game.inventory.body.add(grenade(true));

  const point = { x: 18, y: 16 };
  game.player.target = point;
  game.action("KeyT");
  game.action("KeyR");
  game.action("KeyF");

  for (let i = 0; i < 20 && !game.explosions.nextFuse; i++) game.step();

  const fuse = game.explosions.nextFuse;

  assert.ok(fuse);
  assert.deepEqual(fuse.position, point);
  assert.equal(game.hall.at(point).glyph, "+");

  step(game, 5);

  assert.equal(game.hall.at(point).glyph, "+");
  assert.equal(game.explosions.bursts.length, 0);

  game.step();

  assert.equal(game.hall.at(point).glyph, ".");
  assert.equal(game.explosions.bursts.length, 1);
});

test("hand grenade travels before landing and briefly bounces on the landing tile", async (t) => {
  t.mock.method(Math, "random", () => 0);

  const { MapView } = await import("../src/render/MapView.ts");
  const game = new Game(undefined, "relay");
  game.enemies = [];
  game.inventory.body.add(grenade());
  game.action("Grenade");
  game.player.target = { x: 14, y: 14 };
  game.action("KeyF");

  const fuse = game.explosions.nextFuse;
  const dots = [];

  const map = new MapView({
    getContext: () => ({
      fillRect(x, y, w, h) {
        if (this.fillStyle === "#ffffff" && w === 1 && h === 1)
          dots.push({ x, y });
      },
    }),
  });

  function frame() {
    dots.length = 0;
    map.draw(game);
    return dots[0];
  }

  step(game, Math.floor(fuse.landing / 2));

  const airborne = frame();
  step(game, fuse.landing - game.tick);

  const landing = frame();

  assert.ok(airborne.x < landing.x && airborne.y < landing.y);

  game.step();

  assert.ok(frame().y < landing.y);
  assert.equal(game.explosions.bursts.length, 0);
});

for (const kind of ["shotgun", "hunter"]) {
  test(`a centered ${kind} blast kills an unarmored guard five tiles away`, (t) => {
    const game = armed(kind);
    const guard = new Human(game.hall, { x: 13, y: 14 }, true);
    const hits = t.mock.method(guard, "receiveHit");
    game.humans = [guard];
    game.player.target = guard.position;

    // center the shot and isolate solid torso hits from random glances.
    const roll = t.mock.method(Math, "random", () => 0.25);
    roll.mock.mockImplementationOnce(() => 0);

    game.action("KeyF");
    step(game, 3);

    assert.equal(hits.mock.callCount(), 5);
    assert.equal(guard.dead, true);
    assert.ok(!game.humans.includes(guard));
  });

  test(`${kind} pellets stay together at close range and fan out farther away`, (t) => {
    const game = armed(kind);
    game.hall.box(9, 11, 20, 7, ".");
    game.humans = [];

    const roll = t.mock.method(Math, "random", () => 0);
    game.player.target = { x: 18, y: 14 };
    game.action("KeyF");

    assert.equal(roll.mock.callCount(), 3);

    for (const rows of [
      [14, 14, 14, 14, 14],
      [14, 14, 14, 14, 14],
      [14, 14, 14, 14, 14],
      [14, 14, 14, 14, 14],
      [13, 14, 14, 14, 15],
    ]) {
      game.step();

      const points = game.flights.map((f) => f.frame(game.tick).point);

      assert.equal(new Set(points.map((p) => p.x)).size, 1);

      assert.deepEqual(
        points.map((p) => p.y),
        rows,
      );
    }
  });
}

test("two copies of one definition keep independent mode, attachment and ammo state", () => {
  const game = armed("rifle");
  const first = game.rifle;
  const copy = new Weapon(first.definition, game.inventory.body);

  assert.equal(game.inventory.body.add(copy), undefined);

  game.inventory.equip(copy);
  game.action("KeyV");
  game.action("KeyT");

  assert.equal(copy.launcher.active, true);
  assert.equal(first.launcher.active, false);

  game.action("KeyT");

  assert.equal(copy.mode, "burst");
  assert.equal(first.mode, "semi");

  game.action("KeyU");

  assert.equal(copy.magazine, undefined);
  assert.equal(first.magazine.rounds, 50);
});
