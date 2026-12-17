import { catalog, definition, type Gear } from "./catalog.ts";
import type { Weapon } from "./Weapon.ts";

export type { Weapon };

export const families = {
  energy: "ENERGY",
  brass: "PROJECTILE / JACKETED BRASS",
  caseless: "PROJECTILE / CASELESS",
  explosive: "PROJECTILE / EXPLOSIVE",
} as const;

export type WeaponFamily = keyof typeof families;
export type Caliber = "3.7 mm" | "3.0 mm" | "7.62x39mm" | ".44";

export type Magazine = Gear &
  (
    | { kind: "cell"; caliber?: never }
    | {
        kind: "magazine";
        caliber: Caliber;
        factorySealed?: boolean;
        unauthorized?: boolean;
      }
  ) & {
    rounds: number;
    capacity: number;
  };

export type LooseAmmo = Gear & {
  kind: "ammo";
  caliber: Caliber;
  rounds: number;
};

export type Armor = Gear & {
  kind: "armor";
  plated: boolean;
  condition: number;
};

export function armor(plated = false): Armor {
  return { ...definition(plated ? "plated" : "kevlar", "armor") };
}

export const medications = [
  "Nu-Flesh",
  "Re-Blood",
  "Painkillers",
  "Stimpack",
] as const;

export type Medication = (typeof medications)[number];

export type Supply = Gear &
  (
    | { kind: "medicine"; name: Medication }
    | { kind: "patch"; name: "Seal patch" }
  );

export function medicine(name: Medication): Supply {
  return { ...definition(name, "medicine") };
}

export function magazine(caliber: "3.0 mm" | "7.62x39mm"): Magazine {
  return loadedMagazine(
    caliber === "3.0 mm" ? "3.0 mm 20-round" : "7.62x39mm 30-round",
  );
}

// create fresh contents so consuming a supply never changes another kit.
export function medkit(id = "medkit"): Extract<Item, { kind: "medkit" }> {
  const kit = definition(id, "medkit");

  return {
    ...kit,
    contents: Object.entries(kit.limits).flatMap(([name, n]) =>
      Array.from({ length: n }, () =>
        name === "Seal patch" ? patch() : medicine(name as Medication),
      ),
    ),

    get grams(): number {
      return kit.grams + this.contents.reduce((sum, i) => sum + i.grams, 0);
    },
  };
}

export type Item =
  | (Gear & {
      kind: "medkit";
      contents: Supply[];
      limits: Record<string, number>;
    })
  | Supply
  | Armor
  | Weapon
  | Magazine
  | (Gear & { kind: "shells"; rounds: number })
  | (Gear & { kind: "casing"; rounds: number })
  | LooseAmmo
  | (Gear & { kind: "cargo" | "grenade" | "payload" });

// both fitted and loose magazines start at their catalog capacity.
export function loadedMagazine(id: string, rounds?: number): Magazine {
  const entry = catalog.get(id);

  if (entry?.kind !== "magazine" && entry?.kind !== "cell")
    throw new Error(`Invalid magazine ${id}`);

  return { ...entry, rounds: rounds ?? entry.capacity };
}

export function cell(): Magazine {
  return loadedMagazine("cell");
}

export function patch(): Supply {
  return { ...definition("patch", "patch") };
}

export function rifleMagazine(
  capacity: 30 | 50 = 50,
  rounds?: number,
): Magazine {
  return loadedMagazine(`3.7 mm ${capacity}-round`, rounds);
}

// stacks use per-unit values, including after a split, merge or reload.
function stack<T extends Gear>(entry: T, rounds: number) {
  return {
    ...entry,
    rounds,

    get grams(): number {
      return this.rounds * entry.grams;
    },

    get volume(): number {
      return this.rounds * entry.volume;
    },
  };
}

export function looseAmmo(
  rounds: number,
  caliber: Caliber = "3.7 mm",
): LooseAmmo {
  return stack(definition(caliber, "ammo"), rounds);
}

export function casing(name: string): Item {
  return stack(definition(name, "casing"), 1);
}

export function shells(rounds: number): Item {
  return stack(definition("shells", "shells"), rounds);
}

export function grenade(launcher = false): Item {
  return supply(launcher ? "payload" : "grenade");
}

// resolve any non-weapon pickup by its JSON key.
export function supply(id: string, count = 1): Item {
  const entry = catalog.get(id);
  if (!entry) throw new Error(`Unknown item ${id}`);

  switch (entry.kind) {
    case "gun":
      throw new Error(`List ${id} in weapons`);
    case "medkit":
      return medkit(id);
    case "magazine":
    case "cell":
      return loadedMagazine(id);
    case "ammo":
    case "casing":
    case "shells":
      return stack(entry, count);
    case "cargo":
    case "grenade":
    case "payload":
    case "medicine":
    case "patch":
    case "armor":
      return { ...entry };
    default:
      throw new Error(`Unknown item kind for ${id}`);
  }
}

// include ammunition and attachments in the carried mass.
export function weight(item: Item): number {
  if (item.kind === "magazine")
    return item.grams + item.rounds * definition(item.caliber, "ammo").grams;

  if (item.kind !== "gun") return item.grams;

  let grams = item.grams;
  if (item.magazine) grams += weight(item.magazine);
  if (item.launcher?.loaded) grams += definition("payload", "payload").grams;

  const loaded = item.tube?.rounds ?? item.breech?.rounds ?? 0;
  const rounds = loaded + Number(item.chambered);
  if (!rounds) return grams;

  const round = item.definition.volley
    ? definition("shells", "shells")
    : definition(item.caliber, "ammo");

  return grams + rounds * round.grams;
}

export function kg(grams: number) {
  return (grams / 1000).toFixed(2) + " kg";
}

export function liters(volume: number) {
  return Number((volume / 1000).toFixed(3)) + " L";
}
