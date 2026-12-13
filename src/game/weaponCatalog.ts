import {
  cell,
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
}

export interface WeaponDefinition {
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
  volley?: boolean;
}

export const weapons = {
  caster: {
    name: "Pulse caster",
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
    name: "3.7 mm rifle + GL",
    family: "caseless",
    grams: 3100,
    volume: 2400,
    carry: "slung",
    accuracy: 94,
    sound: "rifle",
    magazine: () => rifleMagazine(30),
    launcher: true,
    modes: [
      { id: "semi", label: "SEMI-AUTO", count: 1, penalty: 2 },
      { id: "burst", label: "BURST", count: 2, penalty: 5 },
      { id: "auto", label: "FULL-AUTO", count: 5, penalty: 10 },
    ],
  },
  shotgun: {
    name: "Shotgun",
    family: "brass",
    grams: 3000,
    volume: 2800,
    carry: "slung",
    accuracy: 85,
    sound: "shotgun",
    tube: { rounds: 5, capacity: 6 },
    volley: true,
    modes: [
      { id: "semi", label: "SEMI-AUTO", count: 1, penalty: 16 },
      { id: "pump", label: "PUMP", count: 1, penalty: 16, manual: true },
    ],
  },
} satisfies Record<string, WeaponDefinition>;
