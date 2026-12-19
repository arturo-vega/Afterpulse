import { furnish, type Furniture } from "../../world/Furniture.ts";
import { Width, Height, type RelayHall } from "../../world/RelayHall.ts";
import type { Game } from "../Game.ts";
import { Human } from "../entities/Human.ts";
import { Security } from "../Security.ts";
import { stationPlan, type Bay } from "./StationPlan.ts";

const suites: Record<string, Furniture[]> = {
  Bar: ["bar", "dining"],
  Infirmary: ["ward", "ward"],
  Apartments: ["berth", "dining"],
  "Crew quarters": ["berth", "berth"],
  Security: ["desk", "desk"],
  Bridge: ["desk", "desk"],
  Observation: ["dining", "dining"],
  Canteen: ["dining", "dining"],
  Engineering: ["machinery", "desk"],
  "Life support": ["machinery", "machinery"],
  "Cargo hold": ["freight", "freight"],
};

// label open floor so missions and patrols can use the generated geography.
function deck(hall: RelayHall, bay: Bay) {
  const { x, y, width, height, name } = bay;
  hall.box(x, y, width, height, ".");

  for (let j = y; j < y + height; j++)
    for (let i = x; i < x + width; i++) hall.at({ x: i, y: j }).room = name;
}

// give promenade shops a back entrance on the parallel service street.
function compartment(hall: RelayHall, bay: Bay) {
  const { x, y, height, name } = bay;
  deck(hall, bay);
  const exterior = y === 3 || y === 47;
  const secure = name === "Security" || name === "Bridge";

  for (const wall of [y - 1, y + height]) {
    if (wall === 2 || wall === 54) {
      hall.box(x + 2, wall, 13, 1, "reinforced");
      continue;
    }

    // open the entire cafe frontage into the central seating plaza.
    if (name === "Canteen" && wall !== 14 && wall !== 42) {
      deck(hall, { x, y: wall, width: bay.width, height: 1, name });
      hall.box(x, wall, 1, 1, "backup");
      hall.box(x + bay.width - 1, wall, 1, 1, "sconce");
      continue;
    }

    hall.box(x + 1, wall, 5, 1, secure ? "reinforced" : "pane");
    hall.box(x + 11, wall, 5, 1, secure ? "reinforced" : "pane");
    hall.box(x + 7, wall, 3, 1, secure ? "D" : ".");
    hall.box(x + 6, wall, 1, 1, exterior ? "backup" : "sconce");
    hall.box(x + 10, wall, 1, 1, "sconce");
  }

  const sets = suites[name] ?? ["retail", "retail"];
  for (const [i, group] of sets.entries())
    furnish(
      hall,
      { x: x + 2 + i * 9, y: y + Math.floor((height - 3) / 2) },
      group,
    );

  if (secure || name === "Engineering")
    hall.place({ x: x + 8, y: y + Math.floor(height / 2) }, "terminal");

  if (name === "Observation") hall.box(x + 6, 46, 5, 1, ".");
}

// cut a stepped promenade across the deck with four through streets.
export function stationLayout(hall: RelayHall, random = Math.random) {
  const { bays, tops } = stationPlan(random);
  hall.box(0, 0, Width, Height, "X");
  hall.box(4, 3, 101, 51, "#");
  hall.exit = { x: 4, y: 28 };

  for (const y of [11, 43])
    deck(hall, { x: 4, y, width: 101, height: 3, name: "Service hall" });

  for (const [i, top] of tops.entries()) {
    const x = 4 + i * 21;
    deck(hall, {
      x,
      y: top,
      width: 17,
      height: 10,
      name: i === 0 ? "Docks" : "Promenade",
    });
    if (!i) continue;

    deck(hall, { x: x - 3, y: 11, width: 2, height: 35, name: "Cross street" });
    const previous = tops[i - 1];
    deck(hall, {
      x: x - 4,
      y: Math.min(previous, top),
      width: 4,
      height: 10 + Math.abs(previous - top),
      name: "Promenade",
    });

    for (const y of [17, 38]) hall.box(x - 4, y, 1, 1, "backup");
  }

  for (const bay of bays) compartment(hall, bay);

  // flank the promenade with a docking apron and a viewing gallery.
  for (const x of [4, 94]) {
    deck(hall, {
      x,
      y: 23,
      width: 11,
      height: 10,
      name: x === 4 ? "Docks" : "Gallery",
    });
    hall.box(x === 4 ? 3 : 105, 24, 1, 8, "reinforced");
    hall.box(x + 3, 22, 1, 1, "backup");
    hall.box(x + 3, 33, 1, 1, "sconce");
  }

  hall.box(3, 28, 1, 1, "X");
  hall.place({ x: 6, y: 27 }, "terminal");
  furnish(hall, { x: 10, y: 30 }, "freight");
  furnish(hall, { x: 100, y: 25 }, "dining");
  furnish(hall, { x: 100, y: 29 }, "dining");
}

// choose the population separately so scenarios can supply their own objectives.
export function populateStation(game: Game, hostile = Math.random() < 0.75) {
  const { hall } = game;
  game.player.position = { x: 6, y: 28 };

  const route = [12, 33, 54, 75, 96].map((x) => {
    const lane = hall.tiles.filter(
      (t) =>
        t.x === x && ["Docks", "Promenade", "Gallery"].includes(t.room ?? ""),
    );
    return { x, y: lane[Math.floor(lane.length / 2)].y };
  });

  const docks = hall.tiles.filter(
    (t) => t.room === "Docks" && t.x <= 8 && !t.blocked,
  );
  game.security = hostile ? new Security(route, docks) : undefined;

  // distribute posts along all three corridors, leaving the arrival area clear.
  for (const { x, y } of route) {
    for (const row of [12, y, 44]) {
      if (x === 12 && row === y) continue;

      for (const dx of [-6, -2, 2, 6]) {
        const post = { x: x + dx, y: row };
        const role = hostile ? true : { side: "Security" as const, post };
        game.humans.push(new Human(hall, post, role));
      }
    }
  }

  const residents = hall.tiles.filter(
    (t) =>
      t.room &&
      !t.object &&
      ![
        "Service hall",
        "Cross street",
        "Promenade",
        "Docks",
        "Gallery",
        "Security",
        "Bridge",
      ].includes(t.room),
  );
  for (let i = 0; i < 52; i++) {
    const [{ x, y }] = residents.splice(
      Math.floor(Math.random() * residents.length),
      1,
    );
    game.humans.push(new Human(hall, { x, y }, "Civillian"));
  }

  game.log(
    hostile ? "Station guards are hostile." : "Station security is allied.",
  );
  game.log("Move north into U for station controls. Return to > to depart.");
}
