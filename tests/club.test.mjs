import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Keyboard } from "../src/input/Keyboard.ts";
import { Human } from "../src/game/entities/Human.ts";
import { Acoustics } from "../src/world/Acoustics.ts";
import { RelayHall } from "../src/world/RelayHall.ts";
import { inView } from "../src/world/Viewport.ts";
import { distance } from "../src/world/geometry.ts";

const entrance = { x: 18, y: 24 };
const club = () => new Game(undefined, "club");

test("debug level loads are fresh and both Shift door commands preserve sprint selection", (t) => {
  globalThis.window = {};
  t.after(() => delete globalThis.window);

  const controls = new Keyboard();

  assert.equal(controls.game.level, "rent");

  const down = (code) => window.onkeydown({ code, preventDefault() {} });
  const up = (code) => window.onkeyup({ code });

  const tap = (code) => {
    down(code);
    up(code);
  };

  const select = (second) => {
    for (const key of [
      "Enter",
      "ArrowDown",
      "Enter",
      "ArrowLeft",
      ...(second ? ["ArrowDown"] : []),
      "Enter",
    ])
      tap(key);
  };

  select(true);

  const g = controls.game;

  assert.equal(g.level, "club");
  assert.equal(g.system.open, false);
  assert.equal(g.enemies.length, 0);
  assert.equal(g.humans.filter((h) => h.name === "Dancer").length, 6);
  assert.equal(g.humans.filter((h) => h.name === "Civillian").length, 4);
  assert.equal(g.humans.filter((h) => h.name === "Guard").length, 3);
  assert.equal(g.humans.filter((h) => h.name === "DJ").length, 1);

  g.player.position = { x: 17, y: 24 };

  const door = g.hall.at(entrance);
  const music = g.acoustics.musicAt(g.player.position);

  assert.ok(music > 0);
  assert.equal(g.acoustics.musicMuffledAt(g.player.position), true);
  assert.ok(!g.hall.clear(g.player.position, { x: 20, y: 24 }));

  down("ShiftRight");
  tap("KeyO");
  up("ShiftRight");

  assert.equal(g.sprintSelected, false);
  assert.ok(!door.blocked && !door.solid && !door.opaque);
  assert.ok(g.hall.clear(g.player.position, { x: 20, y: 24 }));
  assert.ok(g.acoustics.musicAt(g.player.position) > music);
  assert.equal(g.acoustics.musicMuffledAt(g.player.position), false);

  down("ShiftLeft");
  tap("KeyC");
  up("ShiftLeft");

  assert.ok(door.blocked && door.solid && door.opaque);

  const manualOpenTicks = g.tick;

  assert.ok(manualOpenTicks > 0);

  tap("ArrowRight");

  assert.deepEqual(g.player.position, { x: 17, y: 24 });
  assert.equal(door.object.open, true);
  assert.ok(g.tick > manualOpenTicks);

  tap("ArrowRight");

  assert.deepEqual(g.player.position, entrance);

  g.action("CloseDoor");

  assert.equal(door.object.open, true);

  select(false);

  assert.equal(controls.game.level, "relay");
  assert.equal(controls.game.humans.filter((h) => !h.hostile).length, 0);
  assert.equal(controls.game.tick, 0);
  assert.equal(controls.game.acoustics.musicAt(entrance), 0);
});

test("sound follows connected passages and attenuates through doors and walls", () => {
  const hall = new RelayHall((h) => h.box(20, 1, 1, 55, "#"));
  const audio = new Acoustics(hall);

  const origin = { x: 18, y: 20 },
    listener = { x: 22, y: 20 },
    door = { x: 20, y: 20 };

  const listen = () => audio.emit(origin, 38, 0)(listener);
  const wall = listen();
  hall.destroy(door);
  hall.place(door, "D");

  const closed = listen();
  hall.setDoor(door, true);

  const open = listen();

  assert.ok(open > closed && closed > wall);

  hall.setDoor(door, false);
  hall.destroy({ x: 20, y: 21 });

  assert.equal(listen(), open - 2);

  audio.advance(16);

  assert.equal(audio.levelAt(listener, 16), 0);
});

test("speaker hits shrink audible range and destroying all speakers silences the club", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = club();
  const target = { x: 20, y: 17 },
    listener = { x: 21, y: 17 };
  g.player.position = { x: 21, y: 17 };
  g.inventory.body.add(g.rifle);
  g.player.target = target;

  const before = g.acoustics.musicAt(listener);
  g.action("KeyF");
  g.step();

  assert.equal(g.hall.at(target).hp, 2);
  assert.ok(g.acoustics.musicAt(listener) < before);

  for (const tile of g.hall.tiles.filter((t) => t.object?.definition.speaker))
    g.damageObject(tile, 3);

  assert.equal(g.acoustics.musicAt(listener), 0);
  assert.equal(g.acoustics.musicAt(entrance), 0);
});

