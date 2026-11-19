import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Sentry } from "../src/game/Sentry.ts";
import { Hud } from "../src/render/Hud.ts";
import { InventoryView } from "../src/render/InventoryView.ts";

function aim(...positions) {
  const game = new Game();
  game.enemies = positions.map(([x, y]) => new Sentry({ x, y }));
  game.action("KeyG");
  game.action("KeyF");
  return game;
}

test("blocked and distant sentries leave the reticle centered without spending charge", () => {
  const g = aim([16, 7], [34, 14]);
  assert.deepEqual(g.player.target, g.player.position);
  g.action("KeyF");
  assert.equal(g.caster.charge, 6);
});

test("lock follows a moving sentry and releases behind cover", () => {
  const g = aim([25, 14]);
  g.tick = 167;
  g.step();
  assert.deepEqual(g.player.target, { x: 24, y: 14 });
  g.enemies[0].position = { x: 16, y: 7 };
  g.step();
  assert.deepEqual(g.player.target, g.player.position);
});

test("direction selects nearest visible sentry from the cursor and shift moves one cell", () => {
  const g = aim([10, 14], [12, 16], [13, 17], [14, 14]);
  assert.deepEqual(g.player.target, { x: 10, y: 14 });
  g.move(0, 1);
  assert.deepEqual(g.player.target, { x: 12, y: 16 });
  g.move(-1, 0, true);
  g.step();
  assert.deepEqual(g.player.target, { x: 11, y: 16 });
});

test("pulse passes empty aim point and stops at the first sentry", (t) => {
  t.mock.method(Math, "random", () => 0.2);
  const g = aim([12, 14], [16, 14]);
  g.move(1, 0);
  assert.deepEqual(g.player.target, { x: 13, y: 14 });
  g.player.target = { x: 9, y: 14 };
  g.action("KeyF");
  assert.deepEqual(g.trace.at(-1), { x: 12, y: 14 });
  assert.equal(g.enemies.length, 1);
  assert.equal(g.enemies[0].position.x, 16);
});

test("pulse extends to a solid object without passing through it", (t) => {
  t.mock.method(Math, "random", () => 0);
  const g = aim();
  g.move(1, -1);
  g.action("KeyF");
  assert.deepEqual(g.trace.at(-1), { x: 15, y: 7 });
  assert.equal(g.hall.at({ x: 15, y: 7 }).hp, 4);
  assert.match(g.impact.message, /wall hit/);
});

test("empty corridor ends at the shell", (t) => {
  t.mock.method(Math, "random", () => 0.2);
  const g = aim();
  g.move(1, 0);
  g.action("KeyF");
  assert.deepEqual(g.trace.at(-1), { x: 54, y: 14 });
  assert.match(g.impact.message, /shell/);
});

for (const [roll, surface] of [
  [0.1, "floor"],
  [0.4, "ceiling"],
]) {
  test("vertical scatter hits " + surface + " and the message expires", (t) => {
    const rolls = [0.99, roll, 0.5];
    t.mock.method(Math, "random", () => rolls.shift());
    const g = aim([16, 14]);
    g.action("KeyF");
    assert.equal(g.enemies.length, 1);
    assert.ok(g.trace.at(-1).x > 16);
    const messages = [];
    const hud = new Hud({
      getContext: () => ({
        fillText(text, x, y) {
          if (y === 699) messages.push(text);
        },
        fillRect() {},
        measureText() {
          return { width: 1 };
        },
      }),
    });
    hud.draw(g);
    assert.ok(messages.at(-1).includes(surface.toUpperCase()));
    for (let i = 0; i < 25; i++) g.step();
    hud.draw(g);
    assert.ok(!messages.at(-1).includes(surface.toUpperCase()));
  });
}

test("inventory prints volume after weight in both columns", () => {
  const g = aim();
  g.action("KeyI");
  const labels = [];
  const view = new InventoryView({
    getContext: () => ({
      fillText(text, x, y) {
        labels.push({ text, x, y });
      },
      fillRect() {},
      measureText(s) {
        return { width: s.length * 8 };
      },
    }),
  });
  view.draw(g);
  for (const [kg, volume] of [
    ["0.60 kg", "0.5 L"],
    ["2.50 kg", "6 L"],
    ["4.20 kg", "3.5 L"],
  ]) {
    const weight = labels.find((label) => label.text === kg);
    const size = labels.find((label) => label.text === volume);
    assert.equal(weight.y, size.y);
    assert.ok(weight.x + kg.length * 8 < size.x);
  }
});
