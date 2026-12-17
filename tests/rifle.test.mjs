import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Container } from "../src/inventory/Container.ts";
import { fit, manageAmmo } from "../src/game/items/Ammo.ts";
import { looseAmmo, rifleMagazine } from "../src/game/items/Item.ts";

function start() {
  const g = new Game(undefined, "relay");
  g.enemies = [];
  g.humans = [];
  g.player.position = { x: 9, y: 14 };
  g.action("KeyG");
  g.player.position = { x: 10, y: 14 };
  g.action("KeyG");

  return g;
}

test("auto taps fire once and cost more aim than semi, less than a two-round burst", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const losses = [];

  for (const [index, count] of [1, 2, 1].entries()) {
    const g = start();

    for (let i = 0; i < index; i++) g.action("KeyV");

    g.player.target = { x: 12, y: 14 };
    g.player.focus = 300;

    const before = g.player.accuracy;
    const grams = g.inventory.grams;
    g.action("KeyF");

    assert.equal(g.rifle.magazine.rounds, 50 - count);
    assert.equal(g.inventory.grams, grams - count * 10);

    losses.push(before - g.player.accuracy);
    g.action("KeyF");

    assert.equal(g.rifle.magazine.rounds, 50 - count);
  }

  assert.ok(losses[0] <= 4 && losses[0] < losses[2] && losses[2] < losses[1]);
});

test("a short volley spends only the remaining rounds and keeps the last aim point", (t) => {
  t.mock.method(Math, "random", () => 0);

  const g = start();
  g.enemies = new Game(undefined, "relay").enemies.slice(0, 1);
  g.action("KeyV");
  g.action("KeyV");
  g.rifle.magazine.rounds = 2;
  g.pressTrigger();

  assert.equal(g.triggerHeld, false);

  g.pressTrigger();

  for (let i = 0; i < 4; i++) g.step();

  assert.equal(g.rifle.magazine.rounds, 0);
  assert.equal(g.rifle.chambered, false);
  assert.equal(g.flights.length, 3);
  assert.equal(g.enemies.length, 1);
  assert.equal(g.impact, undefined);

  const [first, second] = g.flights;

  assert.equal(g.enemies.length, 1);
  assert.equal(first.frame(g.tick).impact, false);

  g.step();

  assert.equal(g.enemies.length, 0);

  assert.deepEqual(first.frame(g.tick), {
    point: { x: 25, y: 14 },
    impact: true,
  });

  assert.deepEqual(g.player.target, { x: 25, y: 14 });
  assert.equal(g.triggerHeld, false);
  assert.equal(g.impact.message, "Sentry disabled.");

  for (let i = 0; i < 9; i++) g.step();

  assert.deepEqual(second.frame(g.tick), {
    point: { x: 54, y: 14 },
    impact: true,
  });
});

test("inventory U and R transfer rounds between sizes without changing carried mass", (t) => {
  const g = start();
  // exercise a transfer between different sizes with space in the spare.
  g.rifle.magazine = rifleMagazine(30);
  g.rifle.spares[0].rounds = 20;

  const mass = g.inventory.grams;
  const body = g.inventory.body;
  const spare = g.rifle.spares[0];
  const magazine = g.rifle.magazine;
  g.action("KeyI");
  g.menu.index = body.items.indexOf(g.rifle);
  g.action("KeyU");

  assert.equal(g.rifle.magazine, undefined);
  assert.equal(body.items.at(-1), magazine);
  assert.equal(magazine.rounds, 30);
  assert.equal(g.inventory.grams, mass);

  const volume = body.volume;
  g.menu.index = body.items.indexOf(magazine);

  for (let i = 1; i <= 30; i++) {
    g.action("KeyU");

    assert.equal(magazine.rounds, 30 - i);
    assert.equal(body.items.at(-1).rounds, i);
    assert.equal(g.inventory.grams, mass);
  }

  g.menu.index = body.items.indexOf(spare);

  for (let i = 1; i <= 30; i++) {
    g.action("KeyR");

    assert.equal(spare.rounds, 20 + i);
    assert.equal(g.inventory.grams, mass);
  }

  assert.equal(body.volume, volume);
  assert.ok(!body.items.some((item) => item.kind === "ammo"));

  g.action("Escape");
  t.mock.method(Math, "random", () => 0.1);
  g.action("KeyR");

  assert.equal(g.notice.message, "Unauthorized Magazines Will Void Warranty.");

  for (let i = 0; i < 3; i++) g.action("KeyR");

  assert.equal(g.rifle.magazine, spare);
  assert.equal(g.rifle.spares[0].rounds, 0);
  assert.equal(g.inventory.grams, mass);
});

