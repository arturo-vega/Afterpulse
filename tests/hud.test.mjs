import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { manageAmmo } from "../src/game/items/Ammo.ts";
import { deploy } from "../src/game/levels/Loadouts.ts";
import { Hud } from "../src/render/Hud.ts";

test("sidebar groups held gear and shows blood loss only while wounded", () => {
  const game = new Game(undefined, "relay");
  game.inventory.body.add(game.rifle);

  const rows = new Map();

  const hud = new Hud({
    getContext: () => ({
      fillRect() {},
      measureText() {
        return { width: 0 };
      },
      fillText(text, x, y) {
        if (x >= 922) rows.set(y / 18, (rows.get(y / 18) ?? "") + text);
      },
    }),
  });

  hud.draw(game);

  assert.equal(rows.get(7), "PAIN0 / 100");
  assert.equal(rows.get(1), "TIME00:00");
  const speed = game.player.endurance.speed(
    game.sprintSelected,
    game.inventory.loadFactor,
  );

  assert.equal(rows.get(6), `SPEED${speed.toFixed(2)} TILES/S`);
  assert.match(rows.get(5), /^LIGHT/);
  assert.equal(rows.get(2), "PACEWALKING");
  assert.equal(rows.get(4), "SOUND0");
  assert.match(rows.get(10), /^BLOOD\d+ ML$/);
  assert.match(rows.get(13), /^HELD/);
  assert.match(rows.get(14), /^TO HIT/);
  assert.equal(rows.get(3), "READINESS100%");
  assert.match(rows.get(19), /^CHAMBER \[C\](LOADED|EMPTY)$/);
  assert.equal(rows.get(20), "ARMOR [/]NONE");
  assert.match(rows.get(21), /^GRENADES/);
  assert.match(rows.get(24), /^WEIGHT/);
  assert.match(rows.get(25), /^RUCKSACK/);
  assert.equal(rows.get(12), "[M] MEDICAL");
  assert.equal(rows.get(26), "[I] INVENTORY");
  assert.ok(!rows.has(27));

  rows.clear();
  game.player.health.hit(107);
  hud.draw(game);

  assert.equal(rows.get(7), "PAIN25 / 100");
  assert.match(rows.get(10), /^BLOOD\(-107 ML\/S\)  \d+ ML$/);
});

test("pace shows the next stride and warnings alternate red shades", () => {
  const game = new Game(undefined, "relay");
  const values = new Map();

  const hud = new Hud({
    getContext: () => ({
      fillRect() {},
      measureText() {
        return { width: 0 };
      },
      fillText(text) {
        values.set(text, this.fillStyle);
      },
    }),
  });

  hud.draw(game);

  assert.ok(values.has("WALKING"));

  game.sprintSelected = true;
  game.player.blood = 3000;
  game.tick = 8;
  hud.draw(game);

  assert.ok(values.has("SPRINTING"));
  assert.ok(values.has("6.10 TILES/S"));

  for (const [pulse, color] of [
    [159, "#a4ff9b"],
    [160, "#ff5555"],
    [179, "#ff5555"],
  ]) {
    game.player.endurance.circulation.pulse = pulse;
    hud.draw(game);

    assert.equal(values.get(pulse + " BPM"), color);
  }

  game.player.endurance.circulation.pulse = 180;

  assert.equal(values.get("3000 ML"), "#ff5555");

  game.player.endurance.balance = 0;
  game.player.blood = 2999;

  for (const [tick, color] of [
    [8, "#782525"],
    [16, "#ff5555"],
  ]) {
    game.tick = tick;
    hud.draw(game);

    assert.equal(values.get("180 BPM"), color);
    assert.ok(values.has("0.00 TILES/S"));
    assert.equal(values.get("COLLAPSED"), color);
    assert.equal(values.get("2999 ML"), color);
  }
});

for (const index of [0, 1]) {
  const name = index === 0 ? "Launcher rifle" : "Standard";

  test(`${name} hides heat and flashes red on overheat`, () => {
    const game = new Game(undefined, "relay");
    deploy(game.inventory, 0);
    const weapon = game.inventory.weapons[index];
    game.inventory.equip(weapon);

    const colors = new Map();

    const hud = new Hud({
      getContext: () => ({
        fillRect() {},
        measureText() {
          return { width: 0 };
        },
        fillText(text) {
          colors.set(text, this.fillStyle);
        },
      }),
    });

    const label = weapon.name.toUpperCase();
    weapon.heat = 92;
    hud.draw(game);

    assert.equal(colors.has("HEAT"), false);
    assert.equal(colors.has("92%"), false);
    assert.equal(colors.has("DANGER"), false);
    assert.equal(colors.get(label), "#a4ff9b");

    weapon.overheated = true;
    hud.draw(game);

    assert.equal(colors.get(label), "#ff5555");

    game.tick = 6;
    hud.draw(game);

    assert.equal(colors.get(label), "#802020");
  });
}

test("Re-Blood shows its green rate separately from red bleeding until it ends", () => {
  const game = new Game(undefined, "relay");
  const player = game.player;
  player.blood = 4000;
  player.health.infusion = 2;
  player.health.hit(10);

  const rates = new Map();
  const hud = new Hud({
    getContext: () => ({
      fillRect() {},
      measureText: (s) => ({ width: s.length * 8 }),
      fillText(s, x, y) {
        if (y === 180) rates.set(s.trim(), { color: this.fillStyle, x });
      },
    }),
  });

  game.step();
  hud.draw(game);

  const gain = rates.get("(+50 ML/S)");
  const loss = rates.get("(-10 ML/S)");

  assert.equal(gain.color, "#57e87a");
  assert.equal(loss.color, "#ff5555");
  assert.ok(loss.x < gain.x && gain.x < rates.get("4002 ML").x);

  rates.clear();
  game.step();
  hud.draw(game);

  assert.ok(!rates.has("(+50 ML/S)"));
  assert.ok(rates.has("(-10 ML/S)"));
});

test("Standard seating messages stay white in the console after the prompt expires", (t) => {
  const game = new Game(undefined, "relay");
  deploy(game.inventory, 0);
  game.action("KeyQ");

  const { body, active } = game.inventory;
  manageAmmo(body, active.spares[0], true);
  game.action("KeyU");
  body.remove(active.spares.find((mag) => !mag.unauthorized));

  const lines = [];
  const hud = new Hud({
    getContext: () => ({
      fillRect() {},
      measureText: () => ({ width: 0 }),

      fillText(text, x, y) {
        if (x === 72 && y >= 615 && y < 699) lines.push([text, this.fillStyle]);
      },
    }),
  });

  t.mock.method(Math, "random", () => 0);
  game.log("Ready.");
  game.action("KeyR");
  game.action("KeyR");
  game.action("KeyR");
  game.tick += 21;
  hud.draw(game);

  assert.deepEqual(lines, [
    ["Ready.", "#57e87a"],
    ["Unauthorized Magazines Will Void Warranty.", "#ffffff"],
    ["You smack the magazine into the well.", "#ffffff"],
    ["You smack the magazine into the well.", "#ffffff"],
    ["Magazine fitted.", "#ffffff"],
  ]);
});