test("a wounded dancer bleeds, sprints through a door and tires", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = club();
  g.player.position = { x: 42, y: 24 };

  const human = new Human(g.hall, { x: 43, y: 24 });
  g.humans = [human];
  g.player.target = { ...human.position };
  g.inventory.body.add(g.rifle);

  const speed = human.endurance.speed(true, 1);
  g.action("KeyF");

  assert.equal(human.state, "frightened");

  g.step();

  assert.equal(human.wound, 9);
  assert.equal(human.blood, 5000 - 9 * 82 - 9 / 20);
  assert.match(g.impact.message, /hit in the head/);
  assert.ok(g.hall.at({ x: 43, y: 24 }).amount("blood") > 0);
  assert.ok(g.hall.at({ x: 44, y: 24 }).object.open);
  assert.deepEqual(human.position, { x: 43, y: 24 });

  const strideTicks = Math.ceil((20 / speed) * human.inventory.loadFactor);

  for (let i = 1; i < strideTicks; i++) {
    g.step();

    assert.deepEqual(human.position, { x: 43, y: 24 });
  }

  g.step();

  assert.deepEqual(human.position, { x: 44, y: 24 });

  for (let i = 0; i < 20; i++) g.step();

  assert.ok(distance(human.position, g.player.position) > 3);
  assert.ok(human.endurance.speed(true, 1) < speed);
});

test("music leaves dancers calm, dancers stay quiet and club lighting cycles", () => {
  const g = club();
  g.player.position = { x: 28, y: 24 };
  g.refreshSight();

  const homes = g.humans.map((h) => h.position);
  const lamp = g.hall.at({ x: 24, y: 16 });
  const states = new Set();

  for (let i = 0; i < 360; i++) {
    g.step();
    states.add(lamp.object.powered);
    g.humans.forEach((h, n) => assert.ok(distance(h.position, homes[n]) <= 2));
  }

  assert.equal(states.size, 2);
  assert.ok(!g.logs.some((l) => l.includes("dancing")));

  assert.ok(
    g.humans
      .filter((h) => h.name === "Dancer")
      .every((h) => h.state === "dancing"),
  );

  assert.ok(
    g.humans
      .filter((h) => h.name === "Civillian")
      .every((h) => h.state === "wandering"),
  );

  g.explosions.queue(g.tick, { x: 25, y: 17 });
  g.step();

  assert.ok(g.humans.some((h) => h.state === "frightened"));
});

test("opening and entering cost exactly two normal strides at either pace", () => {
  for (const sprint of [false, true]) {
    const doors = club(),
      floor = club();
    doors.player.position = { x: 17, y: 24 };
    floor.player.position = { x: 14, y: 24 };

    for (let step = 0; step < 2; step++) {
      for (const game of [doors, floor]) {
        game.move(1, 0, sprint);

        assert.ok(game.player.endurance.moving);

        game.move(1, 0, sprint);

        while (game.player.endurance.moving) game.step();
      }

      assert.equal(doors.tick, floor.tick);
      assert.deepEqual(doors.player.position, { x: 17 + step, y: 24 });
    }
  }
});

test("neutral club guests stay yellow while fleeing and turn red when zombified", async () => {
  const { MapView } = await import("../src/render/MapView.ts");
  const { Yellow, Red } = await import("../src/render/Drawing.ts");
  const game = club();
  game.player.position = { x: 31, y: 22 };
  game.system.debug.fullBright = true;
  const view = new MapView({ getContext: () => ({ fillRect() {} }) });
  const marks = [];
  view.glyph = (_, symbol, color) => marks.push([symbol, color]);
  for (const h of game.humans) h.frighten(game.tick);
  view.draw(game);

  for (const symbol of ["D", "C", "J"]) {
    assert.ok(
      marks.some(([letter, color]) => letter === symbol && color === Yellow),
    );
  }
  assert.ok(marks.some(([letter, color]) => letter === "H" && color === Red));

  game.humans.find((h) => h.name === "DJ").blood = 0;
  game.step();
  marks.length = 0;
  view.draw(game);
  const zombies = marks.filter(([letter]) => letter === "Z");
  const onScreen = game.humans.filter((h) =>
    inView(game.player.position, h.position),
  );

  assert.ok(onScreen.length > 0);
  assert.equal(zombies.length, onScreen.length);
  assert.ok(zombies.every(([, color]) => color === Red));
});
