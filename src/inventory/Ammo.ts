import type { Play } from "../audio/Effects.ts";
import type { Container } from "./Container.ts";
import {
  limits,
  looseAmmo,
  type Item,
  type Magazine,
  type Weapon,
} from "./Item.ts";

export type SeatingLog = (message: string) => void;
export type Overflow = (item: Magazine) => void;

// apply inventory controls to the selected item in its current container.
export function manageAmmo(
  storage: Container,
  selected: Item,
  unload: boolean,
  overflow?: Overflow,
  sound?: Play,
  logSeating?: SeatingLog,
) {
  if (
    selected.kind === "cell" ||
    (selected.kind === "gun" && selected.family === "energy")
  )
    return "Energy cells cannot be unpacked.";

  if (selected.kind === "medkit") {
    const kit = selected.contents;

    if (unload) {
      const item = kit.at(-1);
      if (!item) return "Medkit empty.";

      const error = storage.add(item);
      if (error) return error;

      kit.pop();

      return item.name + " removed.";
    }

    const item = storage.items
      .filter((i) => i.kind === "medicine" || i.kind === "patch")
      .find(
        (i) => kit.filter((k) => k.name === i.name).length < limits[i.name],
      );

    if (!item) return "No matching supplies or slots full.";

    storage.remove(item);
    kit.push(item);
    sound?.("roundIn");

    return item.name + " packed.";
  }

  if (selected.kind === "gun" && selected.breech)
    return "Use C, R and U on the map.";
  if (selected.kind === "gun" && selected.tube)
    return "Use the map controls for the tube.";

  if (selected.kind === "gun") {
    if (unload) return eject(storage, selected, overflow);

    return fit(storage, selected, sound, logSeating);
  }

  if (selected.kind !== "magazine") return "Select a magazine, medkit or gun.";

  const before = selected.rounds;

  const message = unload
    ? removeRound(storage, selected)
    : addRound(storage, selected);

  // only a successful manual change breaks the factory seal.
  if (selected.rounds !== before) {
    if (selected.caliber === "3.7 mm" || selected.caliber === "3.0 mm")
      selected.unauthorized = true;

    sound?.(unload ? "roundOut" : "roundIn");
  }

  return message;
}

// keep the item fitted if there is nowhere to put it.
export function eject(storage: Container, weapon: Weapon, overflow?: Overflow) {
  const magazine = weapon.magazine;
  if (!magazine) return "No magazine fitted.";
  if (weapon.cooking && magazine.rounds) return "Magazine cooking off!";

  const error = storage.add(magazine);
  if (error && !overflow) return error;

  weapon.magazine = undefined;

  if (error && overflow) {
    overflow(magazine);
    return "Magazine dropped on the ground.";
  }

  return "Magazine removed.";
}

// roll once per insertion, with five smacks most likely and a long tail to fifteen.
function seatingEffort() {
  const weights = [4, 12, 20, 25, 15, 8, 5, 3, 2, 2, 1, 1, 1, 1];
  let roll = Math.random() * 100;

  for (const [index, weight] of weights.entries()) {
    roll -= weight;
    if (roll < 0) return index + 2;
  }

  return 15;
}

// prefer loaded factory magazines, then the fullest of each kind.
export function fit(
  storage: Container,
  weapon: Weapon,
  sound?: Play,
  logSeating?: SeatingLog,
) {
  if (weapon.magazine) {
    sound?.("smack");
    return "You smack the magazine into the well.";
  }

  const next = storage.items
    .filter((item) => item.kind === "magazine")
    .filter((item) => item.caliber === weapon.caliber)
    .sort((a, b) => {
      if (!a.rounds || !b.rounds) return b.rounds - a.rounds;

      const priority = Number(!!a.unauthorized) - Number(!!b.unauthorized);
      return priority || b.rounds - a.rounds;
    })[0];

  if (weapon.seating?.magazine !== next) weapon.seating = undefined;
  if (!next) return "No spare magazine here.";

  // keep the magazine in storage until the final smack seats it.
  if (next.unauthorized) {
    if (!weapon.seating) {
      weapon.seating = { magazine: next, remaining: seatingEffort() };
      const warning = "Unauthorized Magazines Will Void Warranty.";
      logSeating?.(warning);

      return warning;
    }

    sound?.("smack");
    logSeating?.("You smack the magazine into the well.");
    weapon.seating.remaining--;

    if (weapon.seating.remaining) return "[R] Smack magazine into place.";

    weapon.seating = undefined;
  }

  storage.remove(next);
  weapon.magazine = next;

  const confirmation = "Magazine fitted.";
  if (next.unauthorized) logSeating?.(confirmation);

  return confirmation;
}

function removeRound(storage: Container, magazine: Magazine) {
  if (!magazine.rounds) return "Magazine empty.";

  const error = storage.add(looseAmmo(1, magazine.caliber));
  if (error) return error;

  magazine.rounds--;

  return "Unloaded one round.";
}

function addRound(storage: Container, magazine: Magazine) {
  if (magazine.rounds >= magazine.capacity) return "Magazine full.";

  const stack = storage.items.find(
    (item) =>
      item.kind === "ammo" &&
      item.caliber === magazine.caliber &&
      item.rounds > 0,
  );

  if (stack?.kind !== "ammo") return "No loose rounds in this container.";

  magazine.rounds++;
  stack.rounds--;

  if (!stack.rounds) storage.remove(stack);

  return "Loaded one round.";
}