test("inventory rejects energy cells, including fitted ones", () => {
  const g = new Game(undefined, "relay");
  g.action("KeyG");
  g.action("KeyI");

  for (const index of [0, 3]) {
    g.menu.index = index;

    for (const key of ["KeyU", "KeyR"]) {
      g.action(key);

      assert.match(g.menu.message, /Energy/);
    }
  }

  assert.equal(g.caster.charge, 6);
  assert.equal(g.caster.cells[0].rounds, 6);
});

test("unloading into full storage is atomic and partial fills leave loose rounds", () => {
  const c = new Container(550, 550);
  const mag = rifleMagazine(50);
  c.add(mag);

  assert.match(manageAmmo(c, mag, true), /volume/);
  assert.equal(mag.rounds, 50);
  assert.equal(c.items.length, 1);

  const g = start();
  const loose = looseAmmo(10);
  g.inventory.body.add(loose);

  const spare = g.rifle.spares[0];
  spare.rounds = 47;

  for (let i = 0; i < 4; i++) manageAmmo(g.inventory.body, spare, false);

  assert.equal(loose.rounds, 7);
  assert.equal(spare.rounds, 50);
});

test("cycling weapons preserves separate modes, magazine state and energy charge", () => {
  const g = start();
  g.player.position = { x: 8, y: 14 };
  g.action("KeyG");

  assert.equal(g.inventory.active, g.caster);

  g.action("KeyQ");
  g.action("KeyV");
  g.action("KeyU");

  assert.equal(g.rifle.magazine, undefined);

  g.action("KeyQ");

  assert.equal(g.inventory.active, g.caster);
  assert.equal(g.caster.charge, 6);

  g.action("KeyQ");

  assert.equal(g.inventory.active.mode, "burst");

  g.action("KeyR");

  assert.equal(g.rifle.magazine.rounds, 50);
});

test("movement and sustained strain limit aim even with full focus", () => {
  function run(sprint) {
    const g = start();
    let dx = 1;

    for (let i = 0; i < 360; i++) {
      if (g.player.position.x >= 26) dx = -1;
      if (g.player.position.x <= 8) dx = 1;

      g.move(dx, 0, sprint);
      g.step();
    }

    g.player.focus = 300;

    return g;
  }

  const walk = run(false);
  const sprint = run(true);

  assert.ok(walk.player.accuracy > 35 && walk.player.accuracy < 60);
  assert.ok(sprint.player.readiness < 1);

  for (let i = 0; i < 120; i++) sprint.step();

  const recovering = sprint.player.readiness;

  assert.ok(recovering > 40 && recovering < 95);

  for (let i = 0; i < 3000; i++) sprint.step();

  assert.ok(sprint.player.readiness > recovering);
});

test("HUD and inventory show the selected mode, magazine counts and loose rounds", async () => {
  const { Hud } = await import("../src/render/Hud.ts");
  const { InventoryView } = await import("../src/render/InventoryView.ts");
  const g = start();
  const labels = [];

  const screen = {
    getContext: () => ({
      fillText(text) {
        labels.push(text);
      },
      fillRect() {},
      measureText(text) {
        return { width: text.length * 8 };
      },
    }),
  };

  const hud = new Hud(screen);
  const view = new InventoryView(screen);

  for (const label of ["SEMI-AUTO", "BURST", "FULL-AUTO"]) {
    hud.draw(g);

    assert.ok(labels.includes(label));

    g.action("KeyV");
  }

  assert.ok(labels.includes("50/50"));
  labels.length = 0;

  g.action("KeyI");
  g.menu.index = g.inventory.body.items.indexOf(g.rifle);
  view.draw(g);

  assert.ok(labels.some((text) => text.includes("PROJECTILE / CASELESS")));
  assert.ok(labels.some((text) => text.includes("50/50")));

  g.action("KeyU");
  g.menu.index = g.inventory.body.items.length - 1;
  g.action("KeyU");
  view.draw(g);

  assert.ok(
    labels.some((text) => text.includes("loose") && text.includes("x1")),
  );
});

