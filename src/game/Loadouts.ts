import definitions from "./loadouts.json" with { type: "json" };
import type { Container } from "../inventory/Container.ts";
import { Inventory } from "../inventory/Inventory.ts";
import {
  armor,
  cell,
  grenade,
  looseAmmo,
  magazine,
  rifleMagazine,
  medications,
  medicine,
  medkit,
  patch,
  shells,
  type Item,
  type Magazine,
} from "../inventory/Item.ts";
import { Weapon } from "./Weapon.ts";
import { weapons, type WeaponDefinition } from "./weaponCatalog.ts";

interface Gear {
  weapons: { id: string; magazine?: string }[];
  items: Record<string, unknown>;
  armor: string;
  rucksack: boolean;
}

// fitted and loose magazines share the same capacity and ammunition factories.
const magazines = new Map<string, () => Magazine>([
  ["3.7 mm 30-round", () => rifleMagazine(30)],
  ["3.7 mm 50-round", () => rifleMagazine(50)],
  ["3.0 mm 20-round", () => magazine("3.0 mm")],
  ["7.62x39mm 30-round", () => magazine("7.62x39mm")],
  ["cell", cell],
]);

const supplies = new Map<string, () => Item>([
  ...magazines,
  ["shells", () => shells(1)],
  [".44", () => looseAmmo(1, ".44")],
  ["3.7 mm", () => looseAmmo(1, "3.7 mm")],
  ["3.0 mm", () => looseAmmo(1, "3.0 mm")],
  ["7.62x39mm", () => looseAmmo(1, "7.62x39mm")],
  ["medkit", medkit],
  ["patch", patch],
  ["grenade", grenade],
  ["payload", () => grenade(true)],
]);

for (const name of medications) supplies.set(name, () => medicine(name));

// choose the magazine before the weapon chambers its first round.
function weaponFor(entry: Gear["weapons"][number]): WeaponDefinition {
  const { id, magazine } = entry;
  if (!Object.hasOwn(weapons, id)) throw new Error(`Unknown weapon ${id}`);

  if ("spares" in entry)
    throw new Error(`List extra magazines for ${id} in items`);

  const definition: WeaponDefinition = weapons[id as keyof typeof weapons];
  if (magazine === undefined) return definition;

  const create = magazines.get(magazine);
  const standard = definition.magazine?.();
  const chosen = create?.();

  if (
    !create ||
    !standard ||
    !chosen ||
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

    if (item.kind === "ammo" || item.kind === "shells") {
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

    const create = supplies.get(id);
    if (!create) throw new Error(`Unknown item ${id}`);

    add(create, count);
  }

  if (gear.armor !== "none") {
    if (gear.armor !== "plated" && gear.armor !== "kevlar")
      throw new Error(`Unknown armor ${gear.armor}`);

    inv.armor = armor(gear.armor === "plated");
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
