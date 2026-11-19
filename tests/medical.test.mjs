import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { MedicalView } from "../src/render/MedicalView.ts";

function setup() {
  const game = new Game();
  game.enemies = [];
  const { player } = game;
  const { health } = player;
  return {
    game,
    player,
    health,
    parts: health.parts,
    step(n) {
      for (let i = 0; i < n; i++) game.step();
    },
  };
}

test("quick bandage temporarily suppresses the worst bleed and never restores blood", () => {
  const { game, player, health, parts, step } = setup();
  const accuracy = player.accuracy;
  health.hit(50, parts[2]);
  assert.ok(player.accuracy < accuracy);
  const injured = player.accuracy;
  game.action("KeyB");
  step(20);
  assert.equal(player.wound, 0);
  assert.equal(player.patches, 2);
  assert.equal(health.injury, 50);
  assert.ok(player.accuracy < injured);
  const blood = player.blood;
  step(1199);
  assert.equal(player.blood, blood);
  assert.equal(health.pain, 0);
  step(1);
  assert.equal(player.wound, 50);
  game.action("KeyB");
  step(20);
  assert.equal(player.wound, 0);
});

test("medical menu treats one selected wound while time continues", () => {
  const { game, player, health, parts, step } = setup();
  health.hit(30, parts[1]);
  health.hit(70, parts[2]);
  game.action("KeyB");
  step(20);
  assert.equal(player.wound, 30);
  game.action("KeyM");
  game.move(1, 0);
  assert.equal(player.position.x, 8);
  assert.equal(game.medical.index, 1);
  game.action("ArrowDown");
  const labels = [];
  new MedicalView({
    getContext: () => ({
      fillRect() {},
      fillText(s) {
        labels.push(s);
      },
    }),
  }).draw(game);
  for (const part of parts) assert.ok(labels.includes(part.name));
  assert.ok(labels.includes("BANDAGED  60 S"));
  assert.ok(labels.includes("SEAL PATCH    x2"));
  game.action("Enter");
  const before = player.blood;
  step(40);
  assert.equal(player.blood, before - 60);
  assert.equal(player.patches, 1);
  assert.equal(parts[2].rate, 0);
  assert.equal(player.wound, 30);
  game.action("ArrowUp");
  game.action("KeyB");
  step(20);
  assert.equal(player.wound, 0);
  game.action("Escape");
  assert.equal(game.medical.open, false);
});

test("sprinting and impacts can break bandages and a hit interrupts care", (t) => {
  const { game, player, health, parts, step } = setup();
  t.mock.method(Math, "random", () => 0);
  health.hit(50, parts[0]);
  game.action("KeyB");
  step(20);
  game.move(1, 0, true);
  assert.equal(player.wound, 50);
  game.action("KeyB");
  step(20);
  health.hit(20, parts[3]);
  assert.equal(player.wound, 70);
  game.action("KeyM");
  game.action("Enter");
  step(10);
  health.hit(20, parts[3]);
  step(30);
  assert.equal(player.patches, 2);
  assert.equal(player.wound, 90);
});
