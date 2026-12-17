import definitions from "./loadouts.json" with { type: "json" };
import type { Container } from "../../inventory/Container.ts";
import { Inventory } from "../../inventory/Inventory.ts";
import { loadedMagazine, supply, type Item } from "../items/Item.ts";
import { definition } from "../items/catalog.ts";
import { Weapon } from "../items/Weapon.ts";
import { weapons, type WeaponDefinition } from "../items/weaponCatalog.ts";

interface Gear {
  weapons: { id: string; magazine?: string }[];
  items: Record<string, unknown>;
  armor: string;
  rucksack: boolean;
}

// choose the magazine before the weapon chambers its first round.
function weaponFor(entry: Gear["weapons"][number]): WeaponDefinition {
  const { id, magazine } = entry;
  if (!Object.hasOwn(weapons, id)) throw new Error(`Unknown weapon ${id}`);

  if ("spares" in entry)
    throw new Error(`List extra magazines for ${id} in items`);

  const definition = weapons[id];
  if (magazine === undefined) return definition;

  const create = () => loadedMagazine(magazine);
  const standard = definition.magazine?.();
  const chosen = create();

  if (
    !standard ||
    standard.kind !== chosen.kind ||
    standard.caliber !== chosen.caliber
  )
    throw new Error(`Invalid magazine ${magazine} for ${id}`);

  return { ...definition, magazine: create };
}

// split loose rounds at both stack and storage limits, keeping magazines intact.
function store(storage: Container, create: () => Item, count: number) {
  let stored = 0;

  while (stored < count) {
    const item = create();
    let quantity = 1;

    if (
      item.kind === "ammo" ||
      item.kind === "shells" ||
      item.kind === "casing"
    ) {
      const room = Math.min(storage.maxItem, storage.capacity - storage.volume);
      quantity = Math.min(count - stored, Math.floor(room / item.volume));
      if (!quantity) break;

      item.rounds = quantity;
    }

    if (storage.add(item)) break;
    stored += quantity;
  }

  return stored;
}

// describe only the gear that made it into the player's inventory.
function label(item: Item) {
  if (item.kind === "magazine")
    return `${item.caliber} ${item.capacity}-round magazine`;
  if (item.kind === "ammo") return `${item.caliber} rounds`;

  if (item.kind === "gun" && item.magazine) {
    const unit = item.magazine.kind === "cell" ? "cell" : "mag";
    return `${item.name}   ${item.magazine.capacity}-round ${unit} fitted`;
  }

  return item.name;
}

// resolve overflow during preview and repeat the same placement on deployment.
function equip(inv: Inventory, gear: Gear, warn?: (message: string) => void) {
  const lines: string[] = [];

  if (typeof gear.rucksack !== "boolean")
    throw new Error("Expected rucksack flag");

  inv.resetEquipment(gear.rucksack);

  const add = (create: () => Item, count: number) => {
    const body = store(inv.body, create, count);
    const packed = gear.rucksack ? store(inv.pack, create, count - body) : 0;
    const kept = body + packed;
    const name = label(create());

    if (kept < count)
      warn?.(`Discarded ${count - kept} × ${name} due to insufficient space.`);

    if (!kept) return;

    const amount = kept === 1 ? name : `${kept} × ${name}`;
    lines.push(packed ? `${amount} (${packed} packed)` : amount);
  };

  for (const entry of gear.weapons) {
    const definition = weaponFor(entry);
    add(() => new Weapon(definition, inv.body), 1);
  }

  for (const [id, count] of Object.entries(gear.items)) {
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1)
      throw new Error(`Invalid quantity for ${id}`);

    add(() => supply(id), count);
  }

  if (gear.armor !== "none") {
    inv.armor = { ...definition(gear.armor, "armor") };
    lines.push(inv.armor.name + " + helmet");
  }

  if (inv.packGrams) lines.push("Rucksack");
  if (!lines.length) lines.push("Empty hands. No armor or rucksack.");

  return lines;
}

// validate every kit before offering it on the selection screen.
export function prepareLoadout({
  name,
  quote,
  gear,
}: {
  name: string;
  quote: string;
  gear: Gear;
}) {
  try {
    if (typeof name !== "string" || !name.trim() || typeof quote !== "string")
      throw new Error("Expected a name and quote");

    const lines = equip(new Inventory(), gear, (message) =>
      console.warn(`Loadout "${name}": ${message}`),
    );

    return { name, quote, lines, deploy: (inv: Inventory) => equip(inv, gear) };
  } catch (error) {
    throw new Error(`Invalid loadout ${name}: ${error}`);
  }
}

export const loadouts = definitions.map(prepareLoadout);

if (!loadouts.length) throw new Error("At least one loadout is required");

export function deploy(inv: Inventory, index: number) {
  loadouts[index].deploy(inv);
}
