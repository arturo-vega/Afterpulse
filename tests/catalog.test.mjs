import test from "node:test";
import assert from "node:assert/strict";
import cargo from "../src/game/items/cargo.json" with { type: "json" };
import placements from "../src/game/levels/pickups.json" with { type: "json" };

// inject one extra JSON entry before the game reads the catalog in this test process.
cargo.transitPass = {
  kind: "cargo",
  name: "Transit pass",
  symbol: "=",
  grams: 14,
  volume: 8,
  description: "Valid until midnight.",
};
placements.rent.push(
  { id: "transitPass", x: 16, y: 28 },
  { id: "transitPass", x: 17, y: 28, count: 2 },
);

const { catalog } = await import("../src/game/items/catalog.ts");
const { Game } = await import("../src/game/Game.ts");
const { prepareLoadout } = await import("../src/game/levels/Loadouts.ts");
const { pickup } = await import("../src/game/items/weaponCatalog.ts");
const { weight } = await import("../src/game/items/Item.ts");

test("a JSON-only item can be collected, examined, spawned and deployed", () => {
  const game = new Game();
  const { inventory, system } = game;
  const position = { x: 16, y: 28 };
  game.player.position = position;
  game.refreshSight();

  const pair = game.dropsAt({ x: 17, y: 28 });
  assert.equal(pair.length, 2);
  assert.notEqual(pair[0].item, pair[1].item);

  assert.match(game.observation(position), /Valid until midnight/);
  game.action("KeyG");

  const pass = inventory.body.items.at(-1);
  assert.deepEqual(pass, cargo.transitPass);

  const debug = system.debug;
  debug.index = debug.rows.indexOf(pass.name);
  assert.ok(debug.index >= 0);
  debug.input(game, "Enter");

  assert.deepEqual(game.items.at(-1).item, pass);
  assert.notEqual(game.items.at(-1).item, pass);

  const kit = prepareLoadout({
    name: "Passenger",
    quote: "",
    gear: {
      weapons: [],
      items: { transitPass: 2 },
      armor: "none",
      rucksack: false,
    },
  });

  kit.deploy(inventory);
  assert.equal(inventory.grams, 28);
  assert.equal(inventory.body.volume, 16);
  assert.deepEqual(kit.lines, ["2 × Transit pass"]);
});

test("every catalog entry produces a fresh pickup with its own state", () => {
  const { body } = new Game().inventory;

  for (const [id, entry] of catalog) {
    const first = pickup(id, body);
    const second = pickup(id, body);

    assert.notEqual(first, second, id);
    assert.equal(first.kind, entry.kind, id);
    assert.equal(first.name, entry.name, id);
    assert.equal(first.volume, entry.volume, id);
    assert.equal(first.symbol, entry.symbol, id);
    assert.equal(first.description, entry.description, id);
    assert.ok(weight(first) >= entry.grams, id);

    if (first.magazine) assert.notEqual(first.magazine, second.magazine);
    if (first.contents) assert.notEqual(first.contents[0], second.contents[0]);
    if (first.tube) assert.notEqual(first.tube, second.tube);
    if (first.breech) assert.notEqual(first.breech, second.breech);
  }
});
