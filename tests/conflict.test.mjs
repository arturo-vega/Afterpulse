import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Human } from "../src/game/entities/Human.ts";
import { attack } from "../src/game/entities/Sentry.ts";
import { leaveTrail } from "../src/world/Fluids.ts";
import { MapView } from "../src/render/MapView.ts";
import { Green, Red } from "../src/render/Drawing.ts";

// enter the cheats tab through the pause menu.
function cheats(game) {
  game.system.show();
  for (const key of ["ArrowDown", "Enter", "ArrowLeft", "ArrowLeft"])
    game.system.input(game, key);

  const debug = game.system.debug;
  assert.equal(debug.tabs[debug.tab], "CHEATS");
  return debug;
}

test("full bright reveals live units without lighting the player or discovering tiles", () => {
  const game = new Game(undefined, "conflict");
  const security = game.humans.find((h) => h.name === "Security");
  const rebel = game.humans.find((h) => h.name === "Rebel");
  security.position = { x: 51, y: 28 };
  rebel.position = { x: 57, y: 28 };
  game.player.position = { x: 54, y: 30 };

  for (const tile of game.hall.tiles)
    if (tile.object?.light) game.hall.destroy(tile);

  game.refreshSight();
  const debug = cheats(game);
  debug.input(game, "Enter");
  game.system.open = false;

  const actors = [];
  const view = new MapView({ getContext: () => ({ fillRect() {} }) });
  view.glyph = (_, symbol, color) => {
    if (symbol === "H") actors.push(color);
  };
  view.draw(game);

  assert.ok(actors.includes(Green));
  assert.ok(actors.includes(Red));
  assert.equal(game.sight.level(game.player.position), 0);
  assert.equal(game.sight.sees(rebel.position), false);
  assert.equal(game.sight.remembered(rebel.position), undefined);
  assert.match(game.observation(rebel.position), /Rebel/);

  rebel.act(game);
  assert.equal(rebel.target, undefined);

  const reopened = cheats(game);
  assert.equal(reopened.fullBright, true);
  reopened.input(game, "Enter");
  assert.equal(game.canSee(rebel.position), false);
});

test("god mode preserves incoming projectiles but prevents wounds, pain and blast damage", (t) => {
  const game = new Game(undefined, "relay");
  const guard = new Human(game.hall, { x: 15, y: 14 }, true);
  game.humans = [guard];
  game.enemies = [];
  t.mock.method(Math, "random", () => 0);

  const debug = cheats(game);
  debug.input(game, "ArrowDown");
  debug.input(game, "Enter");
  game.system.open = false;

  assert.ok(game.fireAtPlayer(guard, game.rifle));
  assert.equal(game.flights.length, 1);
  for (let i = 0; i < 3; i++) game.step();

  assert.equal(game.incoming, "hit");
  attack(game, guard.position, game.caster, 1);
  game.explosions.queue(game.tick, game.player.position);
  game.step();

  assert.equal(game.player.blood, 5000);
  assert.equal(game.player.health.pain, 0);
  assert.equal(game.player.wound, 0);

  debug.input(game, "Enter");
  attack(game, guard.position, game.caster, 1);
  assert.ok(game.player.blood < 5000);
});

test("both squads cross the hall, fight offscreen and replenish missing slots at 30 seconds", (t) => {
  let seed = 42;
  t.mock.method(Math, "random", () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  });
  const game = new Game(undefined, "conflict");
  const team = (side) => game.humans.filter((h) => h.name === side);
  const original = game.humans.slice();

  assert.equal(team("Security").length, 5);
  assert.equal(team("Rebel").length, 5);
  assert.equal(team("Civillian").length, 4);
  for (const p of [
    ...game.items,
    ...game.humans.map((h) => h.position),
    game.player.position,
    game.hall.exit,
  ])
    assert.ok(!game.hall.at(p).blocked);

  for (let i = 0; i < 599; i++) game.step();

  assert.ok(game.corpses.length > 0);
  const survivors = game.humans.filter((h) => h.assignment);
  assert.ok(survivors.every((h) => Math.abs(h.position.x - 54) <= 14));
  assert.ok(survivors.every((h) => original.includes(h)));

  game.step();

  for (const side of ["Security", "Rebel"]) {
    assert.equal(team(side).length, 5);
    for (const actor of team(side)) {
      if (survivors.includes(actor)) continue;
      assert.ok(
        side === "Security" ? actor.position.x < 17 : actor.position.x > 91,
      );
    }
  }
  assert.ok(survivors.every((h) => game.humans.includes(h)));
});

