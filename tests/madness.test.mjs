import { Hud } from "../src/render/Hud.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Zombie } from "../src/game/entities/Zombie.ts";
import { Weapon } from "../src/game/items/Weapon.ts";
import { weapons } from "../src/game/items/weaponCatalog.ts";
import { splatter } from "../src/world/Fluids.ts";
import { same } from "../src/world/geometry.ts";

const club = () => new Game(undefined, "club");
const find = (g, name) => g.humans.find((h) => h.name === name);

test("the loop connects the side rooms and booth, and only the DJ's death unlocks extraction", () => {
  const g = club();

  for (const h of g.humans) assert.ok(!g.hall.at(h.position).blocked);

  const seen = new Set([g.hall.at(g.player.position)]);

  for (const { x, y } of seen)
    for (const [dx, dy] of [
      [0, 1],
      [0, -1],
      [-1, 0],
      [1, 0],
    ]) {
      const t = g.hall.at({ x: x + dx, y: y + dy });
      if (!t.blocked || t.object?.definition.door) seen.add(t);
    }

  for (const h of g.humans) assert.ok(seen.has(g.hall.at(h.position)));

  for (const y of [7, 37])
    for (let x = 16; x <= 46; x++)
      assert.equal(g.hall.at({ x, y }).blocked, false);

  for (const x of [16, 46])
    for (let y = 7; y <= 37; y++)
      assert.equal(g.hall.at({ x, y }).blocked, false);

  g.player.position = { x: 53, y: 24 };
  g.move(1, 0);

  assert.equal(g.end, "");

  const dj = find(g, "DJ");

  assert.equal(dj.state, "mixing");

  const listener = { x: 20, y: 17 };
  const music = g.acoustics.musicAt(listener);
  assert.ok(music > 0);

  dj.blood = 0;
  g.step();

  assert.ok(g.madness);
  assert.equal(g.acoustics.musicAt(listener), music);
  assert.equal(g.humans.length, 19);
  assert.ok(g.humans.every((h) => h instanceof Zombie && h.hostile));

  const ambush = g.humans.filter(
    (h) => h.position.x >= 52 && Math.abs(h.position.y - 24) <= 2,
  );
  assert.equal(ambush.length, 5);
  assert.ok(
    ambush.every((h) => !h.inventory.active && !same(h.position, g.hall.exit)),
  );
  assert.equal(new Set(ambush.map((h) => g.hall.at(h.position))).size, 5);

  // clear the ambush before walking back to the airlock.
  for (const zombie of ambush) zombie.damage(115);

  while (g.player.endurance.moving) g.step();

  g.move(-1, 0);

  while (g.player.endurance.moving) g.step();

  g.move(1, 0);

  assert.equal(g.end, "EXTRACTED");
});

test("only living guards keep their guns when madness starts", () => {
  const g = club();
  const [guard, looted] = g.humans.filter((h) => h.name === "Guard");
  const survivor = g.humans.find(
    (h) => h.name === "Guard" && h !== guard && h !== looted,
  );
  const carried = survivor.inventory.active;
  const gun = guard.inventory.active;
  const taken = looted.inventory.active;
  const dancer = find(g, "Dancer");

  guard.blood = 0;
  looted.blood = 0;
  dancer.blood = 0;
  g.step();

  assert.equal(g.corpses.length, 3);

  g.items = g.items.filter((d) => d.item !== taken);
  g.inventory.body.add(taken);
  g.inventory.body.remove(taken);
  g.items.push({ ...looted.position, item: taken });
  g.items.push({ ...dancer.position, item: g.rifle });
  find(g, "DJ").blood = 0;
  g.step();

  assert.equal(g.corpses.length, 0);

  const risen = (h) => g.humans.find((z) => same(z.position, h.position));

  assert.equal(risen(survivor).inventory.active, carried);
  assert.equal(risen(guard).inventory.active, undefined);
  assert.ok(g.items.some((d) => d.item === gun));
  assert.ok(g.items.some((d) => d.item === taken));
  assert.equal(risen(looted).inventory.active, undefined);
  assert.equal(risen(dancer).inventory.active, undefined);
  assert.ok(g.items.some((d) => d.item === g.rifle));
});

test("everyone rises unarmed if the last guard dies alongside the DJ", () => {
  const g = club();
  const guards = g.humans.filter((h) => h.name === "Guard");
  const guns = guards.map((guard) => guard.inventory.active);
  const count = g.humans.length;

  for (const human of g.humans) {
    if (human !== guards[0] && human.name !== "DJ") human.blood = 0;
  }

  g.step();

  for (const human of g.humans) human.blood = 0;

  g.step();

  assert.ok(g.madness);
  assert.equal(g.humans.length, count + 5);
  assert.ok(g.humans.every((z) => !z.inventory.active));

  for (const gun of guns)
    assert.equal(g.items.filter((drop) => drop.item === gun).length, 1);
});

test("blasts destroy nearby bodies, including already dead dancers and the DJ", () => {
  const g = club();
  const dancer = find(g, "Dancer");
  dancer.blood = 0;
  g.step();
  g.explosions.queue(g.tick, dancer.position);
  g.explosions.queue(g.tick, find(g, "DJ").position);
  g.step();

  assert.ok(g.madness);
  assert.equal(g.corpses.length, 0);
  assert.equal(g.humans.length, 17);
  assert.ok(g.hall.at(dancer.position).amount("blood") >= 24);
  assert.ok(g.hall.at({ x: 26, y: 23 }).amount("blood") > 0);
});

