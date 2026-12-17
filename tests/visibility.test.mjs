import test from "node:test";
import assert from "node:assert/strict";
import { Pulse } from "../src/game/entities/Pulse.ts";
import { Game } from "../src/game/Game.ts";
import { Sentry } from "../src/game/entities/Sentry.ts";
import { Width, Height } from "../src/world/RelayHall.ts";
import { Visibility } from "../src/world/Visibility.ts";
import { MapView } from "../src/render/MapView.ts";
import { tile } from "../src/world/Tile.ts";

function dark() {
  const g = new Game(undefined, "relay");
  g.enemies = [];

  for (const t of g.hall.tiles) if (t.glyph === "L") g.hall.destroy(t);

  g.lastSeen.clear();
  g.sight = new Visibility(g.hall);
  g.sight.update(g.player.position, 0);

  return g;
}

const point = (x) => ({ x, y: 14 });

test("characters, sight and light pass through every lamp type", () => {
  for (const glyph of ["L", "P", "F"]) {
    const { hall, sight } = dark();
    const fixture = point(10);

    hall.place(fixture, glyph);

    assert.ok(hall.canMove(point(9), fixture));
    assert.ok(hall.canMove(fixture, point(11)));
    assert.ok(hall.clear(point(8), point(12)));

    // isolate light coming from behind the fixture.
    hall.setPower(fixture, false);
    sight.flash([point(8)], 24, 2);
    sight.update(point(8), 1);

    assert.equal(sight.highlight(point(12)), 4);
    assert.ok(sight.sees(point(12)));
  }
});

test("a dark observer sees distant light, but not intervening darkness", () => {
  const g = dark();
  const { sight, hall } = g;
  hall.tiles[14 * Width + 39] = tile(39, 14, "L");
  hall.revision++;
  sight.update(g.player.position, 0);

  assert.equal(sight.level(point(8)), 0);
  assert.equal(sight.sees(point(10)), true);
  assert.equal(sight.sees(point(11)), false);
  assert.equal(sight.sees(point(38)), true);
  assert.equal(sight.sees(point(34)), true);
  assert.equal(sight.sees(point(32)), true);

  assert.deepEqual(
    [38, 32, 26, 20, 15].map((x) => sight.level(point(x))),
    [4, 3, 2, 1, 0],
  );

  assert.equal(sight.sees(point(40)), true);
  assert.equal(sight.remembered(point(40)), ".");

  hall.damage(point(39));
  sight.update(g.player.position, 1);

  assert.equal(hall.at(point(39)).hp, 1);
  assert.equal(sight.level(point(38)), 0);
  assert.equal(sight.sees(point(38)), false);
  assert.equal(sight.remembered(point(39)), "L");

  sight.update(point(38), 2);

  assert.equal(sight.remembered(point(39)), "-");
});

test("dim and dark sight limits apply at the destination and flashes expire", () => {
  const { sight } = dark();
  const p = point(8);
  sight.flash([point(19)], 12, 1);
  sight.update(p, 1);

  assert.equal(sight.level(point(11)), 2);
  assert.ok(sight.sees(point(11)));

  sight.flash([point(27)], 12, 2);
  sight.update(p, 2);

  assert.ok(sight.sees(point(27)));

  sight.update(p, 3);

  assert.ok(!sight.sees(point(27)));
  assert.equal(sight.remembered(point(27)), ".");
});

test("enemy fire briefly reveals a hidden shooter, energy lights the path too", (t) => {
  t.mock.method(Math, "random", () => 0.9);

  for (const energy of [false, true]) {
    const g = dark();
    g.enemies = [new Sentry(point(20), energy)];
    g.action("KeyG");
    g.action("KeyF");

    assert.deepEqual(g.player.target, point(8));

    g.tick = 209;
    g.step();

    assert.ok(g.sight.sees(point(20)));
    assert.equal(g.sight.sees(point(14)), energy);

    for (let i = 0; i < 5; i++) g.step();

    assert.equal(g.sight.highlight(point(19)), 4);

    g.step();

    assert.equal(g.sight.highlight(point(19)), 0);
    assert.equal(g.sight.sees(point(20)), false);
  }
});

