import type { RelayHall } from "../../world/RelayHall.ts";

// build the fixed corridors, cover, and lighting of the relay hall.
export function relayLayout(hall: RelayHall) {
  hall.box(54, 9, 1, 11, "X");

  for (const x of [15, 30, 44]) {
    hall.box(x, 1, 1, 11);
    hall.box(x, 17, 1, 11);
    hall.box(x, 5, 1, 2, ".");
    hall.box(x, 22, 1, 2, ".");
    hall.box(x, 9, 1, 2, "=");
    hall.box(x, 18, 1, 2, "=");
  }

  for (const x of [1, 16, 31, 45]) {
    hall.box(x, 9, 6, 1);
    hall.box(x + 4, 19, 5, 1);
    hall.box(x + 3, 4, 3, 2, "+");
    hall.box(x + 5, 23, 2, 2, "+");
  }

  for (const [x, y] of [
    [12, 17],
    [21, 12],
    [32, 20],
    [42, 16],
    [52, 9],
    [66, 17],
    [82, 13],
    [10, 37],
    [31, 42],
    [63, 48],
    [98, 39],
  ]) {
    hall.box(x, y, 1, 1, "O");
  }

  hall.box(11, 10, 2, 2, "+");
  hall.box(18, 16, 3, 2, "+");
  hall.box(27, 11, 2, 3, "+");
  hall.box(35, 15, 3, 2, "+");
  hall.box(47, 16, 2, 2, "+");

  for (const x of [58, 73, 88, 102]) {
    hall.box(x, 1, 1, 26);

    for (const y of [6, 15, 23]) hall.box(x, y, 1, 3, ".");

    hall.box(x - 5, 10, 3, 2, "+");
    hall.box(x - 7, 20, 6, 1);
    hall.box(x, 11, 1, 2, "=");
  }

  for (const x of [1, 19, 37, 55, 73, 91]) {
    hall.box(x, 28, 14, 1);
    hall.box(x + 5, 33, 1, 7);
    hall.box(x + 5, 45, 1, 11);
    hall.box(x + 6, 36, 7, 1);
    hall.box(x + 2, 47, 8, 1);
    hall.box(x + 8, 40, 3, 2, "+");
    hall.box(x + 12, 50, 3, 3, "+");
  }

  for (const [x, y] of [
    [7, 12],
    [13, 18],
    [24, 12],
    [38, 8],
    [47, 22],
    [50, 13],
    [62, 6],
    [69, 24],
    [80, 12],
    [96, 15],
    [103, 23],
    [8, 34],
    [18, 44],
    [34, 30],
    [39, 49],
    [51, 41],
    [64, 36],
    [72, 51],
    [86, 44],
    [96, 32],
    [103, 41],
  ]) {
    hall.box(x, y, 1, 1, "L");
  }
}

// connect both entrances with a loop behind the booth.
export function clubLayout(hall: RelayHall) {
  hall.box(1, 1, 107, 55, "X");

  for (const x of [15, 45]) hall.box(x, 6, 3, 33, ".");

  for (const y of [6, 36]) hall.box(18, y, 27, 3, ".");

  for (const x of [16, 46])
    for (const y of [7, 18, 30, 37]) hall.box(x, y, 1, 1, "F");

  for (const x of [7, 49])
    for (const y of [11, 29]) {
      hall.box(x, y, 7, 7, ".");
      hall.box(x === 7 ? 14 : 48, y + 3, 1, 1, "D");
      hall.box(x + 1, y + 1, 1, 1, "F");
      hall.box(x + 3, y + 4, 2, 1, "T");
      hall.box(x + 4, y + 5, 1, 1, "C");
      hall.box(x + 5, y + 1, 1, 1, "K");
    }

  for (const x of [19, 28, 37]) {
    hall.box(x, 40, 7, 6, ".");
    hall.box(x + 3, 39, 1, 1, "D");
    hall.box(x + 5, 44, 1, 1, "F");
    hall.box(x + 1, 41, 1, 2, "T");
    hall.box(x + 2, 44, 1, 1, "C");
  }

  hall.box(31, 35, 1, 1, "D");

  // leave a rear entrance behind the mixing console.
  hall.box(27, 10, 9, 4, ".");
  hall.box(31, 9, 1, 1, "D");
  hall.box(29, 13, 5, 1, "B");

  for (const x of [27, 35]) hall.box(x, 11, 1, 1, "P");

  hall.box(6, 22, 12, 5, ".");
  hall.box(18, 24, 1, 1, "D");
  hall.box(19, 14, 25, 21, ".");
  hall.box(44, 24, 1, 1, "D");
  hall.box(45, 22, 10, 5, ".");

  hall.exit = { x: 54, y: 24 };
  hall.box(7, 22, 1, 1, "F");
  hall.box(53, 22, 1, 1, "F");

  for (const x of [20, 42]) {
    for (const y of [17, 31]) hall.box(x, y, 1, 1, "S");
  }

  for (const x of [24, 31, 38]) {
    for (const y of [16, 32]) hall.box(x, y, 1, 1, "P");
  }

  for (let y = 18; y <= 30; y++)
    for (let x = 23; x <= 39; x++)
      hall.at({ x, y }).floor = { glyph: ".", material: "light panel" };
}

// stagger nearby groups of floor panels on the same beat.
export function panelPhase(x: number, y: number, tick: number) {
  return (Math.floor(x / 3) + Math.floor(y / 3) + Math.floor(tick / 12)) % 4;
}
