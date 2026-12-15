import { Weapon } from "./Weapon.ts";
import { weapons } from "./weaponCatalog.ts";
import type { Game } from "./Game.ts";
import { Sentry } from "./Sentry.ts";
import { RentDue, rentLayout } from "./RentDue.ts";
import { Human } from "./Human.ts";
import { starshipLayout } from "../world/Starship.ts";
import { relayLayout, clubLayout } from "../world/Layouts.ts";
import {
  armor,
  magazine,
  medicine,
  medications,
  grenade,
  shells,
  cell,
  rifleMagazine,
  patch,
} from "../inventory/Item.ts";

export const maps = {
  relay: { name: "Relay Hall", layout: relayLayout, populate: populateRelay },
  club: { name: "Dance Club", layout: clubLayout, populate: populateClub },
  ship: {
    name: "Procedural Starship",
    layout: starshipLayout,
    populate: populateShip,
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

  game.items = [
    { ...game.player.position, item: game.caster },
    { x: 7, y: 14, item: game.shotgun },
    { x: 7, y: 15, item: shells(10) },
    { x: 8, y: 13, item: grenade() },
    { x: 8, y: 15, item: grenade() },
    { x: 9, y: 13, item: grenade(true) },
    { x: 9, y: 15, item: grenade(true) },
    { x: 55, y: 30, item: grenade() },
    { x: 72, y: 40, item: grenade(true) },
    { x: 40, y: 34, item: shells(8) },
    { x: 9, y: 14, item: game.rifle },
    { x: 10, y: 14, item: rifleMagazine() },
    { x: 10, y: 12, item: cell() },
    { x: 11, y: 12, item: new Weapon(weapons.archaic, game.inventory.body) },
    { x: 12, y: 12, item: magazine("7.62x39mm") },
    ...medications.map((name) => ({ x: 10, y: 15, item: medicine(name) })),
    ...medications.map((name) => ({ x: 33, y: 12, item: medicine(name) })),
    ...medications.map((name) => ({ x: 47, y: 23, item: medicine(name) })),
    { x: 11, y: 13, item: armor() },
    { x: 11, y: 15, item: armor(true) },
    { x: 22, y: 18, item: patch() },
    { x: 36, y: 10, item: cell() },
    {
      x: 12,
      y: 14,
      item: {
        kind: "cargo",
        name: "Relay battery",
        symbol: "B",
        grams: 7200,
        volume: 3700,
      },
    },
  ];

  game.log("Reach the cyan > airlock. Watch for red sentries.");
  game.log("Shotgun west, grenades north and south. G to collect or ready.");
  game.log("G to collect. Pulse caster here, rifle and spare mag east.");
}

// keep the dancers on the floor and the other guests in side rooms.
function populateClub(game: Game) {
  game.player.position = { x: 12, y: 24 };

  game.items.push(
    { ...game.player.position, item: game.rifle },
    { x: 13, y: 24, item: grenade() },
    ...medications.map((name) => ({ x: 12, y: 25, item: medicine(name) })),
  );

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

  game.objective = {
    kind: "cargo",
    name: "Flight recorder",
    symbol: "B",
    grams: 1800,
    volume: 1200,
  };

  game.items.push(
    { ...game.hall.exit, item: game.rifle },
    { x: berth.x, y: berth.y, item: game.objective },
  );

  game.log("Boarding drill retracted. Landing collar sealed to the hull.");

  game.log(
    "Retrieve the flight recorder from the bridge and return to this airlock.",
  );
}
