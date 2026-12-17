import data from "./items.json" with { type: "json" };
import type { Armor, Caliber, Supply } from "./Item.ts";
import type { WeaponDefinition } from "./weaponCatalog.ts";

export interface Gear {
  name: string;
  description: string;
  symbol: string;
  grams: number;
  volume: number;
}

export type Definition = Gear & { debugCount?: number } & (
    | (Omit<WeaponDefinition, "magazine"> & { kind: "gun"; magazine?: string })
    | Armor
    | Supply
    | { kind: "medkit"; limits: Record<string, number> }
    | { kind: "cell"; capacity: number }
    | {
        kind: "magazine";
        capacity: number;
        caliber: Caliber;
        factorySealed?: boolean;
      }
    | { kind: "ammo"; caliber: Caliber }
    | { kind: "cargo" | "grenade" | "payload" }
    | { kind: "shells" }
    | { kind: "casing" }
  );

// keep JSON templates separate from the mutable items owned by each actor.
export const catalog = new Map<string, Definition>();

for (const [id, entry] of Object.entries(data)) {
  if (
    !entry.name ||
    !entry.description ||
    !entry.symbol ||
    !Number.isFinite(entry.grams) ||
    entry.grams < 0 ||
    !Number.isFinite(entry.volume) ||
    entry.volume <= 0
  )
    throw new Error(`Invalid item data for ${id}`);

  const item = entry as Definition;

  if (item.kind === "magazine" || item.kind === "cell") {
    if (!Number.isSafeInteger(item.capacity) || item.capacity < 1)
      throw new Error(`Invalid capacity for ${id}`);
  }

  if (item.kind === "ammo" && id !== item.caliber)
    throw new Error(`Use the caliber as the loose ammunition ID for ${id}`);

  catalog.set(id, item);
}

// a magazine must reference ammunition that can be unloaded and weighed.
for (const [id, item] of catalog) {
  if (item.kind === "magazine" && catalog.get(item.caliber)?.kind !== "ammo")
    throw new Error(`Unknown ammunition for ${id}`);
}

// fail at the reference to a missing or incompatible catalog entry.
export function definition<K extends Definition["kind"]>(id: string, kind: K) {
  const entry = catalog.get(id);

  if (!entry || entry.kind !== kind)
    throw new Error(`Expected ${kind} item "${id}"`);

  return entry as Definition & { kind: K };
}
