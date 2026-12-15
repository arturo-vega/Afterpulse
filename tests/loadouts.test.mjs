import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { deploy } from "../src/game/Loadouts.ts";
import { manageAmmo } from "../src/inventory/Ammo.ts";
import { medicine, looseAmmo } from "../src/inventory/Item.ts";

function start(index) {
  const game = new Game(undefined, "relay");
  deploy(game.inventory, index);
  return game;
}

test("Operator carries matching spares and can refill a used medkit", () => {
  const g = start(0);
  const { body, weapons, armor } = g.inventory;

  assert.ok(armor.plated);

  assert.deepEqual(
    weapons.map((w) => w.spares.length),
    [4, 1],
  );

  const kit = body.items.find((i) => i.kind === "medkit");

  assert.equal(g.player.patches, 3);

  g.action("KeyM");
  g.action("Enter");
  g.action("Enter");

  assert.equal(g.player.health.painkillers.length, 1);
  assert.equal(kit.contents.length, 10);

  body.add(medicine("Painkillers"));
  manageAmmo(body, kit, false);

  assert.equal(kit.contents.length, 11);

  body.add(medicine("Painkillers"));
  manageAmmo(body, kit, false);

  assert.equal(kit.contents.length, 11);

  body.transfer(kit, g.inventory.pack);

  assert.equal(g.player.patches, 0);
});

test("Standard uses only 3.0 mm ammunition and heats faster in automatic mode", () => {
  const g = start(0);
  const [rifle, pistol] = g.inventory.weapons;
  g.action("KeyQ");

  assert.equal(pistol.charge + Number(pistol.chambered), 20);

  g.action("KeyV");

  assert.equal(pistol.mode, "auto");

  pistol.addHeat(1);
  rifle.addHeat(1);

  assert.ok(pistol.heat > rifle.heat);

  g.action("KeyU");
  g.action("KeyR");

  assert.equal(pistol.magazine.caliber, "3.0 mm");

  const spare = pistol.spares[0];
  const { body } = g.inventory;
  body.add(looseAmmo(1));
  manageAmmo(body, spare, false);

  assert.equal(spare.rounds, 19);

  body.add(looseAmmo(1, "3.0 mm"));
  manageAmmo(body, spare, false);

  assert.equal(spare.rounds, 20);
});

test("Hunter drops both spent and live shells, and loads one at a time", () => {
  const g = start(1);
  const w = g.inventory.active;

  assert.equal(w.spend(), 1);

  g.action("KeyC");

  assert.deepEqual(
    g.items.slice(-2).map((d) => d.item.name),
    ["Spent shell", "Shells"],
  );

  g.action("KeyR");

  assert.equal(w.breech.rounds, 1);
  assert.equal(w.spend(), 0);

  g.action("KeyR");
  g.action("KeyC");

  assert.equal(w.breech.rounds, 2);

  g.action("KeyU");

  assert.deepEqual(
    g.items.slice(-2).map((d) => d.item.name),
    ["Shells", "Shells"],
  );
});

test("Dirty Gun keeps rounds until U and blocks firing while open", () => {
  const g = start(1);
  g.action("KeyQ");

  const w = g.inventory.active;
  w.spend();

  const before = g.items.length;
  g.action("KeyU");

  assert.equal(w.breech.open, false);
  assert.equal(w.breech.rounds, 5);
  assert.equal(g.items.length, before);

  g.action("KeyC");

  assert.equal(w.breech.rounds, 5);
  assert.equal(w.spend(), 0);

  g.action("KeyU");

  assert.equal(w.breech.rounds, 0);

  assert.equal(
    g.items.slice(-6).filter((d) => d.item.kind === "ammo").length,
    5,
  );

  g.action("KeyR");
  g.action("KeyC");
  g.action("KeyR");

  assert.equal(w.breech.rounds, 1);
  assert.equal(w.spend(), 1);
  assert.equal(w.spend(), 0);
});

test("Naked starts empty and can collect the Archaic rifle", () => {
  const g = start(2);

  assert.equal(g.inventory.grams, 0);
  assert.equal(g.inventory.active, undefined);

  const drop = g.items.find((d) => d.item.name === "Archaic rifle");

  assert.equal(g.hall.at(drop).solid, false);

  g.player.position = { x: drop.x, y: drop.y };
  g.action("KeyG");

  const w = g.inventory.active;

  assert.equal(w.name, "Archaic rifle");

  g.action("KeyV");
  g.player.target = { x: 15, y: 12 };
  g.action("KeyF");

  assert.equal(w.heat, 0);
  assert.ok(g.player.readiness < 85);
  assert.equal(g.items.at(-1).item.name, "7.62x39mm casing");
  assert.equal(g.flights[0].damage, 2);
});

test("Standard cook-off consumes ammunition without leaving a casing", (t) => {
  const g = start(0);
  g.action("KeyQ");
  g.action("KeyV");

  const pistol = g.inventory.active;
  const before = g.items.length;
  pistol.heat = 75;
  g.player.target = { x: 14, y: 14 };
  t.mock.method(Math, "random", () => 0.001);
  g.action("KeyF");

  assert.equal(pistol.cooking, true);
  assert.equal(pistol.cookOff(), 2);
  assert.equal(g.items.length, before);
});
