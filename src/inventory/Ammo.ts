import type { Play } from "../audio/Effects.ts";
import type { Container } from "./Container.ts";
import { looseAmmo, type Item, type Magazine, type Weapon } from "./Item.ts";

export type Overflow = (item: Magazine) => void;

export function manageAmmo(
  storage: Container,
  selected: Item,
  unload: boolean,
  overflow?: Overflow,
  sound?: Play,
) {
  if (
    selected.kind === "cell" ||
    (selected.kind === "gun" && selected.family === "energy")
  )
    return "Energy cells cannot be unpacked.";

  if (selected.kind === "gun" && selected.tube)
    return "Use the map controls for the tube.";

  if (selected.kind === "gun") {
    if (unload) return eject(storage, selected, overflow);

    return fit(storage, selected, sound);
  }

  if (selected.kind !== "magazine") return "Select a magazine or rifle.";
  const before = selected.rounds;
  const message = unload
    ? removeRound(storage, selected)
    : addRound(storage, selected);
  if (selected.rounds !== before) sound?.(unload ? "roundOut" : "roundIn");
  return message;
}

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

export function fit(storage: Container, weapon: Weapon, sound?: Play) {
  if (weapon.magazine) {
    sound?.("smack");
    return "You smack the magazine into the well.";
  }

  const next = storage.items
    .filter((item) => item.kind === "magazine")
    .sort((a, b) => b.rounds - a.rounds)[0];
  if (!next) return "No spare magazine here.";

  storage.remove(next);
  weapon.magazine = next;
  return "Magazine fitted.";
}

function removeRound(storage: Container, magazine: Magazine) {
  if (!magazine.rounds) return "Magazine empty.";

  const error = storage.add(looseAmmo(1));
  if (error) return error;

  magazine.rounds--;
  return "Unloaded one round.";
}

function addRound(storage: Container, magazine: Magazine) {
  if (magazine.rounds >= magazine.capacity) return "Magazine full.";

  const stack = storage.items.find(
    (item) => item.kind === "ammo" && item.rounds > 0,
  );
  if (stack?.kind !== "ammo") return "No loose rounds in this container.";

  magazine.rounds++;
  stack.rounds--;
  if (!stack.rounds) storage.remove(stack);

  return "Loaded one round.";
}
