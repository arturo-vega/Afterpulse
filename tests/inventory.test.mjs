import { Sentry } from "../src/game/Sentry.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/game/Game.ts";
import { Container } from "../src/inventory/Container.ts";
import { patch, cell } from "../src/inventory/Item.ts";
import { InventoryView } from "../src/render/InventoryView.ts";
import { Hud } from "../src/render/Hud.ts";

function press(game, ...keys) {
  for (const key of keys) game.action(key);
}

test("storage accepts exact fits and rejects excess size or total volume atomically", () => {
  const small = new Container(500, 250);
  const large = new Container(10000, 5000);
  const big = cell();
  const extra = patch();
  large.add(big);
  large.add(extra);

  assert.match(large.transfer(big, small), /too large/);
  small.add(patch());
  small.add(patch());
  assert.equal(small.volume, 500);
  assert.match(large.transfer(extra, small), /free volume/);
  assert.deepEqual(large.items, [big, extra]);
  assert.equal(small.items.length, 2);
});

test("ground rucksack retains its contents and only works on its tile", () => {
  const g = new Game();
  const inv = g.inventory;
  const initial = inv.grams;
  const spare = inv.body.items[0];
  press(g, "KeyI", "Enter", "Slash", "Escape");
  assert.equal(inv.grams, 400);
  assert.ok(inv.pack.items.includes(spare));
  assert.equal(g.caster.cells.length, 0);

  g.move(1, 0);
  press(g, "Slash", "KeyI", "Enter");
  assert.match(g.menu.message, /out of reach/);
  assert.equal(inv.body.items.length, 2);
  press(g, "Escape");
  for (let i = 0; i < 10; i++) g.step();
  g.move(-1, 0);

  press(g, "KeyG");
  assert.equal(g.menu.side, "pack");
  assert.ok(g.menu.open);
  press(g, "Enter");
  assert.match(g.menu.message, /too large/);
  press(g, "ArrowDown", "Enter");
  assert.equal(g.caster.cells[0], spare);
  assert.equal(inv.grams, 1000);
  press(g, "Slash", "KeyI");
  assert.equal(inv.grams, initial);
  assert.equal(inv.ground, undefined);
});

test("packed caster and cells retain charge and mass across transfers", () => {
  const g = new Game();
  press(g, "KeyG");
  const mass = g.inventory.grams;
  g.caster.magazine.rounds = 3;
  press(g, "KeyU");
  assert.equal(g.inventory.grams, mass);
  assert.equal(g.caster.cells[1].rounds, 3);

  press(g, "KeyI", "ArrowDown", "ArrowDown", "ArrowDown", "Enter");
  assert.equal(g.caster.equipped, false);
  press(g, "Enter");
  assert.equal(g.caster.cells.length, 1);
  press(g, "Tab", "ArrowDown", "Enter", "Enter", "Escape");
  assert.equal(g.caster.equipped, true);
  assert.equal(g.caster.cells[1].rounds, 3);
  assert.equal(g.inventory.grams, mass);
});

test("the body limit redirects overflow to the pack and loose bulky cargo can be retrieved", () => {
  const g = new Game();
  press(g, "KeyG");
  g.player.position = { x: 12, y: 14 };
  press(g, "KeyG");
  assert.equal(g.inventory.pack.items[1].name, "Relay battery");
  assert.equal(g.inventory.grams, 16400);
  press(g, "KeyI", "Tab", "KeyD");
  assert.equal(g.inventory.pack.items.length, 1);
  press(g, "KeyG");
  assert.equal(g.inventory.pack.items[1].name, "Field kit");
  assert.equal(g.inventory.grams, 16400);
});

test("inventory blocks walking but keeps the simulation running and packed patches unavailable", () => {
  const g = new Game();
  press(g, "KeyI", "ArrowDown", "Enter", "Enter");
  g.player.health.hit(100);
  g.move(1, 0);
  g.step();
  assert.equal(g.player.position.x, 8);
  assert.equal(g.player.blood, 4995);
  press(g, "Escape", "KeyM", "Enter");
  assert.equal(g.player.health.care, undefined);
  assert.equal(g.player.patches, 0);
});