test("security ignores the player while rebels can acquire them", (t) => {
  const game = new Game(undefined, "conflict");
  t.mock.method(Math, "random", () => 0);
  const guard = game.humans.find((h) => h.name === "Security");
  const rebel = game.humans.find((h) => h.name === "Rebel");
  game.player.position = { x: 54, y: 28 };

  for (const actor of [guard, rebel]) {
    game.humans = [actor];
    actor.position = { x: 54, y: 27 };
    actor.act(game);
  }

  assert.equal(guard.target, undefined);
  assert.deepEqual(rebel.target, game.player.position);
});

test("cleanup evicts only the oldest faction bodies and drops", (t) => {
  const game = new Game(undefined, "conflict");
  t.mock.method(Math, "random", () => 0.8);
  const civilian = game.humans.find((h) => !h.assignment);
  civilian.blood = 0;
  const mapItems = game.items.slice();
  const batches = [];

  for (let i = 1; i <= 5; i++) {
    const squad = game.humans.filter((h) => h.assignment);
    for (const h of squad) h.blood = 0;

    game.tick = 600 * i - 1;
    game.step();
    batches.push({
      bodies: game.corpses.slice(-10),
      drops: game.items.slice(-10),
    });
  }

  assert.equal(game.corpses[0].name, "Civillian");
  assert.deepEqual(
    game.corpses.slice(1),
    batches.slice(-2).flatMap((b) => b.bodies),
  );
  assert.deepEqual(game.items, [
    ...mapItems,
    ...batches.slice(-4).flatMap((b) => b.drops),
  ]);
});

test("blood cleanup removes only squad contributions, even on shared tiles", () => {
  const game = new Game(undefined, "conflict");
  const actor = game.humans.find((h) => h.assignment);
  actor.health.hit(10);
  const first = game.hall.at({ x: 18, y: 28 });
  first.spill("blood", 3);
  first.spill("oil", 1);

  for (let x = 18; x < 88; x++) {
    actor.dripDelay = 0;
    leaveTrail(game.hall, actor, { x, y: 28 });
  }

  assert.ok(first.amount("blood") > 3);
  actor.dripDelay = 0;
  leaveTrail(game.hall, actor, first);
  actor.dripDelay = 0;
  leaveTrail(game.hall, actor, { x: 88, y: 28 });

  assert.equal(first.amount("blood"), 3);
  assert.equal(first.amount("oil"), 1);
  assert.equal(game.hall.tiles.filter((t) => t.amount("blood") > 0).length, 71);
});

test("squads choose distinct posts on their own fully illuminated side", (t) => {
  t.mock.method(Math, "random", () => 0.5);
  const game = new Game(undefined, "conflict");
  const posts = new Set();

  for (const human of game.humans) {
    if (!human.assignment) continue;
    const { side, post } = human.assignment;
    assert.equal(human.aggression, 50);
    assert.ok(side === "Security" ? post.x < 54 : post.x > 54);
    assert.ok(Math.hypot(post.x - 54, post.y - 28) <= 12);
    assert.equal(game.hall.at(post).blocked, false);
    posts.add(game.hall.at(post));
  }

  assert.equal(posts.size, 10);
  for (const tile of game.hall.tiles) {
    if (tile.blocked || Math.hypot(tile.x - 54, tile.y - 28) > 12) continue;
    assert.equal(game.sight.level(tile), 4);
  }

  const center = { x: 54, y: 28 };
  assert.equal(game.hall.at(center).glyph, "F");
  game.damageObject(center);
  game.refreshSight();
  assert.ok(game.sight.level(center) < 4);
});

test("repeated squad reloads discard only empty magazines and cleanup preserves map items", (t) => {
  t.mock.method(Math, "random", () => 0.2);
  const game = new Game(undefined, "conflict");
  const guard = game.humans.find((h) => h.assignment);
  const rifle = guard.inventory.active;
  const originals = game.items.slice();
  const first = rifle.magazine;

  for (let i = 0; i < 41; i++) {
    while (rifle.chambered) rifle.spend();
    const empty = rifle.magazine;
    game.step();
    const last = game.items.at(-1);
    assert.equal(last.item, empty);
    assert.equal(empty.rounds, 0);
    assert.notEqual(rifle.magazine, empty);
    assert.equal(rifle.charge + Number(rifle.chambered), 50);
  }
  assert.equal(game.items.length, originals.length + 40);
  assert.ok(originals.every((drop) => game.items.includes(drop)));
  assert.ok(!game.items.some((drop) => drop.item === first));
  assert.equal(rifle.spares.length, 0);
});