test("the caster lights the whole path and a projectile only lights its origin", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  for (const energy of [true, false]) {
    const g = dark();
    g.player.position = point(energy ? 8 : 9);
    g.action("KeyG");
    g.player.target = point(15);
    g.action("KeyF");
    g.step();

    assert.equal(g.sight.level(g.player.position), 4);
    assert.equal(g.sight.sees(point(28)), energy);

    g.step();

    assert.equal(g.sight.sees(point(28)), false);
  }
});

test("camera keeps the player centered at all four map edges", () => {
  const g = new Game(undefined, "relay");
  const positions = [];

  const view = new MapView({
    getContext: () => ({
      fillRect(x, y, w, h) {
        if (this.fillStyle === "#a4ff9b" && w === 8 && h === 10)
          positions.push([x, y]);
      },
    }),
  });

  for (const x of [1, Width - 2])
    for (const y of [1, Height - 2]) {
      g.player.position = { x, y };
      view.draw(g);
    }

  assert.deepEqual(positions, Array(4).fill([264, 180]));
});

test("all starting positions, loot and the new airlock are reachable", () => {
  const g = new Game(undefined, "relay");
  const { hall } = g;
  const queue = [hall.at(g.player.position)];
  const visited = new Set(queue);
  const previous = new Map();

  for (const p of queue) {
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      const next = hall.at({ x: p.x + dx, y: p.y + dy });
      if (next.hp || visited.has(next)) continue;

      visited.add(next);
      previous.set(next, p);
      queue.push(next);
    }
  }

  for (const p of [hall.exit, ...g.items, ...g.enemies.map((e) => e.position)])
    assert.ok(visited.has(hall.at(p)), JSON.stringify(p));

  const route = [];

  for (let p = hall.at(hall.exit); previous.has(p); p = previous.get(p))
    route.unshift(p);

  g.enemies = [];
  g.humans = [];

  for (const tile of route) {
    const p = g.player.position;

    while (!g.end && g.player.endurance.moving) g.step();

    g.move(tile.x - p.x, tile.y - p.y);

    assert.equal(hall.at(g.player.position), tile);
  }

  assert.equal(g.end, "EXTRACTED");
});

test("a damaged lamp goes dark on the projectile impact tick", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = new Game(undefined, "relay");
  const lamp = { x: 7, y: 12 };
  g.inventory.body.add(g.rifle);
  g.player.target = lamp;
  g.action("KeyF");

  for (let i = 0; i < 10 && g.hall.at(lamp).hp === 2; i++) g.step();

  assert.equal(g.hall.at(lamp).hp, 1);
  assert.equal(g.sight.remembered(lamp), "-");
  assert.ok(g.sight.level(lamp) < 4);
});

test("a sentry hit highlights even a fully lit floor", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const game = new Game(undefined, "relay");
  game.enemies = [new Sentry(point(10))];
  game.items = [];

  const colors = [];

  const view = new MapView({
    getContext: () => ({
      fillRect(x, y, w, h) {
        if (x === 256 && y === 170 && w === 8 && h === 10)
          colors.push(this.fillStyle);
      },
    }),
  });

  game.tick = 209;
  view.draw(game);

  assert.equal(game.sight.level({ x: 7, y: 13 }), 4);

  game.step();
  view.draw(game);

  assert.equal(game.incoming, "hit");
  assert.equal(colors.length, 2);
  assert.notEqual(colors[0], colors[1]);

  for (let i = 0; i < 6; i++) game.step();

  view.draw(game);

  assert.equal(colors[0], colors[2]);
});

