import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";

function course() {
  const game = new Game(undefined, "relay");
  game.enemies = [];
  game.humans = [];

  return game;
}

function travel(game, ticks, sprint = true) {
  let dx = 1;
  let distance = 0;

  for (let i = 0; i < ticks; i++) {
    const { x } = game.player.position;

    if (x >= 26) dx = -1;
    if (x <= 8) dx = 1;

    game.move(dx, 0, sprint);
    game.step();
    distance += Math.abs(game.player.position.x - x);
  }

  return distance;
}

function sprintToCollapse(game) {
  for (let tick = 1; tick <= 1200; tick++) {
    game.move(game.player.position.x >= 26 ? -1 : 1, 0, true);
    game.step();
    if (game.player.endurance.collapsed) return tick;
  }

  assert.fail("continuous sprint never reached collapse");
}

test("walking is sustainable and sprinting covers more ground", () => {
  const walk = course();
  const sprint = course();

  assert.equal(travel(walk, 100, false), 15);
  assert.ok(travel(sprint, 100) > 24);
  assert.ok(travel(sprint, 100) >= 25);

  travel(sprint, 300);

  assert.ok(travel(sprint, 100) < 24);
  assert.ok(travel(walk, 100, false) >= 14);
});

test("resting readings vary smoothly and stay within a narrow range", () => {
  const game = course();
  const values = new Set();
  let previous = game.player.pulse;

  for (let i = 1; i <= 1200; i++) {
    game.step();

    const { pulse, pressure } = game.player;

    assert.ok(pulse >= 67 && pulse <= 77);
    assert.ok(Math.abs(pulse - previous) <= 3);

    if (i % 10) assert.equal(pulse, previous);

    assert.ok(Math.abs(pressure.systolic - 118) <= 4);
    assert.ok(Math.abs(pressure.diastolic - 76) <= 3);

    values.add(pulse);
    previous = pulse;
  }

  assert.ok(values.size >= 6);
});

test("brief bursts have little effect on pulse", () => {
  for (const sprint of [false, true]) {
    const game = course();
    travel(game, 100, sprint);

    assert.ok(game.player.pulse < 80);

    for (let i = 0; i < 200; i++) game.step();

    assert.ok(game.player.pulse < 82);
  }
});

test("sustained work raises pulse and primarily systolic pressure", () => {
  const game = course();
  const walk = course();
  travel(game, 120);

  assert.ok(game.player.pulse < 80);

  travel(game, 120);

  assert.ok(game.player.pulse > 80 && game.player.pulse < 100);

  travel(game, 240);
  travel(walk, 480, false);

  const peak = game.player.pulse;
  const { systolic, diastolic } = game.player.pressure;

  assert.ok(peak > 120 && peak < 145);
  assert.ok(walk.player.pulse < peak && walk.player.pulse > 80);
  assert.ok(systolic > walk.player.pressure.systolic && systolic > 135);
  assert.ok(Math.abs(diastolic - 76) < 6);

  for (let i = 0; i < 200; i++) game.step();

  assert.ok(game.player.pulse < peak && game.player.pulse > 95);
  assert.ok(game.player.pressure.systolic < systolic);

  for (let i = 0; i < 2400; i++) game.step();

  assert.ok(Math.abs(game.player.pulse - 72) <= 6);
  assert.ok(travel(game, 100) > 24);
});

test("bleeding narrows pulse pressure, then lowers both readings", () => {
  const game = course();
  game.player.health.hit(80);

  for (let i = 0; i < 300; i++) game.step();

  const { systolic, diastolic } = game.player.pressure;

  assert.ok(systolic - diastolic < 40);
  assert.ok(game.player.pulse > 90);

  for (let i = 0; i < 300; i++) game.step();

  assert.ok(game.player.pressure.systolic < systolic);
  assert.ok(game.player.pressure.diastolic < diastolic);
  assert.ok(game.player.pulse > 120);
});

test("blood loss and active wounds independently reduce endurance", () => {
  const healthy = course();
  const wounded = course();
  const depleted = course();
  wounded.player.health.hit(80);
  depleted.player.blood = 3400;

  const freshDistance = travel(healthy, 520);
  travel(wounded, 520);

  assert.ok(travel(depleted, 520) < freshDistance);
  assert.equal(healthy.player.endurance.collapsed, false);
  assert.equal(wounded.player.endurance.collapsed, true);
});

test("collapse interrupts movement and recovery takes longer with a wound", () => {
  function recover(wound) {
    const game = course();
    const { endurance } = game.player;
    sprintToCollapse(game);

    assert.equal(endurance.pace, "COLLAPSED");

    game.player.health.hit(wound);

    assert.equal(travel(game, 20), 0);

    let ticks = 0;

    while (endurance.collapsed && ticks < 500) {
      game.step();
      ticks++;
    }

    assert.equal(endurance.pace, "RESTING");
    assert.equal(travel(game, 1, false), 1);

    return ticks;
  }

  assert.ok(recover(60) > recover(0));
});

test("a short rest leaves less sprint capacity than a full recovery", () => {
  function secondSprint(restTicks) {
    const game = course();
    travel(game, 600);

    for (let i = 0; i < restTicks; i++) game.step();

    return sprintToCollapse(game);
  }

  assert.ok(secondSprint(120) < secondSprint(1800));
});

test("blocked movement and aiming cost no stamina", () => {
  const game = course();
  game.player.position = { x: 1, y: 14 };

  for (let i = 0; i < 100; i++) {
    game.move(-1, 0, true);
    game.step();
  }

  game.player.target = { x: 2, y: 14 };
  game.move(1, 0, true);
  game.step();

  assert.equal(game.player.endurance.circulation.strain, 0);
  assert.equal(game.player.endurance.pace, "RESTING");
});

test("either shift key toggles sprint without exertion at rest", async (t) => {
  const { Keyboard } = await import("../src/input/Keyboard.ts");
  globalThis.window = {};
  t.after(() => delete globalThis.window);

  for (const code of ["ShiftLeft", "ShiftRight"]) {
    const input = new Keyboard(undefined, false, "relay");
    const { endurance } = input.game.player;
    const press = (code) => window.onkeydown({ code, preventDefault() {} });

    press(code);
    input.step();

    assert.equal(endurance.pace, "RESTING");
    assert.equal(input.game.logs.length, 3);

    press("ArrowRight");
    input.step();

    assert.equal(endurance.pace, "SPRINTING");

    window.onkeyup({ code });

    for (let i = 0; i < 10; i++) input.step();

    assert.equal(endurance.pace, "SPRINTING");

    press(code);

    for (let i = 0; i < 10; i++) input.step();

    assert.equal(endurance.pace, "WALKING");
  }
});

test("the HUD shows activity above pulse without exposing the reserve", async () => {
  const { Hud } = await import("../src/render/Hud.ts");
  const game = course();
  const labels = new Map();

  const context = {
    fillText(text, x, y) {
      labels.set(text, y);
    },
    fillRect() {},
    measureText() {
      return { width: 100 };
    },
  };

  const hud = new Hud({ getContext: () => context });

  sprintToCollapse(game);
  hud.draw(game);

  assert.ok(labels.get("PACE") < labels.get("PULSE"));
  assert.equal(labels.get("COLLAPSED"), labels.get("PACE"));
  assert.equal(labels.has("OXYGEN"), false);
  assert.equal(labels.has("STAMINA"), false);
  assert.equal(labels.has("WINDED"), false);
});
