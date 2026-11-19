import type { Weapon } from "../game/Weapon.ts";
export type { Weapon };
// storage uses grams and milliliters so exact fits stay exact
interface Gear {
  name: string;
  grams: number;
  volume: number;
  symbol: string;
}

export const families = {
  energy: "ENERGY",
  brass: "PROJECTILE / JACKETED BRASS",
  caseless: "PROJECTILE / CASELESS",
  explosive: "PROJECTILE / EXPLOSIVE",
} as const;

export type WeaponFamily = keyof typeof families;
export type Magazine = Gear &
  ({ kind: "cell" } | { kind: "magazine" }) & {
    rounds: number;
    capacity: number;
  };

export type LooseAmmo = Gear & { kind: "ammo"; rounds: number };

export type Item =
  | Weapon
  | Magazine
  | (Gear & { kind: "shells"; rounds: number })
  | LooseAmmo
  | (Gear & { kind: "patch" | "cargo" | "grenade" | "payload" });

export function cell(): Magazine {
  return {
    kind: "cell",
    name: "Pulse cell",
    symbol: "!",
    grams: 600,
    volume: 500,
    rounds: 6,
    capacity: 6,
  };
}

export function patch(): Item {
  return {
    kind: "patch",
    name: "Seal patch",
    symbol: "%",
    grams: 200,
    volume: 250,
  };
}

export function rifleMagazine(
  capacity: 30 | 50,
  rounds: number = capacity,
): Magazine {
  return {
    kind: "magazine",
    name: "3.7 mm magazine",
    symbol: "!",
    grams: capacity === 30 ? 180 : 250,
    volume: capacity === 30 ? 350 : 550,
    capacity,
    rounds,
  };
}

export function looseAmmo(rounds: number): LooseAmmo {
  return {
    kind: "ammo",
    name: "3.7 mm loose",
    symbol: "!",
    rounds,
    get grams() {
      return this.rounds * 10;
    },
    get volume() {
      return this.rounds * 5;
    },
  };
}

export function weight(item: Item): number {
  if (item.kind === "magazine") return item.grams + item.rounds * 10;
  if (item.kind === "gun")
    return (
      item.grams +
      (item.magazine ? weight(item.magazine) : 0) +
      (item.launcher?.loaded ? 400 : 0) +
      (item.tube?.rounds ?? 0) * 40 +
      (item.chambered ? (item.tube ? 40 : 10) : 0)
    );

  return item.grams;
}

export function kg(grams: number) {
  return (grams / 1000).toFixed(2) + " kg";
}

export function liters(volume: number) {
  return Number((volume / 1000).toFixed(3)) + " L";
}

export function shells(rounds: number): Item {
  return {
    kind: "shells",
    name: "Shells",
    rounds,
    symbol: "!",
    get grams() {
      return this.rounds * 40;
    },
    get volume() {
      return this.rounds * 50;
    },
  };
}

export function grenade(launcher = false): Item {
  return {
    kind: launcher ? "payload" : "grenade",
    name: launcher ? "Rifle grenade" : "Hand grenade",
    grams: 400,
    volume: 350,
    symbol: launcher ? "O" : "G",
  };
}
