import { stationLayout, populateStation } from "./Station.ts";
import placements from "./pickups.json" with { type: "json" };
import { pickup } from "../items/weaponCatalog.ts";
import { supply } from "../items/Item.ts";
import type { Game } from "../Game.ts";
import { Sentry } from "../entities/Sentry.ts";
import { Conflict, conflictLayout } from "./Conflict.ts";
import { ZombieMadness, zombieLayout } from "./ZombieMadness.ts";
import { RentDue, rentLayout } from "./RentDue.ts";
import { Human } from "../entities/Human.ts";
import { starshipLayout } from "./Starship.ts";
import { relayLayout, clubLayout } from "./Layouts.ts";

export const maps = {
  relay: { name: "Relay Hall", layout: relayLayout, populate: populateRelay },
  club: { name: "Dance Club", layout: clubLayout, populate: populateClub },
  station: {
    name: "Space Station",
    layout: stationLayout,
    populate: populateStation,
  },
  ship: {
    name: "Procedural Starship",
    layout: starshipLayout,
    populate: populateShip,
  },
  conflict: {
    name: "Conflict",
    layout: conflictLayout,
    populate(game: Game) {
      game.conflict = new Conflict(game);
    },
  },
  zombies: {
    name: "Zombie Madness",
    layout: zombieLayout,
    populate(game: Game) {
      game.zombieMadness = new ZombieMadness(game);
    },
  },
  rent: {
    name: "Rent's Due",
    layout: rentLayout,
    populate(game: Game) {
      game.rent = new RentDue(game);
    },
  },
};

export type LevelId = keyof typeof maps;

// keep the legacy ship available to simulations only.
export const selectableLevels = (Object.keys(maps) as LevelId[]).filter(
  (id) => id !== "ship",
);

// keep the first map copy of each starter weapon linked to its game instance.
export function placePickups(game: Game) {
  const starter = new Map([
    ["caster", game.caster],
    ["shotgun", game.shotgun],
    ["rifle", game.rifle],
  ]);

  const drops: { id: string; x: number; y: number; count?: number }[] =
    placements[game.level === "zombies" ? "conflict" : game.level];

  for (const drop of drops) {
    const { id, x, y, count = 1 } = drop;

    if (!game.hall.contains(drop) || !Number.isSafeInteger(count) || count < 1)
      throw new Error(`Invalid pickup ${id} in ${game.level} at ${x}, ${y}`);

    const item = starter.get(id) ?? pickup(id, game.inventory.body, count);
    starter.delete(id);
    game.items.push({ x, y, item });

    // a stack already holds its full count. separate items each need fresh state.
    if (
      item.kind === "ammo" ||
      item.kind === "shells" ||
      item.kind === "casing"
    )
      continue;

    for (let i = 1; i < count; i++)
      game.items.push({ x, y, item: pickup(id, game.inventory.body) });
  }
}

// place patrols and supplies along the route to the exit.
function populateRelay(game: Game) {
  for (const position of [
    { x: 33, y: 13 },
    { x: 47, y: 21 },
  ])
    game.humans.push(new Human(game.hall, position, true));

  game.enemies = [
    { x: 25, y: 14 },
    { x: 40, y: 8 },
    { x: 46, y: 22 },
    { x: 33, y: 40 },
    { x: 65, y: 15 },
    { x: 79, y: 42 },
    { x: 98, y: 44 },
  ].map((p, i) => new Sentry(p, i % 2 === 1));

  game.log("Reach the cyan > airlock. Watch for red sentries.");
  game.log("Shotgun west, grenades north and south. G to collect or ready.");
  game.log("G to collect. Pulse caster here, rifle and spare mag east.");
}

// keep the dancers on the floor and the other guests in side rooms.
function populateClub(game: Game) {
  game.player.position = { x: 12, y: 24 };

  for (const [x, y] of [
    [25, 23],
    [27, 27],
    [30, 20],
    [33, 24],
    [36, 28],
    [38, 21],
  ])
    game.humans.push(new Human(game.hall, { x, y }));

  game.log("Dance Club. Music spills into the hall from the east.");
  game.humans.push(new Human(game.hall, { x: 31, y: 12 }, "DJ"));

  for (const [x, y] of [
    [10, 14],
    [52, 32],
    [31, 43],
  ])
    game.humans.push(new Human(game.hall, { x, y }, true));

  for (const [x, y] of [
    [10, 32],
    [52, 14],
    [22, 43],
    [40, 43],
  ])
    game.humans.push(new Human(game.hall, { x, y }, "Civillian"));

  game.log(
    "Kill the DJ [J] in the north booth. Leave through the east exit >.",
  );
}

// put the recorder on the bridge and start at the boarding collar.
function populateShip(game: Game) {
  game.player.position = { ...game.hall.exit };

  const bridge = game.hall.tiles.filter(
    (t) => t.room === "Bridge" && !t.object,
  );

  const berth = bridge[Math.floor(bridge.length * 0.7)];

  game.objective = supply("recorder");

  game.items.push(
    { ...game.hall.exit, item: game.rifle },
    { x: berth.x, y: berth.y, item: game.objective },
  );

  game.log("Boarding drill retracted. Landing collar sealed to the hull.");

  game.log(
    "Retrieve the flight recorder from the bridge and return to this airlock.",
  );
}
