import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Health } from "../src/game/entities/Health.ts";
import { armor, looseAmmo, rifleMagazine } from "../src/game/items/Item.ts";
import { synthesize } from "../src/audio/Effects.ts";

test("armor retains wear and weight across pack-first removal and re-equipping", () => {
  const g = new Game(undefined, "relay");
  const pos = { x: 11, y: 15 };
  g.player.position = pos;

  assert.ok(!g.hall.at(pos).solid);

  const start = g.inventory.grams;
  g.action("Slash");

  const gear = g.inventory.armor;

  assert.equal(gear.plated, true);
  assert.equal(g.inventory.grams, start + gear.grams);

  gear.condition = 61;
  g.action("Slash");

  assert.deepEqual(g.inventory.ground, pos);
  assert.equal(g.inventory.armor, gear);

  g.action("Slash");

  assert.equal(g.inventory.armor, undefined);
  assert.equal(g.dropsAt(pos)[0].item, gear);

  g.action("Slash");
  g.action("Slash");

  assert.equal(g.inventory.ground, undefined);
  assert.equal(g.inventory.armor.condition, 61);
  assert.equal(g.inventory.grams, start + gear.grams);
});

test("wounds vary by location, projectile and severity, with pain and persistent armor wear", (t) => {
  let roll = 0.5;
  t.mock.method(Math, "random", () => roll);

  const h = new Health(),
    kit = armor(true);
  const [head, torso, stomach, arm] = h.parts;
  const shot = (part, gear, source = "rifle") =>
    h.gunshot(source, gear, part).rate;

  assert.equal(shot(head, kit), 0);
  assert.ok(h.pain > 0 && !h.bleeding);
  assert.ok(kit.condition < 100);

  const wear = kit.condition;

  assert.equal(shot(arm, kit), shot(arm));
  assert.equal(kit.condition, wear);
  assert.ok(shot(head) > shot(arm));
  assert.ok(shot(torso, undefined, "pellet") < shot(torso));
  assert.ok(shot(torso, undefined, "energy") > shot(torso));

  roll = 0.8;

  const reduced = shot(stomach, kit);

  assert.ok(reduced > 0 && reduced < shot(stomach));

  kit.condition = 0;

  assert.equal(shot(torso, kit), shot(torso));

  roll = 0.1;

  assert.ok(shot(stomach) < reduced);
});

test("pile ammo management preserves items, sounds and destination", (t) => {
  const cues = [];
  const g = new Game((cue) => cues.push(cue), "relay");
  const p = g.player.position;
  const mag = rifleMagazine(29);
  g.rifle.magazine = undefined;
  g.items = [mag, looseAmmo(1), g.rifle].map((item) => ({ ...p, item }));
  g.action("KeyG");
  g.action("KeyR");
  g.action("KeyR");

  assert.equal(mag.rounds, 30);
  assert.equal(g.items.length, 2);

  g.action("KeyU");

  assert.equal(g.items.at(-1).item.rounds, 1);

  g.action("ArrowDown");
  t.mock.method(Math, "random", () => 0.1);
  g.action("KeyR");

  assert.equal(g.menu.message, "Unauthorized Magazines Will Void Warranty.");
  assert.equal(g.logEntries[0].message, g.menu.message);

  for (let i = 0; i < 3; i++) {
    assert.equal(g.rifle.magazine, undefined);
    assert.ok(g.items.some((drop) => drop.item === mag));

    g.action("KeyR");
  }

  assert.equal(g.rifle.magazine, mag);
  assert.ok(!g.items.some((drop) => drop.item === mag));

  g.action("KeyU");

  assert.equal(g.items.at(-1).item, mag);
  assert.deepEqual(cues, [
    "roundIn",
    "roundOut",
    "smack",
    "smack",
    "smack",
    "insert",
    "remove",
  ]);

  g.action("KeyP");
  g.action("Enter");

  assert.ok(g.inventory.pack.items.includes(g.rifle));
  assert.ok(!g.inventory.body.items.includes(g.rifle));
  assert.notDeepEqual(synthesize("roundIn"), synthesize("roundOut"));
});

test("pack out of reach cannot receive loot", () => {
  const g = new Game(undefined, "relay");
  g.action("Slash");
  g.player.position = { x: 9, y: 14 };
  g.menu.showPile(g.player.position);
  g.action("KeyP");

  assert.equal(g.menu.destination, "body");
  assert.match(g.menu.message, /out of reach/);
});

test("guard and robot drops retain the fired weapon and use player storage after pickup", async (t) => {
  const { Human } = await import("../src/game/entities/Human.ts");
  const { Sentry } = await import("../src/game/entities/Sentry.ts");

  for (const roll of [0.1, 0.9]) {
    const g = new Game(undefined, "relay");
    const pos = { x: 12, y: 15 };
    const stub = t.mock.method(Math, "random", () => roll);
    const guard = new Human(g.hall, pos, true);
    const gun = guard.inventory.active;

    assert.equal(gun.name, roll < 0.5 ? "3.9 mm rifle" : "Shotgun");
    assert.equal(gun.launcher, undefined);

    gun.spend();
    guard.blood = 0;
    g.humans = [guard];
    g.step();

    const drops = g.dropsAt(pos);

    assert.equal(drops[0].item, gun);
    assert.equal(drops.length, roll < 0.25 ? 2 : 1);

    g.player.position = pos;
    g.action("KeyG");

    if (g.menu.open) {
      g.action("Enter");
      g.action("Escape");
    }

    assert.equal(g.inventory.active, gun);
    assert.ok(gun.equipped);

    if (roll < 0.5) {
      assert.equal(gun.charge, 5);

      g.action("KeyU");

      assert.equal(gun.spares[0].rounds, 5);
    } else assert.equal(gun.tube.rounds, 4);

    const robot = new Sentry({ x: 13, y: 15 }, roll > 0.5);
    g.enemies = [robot];

    assert.ok(g.disable(robot));
    assert.equal(g.dropsAt(robot.position)[0].item, robot.weapon);
    assert.equal(g.dropsAt(robot.position).length, roll < 0.25 ? 2 : 1);

    stub.mock.restore();
  }
});

test("unfired enemy rifles also randomize ammunition in the 50-round magazine", async (t) => {
  const { Sentry } = await import("../src/game/entities/Sentry.ts");
  const game = new Game();
  let roll = 0;

  t.mock.method(Math, "random", () => roll);

  const capacity = 50;
  for (const sample of [0.19, 0.2, 0.99]) {
    roll = sample;

    const enemy = new Sentry({ x: 14, y: 24 });
    game.enemies = [enemy];
    game.disable(enemy);

    assert.equal(enemy.weapon.magazine.capacity, capacity);
    assert.equal(enemy.weapon.charge, 1 + Math.floor(sample * capacity));
  }
});

test("fired rifle drops vary without refilling depleted magazines", async (t) => {
  const { Sentry } = await import("../src/game/entities/Sentry.ts");
  const game = new Game();
  let roll = 0.5;

  t.mock.method(Math, "random", () => roll);

  for (const [shots, sample, expected] of [
    [2, 0, 1],
    [2, 0.5, 25],
    [2, 0.999, 48],
    [51, 0.5, 0],
  ]) {
    roll = 0.5;
    const enemy = new Sentry({ x: 14, y: 24 });
    game.enemies = [enemy];

    for (let i = 0; i < shots; i++) enemy.weapon.spend();

    roll = sample;
    game.disable(enemy);

    assert.equal(enemy.weapon.charge, expected);
  }
});
