import {
  cell,
  magazine,
  type Caliber,
  rifleMagazine,
  type Magazine,
  type WeaponFamily,
} from "../inventory/Item.ts";
import type { loudness } from "../world/Acoustics.ts";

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

export interface WeaponDefinition {
  melee: { damage: number; recovery: number };
  name: string;
  family: WeaponFamily;
  grams: number;
  volume: number;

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
}

const shotgunVolley = { spacing: 0.025, damage: 2 };

const plainRifle = {
  name: "3.7 mm rifle",
  melee: { damage: 32, recovery: 9 },
  family: "caseless",
  grams: 2700,
  volume: 2100,
  carry: "slung",
  accuracy: 94,
  sound: "rifle",
  magazine: () => rifleMagazine(),

  modes: [
    { id: "semi", label: "SEMI-AUTO", count: 1, penalty: 2 },
    { id: "burst", label: "BURST", count: 2, penalty: 3 },
    { id: "auto", label: "FULL-AUTO", count: 1, penalty: 4 },
  ],
} satisfies WeaponDefinition;

// roll the magazine size separately for each enemy rifle.
export const enemyRifle = {
  ...plainRifle,
  magazine: () => rifleMagazine(Math.random() < 0.2 ? 30 : 50),
} satisfies WeaponDefinition;

// share the fixed stats and create fresh ammunition for each instance.
export const weapons = {
  caster: {
    name: "Pulse caster",
    melee: { damage: 39, recovery: 11 },
    family: "energy",
    grams: 3600,
    volume: 3500,
    carry: "slung",
    accuracy: 85,
    sound: "energy",
    magazine: cell,
    modes: [{ id: "semi", label: "SEMI-AUTO", count: 1, penalty: 0 }],
  },

  rifle: {
    ...plainRifle,
    name: "3.7 mm rifle + GL",
    melee: { damage: 36, recovery: 10 },
    launcher: true,
    grams: 3100,
    volume: 2400,
  },

  shotgun: {
    name: "Shotgun",
    melee: { damage: 35, recovery: 10 },
    family: "brass",
    grams: 3000,
    volume: 2800,
    carry: "slung",
    accuracy: 85,
    sound: "shotgun",
    tube: { rounds: 5, capacity: 6 },
    volley: shotgunVolley,
    modes: [
      { id: "semi", label: "SEMI-AUTO", count: 1, penalty: 16 },
      { id: "pump", label: "PUMP", count: 1, penalty: 16, manual: true },
    ],
  },

  plainRifle,

  archaic: {
    ...plainRifle,
    name: "Archaic rifle",
    melee: { damage: 42, recovery: 12 },
    family: "brass",
    caliber: "7.62x39mm",
    sound: "archaic",
    damage: 2,
    grams: 3800,
    magazine: () => magazine("7.62x39mm"),
    modes: [
      { id: "semi", label: "SEMI-AUTO", count: 1, penalty: 22, stress: 22 },
      { id: "auto", label: "FULL-AUTO", count: 1, penalty: 38, stress: 38 },
    ],
  },

  standard: {
    ...plainRifle,
    name: "Standard",
    melee: { damage: 21, recovery: 6 },
    carry: "holstered",
    caliber: "3.0 mm",
    grams: 700,
    volume: 650,
    accuracy: 83,
    damage: 0.75,
    heat: 5,
    autoHeat: 6,
    magazine: () => magazine("3.0 mm"),
    modes: [plainRifle.modes[0], plainRifle.modes[2]],
  },

  dirty: {
    name: "Dirty Gun",
    melee: { damage: 26, recovery: 7 },
    family: "brass",
    carry: "holstered",
    caliber: ".44",
    grams: 1150,
    volume: 850,
    accuracy: 82,
    sound: "rifle",
    damage: 1.5,
    breech: "Cylinder",
    modes: [{ id: "single", label: "SINGLE", count: 1, penalty: 14 }],
  },

  hunter: {
    name: "Hunter",
    melee: { damage: 35, recovery: 10 },
    family: "brass",
    carry: "slung",
    grams: 2900,
    volume: 2600,
    accuracy: 85,
    sound: "shotgun",
    volley: shotgunVolley,
    breech: "Barrels",
    modes: [{ id: "single", label: "SINGLE", count: 1, penalty: 18 }],
  },
} satisfies Record<string, WeaponDefinition>;