test("ejecting a partially used magazine needs room in the selected container", () => {
  const g = start();
  const rifle = g.rifle;
  const mag = rifle.magazine;
  mag.rounds = 13;

  const tight = new Container(rifle.volume, rifle.volume);
  tight.add(rifle);

  assert.match(manageAmmo(tight, rifle, true), /volume/);
  assert.equal(rifle.magazine, mag);
  assert.equal(mag.rounds, 13);

  g.inventory.body.transfer(rifle, g.inventory.pack);
  g.action("KeyI");
  g.action("Tab");
  g.menu.index = g.inventory.pack.items.indexOf(rifle);
  g.action("KeyU");

  assert.equal(g.inventory.pack.items.at(-1), mag);
  assert.equal(mag.rounds, 13);

  g.action("KeyR");

  assert.equal(rifle.magazine, mag);
});

test("white dots progress across the map and flash only at the collision tile", async (t) => {
  const { MapView } = await import("../src/render/MapView.ts");
  t.mock.method(Math, "random", () => 0);

  const g = start();
  g.player.position = { x: 25, y: 14 };
  g.player.target = { x: 26, y: 14 };

  g.sight.flash(
    g.hall.tiles.filter((t) => t.y === 14 && t.x >= 25 && t.x <= 54),
    3,
    10,
  );

  g.action("KeyF");

  const pixels = [];

  const ink = {
    fillRect(x, y, w, h) {
      if (this.fillStyle === "#ffffff") pixels.push([x, y, w, h]);
    },
    strokeRect() {},
  };

  const map = new MapView({ getContext: () => ink });
  let previous = 0;

  for (let tick = 1; tick <= 9; tick++) {
    g.step();
    pixels.length = 0;
    map.draw(g);

    if (tick === 9) {
      assert.equal(pixels.length, 0);
      assert.equal(g.flights.length, 0);

      break;
    }

    assert.equal(pixels.length, tick === 8 ? 5 : 1);

    const [x, y, w, h] = pixels[0];

    assert.ok(x > previous);
    assert.deepEqual([y, w, h], [183, 4, 4]);

    previous = x;
  }

  assert.equal(previous, (53.5 - 25 + 32) * 8 + 10);
});

test("burst dots stagger independently and energy retains its instant trace", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = start();
  g.action("KeyV");
  g.player.target = { x: 12, y: 14 };
  g.action("KeyF");

  assert.equal(g.flights.length, 2);
  assert.equal(g.flash, 0);
  assert.ok(g.flights[0].frame(1));
  assert.equal(g.flights[1].frame(1), undefined);
  assert.ok(g.flights[0].frame(3).point.x > g.flights[1].frame(3).point.x);

  const energy = new Game(undefined, "relay");
  energy.action("KeyG");
  energy.action("KeyF");
  energy.action("KeyF");

  assert.equal(energy.flights.length, 0);
  assert.ok(energy.flash > 0);
});

test("crate damage follows the visible impact and the next shot passes the cleared tile", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = start();
  const point = { x: 11, y: 11 };
  g.hall.damage(point);
  g.player.target = point;
  g.action("KeyV");
  g.action("KeyF");

  const [first, second] = g.flights;

  assert.equal(g.hall.at(point).hp, 1);

  while (g.tick < 10 && g.hall.at(point).hp) {
    assert.equal(g.impact, undefined);

    g.step();
  }

  assert.deepEqual(first.frame(g.tick), { point, impact: true });
  assert.equal(g.hall.at(point).hp, 0);
  assert.equal(g.impact, undefined);

  g.step();
  g.step();

  assert.deepEqual(second.frame(g.tick), {
    point: { x: 12, y: 9 },
    impact: false,
  });

  assert.equal(g.hall.at({ x: 11, y: 10 }).hp, 2);
});

