import test from "node:test";
import assert from "node:assert/strict";
import { Keyboard } from "../src/input/Keyboard.ts";

function controls(t) {
  globalThis.window = {};
  t.after(() => delete globalThis.window);
  const input = new Keyboard();
  input.game.enemies = [];
  const down = (code) => window.onkeydown({ code, preventDefault() {} });
  const up = (code) => window.onkeyup({ code });
  return { input, game: input.game, down, up };
}

test("taps move on press and charge only the remaining stride on release", (t) => {
  const { input, game, down, up } = controls(t);
  game.player.health.hit(20);
  down("ArrowRight");
  assert.equal(game.player.position.x, 9);
  assert.equal(game.tick, 0);
  input.step();
  input.step();
  up("ArrowRight");
  assert.equal(game.tick, 7);
  assert.equal(game.player.blood, 4993);

  for (let i = 0; i < 2; i++) {
    down("ArrowRight");
    up("ArrowRight");
  }
  assert.equal(game.player.position.x, 11);
  assert.equal(game.tick, 21);
  assert.equal(game.player.blood, 4979);
});

test("hold repeats in real time and releasing a hold does not rush the clock", (t) => {
  const { input, game, down, up } = controls(t);
  down("ArrowRight");
  for (let i = 0; i < 16; i++) input.step();
  assert.equal(game.player.position.x, 11);
  up("ArrowRight");
  assert.equal(game.tick, 16);
  down("ArrowLeft");
  assert.equal(game.player.position.x, 10);
  up("ArrowLeft");
  assert.equal(game.tick, 27);
});

test("blocked taps and cursor input cost no time", (t) => {
  const { game, down, up } = controls(t);
  game.player.position = { x: 1, y: 14 };
  down("ArrowLeft");
  up("ArrowLeft");
  game.player.target = { x: 8, y: 14 };
  down("ArrowRight");
  up("ArrowRight");
  assert.equal(game.tick, 0);
  assert.equal(game.player.target.x, 9);
});

test("diagonal and sprint taps use the same travel cost as held steps", (t) => {
  const { game, down, up } = controls(t);
  down("Numpad9");
  up("Numpad9");
  assert.equal(game.tick, 10);
  down("ShiftRight");
  down("ArrowRight");
  up("ArrowRight");
  assert.equal(game.tick, 13);
});

test("wait keys each advance one second in place with bleeding and rest", (t) => {
  const { game, down, up } = controls(t);
  game.player.health.hit(40);
  for (const key of ["Space", "Numpad5"]) {
    down(key);
    up(key);
  }
  assert.equal(game.tick, 40);
  assert.equal(game.player.blood, 4920);
  assert.equal(game.player.endurance.pace, "RESTING");
  assert.deepEqual(game.player.position, { x: 8, y: 14 });
});

test("shift persists between taps and free aim leaves the selection alone", (t) => {
  const { game, down, up } = controls(t);
  down("ShiftLeft");
  up("ShiftLeft");
  down("ArrowRight");
  up("ArrowRight");
  assert.equal(game.tick, 4);
  game.player.target = { ...game.player.position };
  down("ShiftLeft");
  up("ShiftLeft");
  assert.equal(game.sprintSelected, true);
});