test("a flash leaves a grey sentry at the last observed tile until checked", (t) => {
  t.mock.method(Math, "random", () => 0.9);

  const game = dark();
  const enemy = new Sentry(point(20));
  game.enemies = [enemy];
  game.tick = 209;
  game.step();

  for (let i = 0; i < 6; i++) game.step();

  enemy.position = point(22);

  const pixels = [];

  const view = new MapView({
    getContext: () => ({
      fillRect(x, y) {
        if (this.fillStyle === "#878787") pixels.push(x);
      },
    }),
  });

  view.draw(game);

  assert.deepEqual(game.lastSeen.get(enemy), point(20));
  assert.ok(pixels.length);
  assert.ok(pixels.every((x) => x >= 360 && x < 368));

  game.player.position = point(18);
  pixels.length = 0;
  view.draw(game);

  assert.equal(game.lastSeen.has(enemy), false);
  assert.equal(pixels.length, 0);
});

test("aim dots cross unseen sentries and darkness without exposing either", () => {
  const game = dark();
  game.player.target = point(17);
  game.enemies = [new Sentry(point(13))];

  const dots = [];

  const view = new MapView({
    getContext: () => ({
      strokeRect() {},
      fillRect(x, y, w, h) {
        if (
          ["#599cff", "#57e87a", "#ffde54", "#ff5555"].includes(
            this.fillStyle,
          ) &&
          w === 2 &&
          h === 2
        )
          dots.push(x);
      },
    }),
  });

  view.draw(game);

  assert.equal(dots.length, 9);
  assert.equal(game.sight.sees(point(13)), false);
  assert.equal(game.lastSeen.size, 0);
});

test("loot is drawn over the lit floor without clearing the tile", () => {
  const game = new Game(undefined, "relay");
  const colors = [];

  const view = new MapView({
    getContext: () => ({
      fillRect(x, y, w, h) {
        if (x >= 256 && x < 264 && y >= 180 && y < 190)
          colors.push([this.fillStyle, w, h]);
      },
    }),
  });

  view.draw(game);

  assert.equal(colors.filter(([, w, h]) => w === 8 && h === 10).length, 1);
  assert.equal(colors.at(-1)[0], "#ffbd51");
});

test("aim dots change color at 85, 60 and 35 percent along the same line", () => {
  const game = dark();
  game.inventory.body.add(game.rifle);
  game.player.target = point(40);

  const dots = [];

  const view = new MapView({
    getContext: () => ({
      strokeRect() {},
      fillRect(x, y, w, h) {
        if (w === 2 && h === 2) dots.push(this.fillStyle);
      },
    }),
  });

  view.draw(game);

  assert.equal(dots.length, 32);

  for (let i = 0; i < 32; i++) {
    const chance = game.player.accuracyAt(point(9 + i));

    assert.equal(
      dots[i],
      chance >= 85
        ? "#599cff"
        : chance >= 60
          ? "#57e87a"
          : chance >= 35
            ? "#ffde54"
            : "#ff5555",
    );
  }
});

test("panel light spills one level per neighbor, including diagonals, and fades with its phase", () => {
  const { hall } = dark();
  const panel = hall.at(point(8));
  panel.floor.material = "light panel";

  const sight = new Visibility(hall);
  sight.update(panel, 12);

  assert.deepEqual(
    [8, 9, 10, 11, 12].map((x) => sight.level(point(x))),
    [4, 3, 2, 1, 0],
  );

  assert.equal(sight.level({ x: 9, y: 15 }), 3);

  sight.update(panel, 24);

  assert.equal(sight.level(point(9)), 0);
});

