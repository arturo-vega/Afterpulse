import test from "node:test";
import assert from "node:assert/strict";
import { RelayHall } from "../src/world/RelayHall.ts";
import { starshipLayout } from "../src/game/levels/Starship.ts";
import { Game } from "../src/game/Game.ts";

test("generated decks stay connected, enclosed, and varied", () => {
  const hulls = new Set();

  for (let seed = 1; seed <= 40; seed++) {
    let state = seed;
    const random = () =>
      (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32;
    const hall = new RelayHall((h) => starshipLayout(h, random));
    const start = hall.at(hall.exit);
    const visited = new Set([start]);

    for (const t of visited) {
      for (const [dx, dy] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
      ]) {
        const p = { x: t.x + dx, y: t.y + dy };

        assert.ok(hall.contains(p));
        assert.equal(hall.at(p).vacuum, false);

        if (hall.canMove(t, p, true)) visited.add(hall.at(p));
      }
    }

    const rooms = new Set([...visited].map((t) => t.room));

    for (const name of [
      "Bridge",
      "Boarding airlock",
      "Engine room",
      "Engineering",
      "Electrical",
      "Life support",
      "Cargo hold",
      "Crew quarters",
    ])
      assert.ok(rooms.has(name));

    assert.ok(hall.tiles.every((t) => t.blocked || visited.has(t)));
    assert.ok(hall.at({ x: 0, y: 0 }).vacuum);

    hulls.add(hall.tiles.map((t) => t.glyph).join(""));
  }

  assert.equal(hulls.size, 40);
});

test("board, retrieve the recorder, and extract through the original airlock", () => {
  const g = new Game(undefined, "ship");
  const start = { ...g.player.position };

  assert.deepEqual(start, g.hall.exit);

  const goal = g.items.find((d) => d.item === g.objective);

  assert.equal(g.hall.at(goal).room, "Bridge");

  const route = (to) => {
    const from = g.hall.at(g.player.position);
    const target = g.hall.at(to);
    const previous = new Map([[from, null]]);

    for (const [tile] of previous) {
      if (tile === target) break;

      for (const [x, y] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const p = { x: tile.x + x, y: tile.y + y };
        if (!g.hall.canMove(tile, p, true)) continue;

        const next = g.hall.at(p);

        if (!previous.has(next)) previous.set(next, tile);
      }
    }

    assert.ok(previous.has(target));

    const path = [];

    for (let t = target; t !== from; t = previous.get(t)) path.unshift(t);

    for (const tile of path) {
      const dx = tile.x - g.player.position.x,
        dy = tile.y - g.player.position.y;

      do {
        g.move(dx, dy);

        assert.ok(g.player.endurance.moving);

        while (g.player.endurance.moving && !g.end) g.step();
      } while (
        g.player.position.x !== tile.x ||
        g.player.position.y !== tile.y
      );
    }
  };

  route({ x: start.x + 1, y: start.y });
  route(start);

  assert.equal(g.end, "");

  route(goal);
  g.action("KeyG");

  assert.ok(g.carryingObjective);

  g.inventory.body.transfer(g.objective, g.inventory.pack);

  assert.ok(g.carryingObjective);

  g.action("Slash");

  assert.equal(g.carryingObjective, false);

  g.action("Slash");
  route(start);

  assert.equal(g.end, "EXTRACTED");
});
