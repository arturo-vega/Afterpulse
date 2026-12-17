import { Hud } from "../src/render/Hud.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Human } from "../src/game/entities/Human.ts";
import { Zombie } from "../src/game/entities/Zombie.ts";
import { distance } from "../src/world/geometry.ts";

const center = { x: 54, y: 28 };

// keep random posts and room selections reproducible.
function start(t) {
  let seed = 42;
  t.mock.method(Math, "random", () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  });
  return new Game(undefined, "zombies");
}

test("Zombie Madness shares Conflict's floor plan but leaves only six lamps and a central exit", (t) => {
  const game = start(t);
  const original = new Game(undefined, "conflict");
  const guards = game.humans.filter((h) => h.name === "Security");

  assert.deepEqual(game.hall.exit, center);
  assert.deepEqual(game.player.position, center);
  assert.equal(guards.length, 10);
  assert.ok(guards.every((g) => g.aggression === 50));
  assert.ok(
    guards.every((g) => !g.hostile && distance(center, g.position) <= 5),
  );
  const posts = guards.map((g) => game.hall.at(g.assignment.post));
  assert.ok(posts.every((p) => !p.blocked && distance(p, center) <= 12));
  assert.equal(new Set(posts).size, 10);
  assert.ok(!game.humans.some((h) => h.hostile));
  assert.equal(game.items.length, original.items.length);
  assert.deepEqual(
    game.hall.tiles.map((t) => t.blocked),
    original.hall.tiles.map((t) => t.blocked),
  );
  assert.deepEqual(
    game.hall.tiles.filter((t) => t.object?.light).map((t) => [t.x, t.y]),
    [
      [54, 13],
      [26, 28],
      [38, 28],
      [70, 28],
      [82, 28],
      [54, 43],
    ],
  );
  assert.ok(game.sight.level(center) < 4);
  assert.equal(original.sight.level(center), 4);
});

test("timed waves spawn 20, 25 and 30 zombies in groups of five without replacing Security", (t) => {
  const game = start(t);
  game.humans.find((h) => h.name === "Security").blood = 0;
  const undead = () => game.humans.filter((h) => h instanceof Zombie);

  for (const [wave, tick] of [300, 1500, 2700].entries()) {
    const before = undead().length;
    game.tick = tick - 2;
    game.step();
    assert.equal(undead().length, before);

    game.step();
    const added = undead().slice(before);
    const counts = new Map();

    for (const zombie of added) {
      const { x, y } = zombie.position;
      const room =
        x < 17
          ? "west"
          : x >= 92
            ? "east"
            : [25, 40, 54, 68, 83].find((c) => Math.abs(c - x) <= 5) +
              (y < 11 ? "north" : "south");
      assert.ok(x < 17 || x >= 92 || y <= 10 || y >= 46);
      counts.set(room, (counts.get(room) ?? 0) + 1);
      assert.equal(zombie.inventory.active, undefined);
      assert.ok(!game.hall.at(zombie.position).blocked);
    }

    assert.equal(added.length, [20, 25, 30][wave]);
    assert.ok([...counts.values()].every((count) => count === 5));
    assert.equal(game.zombieMadness.wave, wave + 1);
    assert.equal(
      new Set(game.humans.map((h) => game.hall.at(h.position))).size,
      game.humans.length,
    );
    assert.equal(game.humans.filter((h) => h.name === "Security").length, 9);
  }

  game.humans = undead();
  game.player.position = { x: 54, y: 29 };
  for (let tick = 3600; tick < 4800; tick += 100) {
    game.tick = tick;
    game.zombieMadness.step(game);
  }

  game.tick = 4798;
  game.step();
  game.move(0, -1);
  assert.equal(game.end, "");
  assert.equal(game.zombieMadness.unlocked, false);
  game.step();
  assert.equal(game.zombieMadness.unlocked, true);
  assert.equal(undead().length, 140);

  game.action("KeyG");
  assert.equal(game.end, "EXTRACTED");
});

test("a survivor can walk onto the open airlock with enemies remaining", (t) => {
  const game = start(t);
  game.player.position = { x: 54, y: 29 };
  game.humans = [new Zombie(game, { x: 26, y: 28 })];
  game.tick = 4799;
  game.step();
  game.move(0, -1);
  assert.equal(game.end, "EXTRACTED");
});

test("a zombie attacks the closest visible survivor and Security can return fire", (t) => {
  const game = start(t);
  const guard = game.humans.find((h) => h.name === "Security");
  guard.position = { x: 50, y: 28 };
  const zombie = new Zombie(game, { x: 51, y: 28 });
  game.humans = [guard, zombie];
  game.tick = 60;
  zombie.act(game);
  assert.ok(guard.blood < 5000);
  assert.equal(game.player.blood, 5000);
  guard.act(game);
  assert.deepEqual(guard.target, zombie.position);
});

test("a zombie with no visible prey heads to the airlock then tracks hidden allies and the player", (t) => {
  const game = start(t);
  const guard = game.humans.find((h) => h.name === "Security");
  const zombie = new Zombie(game, { x: 54, y: 18 });
  game.humans = [guard, zombie];
  game.player.position = { x: 25, y: 6 };
  guard.position = { x: 54, y: 6 };
  t.mock.method(game.sight, "visibleFrom", () => false);
  const follow = t.mock.method(zombie, "follow", () => undefined);

  zombie.act(game);
  assert.deepEqual(follow.mock.calls[0].arguments[1], center);

  zombie.position = { x: 54, y: 27 };
  zombie.act(game);
  assert.deepEqual(follow.mock.calls[1].arguments[1], guard.position);

  guard.blood = 0;
  zombie.position = { x: 54, y: 23 };
  zombie.act(game);
  assert.deepEqual(follow.mock.calls[2].arguments[1], game.player.position);
});

