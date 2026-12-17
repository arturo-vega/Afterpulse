import type { Fluid } from "./Fluids.ts";
import { WorldObject, type ObjectId, type Appearance } from "./Objects.ts";

export type Glyph = ObjectId | ".";

// combine a floor, an optional object, and persistent fluid stains.
export class Tile {
  readonly x: number;
  readonly y: number;
  room?: string;

  get vacuum() {
    return this.floor.material === "vacuum";
  }

  floor: Appearance = { glyph: ".", material: "deck" };
  object?: WorldObject;
  stains?: Map<Fluid, number>;

  // accumulate each fluid independently so different stains can coexist.
  spill(
    fluid: Fluid,
    amount: number,
    onBlood?: (tile: Tile, amount: number) => void,
  ) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.stains ??= new Map();
    this.stains.set(fluid, this.amount(fluid) + amount);
    if (fluid === "blood") onBlood?.(this, amount);
  }

  amount(fluid: Fluid) {
    return this.stains?.get(fluid) ?? 0;
  }

  constructor(x: number, y: number, glyph: Glyph) {
    this.x = x;
    this.y = y;
    if (glyph !== ".") this.object = new WorldObject(glyph);
  }

  get glyph() {
    if (this.object?.open) return "/";
    return this.object?.definition.glyph ?? this.floor.glyph;
  }

  get material() {
    return this.object?.definition.material ?? this.floor.material;
  }

  get hp() {
    return this.object?.hp ?? 0;
  }

  get blocked() {
    if (this.object?.open) return false;
    return this.vacuum || (this.object?.definition.blocksMovement ?? false);
  }

  get opaque() {
    if (this.object?.open) return false;
    return this.object?.definition.blocksVision ?? false;
  }

  get projectileBlock() {
    if (this.object?.open) return 0;
    return this.object?.definition.projectileBlock ?? 0;
  }

  get cover() {
    return this.projectileBlock > 0 && this.projectileBlock < 1;
  }

  get solid() {
    return this.projectileBlock === 1;
  }
}

export function tile(x: number, y: number, glyph: Glyph) {
  return new Tile(x, y, glyph);
}
