import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game/Game.ts";
import { lampVolume, Soundscape } from "../src/audio/Soundscape.ts";
import { synthesize } from "../src/audio/Effects.ts";
import { grenade, shells } from "../src/inventory/Item.ts";

function listen() {
  const cues = [];
  const game = new Game((cue, delay = 0) => cues.push([cue, delay]), "relay");
  return { game, cues };
}

test("only completed steps and actual sentry shots make noise", (t) => {
  t.mock.method(Math, "random", () => 0.1);

  const { game, cues } = listen();
  game.move(1, 0);
  game.move(1, 0);
  game.tick = 209;
  game.enemies[0].position = { x: 12, y: 14 };
  game.step();

  assert.equal(game.incoming, "hit");

  assert.deepEqual(cues, [
    ["step", 0],
    ["rifle", 0],
  ]);
});

test("rifle burst has one sound per round and magazine changes require success", () => {
  const { game, cues } = listen();
  game.inventory.body.add(game.rifle);
  game.action("KeyV");
  game.player.target = { x: 18, y: 14 };
  game.action("KeyF");
  game.action("KeyU");
  game.action("KeyU");
  game.action("KeyI");
  game.menu.index = game.inventory.body.items.indexOf(game.rifle);
  game.action("KeyR");
  game.action("KeyR");
  game.action("Escape");
  game.action("KeyC");

  assert.deepEqual(cues, [
    ["rifle", 0],
    ["rifle", 0.1],
    ["remove", 0],
    ["insert", 0],
    ["smack", 0],
    ["rack", 0],
  ]);
});

test("a volley makes one blast and manual cycling makes one pump", () => {
  const { game, cues } = listen();
  game.inventory.body.add(game.shotgun);
  game.action("KeyV");
  game.player.target = { x: 18, y: 14 };
  game.action("KeyF");
  game.action("KeyF");
  game.action("KeyC");

  assert.deepEqual(cues, [
    ["shotgun", 0],
    ["pump", 0],
  ]);
});

test("each successful shell or launcher load makes its own sound", () => {
  for (const [weapon, ammo, cue] of [
    ["rifle", grenade(true), "loadLauncher"],
    ["shotgun", shells(2), "loadShell"],
  ]) {
    const { game, cues } = listen();
    game.inventory.body.add(game[weapon]);

    if (weapon === "rifle") game.action("KeyT");

    game.action("KeyR");

    assert.deepEqual(cues, []);

    game.inventory.body.add(ammo);
    game.action("KeyR");
    game.action("KeyR");

    assert.deepEqual(cues, [[cue, 0]]);
  }
});

test("explosion sound waits for detonation", () => {
  const { game, cues } = listen();
  game.inventory.body.add(grenade());
  game.action("Grenade");
  game.player.target = { x: 18, y: 14 };
  game.action("KeyF");

  const { until } = game.explosions.fuses[0];

  while (game.tick < until - 1) game.step();

  assert.deepEqual(cues, []);

  game.step();

  assert.deepEqual(cues, [["explosion", 0]]);
});

test("lamp buzz fades with distance and stops on damage", () => {
  const game = new Game(undefined, "relay");
  const lamp = { x: 7, y: 12 };

  for (const tile of game.hall.tiles)
    if (tile.glyph === "L" && tile !== game.hall.at(lamp))
      game.hall.destroy(tile);

  const close = lampVolume(game);
  game.player.position = { x: 14, y: 14 };

  assert.ok(close > lampVolume(game) && lampVolume(game) > 0);

  game.hall.damage(lamp);

  assert.equal(lampVolume(game), 0);
});

test("synthesized buffers are distinct, audible and bounded", () => {
  const signatures = new Set();

  for (const cue of [
    "hum",
    "energy",
    "step",
    "rifle",
    "shotgun",
    "pump",
    "rack",
    "remove",
    "insert",
    "explosion",
    "loadShell",
    "loadLauncher",
    "smack",
  ]) {
    const samples = synthesize(cue);

    assert.ok(samples.every((s) => Math.abs(s) <= 1));

    const energy = samples.reduce((sum, s) => sum + s * s, 0);

    assert.ok(energy > 1);

    signatures.add(energy);
  }

  assert.equal(signatures.size, 13);
});

test("player and enemy energy shots share a sound even on a miss", (t) => {
  t.mock.method(Math, "random", () => 0.9);

  const { game, cues } = listen();
  game.enemies = [game.enemies[1]];
  game.enemies[0].position = { x: 12, y: 14 };
  game.tick = 209;
  game.step();

  assert.equal(game.incoming, "miss");

  game.action("KeyG");
  game.player.target = { x: 12, y: 14 };
  game.action("KeyF");

  assert.deepEqual(cues, [
    ["energy", 0],
    ["energy", 0],
  ]);
});

test("Rent's Due loops its soundtrack across rooms and releases it on level changes", (t) => {
  const plays = [];
  const pauses = [];
  const audio = new Soundscape();
  const rent = new Game(undefined, "rent");
  const club = new Game(undefined, "club");

  // capture browser playback requests without a sound device.
  globalThis.Audio = class {
    constructor(src) {
      this.src = src;
    }

    async play() {
      plays.push({ src: this.src, loop: this.loop });
    }

    pause() {
      pauses.push(this.src);
    }
  };

  t.after(() => delete globalThis.Audio);

  const node = {
    connect() {},
    gain: { setTargetAtTime() {} },
    frequency: { setTargetAtTime() {} },
  };

  const volume = t.mock.fn();

  audio.context = {
    createGain: () => ({ ...node, gain: { setTargetAtTime: volume } }),
    createBiquadFilter: () => node,
    createMediaElementSource: () => node,
  };
  audio.hum = node;

  audio.update(rent);
  rent.player.position = { x: 85, y: 28 };
  audio.update(rent);

  assert.equal(plays.length, 1);
  assert.match(plays[0].src, /resntsdue\.opus$/);
  assert.ok(plays[0].loop);
  assert.equal(pauses.length, 0);
  assert.equal(rent.acoustics.musicAt(rent.player.position), 0);

  assert.equal(volume.mock.calls.at(-1).arguments[0], 0.65 * 0.25);

  // switching at full speaker strength must still restore the club volume.
  const speaker = club.hall.tiles.find(
    (tile) => tile.object?.definition.speaker,
  );
  club.player.position = { x: speaker.x, y: speaker.y };
  audio.update(club);

  assert.equal(volume.mock.calls.at(-1).arguments[0], 0.65);

  assert.deepEqual(pauses, [plays[0].src]);
  assert.match(plays[1].src, /cocaine\.opus$/);
  assert.ok(plays[1].loop);

  audio.update(rent);
  assert.equal(volume.mock.calls.at(-1).arguments[0], 0.65 * 0.25);

  audio.update(new Game(undefined, "relay"));

  assert.deepEqual(plays[2], plays[0]);
  assert.equal(plays.length, 3);
  assert.deepEqual(
    pauses,
    plays.map((play) => play.src),
  );
});
