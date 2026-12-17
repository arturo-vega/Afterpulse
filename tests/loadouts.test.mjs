import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Keyboard } from "../src/input/Keyboard.ts";
import { Renderer } from "../src/render/Renderer.ts";
import {
  deploy,
  loadouts,
  prepareLoadout,
} from "../src/game/levels/Loadouts.ts";
import { manageAmmo } from "../src/game/items/Ammo.ts";
import { medicine, looseAmmo, weight } from "../src/game/items/Item.ts";

function start(index) {
  const game = new Game(undefined, "relay");
  deploy(game.inventory, index);
  return game;
}

test("Operator carries matching spares and can refill a used medkit", () => {
  const g = start(0);
  const { body, weapons, armor } = g.inventory;

  assert.ok(armor.plated);

  const rifle = weapons[0];

  for (const mag of [rifle.magazine, ...rifle.spares]) {
    assert.equal(mag.capacity, 50);
    assert.equal(mag.rounds, 50);
  }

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

test("Standard uses only 3.9 mm ammunition and heats faster in automatic mode", () => {
  const g = start(0);
  const [rifle, pistol] = g.inventory.weapons;
  g.action("KeyQ");

  assert.equal(pistol.charge + Number(pistol.chambered), 25);

  g.action("KeyV");

  assert.equal(pistol.mode, "auto");

  pistol.addHeat(1);
  rifle.addHeat(1);

  assert.ok(pistol.heat > rifle.heat);

  g.action("KeyU");
  g.action("KeyR");

  assert.equal(pistol.magazine.caliber, "3.9 mm");

  const spare = pistol.spares[0];
  const { body } = g.inventory;
  body.add(looseAmmo(1, ".44"));
  manageAmmo(body, spare, false);

  assert.equal(spare.rounds, 24);

  body.add(looseAmmo(1, "3.9 mm"));
  manageAmmo(body, spare, false);

  assert.equal(spare.rounds, 25);
  assert.equal(spare.unauthorized, true);
});

test("Standard favors a factory magazine and needs repeated smacks for a manually unloaded one", (t) => {
  const g = start(0);
  g.action("KeyQ");

  const { active, body } = g.inventory;
  const factory = active.magazine;
  const [spare] = active.spares;
  active.spend();

  manageAmmo(body, spare, true);
  assert.equal(spare.unauthorized, true);
  assert.ok(spare.rounds > factory.rounds);

  g.action("KeyU");
  g.action("KeyR");
  assert.equal(active.magazine, factory);

  g.action("KeyU");
  body.remove(factory);
  t.mock.method(Math, "random", () => 0.5);
  g.action("KeyR");

  assert.equal(g.notice.message, "Unauthorized Magazines Will Void Warranty.");

  for (let i = 0; i < 5; i++) {
    assert.equal(active.magazine, undefined);
    g.action("KeyR");
  }

  assert.equal(active.magazine, spare);
  assert.equal(active.charge, 24);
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
  assert.equal(g.player.stress, 0);
  assert.equal(g.player.readiness, 100);
  assert.equal(g.items.at(-1).item.name, "7.62x39mm casing");
  assert.equal(g.flights[0].round.damage, 64);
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

test("spent cases stack by type across pile pickups and pack transfers", () => {
  const g = start(1);
  const { body, pack, weapons } = g.inventory;
  const [hunter, dirty] = weapons;
  const rifle = g.items.find((d) => d.item.name === "Archaic rifle").item;

  g.items = [];
  g.action("KeyQ");

  for (let i = 0; i < 6; i++) dirty.spend();

  g.action("KeyC");
  g.action("KeyU");
  hunter.dropCases(g, 2);
  rifle.dropCases(g, 3);

  g.action("KeyG");

  for (let i = 0; i < 11; i++) g.action("Enter");

  g.action("Escape");

  const cases = body.items.filter((item) => item.kind === "casing");

  assert.deepEqual(
    cases.map((item) => [item.name, item.rounds]),
    [
      [".44 casing", 6],
      ["Spent shell", 2],
      ["7.62x39mm casing", 3],
    ],
  );

  assert.equal(cases[0].grams, 30);
  assert.equal(cases[0].volume, 30);
  assert.equal(body.items.find((item) => item.kind === "ammo").rounds, 30);
  assert.equal(body.items.find((item) => item.kind === "shells").rounds, 36);

  body.transfer(cases[0], pack);
  dirty.dropCases(g, 1);
  g.action("KeyG");

  const extra = body.items.find((item) => item.name === ".44 casing");
  body.transfer(extra, pack);

  assert.equal(pack.items.length, 1);
  assert.equal(pack.items[0].rounds, 7);
  assert.equal(pack.grams, 35);
  assert.equal(pack.volume, 35);
});

test("a new kit scrolls into view and deploys the equipment shown", (t) => {
  const original = loadouts.length;
  globalThis.window = { devicePixelRatio: 1, addEventListener() {} };

  t.after(() => {
    loadouts.length = original;
    delete globalThis.window;
  });

  for (let i = 1; i <= 10; i++) {
    loadouts.push(
      prepareLoadout({
        name: "Scout " + i,
        quote: "Travel light.",
        gear: {
          weapons: [{ id: "standard" }],
          items: { "3.9 mm 25-round": 2, grenade: 2, "Re-Blood": 1 },
          armor: "none",
          rucksack: true,
        },
      }),
    );
  }

  const text = [];
  const canvas = {
    clientWidth: 1280,
    clientHeight: 720,
    getContext: () => ({
      canvas,
      setTransform() {},
      fillRect() {},
      measureText: (value) => ({ width: value.length * 8 }),
      fillText(value) {
        text.push(value);
      },
    }),
  };

  const controls = new Keyboard(undefined, true);
  const renderer = new Renderer(canvas);

  window.onkeydown({ code: "ArrowUp", preventDefault() {} });
  renderer.loadout(controls.selection);

  assert.ok(text.includes(">  SCOUT 10"));
  assert.ok(text.includes("Travel light."));
  assert.ok(text.includes("Standard   25-round mag fitted"));
  assert.ok(text.includes("2 × 3.9 mm 25-round magazine"));
  assert.ok(text.includes("2 × Hand grenade"));
  assert.ok(text.includes("Re-Blood"));

  window.onkeydown({ code: "Enter", preventDefault() {} });

  const inv = controls.game.inventory;
  assert.equal(controls.choosing, false);
  assert.equal(inv.active.name, "Standard");
  assert.equal(inv.active.spares.length, 2);
  assert.equal(inv.body.items.filter((i) => i.kind === "grenade").length, 2);
  assert.ok(inv.supplies.some((item) => item.name === "Re-Blood"));
  assert.equal(inv.armor, undefined);
  assert.ok(inv.packGrams);
});

test("redeploying replaces worn gear and makes fresh magazines", () => {
  const { inventory } = start(0);
  const gun = inventory.active;
  gun.spend();

  deploy(inventory, 2);
  assert.equal(inventory.grams, 0);

  deploy(inventory, 0);
  assert.notEqual(inventory.active, gun);
  assert.equal(inventory.active.charge, 50);
  assert.ok(inventory.pack.capacity);
});

// build a custom kit without changing the global selection list.
function customKit(items, rucksack = true, weapons = []) {
  return prepareLoadout({
    name: "Test",
    quote: "",
    gear: { weapons, items, armor: "none", rucksack },
  });
}

test("Operator puts the second grenade in the pack", () => {
  const { body, pack } = start(0).inventory;

  assert.equal(body.items.filter((item) => item.kind === "grenade").length, 1);
  assert.deepEqual(
    pack.items.map((item) => item.kind),
    ["grenade"],
  );
  assert.ok(loadouts[0].lines.includes("2 × Hand grenade (1 packed)"));
});

test("a full body without a pack discards excess gear and still fits smaller items", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const kit = customKit({ medkit: 6, cell: 1, grenade: 1 }, false);
  const inv = start(2).inventory;

  kit.deploy(inv);

  assert.equal(inv.body.volume, 7950);
  assert.equal(inv.pack.volume, 0);
  assert.deepEqual(kit.lines, ["4 × Medkit", "Hand grenade"]);
  assert.equal(warn.mock.callCount(), 2);
  assert.match(warn.mock.calls[0].arguments[0], /Test.*Discarded 2 × Medkit/);
  assert.match(warn.mock.calls[1].arguments[0], /Discarded 1 × Pulse cell/);
});

test("loose ammo fills both containers and warns once for the remainder", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const kit = customKit({ shells: 900 });
  const inv = start(2).inventory;

  kit.deploy(inv);

  assert.equal(inv.body.volume, 8000);
  assert.equal(inv.pack.volume, 36000);
  assert.ok(inv.body.items.every((item) => item.volume <= inv.body.maxItem));
  assert.ok(inv.pack.items.every((item) => item.volume <= inv.pack.maxItem));
  assert.ok(kit.lines.includes("880 × Shells (720 packed)"));
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /Discarded 20 × Shells/);
});

test("caseless guns share loose rounds and damage but reject each other's magazines", () => {
  const inv = start(2).inventory;
  customKit({}, true, [{ id: "rifle" }, { id: "standard" }]).deploy(inv);
  const {
    body,
    weapons: [rifle, pistol],
  } = inv;
  const large = rifle.magazine;
  const small = pistol.magazine;

  assert.equal(rifle.ammunition, pistol.ammunition);
  assert.equal(pistol.ammunition.damage, 32);
  assert.equal(small.capacity, 25);
  assert.equal(large.capacity, 50);

  manageAmmo(body, rifle, true);
  manageAmmo(body, pistol, true);
  assert.deepEqual(rifle.spares, [large]);
  assert.deepEqual(pistol.spares, [small]);

  const before = weight(large) + weight(small);
  manageAmmo(body, large, true);
  manageAmmo(body, small, false);

  assert.equal(large.rounds, 49);
  assert.equal(small.rounds, 25);
  assert.equal(weight(large) + weight(small), before);
  assert.equal(weight(small), small.grams + 25 * pistol.ammunition.grams);

  for (const [gun, matching] of [
    [rifle, large],
    [pistol, small],
  ]) {
    body.remove(matching);
    assert.equal(manageAmmo(body, gun, false), "No spare magazine here.");
    assert.equal(gun.magazine, undefined);
    body.add(matching);
  }
});

test("unknown items and incompatible fitted magazines are rejected", () => {
  assert.throws(() => customKit({ typo: 1 }), /Test.*Unknown item typo/);

  for (const wrong of [
    { id: "standard", magazine: "3.9 mm 50-round" },
    { id: "rifle", magazine: "3.9 mm 25-round" },
  ])
    assert.throws(() => customKit({}, true, [wrong]), /Invalid magazine/);
});
