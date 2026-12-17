// edit the physical codes on the right to rebind a control
export const bindings: Record<string, string[]> = {
  Enter: ["Enter", "NumpadEnter"],
  Escape: ["Escape"],
  ArrowUp: ["ArrowUp", "KeyK", "Numpad8"],
  ArrowDown: ["ArrowDown", "KeyJ", "Numpad2"],
  ArrowLeft: ["ArrowLeft", "KeyH", "Numpad4"],
  ArrowRight: ["ArrowRight", "KeyL", "Numpad6"],
  Numpad7: ["Numpad7"],
  Numpad9: ["Numpad9"],
  Numpad1: ["Numpad1"],
  Numpad3: ["Numpad3"],
  ShiftLeft: ["ShiftLeft", "ShiftRight"],
  Space: ["Space", "Numpad5"],
  KeyX: ["KeyX"],
  KeyN: ["KeyN"],
  KeyF: ["KeyF"],
  KeyG: ["KeyG"],
  KeyI: ["KeyI"],
  Slash: ["Slash", "NumpadDivide"],
  KeyP: ["KeyP"],
  KeyD: ["KeyD"],
  KeyQ: ["KeyQ"],
  KeyV: ["KeyV"],
  KeyO: ["KeyO"],
  KeyC: ["KeyC"],
  KeyU: ["KeyU"],
  KeyR: ["KeyR"],
  KeyT: ["KeyT"],
  KeyM: ["KeyM"],
  KeyB: ["KeyB"],
  Tab: ["Tab"],
  Delete: ["Delete"],
};

const lookup = new Map(
  Object.entries(bindings).flatMap(([key, codes]) =>
    codes.map((code) => [code, key] as const),
  ),
);

// look up the shared command for a physical key.
export function command(code: string) {
  return lookup.get(code);
}

export type Layout = "QWERTY" | "AZERTY";

// label the same physical switches on a traditional French AZERTY keyboard.
const azerty: Record<string, string> = {
  KeyQ: "A",
  KeyA: "Q",
  KeyW: "Z",
  KeyZ: "W",
  KeyM: ",",
  Semicolon: "M",
  Comma: ";",
  Period: ":",
  Slash: "!",
};

// translate labels only. physical codes stay identical on press and release.
function keycap(code: string, layout: Layout) {
  if (layout === "AZERTY" && azerty[code]) return azerty[code];

  return code
    .replace(/^Key/, "")
    .replace(/^Arrow/, "")
    .replace("Numpad", "Num ")
    .replace("Divide", "/")
    .replace("Slash", "/")
    .replace("ShiftLeft", "L Shift")
    .replace("ShiftRight", "R Shift")
    .toUpperCase();
}

// shifted shortcuts use the primary key, even when a keypad alias exists.
export function keyLabel(
  key: string,
  layout: Layout = "QWERTY",
  shift = false,
) {
  if (shift) return "SHIFT + " + keycap(bindings[key][0], layout);

  return bindings[key].map((code) => keycap(code, layout)).join(" / ");
}

// translate bracketed shortcuts without rewriting prose or action names.
export function shortcutHints(text: string, layout: Layout) {
  if (layout === "QWERTY") return text;

  return text.replace(/\[([A-Z/?])(\/ESC)?\]/g, (_, key, alternative) => {
    const code = key === "/" || key === "?" ? "Slash" : "Key" + key;
    const label = keycap(code, layout);
    const prefix = key === "?" ? "SHIFT + " : "";

    return `[${prefix}${label}${alternative ?? ""}]`;
  });
}

const directions: Record<string, number> = {
  ArrowUp: 8,
  ArrowDown: 2,
  ArrowLeft: 4,
  ArrowRight: 6,
  Numpad1: 1,
  Numpad3: 3,
  Numpad7: 7,
  Numpad9: 9,
};

export function direction(key: string) {
  const n = directions[key];
  if (n) return [((n - 1) % 3) - 1, 1 - Math.floor((n - 1) / 3)];
}

export const help = [
  ["Enter", "Menu / confirm / restart"],
  ["Escape", "Cancel / back"],
  ["ArrowUp", "North / previous row"],
  ["ArrowDown", "South / next row"],
  ["ArrowLeft", "West / previous column"],
  ["ArrowRight", "East / next column"],
  ["Numpad7", "Northwest"],
  ["Numpad9", "Northeast"],
  ["Numpad1", "Southwest"],
  ["Numpad3", "Southeast"],
  ["ShiftLeft", "Sprint / hold for free aim"],
  ["Space", "Wait 1 second"],
  ["KeyX", "Examine tile"],
  ["KeyN", "Ready grenade"],
  ["KeyF", "Aim / fire (hold auto) / throw"],
  ["KeyG", "Collect / open pack / ready"],
  ["KeyG", "Take from adjacent tile", true],
  ["KeyI", "Inventory"],
  ["KeyP", "Pickup to body / pack"],
  ["Slash", "Wear / drop pack or armor"],
  ["Slash", "Inspect selected item", true],
  ["KeyD", "Drop held / selected item"],
  ["KeyQ", "Switch held weapon"],
  ["KeyV", "Change mode"],
  ["KeyC", "Cycle / open or close / sync"],
  ["KeyO", "Open nearest door", true],
  ["KeyC", "Close nearest door", true],
  ["KeyU", "Unload / remove one round"],
  ["KeyR", "Load / add one round"],
  ["KeyT", "Launcher / transfer"],
  ["KeyM", "Medical"],
  ["KeyB", "Bandage"],
  ["Tab", "Inventory side / debug tab"],
  ["Delete", "Remove at debug cursor"],
] as const;