test("a moving sentry can leave the path before impact", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = start();
  g.enemies = new Game(undefined, "relay").enemies.slice(0, 1);
  g.action("KeyF");
  g.action("KeyF");
  g.step();
  g.enemies[0].position.y++;

  for (let i = 0; i < 11; i++) g.step();

  assert.equal(g.enemies.length, 1);
  assert.equal(g.impact, undefined);
});

test("empty chamber stays empty across reload until C, and C drops a live round", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const g = start();
  const rifle = g.rifle;
  rifle.magazine.rounds = 0;
  g.player.target = { x: 15, y: 14 };
  g.action("KeyF");

  assert.equal(rifle.chambered, false);

  const empty = rifle.magazine;
  g.action("KeyR");

  assert.equal(rifle.magazine, empty);

  g.action("KeyU");
  g.action("KeyR");

  assert.equal(rifle.magazine.rounds, 50);

  for (let i = 0; i < 13; i++) g.step();

  g.action("KeyF");

  assert.equal(g.flights.length, 0);
  assert.equal(rifle.magazine.rounds, 50);

  const before = g.inventory.grams;
  const count = g.items.length;
  g.action("KeyC");

  assert.equal(rifle.chambered, true);
  assert.equal(rifle.magazine.rounds, 49);
  assert.equal(g.inventory.grams, before);
  assert.equal(g.items.length, count);

  g.action("KeyC");

  assert.equal(rifle.magazine.rounds, 48);
  assert.equal(g.items.at(-1).item.rounds, 1);
  assert.equal(g.inventory.grams, before - 10);

  g.action("KeyF");

  assert.equal(g.flights.length, 1);
});

test("magazine removal leaves a chambered round independent of the magazine", () => {
  const g = start();
  g.action("KeyU");

  assert.equal(g.rifle.chambered, true);

  g.action("KeyC");

  assert.equal(g.rifle.chambered, false);
  assert.equal(g.items.at(-1).item.kind, "ammo");

  g.action("KeyR");

  assert.equal(g.rifle.chambered, false);
});

test("full storage drops the same magazine and shows a white notice in both views", async () => {
  const { Hud } = await import("../src/render/Hud.ts");

  for (const menu of [false, true]) {
    const g = start();
    const { body } = g.inventory;
    const mag = g.rifle.magazine;
    const labels = [];

    const ink = {
      fillRect() {},
      measureText() {
        return { width: 10 };
      },
      fillText(s, x, y) {
        labels.push({ s, y, color: this.fillStyle });
      },
    };

    const hud = new Hud({ getContext: () => ink });
    hud.draw(g);

    assert.ok(labels.some((l) => l.s === "MAGAZINE [U]"));

    labels.length = 0;

    while (body.volume + 50 <= body.capacity) body.add(looseAmmo(10));

    if (menu) {
      g.action("KeyI");
      g.menu.index = body.items.indexOf(g.rifle);
    }

    g.action("KeyU");

    assert.equal(g.rifle.magazine, undefined);
    assert.equal(g.items.at(-1).item, mag);
    assert.equal(g.items.at(-1).x, g.player.position.x);
    assert.equal(g.items.at(-1).y, g.player.position.y);
    assert.ok(!body.items.includes(mag));

    hud.draw(g);

    assert.ok(labels.some((l) => l.s === "MAGAZINE [R]"));

    assert.ok(
      labels.some(
        (l) =>
          l.s.includes("MAGAZINE DROPPED") &&
          l.y === 699 &&
          l.color === "#ffffff",
      ),
    );

    for (let i = 0; i < 60; i++) g.step();

    labels.length = 0;
    hud.draw(g);

    assert.ok(!labels.some((l) => l.y === 699 && l.color === "#ffffff"));
  }
});