test("a shotgun refills without ejecting a magazine and death rolls spare shells and medicine", (t) => {
  let roll = 0.8;
  t.mock.method(Math, "random", () => roll);
  const game = new Game(undefined, "conflict");
  const guard = game.humans.find((h) => h.assignment);
  const shotgun = guard.inventory.active;
  const count = game.items.length;

  while (shotgun.chambered) shotgun.spend();
  game.step();

  assert.equal(shotgun.tube.rounds + Number(shotgun.chambered), 6);
  assert.equal(game.items.length, count);

  roll = 0.05;
  guard.blood = 0;
  game.step();

  const drops = game.dropsAt(guard.position);
  assert.deepEqual(
    drops.map((d) => d.item.kind),
    ["gun", "shells", "medicine"],
  );
  assert.equal(shotgun.tube.rounds, 1);
  assert.ok(drops.every((d) => game.conflict.owns(d)));
});

test("opposing squads close a gap between distant posts and halt at firing range", (t) => {
  const game = new Game(undefined, "conflict");
  const security = game.humans.find((h) => h.name === "Security");
  const rebel = game.humans.find((h) => h.name === "Rebel");
  game.humans = [security, rebel];

  for (const [actor, x] of [
    [security, 44],
    [rebel, 64],
  ]) {
    actor.position = { x, y: 28 };
    Object.assign(actor.assignment.post, actor.position);
    actor.aggression = 0;
  }

  t.mock.method(Math, "random", () => 0.9);
  game.tick = 160;
  for (let i = 0; i < 100; i++) game.step();

  assert.equal(rebel.position.x - security.position.x, 13);
  assert.deepEqual(security.target, rebel.position);
  assert.deepEqual(rebel.target, security.position);
});

test("security switches targets and fires without moving when the player blocks a shot", (t) => {
  t.mock.method(Math, "random", () => 0.25);
  const game = new Game(undefined, "conflict");
  const guard = game.humans.find((h) => h.name === "Security");
  const [near, far] = game.humans.filter((h) => h.name === "Rebel");
  guard.position = { x: 50, y: 28 };
  guard.aggression = 100;
  near.position = { x: 54, y: 28 };
  far.position = { x: 50, y: 34 };
  game.player.position = { x: 52, y: 28 };
  game.humans = [guard, near, far];
  t.mock.method(guard.combatMovement, "step", () => undefined);
  guard.act(game);
  assert.deepEqual(guard.target, near.position);

  game.tick = 70;
  guard.act(game);

  assert.deepEqual(guard.position, { x: 50, y: 28 });
  assert.deepEqual(guard.target, far.position);
  assert.equal(game.flights.length, 1);
  assert.equal(guard.inventory.active.charge, 49);
});

test("aim skips Security on acquisition and directional snapping but permits manual aiming", () => {
  const game = new Game(undefined, "conflict");
  const ally = game.humans.find((h) => h.friendly);
  const rebel = game.humans.find((h) => h.name === "Rebel");
  game.player.position = { x: 54, y: 28 };
  game.inventory.body.add(game.rifle);
  ally.position = { x: 56, y: 28 };
  rebel.position = { x: 58, y: 30 };
  game.humans = [ally];

  game.action("KeyF");
  assert.equal(game.targeting.tracking, false);
  assert.deepEqual(game.player.target, game.player.position);
  game.move(1, 0);
  assert.deepEqual(game.player.target, { x: 55, y: 28 });
  assert.equal(game.targeting.tracking, false);

  game.move(1, 0, true);
  assert.deepEqual(game.player.target, ally.position);
  assert.equal(game.targeting.tracking, false);

  game.action("Escape");
  game.humans.push(rebel);
  game.action("KeyF");
  assert.deepEqual(game.player.target, rebel.position);
  assert.equal(game.targeting.tracking, true);

  game.action("Escape");
  game.player.target = { ...game.player.position };
  game.move(1, 0);
  assert.deepEqual(game.player.target, rebel.position);
});
