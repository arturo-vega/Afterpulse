import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Human, spotChance } from "../src/game/entities/Human.ts";
import { distance } from "../src/world/geometry.ts";

function scene(x, y = 14, hostile = true) {
  const g = new Game(undefined, "relay");
  const human = new Human(g.hall, { x, y }, hostile);
  g.humans = [human];
  g.enemies = [];

  return { g, human };
}

test("second guard can be locked before firing with the entrance lamp intact", () => {
  const g = new Game(undefined, "relay");
  const guard = g.humans[1];

  for (const h of g.humans) assert.equal(g.hall.at(h.position).blocked, false);

  g.action("KeyG");
  g.player.position = { x: 47, y: 20 };

  assert.equal(g.hall.at({ x: 47, y: 22 }).glyph, "L");

  g.action("KeyF");

  assert.deepEqual(g.player.target, guard.position);
  assert.equal(g.targeting.tracking, true);
  assert.equal(g.caster.charge, 6);
});

test("losing a guard keeps the previous visible tile, even while holding fire", () => {
  const { g, human } = scene(16);
  g.inventory.body.add(g.rifle);
  g.action("KeyV");
  g.action("KeyV");
  g.action("KeyF");

  const last = { ...human.position };
  g.triggerHeld = true;
  human.position = { x: 16, y: 7 };
  g.step();

  assert.equal(g.targeting.tracking, false);
  assert.deepEqual(g.player.target, last);
  assert.equal(g.triggerHeld, false);

  g.move(1, 0, true);

  assert.deepEqual(g.player.target, { x: 17, y: 14 });
});

test("spotting depends on light and distance and never acquires offscreen through a clear corridor", (t) => {
  const { g, human } = scene(41);
  t.mock.method(Math, "random", () => 0);

  assert.ok(g.hall.clear(human.position, g.player.position));
  assert.equal(g.sight.level(g.player.position), 4);

  g.step();

  assert.equal(human.target, undefined);

  human.position = { x: 40, y: 14 };
  g.step();

  assert.deepEqual(human.target, g.player.position);

  human.position = { x: 41, y: 14 };
  g.step();

  assert.equal(human.target, undefined);

  for (const light of [1, 2, 3]) {
    assert.ok(spotChance(light, 5) > spotChance(light, 16));
    assert.ok(spotChance(light, 12) < spotChance(light + 1, 12));
  }
});

test("guards and civilians mill near home without opening the adjacent door", (t) => {
  t.mock.method(Math, "random", () => 0.2);

  for (const hostile of [false, true]) {
    const g = new Game(undefined, "club");
    const home = { x: 17, y: 24 };
    const human = new Human(g.hall, home, hostile);
    g.humans = [human];
    g.player.position = { x: 23, y: 24 };

    const door = g.hall.at({ x: 18, y: 24 });
    const positions = new Set();

    for (let i = 0; i < 350; i++) {
      g.step();
      positions.add(JSON.stringify(human.position));

      assert.ok(distance(human.position, home) <= 2);
      assert.equal(door.object.open, false);
    }

    assert.ok(positions.size > 1);
  }
});

test("audible gunfire prompts a dark-room search, not a lock or live tracking", (t) => {
  const { g, human } = scene(22);
  t.mock.method(g.sight, "level", () => 0);
  t.mock.method(Math, "random", () => 0.9);
  g.step();

  assert.equal(human.target, undefined);

  g.emit("rifle", { x: 10, y: 14 });

  assert.equal(human.state, "investigating");

  g.player.position = { x: 30, y: 14 };

  for (let i = 0; i < 95; i++) g.step();

  assert.equal(human.target, undefined);
  assert.ok(human.position.x < 18);

  for (let i = 0; i < 340; i++) g.step();

  assert.equal(human.state, "patrolling");
  assert.ok(distance(human.position, { x: 22, y: 14 }) <= 2);
});

test("a pursuing human can pause between strides without losing the route", (t) => {
  const { g, human } = scene(22);
  t.mock.method(g.sight, "level", () => 0);
  t.mock.method(Math, "random", () => 0.9);

  human.hear(0, { x: 10, y: 14 });

  for (let i = 0; i < 6; i++) g.step();

  assert.ok(human.endurance.moving);

  const first = human.position;

  while (human.endurance.moving) g.step();

  for (let i = 0; i < 5; i++) g.step();

  assert.deepEqual(human.position, first);
  assert.equal(human.state, "investigating");

  g.step();

  assert.notDeepEqual(human.position, first);
});
