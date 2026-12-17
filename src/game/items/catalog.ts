import weapons from "./weapons.json" with { type: "json" };
import medkits from "./medkits.json" with { type: "json" };
import patches from "./patches.json" with { type: "json" };
import medicine from "./medicine.json" with { type: "json" };
import armor from "./armor.json" with { type: "json" };
import cargo from "./cargo.json" with { type: "json" };
import type { Armor, Caliber, Supply } from "./Item.ts";
import type { WeaponDefinition } from "./weaponCatalog.ts";

export interface Gear {
  name: string;
  description: string;
  symbol: string;
  grams: number;
  volume: number;
}

export interface Ballistics {
  armorStopChance: number;
  armorWear: number;
  damage: number;
  splatterRange: number;
  casing?: string;
}

export type Definition = Gear & { debugCount?: number } & (
    | (WeaponDefinition & { kind: "gun" })
    | Armor
    | Supply
    | { kind: "medkit"; limits: Record<string, number> }
    | (Ballistics & { kind: "cell"; capacity: number })
    | {
        kind: "magazine";
        capacity: number;
        caliber: Caliber;
        factorySealed?: boolean;
      }
    | (Ballistics & { kind: "ammo"; caliber: Caliber })
    | { kind: "cargo" | "grenade" | "payload" }
    | (Ballistics & { kind: "shells" })
    | { kind: "casing" }
  );

// keep JSON templates separate from the mutable items owned by each actor.
export const catalog = new Map<string, Definition>();

// keep IDs unique across files so a loadout always resolves to one item.
function register(
  file: string,
  data: Record<string, Gear & { kind: string }>,
  kinds: Definition["kind"][],
) {
  for (const [id, entry] of Object.entries(data)) {
    const item = entry as Definition;

    if (catalog.has(id))
      throw new Error(`Duplicate item ID "${id}" in ${file}.json`);
    if (!kinds.includes(item.kind))
      throw new Error(
        `Unexpected kind "${item.kind}" for ${id} in ${file}.json`,
      );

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

    if (item.kind === "magazine" || item.kind === "cell") {
      if (!Number.isSafeInteger(item.capacity) || item.capacity < 1)
        throw new Error(`Invalid capacity for ${id}`);
    }

    if (item.kind === "ammo" && id !== item.caliber)
      throw new Error(`Use the caliber as the loose ammunition ID for ${id}`);

    catalog.set(id, item);
  }
}

register("weapons", weapons, [
  "gun",
  "ammo",
  "magazine",
  "shells",
  "cell",
  "casing",
  "grenade",
  "payload",
]);
register("medkits", medkits, ["medkit"]);
register("patches", patches, ["patch"]);
register("medicine", medicine, ["medicine"]);
register("armor", armor, ["armor"]);
register("cargo", cargo, ["cargo"]);

// check round stats and references after every item is registered.
for (const [id, item] of catalog) {
  if (item.kind === "ammo" || item.kind === "shells" || item.kind === "cell") {
    if (
      !Number.isFinite(item.damage) ||
      item.damage <= 0 ||
      !Number.isSafeInteger(item.splatterRange) ||
      item.splatterRange < 0
    )
      throw new Error(`Invalid ballistics for ${id}`);

    if (
      !Number.isFinite(item.armorStopChance) ||
      item.armorStopChance < 0 ||
      item.armorStopChance > 1 ||
      !Number.isFinite(item.armorWear) ||
      item.armorWear < 0
    )
      throw new Error(`Invalid armor stats for ${id}`);

    if (item.casing && catalog.get(item.casing)?.kind !== "casing")
      throw new Error(`Invalid casing for ${id}`);
  }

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

// resolve the round once for each weapon, including shells and energy cells.
export function ammunition(id: string) {
  const item = catalog.get(id);
  if (item?.kind !== "ammo" && item?.kind !== "shells" && item?.kind !== "cell")
    throw new Error(`Invalid ammunition ${id}`);

  return item;
}

// direct hits without a weapon use the standard round for their source.
export function defaultRound(source: "rifle" | "pellet" | "energy") {
  const gun = { rifle: "rifle", pellet: "shotgun", energy: "caster" }[source];
  return ammunition(definition(gun, "gun").ammunition);
}
