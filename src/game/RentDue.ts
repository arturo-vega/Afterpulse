import { patch, shells } from "../inventory/Item.ts";
import type { RelayHall } from "../world/RelayHall.ts";
import type { Game } from "./Game.ts";
import { Human } from "./Human.ts";

const apartmentDoor = { x: 84, y: 28 };
const sideDoors = [
  { x: 43, y: 24 },
  { x: 59, y: 32 },
  { x: 75, y: 24 },
];

// run a single hallway from the courtyard to the tenant's front door.
export function rentLayout(hall: RelayHall) {
  hall.box(1, 1, 107, 55, "X");
  hall.exit = { x: 8, y: 28 };
  hall.box(8, 15, 27, 27, ".");

  for (const tile of hall.tiles) {
    if (!tile.object) tile.floor.material = "concrete";
  }

  // picnic tables and bins leave an open path from the street.
  for (const y of [21, 35]) {
    for (const x of [15, 26]) {
      hall.box(x, y, 3, 1, "T");
      hall.box(x + 1, y - 1, 1, 1, "C");
      hall.box(x + 1, y + 1, 1, 1, "C");
    }

    hall.box(21, y, 1, 1, "L");
  }

  hall.box(32, 16, 2, 2, "O");
  hall.box(9, 39, 3, 1, "+");
  hall.box(35, 28, 1, 1, "D");
  hall.box(36, 25, 48, 7, ".");

  // stagger the recesses and furniture to break up long sight lines.
  for (const { x, y } of sideDoors) {
    const top = y < 28 ? y - 6 : y + 1;
    hall.box(x - 4, top, 9, 6, ".");
    hall.box(x, y, 1, 1, "D");
    hall.box(x - 3, top + 1, 1, 2, "H");
    hall.box(x + 3, top + 1, 1, 1, "K");
    hall.box(x + 2, top + 4, 1, 1, "F");
  }

  for (const x of [40, 53, 69, 81]) hall.box(x, 28, 1, 1, "F");

  for (const x of [46, 66]) {
    hall.box(x, 25, 1, 4);
    hall.box(x + 9, 28, 1, 4);
    hall.box(x - 2, 29, 2, 1, "+");
    hall.box(x + 10, 27, 2, 1, "+");
  }

  hall.box(apartmentDoor.x, apartmentDoor.y, 1, 1, "D");
  hall.box(85, 22, 14, 13, ".");
  hall.box(86, 23, 3, 1, "K");
  hall.box(96, 23, 1, 3, "H");
  hall.box(94, 31, 3, 1, "T");
  hall.box(95, 32, 1, 1, "C");
  hall.box(91, 24, 1, 1, "L");
  hall.box(87, 33, 1, 1, "F");
}

// keep the encounter tied to the apartment, even if Gandere dies early.
export class RentDue {
  entered = false;
  private tenant: Human;

  constructor(game: Game) {
    game.player.position = { x: 14, y: 28 };
    this.tenant = new Human(game.hall, { x: 90, y: 28 }, "Gandere");
    game.humans.push(this.tenant);

    for (const [x, y] of [
      [13, 20],
      [18, 23],
      [26, 19],
      [30, 22],
      [15, 33],
      [20, 36],
      [25, 36],
      [30, 34],
    ]) {
      game.humans.push(new Human(game.hall, { x, y }, "Civillian"));
    }

    for (const [x, y] of [
      [44, 26],
      [52, 30],
      [63, 26],
      [78, 30],
    ]) {
      game.humans.push(new Human(game.hall, { x, y }, true));
    }

    game.items.push(
      { ...game.player.position, item: game.shotgun },
      { x: 15, y: 28, item: shells(12) },
      { x: 51, y: 25, item: patch() },
      { x: 86, y: 29, item: shells(8) },
      { x: 86, y: 30, item: patch() },
    );

    game.log("RENT'S DUE. Gandere hasn't paid in three months.");
    game.log("Head east. Gandere [G] lives at the end of the hall.");
  }

  // allow melee and automatic targeting after Gandere answers.
  isTarget(actor: Human) {
    return this.entered && actor === this.tenant;
  }

  // leave the cash on the death tile even if a blast destroys the body.
  dropMoney(game: Game, actor: Human) {
    if (actor !== this.tenant) return;

    game.objective = {
      kind: "cargo",
      name: "Rent Money",
      symbol: "$",
      grams: 50,
      volume: 50,
    };

    game.items.push({ ...actor.position, item: game.objective });
    game.log("Gandere dropped the Rent Money [$]. Press G to collect it.");
  }

  // entering the flat opens the side rooms once.
  enter(game: Game) {
    if (this.entered || game.player.position.x <= apartmentDoor.x) return;

    this.entered = true;

    if (this.tenant.dead) {
      game.log("Gandere's dead. Grab the Rent Money [$].");
    } else {
      game.log('You say "Rent is due, Gandere."');
      game.log('Gandere says "I litererally paid rent last week"');
    }

    for (const door of sideDoors) {
      game.hall.setDoor(door, true);

      const y = door.y + Math.sign(door.y - apartmentDoor.y);
      const position = { x: door.x, y };
      if (game.occupied(position) || game.hall.at(position).blocked) continue;

      const guard = new Human(game.hall, position, true);
      guard.hear(game.tick, { x: door.x, y: apartmentDoor.y });
      game.humans.push(guard);
    }

    game.log("Doors fly open behind you. Get the rent and escape west [>]!");
  }
}
