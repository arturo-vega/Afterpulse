import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Human } from "../src/game/entities/Human.ts";
import { Keyboard } from "../src/input/Keyboard.ts";
import { grenade, patch } from "../src/game/items/Item.ts";
import { uiFont } from "../src/render/Drawing.ts";
import { Renderer } from "../src/render/Renderer.ts";

function controls(t) {
  globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
  t.after(() => delete globalThis.window);

  const input = new Keyboard(undefined, false, "relay");

  const tap = (code, shiftKey = false) => {
    window.onkeydown({ code, shiftKey, preventDefault() {} });
    window.onkeyup({ code });
  };

  return { input, g: input.game, tap };
}

function render(g) {
  const labels = [],
    frames = [],
    rects = [];

  const ink = {
    fillText(...args) {
      assert.equal(this.font, uiFont);

      labels.push(args);
    },
    fillRect(...args) {
      rects.push(args);
    },
    strokeRect(...args) {
      frames.push(args);
    },
    measureText(s) {
      return { width: s.length * 8 };
    },
    setTransform() {},
    save() {},
    restore() {},
    scale() {},
  };

  ink.canvas = { clientWidth: 1280, clientHeight: 720, getContext: () => ink };
  new Renderer(ink.canvas).draw(g);

  return { labels, frames, rects };
}

test("complaint waits for Y, consumes one grenade and shows the blast before restart", (t) => {
  const { g, input, tap } = controls(t);
  const p = { ...g.player.position };
  const human = new Human(g.hall, { ...p });
  g.humans = [human];
  g.inventory.body.add(grenade());
  g.inventory.body.add(grenade());
  g.player.blood = 2000;
  g.action("KeyI");
  g.step();

  assert.ok(g.awaitingComplaint);
  assert.ok(render(g).labels.some(([s]) => s.includes("file a complaint")));

  tap("Enter");

  assert.equal(input.game, g);

  tap("KeyY");
  tap("KeyY");

  assert.equal(
    g.inventory.body.items.filter((i) => i.kind === "grenade").length,
    1,
  );

  assert.deepEqual(g.explosions.nextFuse.position, p);

  for (let i = 0; i < 39; i++) input.step();

  assert.equal(g.explosions.bursts.length, 0);

  input.step();

  assert.equal(g.explosions.bursts.length, 1);

  assert.deepEqual(
    g.corpses.map((body) => body.name),
    ["Player"],
  );

  assert.ok(g.hall.at(p).amount("blood") >= 24);
  assert.equal(g.humans.length, 0);

  for (let i = 0; i < 4; i++) input.step();

  assert.equal(g.end, "SIGNAL LOST");
  assert.equal(g.explosions.bursts.length, 0);

  tap("Enter");

  assert.notEqual(input.game, g);
  assert.equal(input.game.corpses.length, 0);
});

test("N declines without consuming a grenade and packed grenades do not prompt", () => {
  for (const slot of ["body", "pack"]) {
    const g = new Game(undefined, "relay");
    const item = grenade();
    g.inventory[slot].add(item);
    g.player.blood = 2000;
    g.step();

    assert.equal(g.awaitingComplaint, slot === "body");

    g.action("KeyN");

    assert.ok(g.canRestart);
    assert.equal(g.explosions.fuses.length, 0);
    assert.ok(g.inventory[slot].items.includes(item));
  }
});

test("a dead human leaves a persistent inspectable corpse without blocking movement", () => {
  const g = new Game(undefined, "relay");
  const p = { x: 9, y: 14 };
  const human = new Human(g.hall, p);
  g.humans = [human];
  human.blood = 2000;
  g.step();
  g.step();

  assert.equal(g.corpses.length, 1);
  assert.match(g.observation(p), /Dancer corpse/);
  assert.equal(g.occupied(p), false);
});

test("examine pans beyond the initial viewport without moving the player or the info panel", (t) => {
  const { g, tap } = controls(t);
  const start = { ...g.player.position };
  tap("KeyX");

  const before = render(g);

  for (let i = 0; i < 36; i++) g.move(1, 0);

  for (let i = 0; i < 6; i++) g.move(0, 1);

  const after = render(g);

  assert.equal(g.examine.x, start.x + 36);
  assert.deepEqual(g.player.position, start);
  assert.deepEqual(before.frames.at(-1), after.frames.at(-1));

  for (const view of [before, after])
    assert.ok(
      view.rects.some(
        ([x, y, w, h]) => x === 488 && y === 16 && w === 400 && h === 104,
      ),
    );

  assert.match(g.observation(g.examine), /out of sight/);
});

test("? opens a dedicated description from inventory and ground, preserving selection", (t) => {
  const { g, tap } = controls(t);

  for (const pile of [false, true]) {
    if (pile) g.items.push({ ...g.player.position, item: patch() });

    tap(pile ? "KeyG" : "KeyI");
    tap("ArrowDown");

    const side = g.menu.side;
    tap("Slash", true);

    assert.equal(g.menu.inspecting.kind, "patch");

    const view = render(g);

    assert.ok(view.labels.some(([s]) => s.includes("sealed dressing")));

    assert.ok(
      !view.labels.some(([s]) =>
        /BODY \/ UNIFORM|TIME RUNNING|ITEM DESCRIPTION/.test(s),
      ),
    );

    assert.equal(view.labels.filter(([s]) => s.includes("[ESC]")).length, 1);

    tap("KeyD");
    tap("Escape");

    assert.equal(g.menu.inspecting, undefined);
    assert.ok(g.menu.open);
    assert.equal(g.menu.index, 1);
    assert.equal(g.menu.side, side);

    tap("Escape");
  }
});
