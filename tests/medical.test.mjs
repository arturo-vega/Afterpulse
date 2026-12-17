import { medicine } from "../src/game/items/Item.ts";
import { Human } from "../src/game/entities/Human.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { MedicalView } from "../src/render/MedicalView.ts";

function setup() {
  const game = new Game(undefined, "relay");
  game.enemies = [];
  game.humans = [];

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

test("quick bandage suppresses the worst bleed and never restores blood", () => {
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
  assert.ok(health.pain > 0);

  step(1);

  assert.equal(player.wound, 0);

  health.breakBandages(1);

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

  assert.ok(labels.includes("BANDAGED"));
  assert.ok(labels.includes("SEAL PATCH    x2"));

  game.action("Enter");

  assert.equal(game.medical.treatment, 0);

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

test("only sustained sprinting risks a bandage and a hit interrupts care", (t) => {
  const { game, player, health, parts, step } = setup();
  t.mock.method(Math, "random", () => 0);
  health.hit(50, parts[0]);
  game.action("KeyB");
  step(20);
  const run = (ticks) => {
    for (let i = 0; i < ticks; i++) {
      if (!player.endurance.moving) player.endurance.stride(true, 1);
      step(1);
    }
  };

  run(99);
  assert.equal(player.wound, 0);

  run(1);
  assert.equal(player.wound, 50);

  health.hit(20, parts[3]);

  assert.equal(player.wound, 70);

  game.action("KeyM");
  game.action("Enter");

  assert.equal(game.medical.treatment, 0);

  game.action("Enter");
  step(10);
  health.hit(20, parts[3]);
  step(30);

  assert.equal(player.patches, 2);
  assert.equal(player.wound, 90);
});

test("Nu-Flesh allows movement after application and heals after 90 seconds without a pain spike", () => {
  const { game, health, player, parts, step } = setup();
  player.inventory.body.add(medicine("Nu-Flesh"));
  health.hit(20, parts[3]);
  game.action("KeyM");
  game.action("Enter");

  assert.equal(game.medical.treatment, 0);

  game.action("Enter");
  step(40);

  assert.equal(parts[3].status, "SEALED");

  health.breakBandages(1);

  assert.equal(health.bleeding, 0);
  assert.equal(health.injury, 20);

  game.action("Enter");
  game.action("Enter");
  step(40);

  assert.equal(health.care, undefined);
  assert.equal(health.regrowth.ticks, 1760);
  assert.equal(health.injury, 20);

  game.action("Escape");
  game.move(1, 0);

  assert.equal(player.position.x, 9);

  step(1759);

  assert.equal(health.injury, 20);
  assert.ok(health.effectivePain < 20);

  const pain = health.effectivePain;
  step(1);

  assert.equal(health.injury, 0);
  assert.equal(health.regrowth, undefined);
  assert.ok(health.effectivePain <= pain);

  step(200);

  assert.equal(health.pain, 0);
});

test("Re-Blood continues outside medical and caps at full blood", () => {
  const { game, player, step } = setup();
  player.blood = 4500;
  player.inventory.body.add(medicine("Re-Blood"));
  game.action("KeyM");
  game.action("Enter");
  game.action("Enter");
  game.action("Escape");
  step(50);

  assert.ok(player.blood > 4500 && player.blood < 5000);

  step(350);

  assert.equal(player.blood, 5000);
  assert.equal(player.health.infusion, 0);
});

test("severe pain can interrupt activity, medical access remains and relief allows recovery", (t) => {
  const { game, health, player, step } = setup();
  player.inventory.body.add(medicine("Painkillers"));
  t.mock.method(Math, "random", () => 0);
  health.pain = 85;
  step(1);

  assert.ok(player.endurance.collapsed);

  game.move(1, 0);

  assert.equal(player.position.x, 8);

  game.action("KeyM");
  game.action("Enter");
  game.action("Enter");
  step(1);

  assert.ok(player.endurance.collapsed);

  step(75);

  assert.ok(!player.endurance.collapsed);
  assert.ok(health.effectivePain < health.pain);

  step(900);

  assert.equal(health.painkillers.length, 0);
});

test("stimulants boost readiness and pulse, and overlapping excess medication can be fatal", (t) => {
  t.mock.method(Math, "random", () => 0.9);

  for (const [name, uses] of [
    ["Painkillers", 3],
    ["Stimpack", 2],
  ]) {
    const { game, player, step } = setup();
    const h = player.health;
    h.pain = 50;
    if (name === "Stimpack") player.blood = 3900;

    const before = player.readiness;
    game.action("KeyM");

    for (let i = 0; i < uses; i++) {
      player.inventory.body.add(medicine(name));
      game.action("Enter");
      game.action("Enter");

      if (!i) {
        assert.equal(h.overdose, false);
        assert.equal(player.readiness, before);

        step(100);

        if (name === "Stimpack") assert.ok(player.readiness > before);
        else assert.equal(player.readiness, before);

        assert.ok(h.effectivePain < 50);
      }
    }

    assert.equal(h.overdose, false);

    step(name === "Stimpack" ? 60 : 100);

    assert.ok(h.overdose);

    if (name === "Stimpack") assert.ok(player.pulse > 200);

    step(125);

    assert.ok(player.dead);
    assert.equal(game.end, "SIGNAL LOST");
  }
});

test("a collapsed guard loses lock, can still be manually targeted and recovers after bandaging", (t) => {
  const { game, player, step } = setup();
  const guard = new Human(game.hall, { x: 10, y: 14 }, true);
  game.humans = [guard];
  game.action("KeyG");
  game.action("KeyF");

  assert.equal(game.targeting.tracking, true);

  t.mock.method(Math, "random", () => 0.5);
  guard.health.gunshot("rifle", undefined, guard.health.parts[1]);
  guard.health.gunshot("rifle", undefined, guard.health.parts[1]);
  guard.health.hit(5, guard.health.parts[1], 50);
  step(1);

  assert.ok(guard.endurance.collapsed);
  assert.equal(guard.health.care, undefined);

  step(15);

  assert.ok(guard.health.care);
  assert.equal(game.targeting.tracking, false);

  game.targeting.select();

  assert.deepEqual(player.target, player.position);

  game.move(1, 0, true);
  game.move(1, 0, true);

  assert.deepEqual(player.target, guard.position);
  assert.equal(game.targeting.tracking, false);

  step(20);

  assert.equal(guard.wound, 0);

  step(170);

  assert.ok(!guard.endurance.collapsed);

  game.targeting.select();

  assert.equal(game.targeting.tracking, true);
});

test("an upright human waits to lose sight before starting care and stops if combat resumes", (t) => {
  t.mock.method(Math, "random", () => 0.2);

  const { game, step } = setup();
  const human = new Human(game.hall, { x: 9, y: 14 }, true);
  game.humans = [human];
  human.health.hit(8);
  step(1);

  assert.equal(human.health.care, undefined);

  game.player.position = { x: 43, y: 14 };
  step(15);

  assert.ok(human.health.care);

  game.player.position = { x: 8, y: 14 };
  step(1);

  assert.equal(human.health.care, undefined);

  game.player.position = { x: 43, y: 14 };
  step(36);

  assert.equal(human.wound, 0);
});

test("wound selection opens only usable treatments and legacy item keys do nothing", () => {
  const { game, health, parts, player } = setup();
  player.inventory.body.add(medicine("Painkillers"));
  player.inventory.body.add(medicine("Nu-Flesh"));
  player.inventory.body.add(medicine("Re-Blood"));
  health.hit(20, parts[1]);
  game.action("KeyM");

  for (const key of ["KeyF", "KeyR", "KeyP", "KeyT"]) game.action(key);

  assert.equal(health.care, undefined);
  assert.equal(health.painkillers.length, 0);
  assert.equal(health.infusion, 0);

  game.action("Enter");

  assert.deepEqual(
    game.medical.options.map((o) => o.name),
    ["Seal Patch", "Nu-Flesh", "Painkillers", "Bandage"],
  );

  game.action("ArrowDown");
  game.action("Escape");

  assert.equal(game.medical.index, 1);
  assert.equal(game.medical.treatment, undefined);

  game.action("Enter");
  game.action("ArrowDown");
  game.action("Enter");

  assert.equal(health.care.label, "REGROWING");
  assert.equal(health.care.part, parts[1]);
});

test("pain affects aim only when a flinch occurs for players and guards", (t) => {
  const { game, player } = setup();
  const guard = new Human(game.hall, { x: 8, y: 14 }, true);
  let roll = 0.9;
  t.mock.method(Math, "random", () => roll);

  for (const actor of [player, guard]) {
    actor.target = { x: 16, y: 14 };

    for (let i = 0; i < 60; i++) actor.step();

    const ready = actor.readiness;
    const accuracy = actor.accuracy;
    const spread = actor.spread;

    actor.health.pain = 75;
    actor.step();

    assert.equal(actor.readiness, ready);
    assert.equal(actor.accuracy, accuracy);

    roll = 0;
    actor.step();

    assert.ok(actor.health.flinchTicks);
    assert.equal(actor.readiness, ready - 30);
    assert.ok(actor.accuracy < accuracy);
    assert.ok(actor.spread > spread);

    roll = 0.9;

    for (let i = 0; i < 10; i++) actor.step();
    assert.equal(actor.readiness, ready - 15);

    for (let i = 0; i < 10; i++) actor.step();

    assert.ok(actor.health.effectivePain > 70);
    assert.equal(actor.readiness, ready);
    assert.equal(actor.accuracy, accuracy);
  }
});

test("pain flinches are brief, more likely at high pain and cannot cause collapse below 80", (t) => {
  const { game, player, health, parts, step } = setup();
  t.mock.method(Math, "random", () => 0.01);
  health.hit(10, parts[1]);

  assert.ok(health.flinchTicks);

  step(21);

  assert.equal(health.flinchTicks, 0);

  health.pain = 79;
  game.step();

  assert.ok(health.flinchTicks);
  assert.equal(player.endurance.collapsed, false);

  health.pain = 85;
  game.step();

  assert.equal(player.endurance.collapsed, false);

  step(20);

  assert.equal(player.endurance.collapsed, true);
});

test("sealed injuries keep hurting but an empty reserve at normal pulse cannot drop the player", () => {
  const { game, health, parts, step, player } = setup();
  health.hit(100, parts[2]);
  game.action("KeyM");
  game.action("Enter");
  game.action("Enter");
  game.action("Escape");
  step(800);

  assert.ok(health.effectivePain > 0);

  player.inventory.body.add(medicine("Stimpack"));
  player.inventory.body.add(medicine("Painkillers"));
  health.use("Painkillers", player.inventory, parts[2]);
  health.use("Stimpack", player.inventory, parts[2]);
  step(100);

  assert.equal(health.effectivePain, 0);

  player.endurance.reserve = 0;
  game.move(1, 0, true);
  game.step();

  assert.ok(player.pulse < 130);
  assert.equal(player.endurance.collapsed, false);
});

test("guards lose more blood on impact but share wound and bandage rules", (t) => {
  const { game, player, step } = setup();
  const guard = new Human(game.hall, { x: 41, y: 14 }, true);
  game.humans = [guard];

  let roll = 0.8;
  t.mock.method(Math, "random", () => roll);

  for (const actor of [player, guard]) actor.receiveHit("rifle");

  assert.ok(guard.blood < player.blood);
  assert.equal(guard.health.pain, player.health.pain);
  assert.equal(guard.wound, player.wound);

  step(15);

  assert.equal(guard.health.care, undefined);

  roll = 0.4;
  step(30);
  game.action("KeyB");

  assert.equal(guard.health.care.ticks, 20);
  assert.equal(guard.health.care.ticks, player.health.care.ticks);

  step(19);

  assert.ok(guard.wound && player.wound);

  step(1);

  assert.equal(guard.wound + player.wound, 0);
});

test("medicine strength rises and fades smoothly across the full duration", () => {
  for (const [name, onset, fade, duration] of [
    ["Painkillers", 100, 240, 900],
    ["Stimpack", 60, 160, 600],
  ]) {
    const { health, player, parts, step } = setup();
    player.inventory.body.add(medicine(name));
    health.use(name, player.inventory, parts[1]);

    const effect = () =>
      name === "Painkillers" ? health.painkillerEffect : health.stimEffect;

    assert.equal(effect(), 0);

    step(onset / 2);

    assert.equal(effect(), 0.5);

    step(onset / 2);

    assert.equal(effect(), 1);

    step(duration - onset - fade / 2);

    assert.equal(effect(), 0.5);

    step(fade / 2);

    assert.equal(effect(), 0);
  }
});

test("solid unarmored hits are more consequential for guards and civilians", (t) => {
  const { game, player } = setup();
  const guard = new Human(game.hall, { x: 10, y: 14 }, true);
  const civilian = new Human(game.hall, { x: 11, y: 14 });
  t.mock.method(Math, "random", () => 0.25);

  for (const actor of [player, guard, civilian]) actor.receiveHit("rifle");

  assert.ok(civilian.dead);
  assert.ok(!guard.dead);

  guard.receiveHit("rifle");
  player.receiveHit("rifle");

  assert.ok(guard.dead);
  assert.ok(!player.dead);
});

test("Nu-Flesh does not repair later injuries to the same part", () => {
  const { game, health, player, parts, step } = setup();
  const part = parts[3];
  player.inventory.body.add(medicine("Nu-Flesh"));
  health.hit(25, part);
  health.use("Nu-Flesh", player.inventory, part);
  step(40);

  assert.equal(health.bleeding, 0);

  health.hit(12, part);
  health.start(part, true, player.inventory);
  step(1760);

  assert.equal(health.injury, 12);
  assert.equal(part.status, "SEALED");
});

test("heavy walking and interrupted sprints leave bandages intact", (t) => {
  const { game, player, health, parts, step } = setup();
  t.mock.method(Math, "random", () => 0);
  health.hit(5, parts[2], 0);
  game.action("KeyB");
  step(20);
  player.inventory.packGrams = 18000;

  for (let i = 0; i < 30; i++) {
    game.move(i % 2 ? -1 : 1, 0, i % 2 === 0);
    step(12);
  }

  assert.equal(player.wound, 0);
  assert.ok(parts[2].bandage);
});

test("a new injury bleeds separately and a gunshot can dislodge only one dressing", (t) => {
  const { health, parts } = setup();
  let roll = 0.03;
  t.mock.method(Math, "random", () => roll);

  for (const part of parts.slice(0, 2)) {
    health.hit(20, part, 0);
    part.bandage = true;
  }

  health.hit(3, parts[0], 0);
  assert.equal(health.bleeding, 3);

  const hit = health.gunshot("rifle", undefined, parts[0]);
  assert.equal(health.bleeding, 3 + hit.rate);
  assert.ok(parts[0].bandage);

  roll = 0;
  health.gunshot("rifle", undefined, parts[2]);

  assert.equal(parts.filter((part) => part.bandage).length, 1);
  assert.equal(parts[0].bleeding, 23 + hit.rate);
});

test("falling checks bandages once and staying down does not keep breaking them", (t) => {
  const { player, health, parts, step } = setup();
  t.mock.method(Math, "random", () => 0);

  for (const part of parts.slice(0, 2)) {
    health.hit(5, part, 0);
    part.bandage = true;
  }

  player.blood = 2900;
  step(1);

  assert.ok(player.endurance.collapsed);
  assert.equal(player.wound, 5);

  step(60);
  assert.equal(player.wound, 5);
});
