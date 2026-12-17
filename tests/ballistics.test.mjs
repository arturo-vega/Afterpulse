import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Human } from "../src/game/entities/Human.ts";
import { Zombie } from "../src/game/entities/Zombie.ts";
import { Pulse } from "../src/game/entities/Pulse.ts";

// keep the guard still and the first round centered.
function scene(t, shotgun = false) {
  const game = new Game(undefined, "relay");
  const guard = new Human(game.hall, { x: 18, y: 14 }, true);
  const gun = shotgun ? game.shotgun : game.rifle;

  guard.inventory.body.remove(guard.inventory.active);
  gun.changeOwner(guard.inventory.body);
  guard.inventory.body.add(gun);
  game.humans = [guard];
  game.enemies = [];
  t.mock.method(Math, "random", () => 0);

  return { game, guard, gun };
}

function advance(game, ticks) {
  for (let i = 0; i < ticks; i++) game.step();
}

test("a single wall corner blocks sight, automatic lock and centered shots but allows free aim", (t) => {
  const { game, guard, gun } = scene(t);
  const wall = { x: 8, y: 13 };
  guard.position = { x: 7, y: 13 };
  game.hall.place(wall, "#");
  game.inventory.body.add(game.caster);

  game.action("KeyF");
  game.move(-1, -1, true);

  assert.equal(game.sight.sees(guard.position), false);
  assert.ok(game.sight.sees(wall));
  assert.deepEqual(game.player.target, guard.position);
  assert.equal(game.targeting.tracking, false);

  const preview = new Pulse(game, guard.position, { preview: true });
  const live = new Pulse(game, guard.position, { flight: true });

  assert.deepEqual(preview.path.at(-1), wall);
  assert.deepEqual(live.collision(0).point, wall);

  const rounds = gun.charge;
  game.tick = 209;
  game.step();

  assert.equal(guard.target, undefined);
  assert.equal(gun.charge, rounds);

  game.hall.destroy(wall);
  game.action("Escape");
  game.action("KeyF");

  assert.ok(game.sight.sees(guard.position));
  assert.equal(game.targeting.tracking, true);
});

test("a closed door breaks a lock and catches both rounds of a guard burst", (t) => {
  const { game, guard } = scene(t);
  // keep the shot aligned with the doorway while the guard aims.
  t.mock.method(guard.combatMovement, "step", () => undefined);
  const door = { x: 12, y: 14 };
  game.hall.place(door, "D");
  game.hall.setDoor(door, true);
  game.inventory.body.add(game.caster);
  game.action("KeyF");

  assert.ok(game.targeting.tracking);

  advance(game, 71);

  assert.equal(game.flights.length, 2);
  for (const flight of game.flights)
    assert.deepEqual(flight.origin, guard.position);
  assert.equal(game.player.blood, 5000);

  const lastSeen = { ...guard.position };
  game.hall.setDoor(door, false);
  game.step();

  assert.equal(game.targeting.tracking, false);
  assert.deepEqual(game.player.target, lastSeen);
  assert.equal(game.sight.sees(guard.position), false);

  advance(game, 4);

  assert.equal(game.hall.at(door).hp, 3);
  assert.equal(game.player.blood, 5000);
});

test("a player can sidestep an incoming rifle shot after the guard fires", (t) => {
  const { game, guard, gun } = scene(t);

  game.fireAtPlayer(guard, gun);
  game.move(0, 1);
  advance(game, 7);

  assert.equal(game.player.blood, 5000);
  assert.equal(game.flights.length, 0);
});

test("guard pellets hit the player on arrival with the selected weapon's spread", (t) => {
  const { game, guard, gun } = scene(t, true);
  guard.position = { x: 13, y: 14 };
  const hits = t.mock.method(game.player, "receiveHit");

  game.fireAtPlayer(guard, gun);

  assert.equal(game.flights.length, 5);
  assert.equal(hits.mock.callCount(), 0);

  advance(game, 3);

  assert.equal(hits.mock.callCount(), 5);
  assert.equal(gun.ammunition.damage, 22);
  assert.deepEqual(hits.mock.calls[0].arguments, ["pellet", gun.ammunition]);
  assert.equal(game.incoming, "hit");
});

test("a bystander can intercept an armed zombie's shot without giving zombies human wounds", (t) => {
  const { game } = scene(t);
  const zombie = new Zombie(game, { x: 18, y: 14 }, game.shotgun);
  const civilian = new Human(game.hall, { x: 14, y: 14 }, "Civillian");
  game.humans = [zombie, civilian];
  game.tick = 25;

  game.step();

  assert.equal(game.flights.length, 5);
  assert.equal(civilian.blood, 5000);

  advance(game, 5);

  assert.ok(civilian.blood < 5000);
  assert.equal(game.player.blood, 5000);
  assert.equal(zombie.blood, 5000);
  assert.equal(zombie.wound, 0);
});

test("critical blood loss alone downs players, guards and civilians until blood returns", (t) => {
  const { game, guard, gun } = scene(t);
  const civilian = new Human(game.hall, { x: 11, y: 14 }, "Civillian");
  game.humans.push(civilian);
  const actors = [game.player, guard, civilian];

  for (const actor of actors) actor.blood = 2999;

  game.step();
  game.fireAtPlayer(guard, gun);

  assert.equal(game.flights.length, 0);

  for (const actor of actors) {
    assert.ok(actor.endurance.collapsed);
    assert.equal(actor.health.pain, 0);
    actor.health.infusion = 1;
  }

  game.step();

  for (const actor of actors) assert.ok(!actor.endurance.collapsed);
});

test("stopping bleeding allows recovery without a blood bag", (t) => {
  const { game, guard } = scene(t);
  guard.blood = 2900;
  guard.health.hit(5);
  guard.inventory.body.remove(guard.inventory.active);

  game.player.blood = 2900;
  game.player.health.hit(5);
  advance(game, 90);

  assert.ok(game.player.endurance.collapsed);

  game.player.health.start(game.player.health.worst, false, game.inventory);
  advance(game, 110);

  assert.equal(game.player.wound, 0);
  assert.ok(game.player.blood < 3000);
  assert.ok(!game.player.endurance.collapsed);
  assert.ok(!guard.endurance.collapsed);
});
