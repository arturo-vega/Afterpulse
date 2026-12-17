import { Sentry } from "../src/game/entities/Sentry.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/game/Game.ts";
import { Container } from "../src/inventory/Container.ts";
import { patch, cell } from "../src/game/items/Item.ts";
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
  const g = new Game(undefined, "relay");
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
  const g = new Game(undefined, "relay");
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
  const g = new Game(undefined, "relay");
  press(g, "KeyG");
  g.player.position = { x: 12, y: 14 };
  press(g, "KeyG");

  assert.equal(g.inventory.pack.items[1].name, "Relay battery");
  assert.equal(g.inventory.grams, 12520);

  press(g, "KeyI", "Tab", "KeyD");

  assert.equal(g.inventory.pack.items.length, 1);

  press(g, "KeyG");

  assert.equal(g.inventory.pack.items[1].name, "Field kit");
  assert.equal(g.inventory.grams, 12520);
});

test("inventory blocks walking but keeps the simulation running and packed patches unavailable", () => {
  const g = new Game(undefined, "relay");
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
    const g = new Game(undefined, "relay");
    g.enemies = [];
    g.humans = [];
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
  const g = new Game(undefined, "relay");
  press(g, "KeyG", "KeyI");
  view.draw(g);
  hud.draw(g);

  assert.ok(labels.has("Pulse caster (slung)  [mag fitted]"));
  assert.ok(labels.has("Pulse cell   6/6"));

  assert.equal(labels.get("8.20 kg"), "#57e87a");
  assert.ok(labels.has("3.00 kg"));

  press(g, "Escape");
  g.player.position = { x: 12, y: 14 };
  press(g, "KeyG");
  hud.draw(g);

  assert.equal(labels.get("12.52 kg"), "#ffde54");

  const battery = g.inventory.pack.items[1];
  g.inventory.pack.add({ ...battery });
  hud.draw(g);

  assert.equal(labels.get("16.84 kg"), "#ff5555");

  press(g, "KeyD");
  hud.draw(g);

  assert.equal(labels.get("12.64 kg"), "#ffde54");
});

test("keyboard directs arrows to inventory and returns them to movement on close", async (t) => {
  const { Keyboard } = await import("../src/input/Keyboard.ts");
  globalThis.window = {};
  t.after(() => delete globalThis.window);

  const input = new Keyboard(undefined, false, "relay");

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
  // decline the first sentry’s reposition roll before resolving both attacks.
  const rolls = [0.8, 0.8, 0.1, 0.2, 0.4, 0.8, 0.8];
  const second = new Sentry({ x: 11, y: 14 });
  const game = new Game(undefined, "relay");
  t.mock.method(Math, "random", () => rolls.shift());
  game.humans = [];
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
  game.enemies.push(second);
  game.step();
  renderer.draw(game);

  assert.deepEqual(flashes[2], ["#ff2020", 0.4]);

  game.action("Escape");
  renderer.draw(game);

  assert.equal(flashes.length, 3);
});

test("examine and adjacent ground transfer work from the keyboard without moving or firing", async (t) => {
  const { Keyboard } = await import("../src/input/Keyboard.ts");
  globalThis.window = {};
  t.after(() => delete globalThis.window);

  const input = new Keyboard(undefined, false, "relay");
  const g = input.game;
  const down = (code) => window.onkeydown({ code, preventDefault() {} });
  const up = (code) => window.onkeyup({ code });

  const tap = (code) => {
    down(code);
    up(code);
  };

  const start = { ...g.player.position };
  const east = { x: start.x + 1, y: start.y };
  const extra = patch();
  g.items.push({ ...east, item: extra });
  tap("KeyX");
  tap("ArrowRight");

  assert.deepEqual(g.examine, east);
  assert.match(g.observation(east), /rifle.*other items/);

  tap("KeyF");

  assert.equal(g.player.target, undefined);

  tap("Escape");
  down("ShiftLeft");
  tap("KeyG");
  up("ShiftLeft");
  tap("ArrowRight");

  assert.deepEqual(g.menu.pile, east);

  tap("ArrowDown");
  tap("Enter");

  assert.ok(g.inventory.body.items.includes(extra));

  assert.deepEqual(
    g.dropsAt(east).map((d) => d.item),
    [g.rifle],
  );

  tap("Enter");
  tap("Escape");

  assert.equal(g.inventory.active, g.rifle);
  assert.deepEqual(g.player.position, start);
  assert.equal(g.sprintSelected, false);
});

test("walking onto a pile announces it and G lets the player choose a specific item", () => {
  const g = new Game(undefined, "relay");
  const p = { x: 9, y: 14 };
  const extra = cell();
  g.items.push({ ...p, item: extra });
  g.move(1, 0);

  assert.match(g.logs[0], /rifle.*other items here/);

  press(g, "KeyG", "ArrowDown", "Enter");

  assert.ok(g.inventory.body.items.includes(extra));

  assert.deepEqual(
    g.dropsAt(p).map((d) => d.item),
    [g.rifle],
  );
});

test("Shift+G on the center tile uses normal pickup and pile transfer", async (t) => {
  const { Keyboard } = await import("../src/input/Keyboard.ts");
  globalThis.window = {};
  t.after(() => delete globalThis.window);

  const input = new Keyboard(undefined, false, "relay");
  const down = (code) => window.onkeydown({ code, preventDefault() {} });
  const up = (code) => window.onkeyup({ code });

  const here = (code) => {
    down("ShiftLeft");
    down("KeyG");
    up("KeyG");
    up("ShiftLeft");
    down(code);
    up(code);
  };

  here("Numpad5");

  assert.equal(input.game.inventory.active, input.game.caster);

  const p = input.game.player.position;
  input.game.items.push({ ...p, item: patch() }, { ...p, item: cell() });
  here("Enter");

  assert.deepEqual(input.game.menu.pile, p);
  assert.equal(input.game.system.open, false);
});

test("only pack contents receive the weight discount and transfers restore full weight", () => {
  const { inventory } = new Game(undefined, "relay");
  const { body, pack } = inventory;
  const spare = body.items[0];

  assert.equal(inventory.grams, 4000);
  assert.equal(inventory.packLoad, 3000);
  assert.equal(inventory.itemLoad(spare), 600);

  body.transfer(spare, pack);

  assert.equal(inventory.itemLoad(spare), 360);
  assert.equal(inventory.grams, 3760);
  assert.equal(pack.volume, 6500);

  pack.transfer(spare, body);

  assert.equal(inventory.grams, 4000);
  assert.equal(inventory.itemLoad(spare), 600);
});
