import { Container } from "../inventory/Container.ts";
import {
  armor,
  magazine,
  rifleMagazine,
  medkit,
  shells,
  looseAmmo,
  type Item,
} from "../inventory/Item.ts";
import type { Inventory } from "../inventory/Inventory.ts";
import { Weapon } from "./Weapon.ts";
import { weapons } from "./weaponCatalog.ts";

export const loadouts = [
  {
    name: "Operator",
    quote: "We're not here to be a hero.",
    gear: [
      "3.7 mm rifle + GL      5 magazines of 50",
      "Standard              2 magazines",
      "Kevlar, plates and helmet",
      "Medkit",
    ],
  },

  {
    name: "Cowboy",
    quote: "This is my boomstick.",
    gear: [
      "Hunter                12 spare shells",
      "Dirty Gun             24 spare .44 rounds",
      "Kevlar and helmet",
    ],
  },

  {
    name: "Naked",
    quote: "Because showing up is half the battle.",
    gear: ["Empty hands. No armor or rucksack."],
  },
] as const;

// replace the default supplies with the selected starting equipment.
export function deploy(inv: Inventory, index: number) {
  const { body, pack } = inv;

  for (const storage of [body, pack])
    for (const item of [...storage.items]) storage.remove(item);

  // a starting kit must fit without silently dropping any supplies.
  const add = (item: Item) => {
    const error = body.add(item);
    if (error) throw new Error(item.name + " " + error);
  };

  switch (loadouts[index].name) {
    case "Operator":
      add(new Weapon(weapons.rifle, body));
      add(new Weapon(weapons.standard, body));

      for (let i = 0; i < 4; i++) add(rifleMagazine());

      add(magazine("3.0 mm"));
      add(medkit());
      inv.armor = armor(true);
      break;

    case "Cowboy":
      add(new Weapon(weapons.hunter, body));
      add(new Weapon(weapons.dirty, body));
      add(shells(12));
      add(looseAmmo(24, ".44"));
      inv.armor = armor();
      break;

    case "Naked":
      inv.pack = new Container(0, 0);
      inv.packGrams = 0;
      break;
  }
}
