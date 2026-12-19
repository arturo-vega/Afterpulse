import type { Point } from "../../world/geometry.ts";

export interface Bay extends Point {
  width: number;
  height: number;
  name: string;
}

// vary the two bends and shuffle tenants independently of mission placement.
export function stationPlan(random = Math.random) {
  const bend = random() < 0.5 ? 1 : -1;
  const offset = () => 2 + Math.floor(random() * 2);
  const tops = [23, 23 - bend * offset(), 23, 23 + bend * offset(), 23];
  const tenants = [
    "Pharmacy",
    "Outfitters",
    "Market",
    "Electronics",
    "Bar",
    "Bar",
    "Infirmary",
    "Infirmary",
    "Apartments",
    "Apartments",
    "Crew quarters",
    "Crew quarters",
    "Cargo hold",
    "Engineering",
    "Life support",
  ];

  const northCafe = random() < 0.5;
  const draw = () =>
    tenants.splice(Math.floor(random() * tenants.length), 1)[0];
  const bays: Bay[] = [];

  // leave four tiles between blocks for cross streets and their walls.
  for (const [i, top] of tops.entries()) {
    const x = 4 + i * 21;
    const width = 17;

    bays.push(
      { x, y: 3, width, height: 7, name: i === 4 ? "Bridge" : draw() },
      {
        x,
        y: 15,
        width,
        height: top - 16,
        name: i === 1 ? "Security" : i === 2 && northCafe ? "Canteen" : draw(),
      },
      {
        x,
        y: top + 11,
        width,
        height: 31 - top,
        name: i === 3 ? "Security" : i === 2 && !northCafe ? "Canteen" : draw(),
      },
      { x, y: 47, width, height: 7, name: i === 2 ? "Observation" : draw() },
    );
  }

  return { bays, tops };
}
