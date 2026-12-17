import { Width, Height, type RelayHall } from "../../world/RelayHall.ts";
import type { ObjectId } from "../../world/Objects.ts";

const furnishings: [string, ObjectId, ObjectId][] = [
  ["Boarding airlock", "K", "T"],
  ["Engineering", "W", "K"],
  ["Engine room", "E", "W"],
  ["Electrical", "J", "J"],
  ["Life support", "A", "K"],
  ["Cargo hold", "+", "K"],
  ["Crew quarters", "H", "H"],
  ["Mess hall", "T", "C"],
  ["Infirmary", "H", "W"],
  ["Stores", "K", "+"],
  ["Bridge", "W", "C"],
];

export function starshipLayout(hall: RelayHall, random = Math.random) {
  const integer = (min: number, max: number) =>
    min + Math.floor(random() * (max - min + 1));
  hall.box(0, 0, Width, Height, "X");

  // grow connected compartments on a coarse grid. each new branch inherits
  // a route home. put the bridge at the greatest corridor depth.
  const rooms = [
    { col: 0, row: integer(0, 3), parent: -1, depth: 0, x: 0, y: 0 },
  ];

  while (rooms.length < furnishings.length) {
    const frontier = rooms.flatMap((r, parent) =>
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]
        .map(([dx, dy]) => ({
          col: r.col + dx,
          row: r.row + dy,
          parent,
          depth: r.depth + 1,
          x: 0,
          y: 0,
        }))
        .filter(
          (n) =>
            n.col >= 0 &&
            n.col < 5 &&
            n.row >= 0 &&
            n.row < 4 &&
            !rooms.some((other) => other.col === n.col && other.row === n.row),
        ),
    );

    rooms.push(frontier[integer(0, frontier.length - 1)]);
  }

  const bridge = rooms.reduce((best, r) => (r.depth >= best.depth ? r : best));
  const services = furnishings.slice(1, -1);

  for (const room of rooms) {
    const [name, a, b] =
      room === rooms[0]
        ? furnishings[0]
        : room === bridge
          ? furnishings.at(-1)!
          : services.splice(integer(0, services.length - 1), 1)[0];

    const halfW = integer(2, 4),
      halfH = integer(2, 3);
    room.x = 12 + room.col * 15 + integer(-2, 2);
    room.y = 7 + room.row * 13 + integer(-1, 1);

    for (let y = room.y - halfH; y <= room.y + halfH; y++)
      for (let x = room.x - halfW; x <= room.x + halfW; x++) {
        hall.box(x, y, 1, 1, ".");
        hall.at({ x, y }).room = name;
      }

    hall.place({ x: room.x - halfW + 1, y: room.y - halfH }, a);
    hall.place({ x: room.x + halfW - 1, y: room.y + halfH }, b);
    hall.place({ x: room.x - halfW, y: room.y + halfH }, "F");
  }

  hall.exit = { x: rooms[0].x, y: rooms[0].y };

  for (const room of rooms.slice(1)) {
    const from = rooms[room.parent];
    let x = from.x,
      y = from.y;
    const horizontal = from.row === room.row;
    const bend = Math.floor(horizontal ? (x + room.x) / 2 : (y + room.y) / 2);
    const path: { x: number; y: number }[] = [];

    function walk(toX: number, toY: number) {
      while (x !== toX || y !== toY) {
        x += Math.sign(toX - x);
        y += Math.sign(toY - y);

        if (hall.at({ x, y }).room) continue;

        hall.box(x, y, 1, 1, ".");
        hall.at({ x, y }).room = "Service passage";
        path.push({ x, y });
      }
    }

    if (horizontal) {
      walk(bend, y);
      walk(bend, room.y);
    } else {
      walk(x, bend);
      walk(room.x, bend);
    }

    walk(room.x, room.y);

    if (path.length) hall.place(path[path.length - 1], "D");
  }
}