test("a flash spills through an open door, stops at closed doors and sealed corners, and expires", () => {
  const { hall, sight } = dark();
  const source = point(8);

  for (let y = 10; y <= 18; y++) hall.place({ x: 9, y }, y === 14 ? "D" : "#");

  sight.flash([source], 1, 2);
  sight.update(source, 0);

  assert.equal(sight.level(point(9)), 3);
  assert.equal(sight.level(point(10)), 0);

  hall.setDoor(point(9), true);
  sight.update(source, 1);

  assert.equal(sight.level(point(10)), 2);
  assert.equal(sight.highlight(point(10)), 2);

  sight.update(source, 3);

  assert.equal(sight.level(point(10)), 0);

  hall.setDoor(point(9), false);
  hall.place({ x: 8, y: 15 }, "#");
  hall.destroy({ x: 9, y: 15 });
  sight.flash([source], 1, 4);
  sight.update(source, 4);

  assert.ok(sight.level({ x: 9, y: 15 }) < 3);
});

test("adjacent wall faces remain visible but their enclosed diagonals are hidden", () => {
  const { hall, sight, player } = dark();
  const { x, y } = player.position;

  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    hall.place({ x: x + dx, y: y + dy }, "#");

  sight.update(player.position, 0);

  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const p = { x: x + dx, y: y + dy };

      assert.equal(sight.level(p), 0);
      assert.equal(sight.sees(p), dx === 0 || dy === 0);
    }

  assert.equal(sight.sees({ x: x + 2, y }), false);
});

// capture both cursor outlines and the centers of the aim dots.
function aimFrame(game) {
  const marks = [];
  const dots = [];
  const view = new MapView({
    getContext: () => ({
      strokeRect(x, y) {
        marks.push({ x, y, color: this.strokeStyle });
      },

      fillRect(x, y, w, h) {
        if (w === 2 && h === 2) dots.push({ x, y });
      },
    }),
  });

  view.draw(game);

  return { marks, dots };
}

test("aim draws one dot per step including diagonal moves", () => {
  const game = dark();
  game.player.target = point(10);

  assert.deepEqual(aimFrame(game).dots, [
    { x: 275, y: 184 },
    { x: 283, y: 184 },
  ]);

  game.player.target = { x: 10, y: 13 };

  assert.deepEqual(aimFrame(game).dots, [
    { x: 275, y: 179 },
    { x: 283, y: 174 },
  ]);
});

test("an undiscovered corner blocks the shot without shortening the preview", () => {
  const game = dark();
  game.humans = [];
  const wall = { x: 13, y: 10 };
  const target = { x: 14, y: 8 };
  assert.ok(game.hall.place(wall, "#"));
  game.player.target = target;

  const { marks, dots } = aimFrame(game);
  const shot = new Pulse(game, target, { flight: true });

  assert.equal(game.sight.remembered(wall), undefined);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].color, "#58ddff");
  assert.equal(dots.length, 6);
  assert.deepEqual(shot.collision(4).point, wall);
});

test("free aim uses the last observed state of a door", () => {
  const game = dark();
  game.humans = [];
  game.inventory.body.add(game.rifle);
  const door = point(12);
  game.hall.place(door, "D");

  game.action("KeyF");

  for (let i = 0; i < 4; i++) game.move(1, 0, true);

  const [blue] = aimFrame(game).marks;
  assert.equal(blue.color, "#58ddff");

  for (let i = 0; i < 3; i++) game.move(1, 0, true);
  game.step();

  const unknown = aimFrame(game);
  const cursor = { ...blue, x: blue.x + 24 };

  assert.deepEqual(game.player.target, point(15));
  assert.equal(game.sight.remembered(door), undefined);
  assert.deepEqual(unknown.marks, [cursor]);
  assert.equal(unknown.dots.length, 7);

  game.sight.flash([game.player.position], 12, game.tick);
  const blocked = aimFrame(game);

  assert.deepEqual(blocked.marks, [blue, { ...cursor, color: "#ff5555" }]);
  assert.equal(blocked.dots.length, 4);
  assert.ok(blocked.dots.every(({ x }) => x < blue.x + 8));

  game.step();
  game.hall.setDoor(door, true);

  assert.deepEqual(aimFrame(game), blocked);
  assert.equal(game.sight.sees(door), false);

  game.sight.flash([game.player.position], 12, game.tick);
  assert.deepEqual(aimFrame(game), unknown);
});