test("ground pickups merge loose rounds in the body or pack", () => {
  for (const usePack of [false, true]) {
    const g = start();
    const { body, pack } = g.inventory;

    if (usePack) {
      const free = body.capacity - body.volume;
      body.add(looseAmmo(body.maxItem / 5));
      body.add(looseAmmo((free - body.maxItem) / 5));

      assert.equal(body.volume, body.capacity);
    }

    const storage = usePack ? pack : body;
    storage.add(looseAmmo(3));

    const mass = g.inventory.grams;
    const volume = storage.volume;

    for (let i = 0; i < 2; i++) {
      g.items.push({ ...g.player.position, item: looseAmmo(1) });
      g.action("KeyG");
    }

    const stacks = storage.items.filter((item) => item.kind === "ammo");

    assert.equal(stacks.length, 1);
    assert.equal(stacks[0].rounds, 5);
    assert.equal(g.inventory.grams, mass + (usePack ? 12 : 20));
    assert.equal(storage.volume, volume + 10);
  }
});

test("loose stacks respect per-item and total volume limits", () => {
  const container = new Container(15, 10);
  container.add(looseAmmo(1));
  container.add(looseAmmo(1));
  container.add(looseAmmo(1));

  assert.match(container.add(looseAmmo(1)), /volume/);

  assert.deepEqual(
    container.items.map((item) => item.rounds),
    [2, 1],
  );
});

test("R smacks the fitted magazine on the map and in inventory without changing ammo", () => {
  const g = start();
  const sounds = [];
  g.sound = (cue) => sounds.push(cue);

  const { body } = g.inventory;
  const fitted = g.rifle.magazine;
  fitted.rounds = 7;

  const spare = g.rifle.spares[0];
  const stored = [...body.items];
  const weight = g.inventory.grams;
  const drops = g.items.length;

  for (const menu of [false, true]) {
    if (menu) {
      g.action("KeyI");
      g.menu.index = body.items.indexOf(g.rifle);
    }

    g.action("KeyR");

    assert.equal(g.rifle.magazine, fitted);
    assert.equal(fitted.rounds, 7);
    assert.equal(g.rifle.spares[0], spare);
    assert.equal(spare.rounds, 50);
    assert.deepEqual(body.items, stored);
    assert.equal(g.inventory.grams, weight);
    assert.equal(g.items.length, drops);

    assert.ok(
      (menu ? g.menu.message : g.notice.message).endsWith(
        "You smack the magazine into the well.",
      ),
    );

    assert.deepEqual(sounds.splice(0), ["smack"]);
  }
});

test("angled shots stay on their original line after the cursor moves", async (t) => {
  const { MapView } = await import("../src/render/MapView.ts");
  t.mock.method(Math, "random", () => 0);

  const g = new Game(undefined, "relay");
  g.enemies = [];
  g.inventory.body.add(g.rifle);
  g.player.target = { x: 25, y: 18 };
  g.action("KeyF");
  g.player.target = { x: 19, y: 14 };

  const heads = [];

  const view = new MapView({
    getContext: () => ({
      strokeRect() {},
      fillRect(x, y, w, h) {
        if (this.fillStyle === "#ffffff" && w === 4 && h === 4)
          heads.push([x, y]);
      },
    }),
  });

  for (let i = 0; i < 4; i++) {
    g.step();
    view.draw(g);

    const pos = g.flights[0].visualPosition();

    assert.ok(Math.abs((pos.y - 14) * 17 - (pos.x - 8) * 4) < 1e-8);

    const tile = g.flights[0].frame(g.tick).point;

    assert.equal(Math.round(pos.x), tile.x);
    assert.equal(Math.round(pos.y), tile.y);
  }

  assert.equal(heads.length, 4);

  for (let i = 1; i < heads.length; i++) {
    assert.ok(heads[i][1] > heads[i - 1][1]);
    assert.ok(heads[i][0] - heads[i - 1][0] <= 40);
  }
});

