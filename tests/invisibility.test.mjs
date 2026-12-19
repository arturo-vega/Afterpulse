import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/game/Game.ts";
import { Human } from "../src/game/entities/Human.ts";
import { Sentry } from "../src/game/entities/Sentry.ts";
import { Zombie } from "../src/game/entities/Zombie.ts";

// use the menu action so changing visibility also exercises target cleanup.
function toggle(game) {
  const debug = game.system.debug;
  debug.tab = debug.tabs.indexOf("CHEATS");
  debug.index = debug.rows.findIndex((row) => row.startsWith("Invisibility"));
  debug.input(game, "Enter");
}

test("invisibility breaks contact and suppresses player sounds until switched off", () => {
  const game = new Game(undefined, "relay");
  const guard = new Human(game.hall, { x: 9, y: 14 }, true);
  const civilian = new Human(game.hall, { x: 11, y: 14 }, "Civillian");
  game.humans = [guard, civilian];
  game.enemies = [];
  guard.act(game);
  assert.deepEqual(guard.target, game.player.position);

  toggle(game);
  game.emit("rifle", game.player.position);
  game.step();

  assert.equal(guard.target, undefined);
  assert.equal(guard.state, "patrolling");
  assert.equal(civilian.state, "wandering");
  assert.ok(!game.system.debug.godMode);

  toggle(game);
  game.step();

  assert.deepEqual(guard.target, game.player.position);
});

test("sentries and zombies ignore an invisible player at melee range", () => {
  const game = new Game(undefined, "relay");
  const zombie = new Zombie(game, { x: 9, y: 14 });
  const sentry = new Sentry({ x: 12, y: 14 });
  game.humans = [zombie];
  game.enemies = [sentry];
  const blood = game.player.blood;

  toggle(game);
  for (let i = 0; i < 80; i++) game.step();

  assert.equal(game.player.blood, blood);
  assert.equal(game.incoming, undefined);
  assert.deepEqual(sentry.position, { x: 12, y: 14 });
  assert.deepEqual(zombie.position, { x: 9, y: 14 });

  toggle(game);
  game.step();
  assert.ok(game.player.blood < blood);
});

test("zombies still attack other prey and rebels can target Security", () => {
  const game = new Game(undefined, "zombies");
  const zombie = new Zombie(game, { x: 55, y: 28 });
  const guard = new Human(
    game.hall,
    { x: 56, y: 28 },
    { side: "Security", post: { x: 56, y: 28 } },
  );
  game.humans = [zombie, guard];
  const blood = guard.blood;

  toggle(game);
  game.tick = 80;
  zombie.act(game);
  assert.ok(guard.blood < blood);

  const battle = new Game(undefined, "conflict");
  const rebel = battle.humans.find((h) => h.name === "Rebel");
  const ally = battle.humans.find((h) => h.friendly);
  battle.player.position = { x: 54, y: 28 };
  rebel.position = { x: 55, y: 28 };
  ally.position = { x: 56, y: 28 };
  battle.humans = [rebel, ally];
  battle.refreshSight();

  toggle(battle);
  rebel.act(battle);
  assert.deepEqual(rebel.target, ally.position);
});
