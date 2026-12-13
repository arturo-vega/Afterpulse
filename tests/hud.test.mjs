import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { Hud } from "../src/render/Hud.ts";

test("sidebar groups held gear and shows blood loss only while wounded", () => {
  const game = new Game();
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
  assert.equal(rows.get(6), "PAIN0 / 100");
  assert.equal(rows.get(1), "TIME00:00");
  assert.equal(rows.get(5), "SPEED2.84 TILES/S");
  assert.match(rows.get(4), /^LIGHT/);
  assert.equal(rows.get(2), "PACEWALKING");
  assert.equal(rows.get(3), "SOUND0");
  assert.match(rows.get(9), /^BLOOD\d+ ML$/);
  assert.match(rows.get(13), /^HELD/);
  assert.match(rows.get(14), /^ACCURACY/);
  assert.match(rows.get(19), /^CHAMBER \[C\](LOADED|EMPTY)$/);
  assert.match(rows.get(21), /^GRENADES/);
  assert.match(rows.get(24), /^WEIGHT/);
  assert.match(rows.get(25), /^RUCKSACK/);
  assert.equal(rows.get(11), "[M] MEDICAL");
  assert.equal(rows.get(26), "[I] INVENTORY");
  assert.ok(!rows.has(27));
  rows.clear();
  game.player.health.hit(107);
  hud.draw(game);
  assert.equal(rows.get(6), "PAIN25 / 100");
  assert.match(rows.get(9), /^BLOOD\(-107 ML\/S\)  \d+ ML$/);
});

test("pace shows the next stride and warnings alternate red shades", () => {
  const game = new Game();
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
  assert.ok(values.has("6.00 TILES/S"));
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
