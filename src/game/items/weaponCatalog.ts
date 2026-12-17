import type { Container } from "../../inventory/Container.ts";
import { Weapon } from "./Weapon.ts";
import { catalog, type Gear } from "./catalog.ts";
import {
  supply,
  loadedMagazine,
  type Caliber,
  rifleMagazine,
  type Magazine,
  type WeaponFamily,
} from "./Item.ts";
import type { loudness } from "../../world/Acoustics.ts";

export interface FireMode {
  id: string;
  label: string;
  count: number;
  penalty: number;
  manual?: boolean;
  stress?: number;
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

  magazine?: () => Magazine;
  tube?: { rounds: number; capacity: number };
  launcher?: boolean;
  volley?: { spacing: number; damage: number };

  caliber?: Caliber;
  damage?: number;
  heat?: number;
  autoHeat?: number;
  breech?: "Cylinder" | "Barrels";
  capacity?: number;
  casing?: string;
  chamberFromMagazine?: boolean;
}

// bind the magazine factory once but create a fresh magazine for every gun.
export const weapons: Record<string, WeaponDefinition> = Object.create(null);

for (const [id, entry] of catalog) {
  if (entry.kind !== "gun") continue;

  const { magazine, ...stats } = entry;
  if (!stats.modes?.length || !stats.melee || !stats.family)
    throw new Error(`Invalid weapon data for ${id}`);

  if (stats.breech && (!stats.capacity || stats.capacity < 1))
    throw new Error(`Missing breech capacity for ${id}`);

  if (magazine && loadedMagazine(magazine).caliber !== stats.caliber)
    throw new Error(`Incompatible magazine for ${id}`);

  if (stats.casing && catalog.get(stats.casing)?.kind !== "casing")
    throw new Error(`Invalid casing for ${id}`);

  weapons[id] = {
    ...stats,
    magazine: magazine ? () => loadedMagazine(magazine) : undefined,
  };
}

// roll the magazine size separately for each enemy rifle.
export const enemyRifle = {
  ...weapons.plainRifle,
  magazine: () => rifleMagazine(Math.random() < 0.2 ? 30 : 50),
} satisfies WeaponDefinition;

// spawn independent pickups for level placements and the debug menu.
export function pickup(id: string, body: Container, count = 1) {
  const gun = weapons[id];

  return gun ? new Weapon(gun, body) : supply(id, count);
}
