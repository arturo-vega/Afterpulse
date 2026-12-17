import { Pulse } from "../src/game/entities/Pulse.ts";
import { shotDirection, actorRadius } from "../src/game/Aim.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Sentry } from "../src/game/entities/Sentry.ts";
import { Hud } from "../src/render/Hud.ts";
import { InventoryView } from "../src/render/InventoryView.ts";

function aim(...positions) {
  const game = new Game(undefined, "relay");
  game.humans = [];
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

  assert.deepEqual(g.player.target, { x: 24, y: 14 });
  assert.equal(g.targeting.tracking, false);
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

  assert.deepEqual(g.trace.at(-1), { x: 15, y: 8 });
  assert.equal(g.hall.at({ x: 15, y: 8 }).hp, 4);
  assert.equal(g.impact, undefined);
});

test("empty corridor ends at the shell", (t) => {
  t.mock.method(Math, "random", () => 0.2);

  const g = aim();
  g.move(1, 0);
  g.action("KeyF");

  assert.deepEqual(g.trace.at(-1), { x: 54, y: 14 });
  assert.equal(g.impact, undefined);
});

for (const [roll, surface] of [
  [0.75, "floor"],
  [0.4, "ceiling"],
]) {
  test("vertical scatter hits " + surface + " without a message", (t) => {
    const rolls = [0.99, roll, 0.5];
    const g = aim([16, 14]);
    t.mock.method(Math, "random", () => rolls.shift());
    g.action("KeyF");

    assert.equal(g.enemies.length, 1);
    assert.ok(g.trace.at(-1).x > g.player.position.x);
    assert.ok(Math.abs(Math.abs(g.pulseTrace.samples.at(-1).z) - 1) < 1e-8);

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

    assert.ok(!messages.at(-1).includes(surface.toUpperCase()));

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
    ["1.50 kg", "6 L"],
    ["4.20 kg", "3.5 L"],
  ]) {
    const weight = labels.find((label) => label.text === kg);
    const size = labels.find((label) => label.text === volume);

    assert.equal(weight.y, size.y);
    assert.ok(weight.x + kg.length * 8 < size.x);
  }
});

test("a grazing trajectory can cross an occupied tile without striking the actor", () => {
  const g = aim([16, 14]);

  for (const offset of [actorRadius - 0.005, actorRadius + 0.005]) {
    for (const vertical of [true, false]) {
      const slope = offset / 8;

      const pulse = new Pulse(g, g.player.target, {
        direction: {
          dx: 1,
          dy: vertical ? 0 : slope,
          rise: vertical ? slope : 0,
        },
      });

      assert.ok(pulse.path.some((p) => p.x === 16 && p.y === 14));
      assert.equal(pulse.impact === g.enemies[0], offset < actorRadius);

      for (const sample of pulse.samples) {
        assert.ok(
          Math.abs(
            (vertical ? sample.z : sample.y - 14) - (sample.x - 8) * slope,
          ) < 1e-8,
        );
      }
    }
  }
});

test("displayed stationary target odds match actual 3D intersections across distances and recoil", (t) => {
  const g = aim([16, 14]);
  let radial = 0;
  let angle = 0;
  let alternate = false;

  t.mock.method(Math, "random", () => {
    alternate = !alternate;
    return alternate ? radial : angle;
  });

  for (const penalty of [0, 50, 100]) {
    g.player.disturbAim(penalty);

    let previous = 101;

    for (const x of [11, 16, 24]) {
      const target = (g.enemies[0].position = g.player.target = { x, y: 14 });
      let hits = 0;

      for (let i = 0; i < 500; i++) {
        radial = (i + 0.5) / 500;
        angle = (i * 0.61803398875) % 1;

        const direction = shotDirection(
          g.player.position,
          target,
          g.player.spread,
        );

        if (new Pulse(g, target, { direction }).impact === g.enemies[0]) hits++;
      }

      const chance = g.player.accuracy;

      assert.ok(chance > 0 && chance < previous);
      assert.ok(Math.abs(hits / 5 - chance) <= 0.11);

      previous = chance;
    }
  }
});

test("F picks the visible Relay Hall guard beyond the old sentry limit", () => {
  const g = new Game(undefined, "relay");
  g.enemies = [];
  g.action("KeyG");
  g.action("KeyF");

  assert.equal(g.targeting.tracking, true);
  assert.deepEqual(g.player.target, g.humans[0].position);

  g.step();

  assert.ok(g.targeting.tracking);

  g.humans[0].endurance.balance = 0;
  g.targeting.update();

  assert.ok(!g.targeting.tracking);
});