test("held auto runs on simulation ticks and stops on release or blur", async (t) => {
  const { Keyboard } = await import("../src/input/Keyboard.ts");
  globalThis.window = {};

  t.after(() => {
    delete globalThis.window;
  });

  const input = new Keyboard(undefined, false, "relay");
  const g = (input.game = start());
  g.action("KeyV");
  g.action("KeyV");
  g.player.target = { x: 22, y: 14 };

  const key = { code: "KeyF", preventDefault() {} };
  const before = g.player.accuracy;
  window.onkeydown(key);

  for (let i = 0; i < 13; i++) input.step();

  assert.equal(g.rifle.magazine.rounds, 43);

  const during = g.player.accuracy;

  assert.ok(during < before);

  window.onkeyup(key);

  for (let i = 0; i < 20; i++) input.step();

  assert.equal(g.rifle.magazine.rounds, 43);
  assert.ok(g.player.accuracy > during);

  window.onkeydown(key);
  window.onblur();

  for (let i = 0; i < 5; i++) input.step();

  assert.equal(g.rifle.magazine.rounds, 42);
});

test("aim settles over fifteen seconds and close targets stay hittable under strain", () => {
  const g = start();
  g.player.target = { x: 18, y: 14 };

  const odds = [g.player.accuracy];

  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 100; j++) g.step();

    odds.push(g.player.accuracy);
  }

  const gains = odds.slice(1).map((v, i) => v - odds[i]);

  assert.ok(gains[0] > gains[1] && gains[1] > gains[2] && gains[2] > 0);
  assert.equal(gains[3], 0);

  g.player.health.hit(100);
  g.player.disturbAim(100);

  assert.ok(g.player.accuracyAt({ x: 11, y: 14 }) > 90);
  assert.ok(g.player.accuracy < 30);
});

test("sustained heat can force two rounds per tick, including a hot reload", (t) => {
  const g = start();
  t.mock.method(Math, "random", () => 0);
  g.action("KeyV");
  g.action("KeyV");
  g.player.target = { x: 18, y: 14 };
  g.pressTrigger();

  for (let i = 0; i < 48; i++) g.step();

  assert.equal(g.rifle.overheated, false);
  assert.ok(g.rifle.heat > 55);

  for (let i = 0; i < 4; i++) g.step();

  assert.equal(g.rifle.overheated, true);
  assert.equal(g.triggerHeld, false);

  g.action("Escape");

  for (let i = 0; i < 11; i++) g.step();

  assert.equal(g.rifle.charge, 2);

  g.step();
  g.step();

  assert.equal(g.rifle.charge, 0);
  assert.equal(g.rifle.chambered, false);

  g.action("KeyU");
  g.action("KeyR");

  assert.equal(g.rifle.charge, 50);

  g.step();

  assert.equal(g.rifle.charge, 50);

  g.action("KeyC");

  assert.equal(g.rifle.cooking, true);
  assert.equal(g.rifle.charge, 49);

  for (let i = 0; i < 24; i++) g.step();

  assert.equal(g.rifle.charge, 2);

  g.step();

  assert.equal(g.rifle.charge, 0);

  for (let i = 0; i < 120; i++) g.step();

  assert.equal(g.rifle.overheated, false);

  g.action("KeyU");
  g.inventory.body.add(rifleMagazine(30));
  g.action("KeyR");
  g.step();

  assert.equal(g.rifle.charge, 30);
});

test("heat is probabilistic and cools while the rifle is dropped", (t) => {
  const g = start();
  t.mock.method(Math, "random", () => 0.9);
  g.action("KeyV");
  g.action("KeyV");
  g.player.target = { x: 18, y: 14 };
  g.pressTrigger();

  for (let i = 0; i < 60; i++) g.step();

  assert.ok(g.rifle.heat >= 76);
  assert.equal(g.rifle.overheated, false);

  g.action("KeyD");

  for (let i = 0; i < 300; i++) g.step();

  assert.equal(g.rifle.heat, 0);
});

