import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Human } from "../src/game/entities/Human.ts";
import { Sentry } from "../src/game/entities/Sentry.ts";
import { Weapon } from "../src/game/items/Weapon.ts";
import { Zombie } from "../src/game/entities/Zombie.ts";
import { brassKnuckles, weapons } from "../src/game/items/weaponCatalog.ts";
import { Keyboard } from "../src/input/Keyboard.ts";

// isolate a single adjacent actor on open floor.
function scene(role = true) {
  const game = new Game(undefined, "relay");
  const actor = new Human(game.hall, { x: 9, y: 14 }, role);
  game.enemies = [];
  game.humans = [actor];

  return { game, actor };
}

test("unarmed contact hits a guard without moving or adding an item", () => {
  const { game, actor } = scene();
  const mass = game.inventory.grams;

  game.move(1, 0);

  assert.deepEqual(game.player.position, { x: 8, y: 14 });
  assert.equal(game.inventory.grams, mass);
  assert.equal(actor.blood, 5000 - brassKnuckles.damage * 30);
  assert.match(game.logs[0], /brass knuckles/);
});

test("every active gun uses its own melee damage and recovery without firing", () => {
  for (const definition of Object.values(weapons)) {
    const { game, actor } = scene();
    const weapon = new Weapon(definition, game.inventory.body);
    game.inventory.body.add(weapon);
    const charge = weapon.charge;
    const { damage, recovery } = definition.melee;

    game.move(1, 0, true);
    game.move(1, 0);

    assert.equal(actor.blood, 5000 - damage * 30);
    assert.equal(weapon.charge, charge);
    assert.equal(game.flights.length, 0);
    assert.ok(game.logs[0].includes(weapon.name));

    for (let tick = 0; tick < recovery; tick++) {
      assert.ok(game.player.endurance.moving);
      game.step();
    }

    assert.equal(game.player.endurance.moving, false);
  }
});

test("holding movement repeats swings with an empty gun against a zombie", (t) => {
  globalThis.window = {};
  t.after(() => delete globalThis.window);

  const input = new Keyboard(undefined, false, "relay");
  const { game } = input;
  const zombie = new Zombie(game, { x: 9, y: 14 });
  game.enemies = [];
  game.humans = [zombie];
  game.inventory.body.add(game.rifle);
  game.rifle.chambered = false;
  game.rifle.magazine.rounds = 0;

  window.onkeydown({ code: "ArrowRight", preventDefault() {} });

  for (let tick = 0; tick < 30; tick++) input.step();

  assert.equal(zombie.dead, false);

  input.step();

  assert.ok(zombie.dead);
  assert.equal(game.humans.length, 0);
  assert.equal(game.player.position.x, 8);
});

test("neutral characters reply once without taking damage or starting a swing", () => {
  for (const role of [false, "Civillian", "DJ"]) {
    const { game, actor } = scene(role);
    game.inventory.body.add(game.shotgun);

    game.move(1, 0);
    game.move(1, 0);

    assert.equal(actor.blood, 5000);
    assert.equal(game.player.endurance.moving, false);
    assert.equal(game.player.position.x, 8);
    assert.equal(game.logs.filter((s) => s.includes('"Fuck off"')).length, 1);
  }
});

test("a blocked corner prevents melee and an open diagonal allows it", () => {
  const { game, actor } = scene();
  actor.position = { x: 9, y: 15 };
  game.hall.box(9, 14, 1, 1);
  game.hall.box(8, 15, 1, 1);

  game.move(1, 1);

  assert.equal(actor.blood, 5000);
  assert.equal(game.player.endurance.moving, false);

  game.hall.box(8, 15, 1, 1, ".");
  game.move(1, 1);

  assert.ok(actor.blood < 5000);
});

test("repeated contact can disable a sentry and leave its drop", () => {
  const { game } = scene();
  const enemy = new Sentry({ x: 9, y: 14 });
  game.humans = [];
  game.enemies = [enemy];
  game.inventory.body.add(game.shotgun);

  game.move(1, 0);
  assert.equal(game.enemies.length, 1);

  while (game.player.endurance.moving) game.step();

  game.move(1, 0);

  assert.equal(game.enemies.length, 0);
  assert.ok(game.items.some((drop) => drop.item === enemy.weapon));
});