test("loaded pack reduces travel distance and increases sustained effort", () => {
  function run(drop) {
    const g = new Game();
    g.enemies = [];
    press(g, "KeyG");
    g.player.position = { x: 12, y: 14 };
    press(g, "KeyG");
    if (drop) press(g, "Slash");
    let distance = 0,
      dx = 1;
    for (let i = 0; i < 400; i++) {
      const { x } = g.player.position;
      if (x >= 26) dx = -1;
      if (x <= 8) dx = 1;
      g.move(dx, 0, true);
      g.step();
      distance += Math.abs(g.player.position.x - x);
    }
    return { distance, pulse: g.player.pulse };
  }
  const heavy = run(false),
    light = run(true);
  assert.ok(heavy.distance < light.distance);
  assert.ok(heavy.pulse > light.pulse);
});

test("terminal shows loaded status, magazine counts, carry state and weight colors", () => {
  const labels = new Map();
  const ink = {
    fillText(text) {
      labels.set(text, this.fillStyle);
    },
    fillRect() {},
    measureText(text) {
      return { width: text.length * 8 };
    },
  };
  const screen = { getContext: () => ink };
  const view = new InventoryView(screen);
  const hud = new Hud(screen);
  const g = new Game();
  press(g, "KeyG", "KeyI");
  view.draw(g);
  hud.draw(g);
  assert.ok(labels.has("Pulse caster (slung)  [mag fitted]"));
  assert.ok(labels.has("Pulse cell   6/6"));
  const green = labels.get("9.20 kg");
  assert.ok(green);
  press(g, "Escape");
  g.player.position = { x: 12, y: 14 };
  press(g, "KeyG");
  hud.draw(g);
  assert.equal(labels.get("16.40 kg"), "#ff5555");
  press(g, "KeyD");
  hud.draw(g);
  assert.equal(labels.get("12.20 kg"), "#ffde54");
});

test("keyboard directs arrows to inventory and returns them to movement on close", async (t) => {
  const { Keyboard } = await import("../src/input/Keyboard.ts");
  globalThis.window = {};
  t.after(() => delete globalThis.window);
  const input = new Keyboard();
  const key = (code) => {
    window.onkeydown({ code, preventDefault() {} });
    window.onkeyup({ code });
  };
  key("KeyI");
  key("ArrowDown");
  key("Enter");
  key("ArrowRight");
  input.step();
  assert.equal(input.game.menu.side, "pack");
  assert.equal(input.game.player.patches, 1);
  assert.equal(input.game.player.position.x, 8);
  key("Escape");
  key("ArrowRight");
  assert.equal(input.game.player.position.x, 9);
  key("Slash");
  key("KeyG");
  assert.equal(input.game.menu.side, "pack");
  assert.equal(input.game.menu.open, true);
});

test("inventory flashes on incoming fire, prioritizes hits and fades out", async (t) => {
  const { Renderer } = await import("../src/render/Renderer.ts");
  globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
  t.after(() => delete globalThis.window);
  const canvas = {
    clientWidth: 1280,
    clientHeight: 720,
    getContext: () => ink,
  };
  const flashes = [];
  const ink = {
    canvas,
    setTransform() {},
    save() {},
    restore() {},
    scale() {},
    fillText() {},
    measureText() {
      return { width: 0 };
    },
    fillRect(x, y, w, h) {
      if (w === 1280 && h === 720 && this.fillStyle !== "#030704")
        flashes.push([this.fillStyle, this.globalAlpha]);
    },
  };
  const renderer = new Renderer(canvas);
  const rolls = [0.8, 0.1, 0.2, 0.4, 0.8];
  t.mock.method(Math, "random", () => rolls.shift());
  const game = new Game();
  game.tick = 209;
  game.enemies = [game.enemies[0]];
  game.enemies[0].position = { x: 10, y: 14 };
  game.action("KeyI");
  game.step();
  renderer.draw(game);
  game.step();
  renderer.draw(game);
  assert.deepEqual(flashes, [
    ["#ffe000", 0.4],
    ["#ffe000", 0.32],
  ]);

  for (let i = 0; i < 4; i++) game.step();
  renderer.draw(game);
  assert.equal(flashes.length, 2);

  game.tick = 279;
  game.enemies.push(new Sentry({ x: 11, y: 14 }));
  game.step();
  renderer.draw(game);
  assert.deepEqual(flashes[2], ["#ff2020", 0.4]);
  game.action("Escape");
  renderer.draw(game);
  assert.equal(flashes.length, 3);
});