test("held auto stays on the defeated sentry’s tile while burst releases aim", async (t) => {
  const { Sentry } = await import("../src/game/entities/Sentry.ts");
  t.mock.method(Math, "random", () => 0);

  for (const auto of [true, false]) {
    const g = start();
    g.enemies = [18, 15, 12].map((x) => new Sentry({ x, y: 14 }));
    g.action("KeyV");

    if (auto) g.action("KeyV");

    g.pressTrigger();

    assert.equal(g.player.target.x, 12);

    g.pressTrigger();
    g.step();
    g.step();

    assert.equal(g.enemies.length, 2);
    assert.equal(g.player.target?.x, auto ? 12 : undefined);
    assert.equal(g.targeting.tracking, false);
    assert.equal(g.triggerHeld, auto);
  }
});

test("held auto spends rounds on an empty tile after the last target dies", async (t) => {
  const { Sentry } = await import("../src/game/entities/Sentry.ts");
  const { Human } = await import("../src/game/entities/Human.ts");
  t.mock.method(Math, "random", () => 0);

  for (const human of [false, true]) {
    const g = start();
    const tile = { x: 12, y: 14 };

    if (human) {
      const guard = new Human(g.hall, tile, true);
      guard.blood = 2001;
      g.humans.push(guard);
    } else {
      g.enemies.push(new Sentry(tile));
    }

    g.rifle.selectMode("auto");
    g.pressTrigger();

    assert.ok(g.targeting.tracking);

    g.pressTrigger();
    g.step();
    g.step();

    assert.equal(g.humans.length + g.enemies.length, 0);
    assert.equal(g.targeting.tracking, false);

    const afterKill = g.rifle.charge;

    for (let i = 0; i < 6; i++) g.step();

    assert.deepEqual(g.player.target, tile);
    assert.equal(g.rifle.charge, afterKill - 3);
    assert.ok(g.triggerHeld);

    g.triggerHeld = false;

    for (let i = 0; i < 4; i++) g.step();

    assert.equal(g.rifle.charge, afterKill - 3);
  }
});

test("a hand-filled rifle magazine keeps its seating progress across reload views", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  for (const capacity of [30, 50]) {
    const g = start();
    const { body } = g.inventory;
    const mag = rifleMagazine(capacity, capacity - 1);
    const sounds = [];

    g.rifle.magazine = undefined;
    for (const spare of g.rifle.spares) body.remove(spare);
    body.add(mag);

    manageAmmo(body, mag, false);
    g.action("KeyR");
    assert.equal(g.rifle.magazine, mag);

    g.action("KeyU");
    body.add(looseAmmo(1));
    manageAmmo(body, mag, false);
    g.sound = (cue) => sounds.push(cue);

    g.action("KeyI");
    g.menu.index = body.items.indexOf(g.rifle);
    g.action("KeyR");

    assert.equal(g.menu.message, "Unauthorized Magazines Will Void Warranty.");

    g.action("KeyR");
    g.action("Escape");
    g.action("KeyR");

    assert.equal(g.rifle.magazine, undefined);
    assert.ok(body.items.includes(mag));
    assert.equal(mag.rounds, capacity);

    g.action("KeyR");

    assert.equal(g.rifle.magazine, mag);
    assert.equal(body.items.includes(mag), false);
    assert.deepEqual(sounds, ["smack", "smack", "smack", "insert"]);

    const smack = "You smack the magazine into the well.";
    assert.deepEqual(
      g.logEntries.map((entry) => entry.message),
      [
        "Magazine fitted.",
        smack,
        smack,
        smack,
        "Unauthorized Magazines Will Void Warranty.",
      ],
    );

    g.action("KeyU");
    g.action("KeyR");

    assert.equal(g.rifle.magazine, undefined);
    assert.equal(
      g.notice.message,
      "Unauthorized Magazines Will Void Warranty.",
    );
  }
});

