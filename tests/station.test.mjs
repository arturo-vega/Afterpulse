import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Pulse } from "../src/game/entities/Pulse.ts";
import { stationLayout, populateStation } from "../src/game/levels/Station.ts";
import { selectableLevels } from "../src/game/levels/Levels.ts";
import { RelayHall } from "../src/world/RelayHall.ts";
import { objects } from "../src/world/Objects.ts";
import { Visibility } from "../src/world/Visibility.ts";

test("station decks have connected interiors and sealed hulls", () => {
  assert.ok(selectableLevels.includes("station"));
  assert.ok(!selectableLevels.includes("ship"));
  const variants = new Set();

  for (let seed = 1; seed <= 24; seed++) {
    let state = seed * 9999;
    const random = () =>
      (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32;
    const hall = new RelayHall((h) => stationLayout(h, random));
    const visited = new Set([hall.at(hall.exit)]);

    for (const t of visited) {
      for (const [dx, dy] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
      ]) {
        const next = hall.at({ x: t.x + dx, y: t.y + dy });
        assert.ok(!next.vacuum);
        if (!next.blocked || next.object?.definition.door) visited.add(next);
      }
    }

    assert.ok(visited.size > 3800);
    assert.ok(hall.tiles.every((t) => t.blocked || visited.has(t)));
    assert.ok(hall.at({ x: 12, y: 1 }).vacuum);
    assert.equal(
      hall.at({ x: 12, y: 2 }).object.definition,
      objects.reinforced,
    );
    const rooms = new Set([...visited].map((t) => t.room));
    for (const name of [
      "Bridge",
      "Security",
      "Bar",
      "Infirmary",
      "Apartments",
      "Observation",
      "Docks",
      "Market",
    ])
      assert.ok(rooms.has(name));

    variants.add(hall.tiles.map((t) => t.glyph).join(""));
  }

  assert.equal(variants.size, 24);
});

test("terminal controls the grid, emergency light and independent fixtures", () => {
  const game = new Game(undefined, "station");
  const { hall, sight } = game;
  const p = game.player.position;
  const light = { x: 7, y: 22 };
  const nearby = { x: 7, y: 23 };

  assert.ok(hall.tiles.every((t) => t.blocked || sight.level(t) > 0));
  game.move(0, -1);
  assert.ok(game.terminal.open);
  game.action("ArrowDown");
  game.action("Enter");

  assert.equal(game.player.position, p);
  assert.equal(hall.at(light).object.light.radius, 5);
  assert.ok(sight.emergencyAt(nearby));
  assert.equal(sight.level(nearby), 2);
  assert.equal(sight.level(p), 0);
  assert.ok(
    hall.tiles
      .filter((t) => t.object?.definition === objects.sconce)
      .every((t) => !t.object.light),
  );
  assert.ok(hall.at({ x: 6, y: 27 }).object.powered);

  game.action("ArrowUp");
  game.action("Enter");
  game.action("Escape");

  assert.ok(!game.terminal.open);
  assert.ok(!sight.emergencyAt(nearby));
  assert.ok(sight.level(p) > 0);
  assert.ok(!game.system.open);
});

test("panes pass light but intercept shots and resist blasts only if reinforced", () => {
  const game = new Game();
  game.humans = [];
  game.enemies = [];
  const origin = { x: 8, y: 9 };
  const target = { x: 12, y: 9 };
  const pane = { x: 10, y: 9 };
  game.player.position = origin;

  for (const kind of ["pane", "reinforced"]) {
    game.hall = new RelayHall((h) => {
      h.box(10, 1, 1, 55);
      h.box(10, 9, 1, 1, kind);
      h.box(8, 9, 1, 1, "L");
    });
    const sight = new Visibility(game.hall);
    sight.update(origin, 0);

    assert.ok(sight.sees(target));
    assert.ok(sight.level(target) > 0);
    assert.ok(game.hall.at(pane).blocked);
    const shot = new Pulse(game, target);
    assert.equal(shot.impact, "tile");
    assert.deepEqual(shot.path.at(-1), pane);

    game.damageObject(pane);
    assert.equal(game.hall.at(pane).blocked, kind === "reinforced");

    game.hall.box(10, 9, 1, 1, kind);
    game.explosions.blast(game, origin);
    assert.equal(game.hall.at(pane).blocked, kind === "reinforced");
  }
});

test("hostile guard losses start patrols and call one dock wave, allies opt out", () => {
  const game = new Game(undefined, "station");
  game.humans = [];
  game.security = undefined;
  populateStation(game, true);
  const guards = game.humans.filter((h) => h.hostile);

  assert.equal(guards.length, 56);
  assert.equal(
    new Set(game.humans.map((h) => game.hall.at(h.position))).size,
    108,
  );
  assert.equal(game.security.level, "low");
  for (const h of guards.slice(0, 5)) h.destroyed = true;
  game.step();

  assert.equal(game.security.level, "low");

  guards[5].destroyed = true;
  game.step();

  assert.equal(game.security.level, "medium");
  const guard = guards[6];
  assert.notDeepEqual(
    game.security.destination(guard, guard.position),
    guard.position,
  );

  for (const h of guards.slice(6, 15)) h.destroyed = true;
  game.step();

  assert.equal(game.security.level, "medium");

  guards[15].destroyed = true;
  game.step();

  assert.equal(game.security.level, "high");
  assert.equal(game.humans.length, 104);
  assert.ok(
    game.humans
      .slice(-12)
      .every((h) => game.hall.at(h.position).room === "Docks"),
  );
  game.step();
  assert.equal(game.humans.length, 104);

  game.humans = [];
  game.security = undefined;
  populateStation(game, false);

  assert.ok(!game.security);
  assert.equal(game.humans.filter((h) => h.friendly).length, 56);
});
