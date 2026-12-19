export interface Appearance {
  glyph: string;
  texture?: string;
  material: string;
}

export interface ObjectDefinition extends Appearance {
  name: string;
  destructible: boolean;
  maxHp: number;

  blocksMovement: boolean;
  blocksVision: boolean;
  projectileBlock: number;

  lightSource?: { radius: number; humRadius?: number };
  terminal?: boolean;
  backupRadius?: number;
  requiresElectricity?: boolean;
  explosive?: boolean;
  door?: boolean;
  speaker?: boolean;
  pulsing?: boolean;
}

const wall = {
  name: "Wall",
  glyph: "#",
  material: "alloy",
  maxHp: 5,
  destructible: true,
  blocksMovement: true,
  blocksVision: true,
  projectileBlock: 1,
};

// fixtures leave the floor and sight lines clear even when powered off.
const lamp = {
  ...wall,
  projectileBlock: 0,
  blocksMovement: false,
  blocksVision: false,
};

const crate = {
  ...wall,
  name: "Crate",
  glyph: "+",
  material: "wood",
  maxHp: 2,
  blocksVision: false,
  projectileBlock: 0.25,
};

const barrel = {
  ...crate,
  name: "Barrel",
  glyph: "O",
  material: "steel",
  maxHp: 1,
};

const windowPane = {
  ...wall,
  name: "Window",
  glyph: "=",
  material: "glass",
  blocksVision: false,
  maxHp: 1,
};

const sconce = {
  ...wall,
  name: "Wall light",
  glyph: "*",
  requiresElectricity: true,
  lightSource: { radius: 17 },
};

export const objects = {
  pane: windowPane,
  reinforced: {
    ...windowPane,
    name: "Reinforced window",
    glyph: "%",
    destructible: false,
    maxHp: Infinity,
  },
  sconce,
  backup: { ...sconce, name: "Emergency wall light", backupRadius: 5 },
  shelf: { ...crate, name: "Shelf", glyph: "I", material: "steel" },
  counter: { ...crate, name: "Bar counter", glyph: "_" },
  terminal: {
    ...crate,
    name: "Terminal",
    glyph: "U",
    material: "steel",
    terminal: true,
  },
  "#": wall,
  "+": crate,
  O: barrel,
  "!": { ...barrel, name: "Volatile barrel", glyph: "!", explosive: true },
  "=": { ...wall, name: "Glass", material: "glass", glyph: "=", maxHp: 1 },
  L: {
    ...lamp,
    name: "Lamp",
    material: "ceramic",
    glyph: "L",
    maxHp: 2,
    requiresElectricity: true,
    lightSource: { radius: 24, humRadius: 12 },
  },

  F: {
    ...lamp,
    name: "Floor light",
    material: "polymer",
    glyph: "F",
    maxHp: 1,
    projectileBlock: 0,
    lightSource: { radius: 12 },
  },

  D: { ...wall, name: "Metal door", glyph: "D", material: "steel", door: true },
  S: {
    ...wall,
    name: "Speaker",
    glyph: "S",
    material: "composite",
    blocksVision: false,
    maxHp: 3,
    requiresElectricity: true,
    speaker: true,
  },

  P: {
    ...lamp,
    name: "Club lamp",
    glyph: "P",
    material: "glass",
    maxHp: 2,
    requiresElectricity: true,
    lightSource: { radius: 14 },
    pulsing: true,
  },

  B: { ...crate, name: "Mixing console", material: "steel", glyph: "B" },
  T: { ...crate, name: "Bolt-down table", glyph: "T", material: "laminate" },
  C: { ...crate, name: "Swivel chair", glyph: "C", material: "vinyl" },
  K: {
    ...wall,
    name: "Storage locker",
    glyph: "K",
    material: "steel",
    maxHp: 3,
  },

  H: { ...crate, name: "Crew bunk", glyph: "H", material: "fabric" },
  A: { ...wall, name: "Air scrubber", glyph: "A", material: "steel" },
  E: {
    ...wall,
    name: "Drive assembly",
    glyph: "E",
    material: "titanium",
    maxHp: 8,
  },

  W: { ...crate, name: "Work console", glyph: "W", material: "composite" },
  J: { ...wall, name: "Switchgear", glyph: "J", material: "ceramic", maxHp: 3 },
  X: {
    ...wall,
    name: "Shell",
    material: "shell",
    glyph: "X",
    maxHp: Infinity,
    destructible: false,
  },
} satisfies Record<string, ObjectDefinition>;

export type ObjectId = keyof typeof objects;

// keep damage, power, and door state local to one placed object.
export class WorldObject {
  readonly definition: ObjectDefinition;
  hp: number;
  powered = true;
  open = false;

  constructor(id: ObjectId) {
    this.definition = objects[id];
    this.hp = this.definition.maxHp;
  }

  get light(): ObjectDefinition["lightSource"] {
    const def = this.definition;
    if (this.hp < def.maxHp) return;

    if (def.requiresElectricity && !this.powered)
      return def.backupRadius ? { radius: def.backupRadius } : undefined;

    return def.lightSource;
  }
}