test("faulty rifle digits roll independently until a factory magazine is fitted", async () => {
  const { Hud } = await import("../src/render/Hud.ts");
  const g = start();
  const { body } = g.inventory;
  const factory = g.rifle.magazine;
  const mag = rifleMagazine(30, 12);

  g.rifle.magazine = undefined;
  for (const spare of g.rifle.spares) body.remove(spare);
  body.add(mag);
  body.add(looseAmmo(1));
  manageAmmo(body, mag, false);

  for (let i = 0; i < 16 && !g.rifle.magazine; i++) g.action("KeyR");

  const readings = [];
  const hud = new Hud({
    getContext: () => ({
      fillRect() {},
      measureText: () => ({ width: 0 }),

      fillText(text, x, y) {
        if (x === 1262 && y === 16 * 18)
          readings.push({ text, color: this.fillStyle });
      },
    }),
  });

  for (g.tick = 0; g.tick < 20; g.tick++) hud.draw(g);

  assert.equal(readings.length, 20);
  assert.ok(readings.every(({ color }) => color === "#ffffff"));
  assert.ok(readings.every(({ text }) => /^\d\d\/\d\d$/.test(text)));

  const digits = [0, 1, 3, 4].map((index) =>
    readings.map(({ text }) => text[index]).join(""),
  );

  for (const sequence of digits) assert.equal(new Set(sequence).size, 10);

  assert.equal(new Set(digits).size, 4);
  assert.equal(mag.capacity, 30);
  assert.equal(mag.rounds, 13);

  g.rifle.spend();
  assert.equal(mag.rounds, 12);

  g.action("KeyU");
  body.add(factory);
  g.action("KeyR");
  hud.draw(g);

  assert.equal(readings.at(-1).text, "50/50");
  assert.notEqual(readings.at(-1).color, "#ffffff");
});

test("manual unloading marks rifle magazines white and gives loaded factory mags priority", async () => {
  const { InventoryView } = await import("../src/render/InventoryView.ts");
  const g = start();
  const { body } = g.inventory;
  const mag = g.rifle.spares[0];
  const factory = rifleMagazine(30, 6);

  g.rifle.magazine = undefined;
  body.add(factory);
  manageAmmo(body, mag, true);

  const labels = [];
  const view = new InventoryView({
    getContext: () => ({
      fillRect() {},
      measureText: () => ({ width: 0 }),

      fillText(text) {
        if (text.includes("49/50")) labels.push(this.fillStyle);
      },
    }),
  });

  g.action("KeyI");
  g.menu.index = body.items.indexOf(mag);
  view.draw(g);
  g.menu.index = body.items.indexOf(factory);
  view.draw(g);
  g.action("Escape");

  assert.deepEqual(labels, ["#ffffff", "#ffffff"]);

  g.action("KeyR");
  assert.equal(g.rifle.magazine, factory);

  factory.rounds = 0;
  g.action("KeyU");
  g.action("KeyR");

  assert.equal(g.notice.message, "Unauthorized Magazines Will Void Warranty.");
});

test("seating rolls once from two to fifteen smacks with a peak at five and no countdown", (t) => {
  const g = start();
  const { body } = g.inventory;
  const mag = g.rifle.spares[0];
  const counts = new Map();

  manageAmmo(body, mag, true);
  body.remove(mag);

  let roll = 0;
  const random = t.mock.method(Math, "random", () => roll);

  for (let i = 0; i < 100; i++) {
    roll = (i + 0.5) / 100;
    g.rifle.magazine = undefined;
    body.add(mag);

    assert.equal(
      fit(body, g.rifle),
      "Unauthorized Magazines Will Void Warranty.",
    );

    let smacks = 0;

    while (!g.rifle.magazine && smacks < 15) {
      const message = fit(body, g.rifle);
      assert.doesNotMatch(message, /[0-9]/);
      smacks++;
    }

    assert.equal(g.rifle.magazine, mag);
    counts.set(smacks, (counts.get(smacks) ?? 0) + 1);
  }

  assert.equal(random.mock.callCount(), 100);
  assert.equal(counts.size, 14);
  assert.equal(Math.min(...counts.keys()), 2);
  assert.equal(Math.max(...counts.keys()), 15);
  assert.equal(counts.get(5), Math.max(...counts.values()));
  assert.ok(counts.get(4) + counts.get(5) + counts.get(6) > 50);
});