test("zombies take structural damage, shed ichor on hits and leave no body", (t) => {
  const g = club();
  const z = new Zombie(g, { x: 13, y: 24 });
  g.humans = [z];
  g.inventory.body.add(g.rifle);
  t.mock.method(Math, "random", () => 0);
  g.player.target = { ...z.position };
  g.action("KeyF");
  g.step();

  assert.ok(!z.dead);
  assert.equal(z.leakRate, 0);
  assert.equal(z.blood, 5000);
  assert.ok(g.hall.at({ x: 13, y: 24 }).amount("ichor") > 0);

  z.receiveHit("rifle");
  z.receiveHit("rifle");

  assert.ok(!z.dead);

  z.receiveHit("rifle");
  g.step();

  assert.equal(g.humans.length, 0);
  assert.equal(g.corpses.length, 0);
  assert.ok(g.hall.at(z.position).amount("ichor") >= 24);
});

test("armed zombies can fire short automatic strings and unarmed ones chase through doors", (t) => {
  const g = club();
  const z = new Zombie(g, { x: 15, y: 24 }, g.rifle);
  g.humans = [z];

  assert.equal(z.aggression, 10);

  // fail the first roll, then start a burst and miss with each shot.
  const rolls = [0.01, 0, 0.25];
  t.mock.method(Math, "random", () => rolls.shift() ?? 0.8);

  const rounds = g.rifle.charge;

  for (let i = 0; i < 23; i++) g.step();
  assert.equal(g.rifle.charge, rounds);

  g.step();
  assert.equal(g.rifle.charge, rounds - 1);

  for (let i = 0; i < 6; i++) g.step();
  assert.equal(g.rifle.charge, rounds - 4);

  const walker = new Zombie(g, { x: 19, y: 24 });
  g.humans = [walker];

  for (let i = 0; i < 70; i++) g.step();

  assert.ok(g.hall.at({ x: 18, y: 24 }).object.open);
  assert.ok(walker.position.x <= 14);
});

test("splatter follows the impact direction, extends with caliber and stops at walls", (t) => {
  const g = club();
  t.mock.method(Math, "random", () => 0.2);

  const dirty = new Weapon(weapons.dirty, g.inventory.body);
  const standard = new Weapon(weapons.standard, g.inventory.body);

  for (const [y, w] of [
    [22, dirty],
    [26, standard],
  ]) {
    splatter(g.hall, { x: 24, y }, { x: 27, y }, "blood", w.splatterRange);

    assert.equal(g.hall.at({ x: 26, y }).amount("blood"), 0);
  }

  assert.ok(g.hall.at({ x: 31, y: 22 }).amount("blood") > 0);
  assert.equal(g.hall.at({ x: 31, y: 26 }).amount("blood"), 0);

  splatter(
    g.hall,
    { x: 14, y: 24 },
    { x: 17, y: 24 },
    "blood",
    dirty.splatterRange,
  );

  assert.equal(g.hall.at({ x: 19, y: 24 }).amount("blood"), 0);
});

test("walking while wounded leaves intermittent drops", () => {
  const g = club();
  g.player.health.hit(12);

  for (let i = 0; i < 5; i++) {
    g.move(1, 0);

    while (g.player.endurance.moving) g.step();
  }

  const stains = g.hall.tiles.filter((t) => t.amount("blood") > 0);

  assert.ok(stains.length >= 1 && stains.length < 5);
});

test("club HUD changes objectives and auto-targets the DJ", () => {
  const g = club();
  const dj = find(g, "DJ");
  g.player.position = { x: 31, y: 14 };
  g.refreshSight();
  g.inventory.body.add(g.rifle);
  g.action("KeyF");

  assert.deepEqual(g.player.target, dj.position);

  const labels = [];

  const hud = new Hud({
    getContext: () => ({
      fillRect() {},
      measureText: () => ({ width: 0 }),
      fillText: (s) => labels.push(s),
    }),
  });

  hud.draw(g);

  assert.ok(labels.includes("KILL DJ [J] NORTH"));

  dj.blood = 0;
  g.step();
  hud.draw(g);

  assert.ok(labels.includes("MADNESS MODE"));
  assert.ok(labels.includes("EXIT EAST >"));
});

test("ordinary zombies walk at half player speed and finish moving before striking", () => {
  const g = club();
  const walker = new Zombie(g, { x: 14, y: 24 });
  g.humans = [walker];

  for (const load of [1, 1.2]) {
    const playerSpeed = g.player.endurance.speed(false, load);

    assert.equal(walker.endurance.speed(false, load), playerSpeed / 2);
  }

  g.tick = 100;
  g.step();

  assert.equal(walker.position.x, 13);

  const pace = walker.endurance.speed(false, walker.inventory.loadFactor);
  const strideTicks = Math.ceil(20 / pace);

  for (let i = 1; i < strideTicks; i++) g.step();

  assert.equal(g.player.blood, 5000);

  g.step();

  assert.ok(g.player.blood < 5000);
});