test("the objective changes at 4:00 without revealing waves in the HUD or log", (t) => {
  const game = start(t);
  const labels = [];
  const hud = new Hud({
    getContext: () => ({
      fillRect() {},
      measureText: () => ({ width: 0 }),
      fillText(text) {
        labels.push(text);
      },
    }),
  });

  for (const tick of [0, 300, 1500, 2700, 3599, 3600, 4799, 4800]) {
    game.tick = tick;
    game.zombieMadness.step(game);
    labels.length = 0;
    hud.draw(game);

    assert.ok(labels.includes(tick < 4800 ? "SURVIVE 4:00" : "ESCAPE [G]"));
    assert.doesNotMatch([...labels, ...game.logs].join(" "), /wave|incoming/i);
  }
});

test("a silent group arrives in one room at 3:00 and every five seconds until death", (t) => {
  const game = start(t);
  game.humans = [];
  game.zombieMadness.wave = 3;

  for (let tick = 3600; tick <= 4900; tick += 100) {
    const before = game.humans.length;
    game.tick = tick - 1;
    game.zombieMadness.step(game);
    assert.equal(game.humans.length, before);

    game.tick = tick;
    game.zombieMadness.step(game);
    assert.equal(game.zombieMadness.unlocked, tick >= 4800);

    const group = game.humans.slice(before);
    assert.equal(group.length, 5);
    assert.ok(group.every((z) => z instanceof Zombie));
    const room = ({ x, y }) =>
      x < 17
        ? "west"
        : x >= 92
          ? "east"
          : String([25, 40, 54, 68, 83].find((c) => Math.abs(c - x) <= 5)) +
            (y < 11 ? "north" : "south");
    assert.equal(new Set(group.map((z) => room(z.position))).size, 1);
    assert.doesNotMatch(game.logs.join(" "), /wave|incoming/i);
  }
  game.tick = 4999;
  game.player.blood = 0;
  game.step();
  assert.equal(game.humans.length, 70);
  assert.ok(game.end);
});

test("a retreat happens before a ready shot and retargets the nearest zombie", (t) => {
  const game = start(t);
  const guard = game.humans.find((h) => h.friendly);
  const distant = new Zombie(game, { x: 46, y: 28 });
  guard.position = { x: 50, y: 28 };
  game.humans = [guard, distant];
  guard.aggression = 100;
  t.mock.method(game.sight, "level", () => 4);
  const fire = t.mock.method(game, "fireAt");
  guard.act(game);
  assert.deepEqual(guard.target, distant.position);

  const near = new Zombie(game, { x: 51, y: 28 });
  game.humans.push(near);
  game.tick = 70;
  const startPosition = guard.position;
  guard.act(game);
  assert.ok(distance(startPosition, guard.position) <= Math.SQRT2);
  assert.ok(distance(near.position, guard.position) > 1);
  assert.equal(fire.mock.callCount(), 1);
  assert.equal(fire.mock.calls[0].arguments[2], near.position);
  assert.deepEqual(game.flights[0].origin, guard.position);
});

test("an unarmed civilian backs away, and a cornered guard can still fire", (t) => {
  const game = start(t);
  const civilian = game.humans.find((h) => h.name === "Civillian");
  const guard = game.humans.find((h) => h.friendly);
  const zombie = new Zombie(game, { x: 51, y: 28 });
  civilian.position = { x: 50, y: 28 };
  game.humans = [civilian, zombie];
  civilian.act(game);
  assert.ok(distance(civilian.position, zombie.position) > 1);

  guard.position = { x: 50, y: 28 };
  guard.aggression = 100;
  game.humans = [guard, zombie];
  for (let x = 49; x <= 51; x++) {
    for (let y = 27; y <= 29; y++) {
      if (y !== 28 || x === 49) game.hall.place({ x, y }, "#");
    }
  }
  guard.act(game);
  game.tick = 70;
  guard.act(game);
  assert.deepEqual(guard.position, { x: 50, y: 28 });
  assert.ok(game.flights.length > 0);
});

test("unarmed humans sprint from visible enemies and ignore friendly Security", (t) => {
  const game = start(t);
  const guard = game.humans.find((h) => h.friendly);
  const civilian = new Human(game.hall, { x: 50, y: 28 }, "Civillian");
  guard.position = { x: 51, y: 28 };
  game.humans = [civilian, guard];
  const stride = t.mock.method(civilian.endurance, "stride");

  civilian.act(game);
  assert.equal(stride.mock.callCount(), 0);

  const enemy = new Human(game.hall, { x: 47, y: 28 }, true);
  game.humans.push(enemy);
  t.mock.method(game.sight, "level", () => 4);
  game.hall.place({ x: 49, y: 28 }, "#");
  civilian.act(game);
  assert.equal(stride.mock.callCount(), 0);

  guard.position = { x: 53, y: 28 };
  enemy.position = { x: 51, y: 28 };
  civilian.act(game);

  assert.equal(stride.mock.calls[0].arguments[0], true);
  assert.ok(distance(civilian.position, enemy.position) > 1);
});

test("only the targeted civilian keeps fleeing the player after gunfire dies down", (t) => {
  const game = start(t);
  const victim = new Human(game.hall, { x: 52, y: 28 }, "Civillian");
  const bystander = new Human(game.hall, { x: 54, y: 29 }, "Civillian");
  game.humans = [victim, bystander];
  game.inventory.body.add(game.rifle);
  game.player.target = { ...victim.position };

  game.action("KeyF");
  assert.equal(victim.threatenedByPlayer, true);
  assert.equal(bystander.threatenedByPlayer, false);

  game.tick = 200;
  victim.act(game);
  assert.ok(distance(victim.position, game.player.position) > 2);
});
