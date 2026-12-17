import type { Container } from "../../inventory/Container.ts";
import { Weapon } from "./Weapon.ts";
import { ammunition, catalog, type Gear } from "./catalog.ts";
import { supply, loadedMagazine, type WeaponFamily } from "./Item.ts";
import type { loudness } from "../../world/Acoustics.ts";

export interface FireMode {
  id: string;
  label: string;
  count: number;
  penalty: number;
  manual?: boolean;
}

// recovery is measured in simulation ticks between swings.
export const brassKnuckles = { damage: 18, recovery: 6 };

export interface WeaponDefinition extends Gear {
  melee: { damage: number; recovery: number };
  family: WeaponFamily;

  accuracy: number;
  sound: keyof typeof loudness;
  carry: "slung" | "holstered";
  modes: readonly [FireMode, ...FireMode[]];

  magazine?: string;
  tube?: { rounds: number; capacity: number };
  launcher?: boolean;
  volley?: { spacing: number };

  ammunition: string;
  heat?: number;
  autoHeat?: number;
  breech?: "Cylinder" | "Barrels";
  capacity?: number;
  chamberFromMagazine?: boolean;
}

// validate weapon references before any actors spawn.
export const weapons: Record<string, WeaponDefinition> = Object.create(null);

for (const [id, entry] of catalog) {
  if (entry.kind !== "gun") continue;

  const { magazine } = entry;
  if (!entry.modes?.length || !entry.melee || !entry.family)
    throw new Error(`Invalid weapon data for ${id}`);

  if (entry.breech && (!entry.capacity || entry.capacity < 1))
    throw new Error(`Missing breech capacity for ${id}`);

  const round = ammunition(entry.ammunition);
  if (
    magazine &&
    (loadedMagazine(magazine).caliber ?? magazine) !== entry.ammunition
  )
    throw new Error(`Incompatible magazine for ${id}`);

  if (
    !!entry.volley !== (round.kind === "shells") ||
    (entry.family === "energy") !== (round.kind === "cell")
  )
    throw new Error(`Incompatible ammunition for ${id}`);

  weapons[id] = entry;
}

// spawn independent pickups for level placements and the debug menu.
export function pickup(id: string, body: Container, count = 1) {
  const gun = weapons[id];

  return gun ? new Weapon(gun, body) : supply(id, count);
}
