import { aimSpread, hitChance } from "./Aim.ts";
import type { Fluid } from "../world/Fluids.ts";
import type { Tile } from "../world/Tile.ts";
import { type RelayHall } from "../world/RelayHall.ts";
import { Health } from "./Health.ts";
import { Inventory } from "../inventory/Inventory.ts";
import { Endurance } from "./Endurance.ts";
import { distance, type Point } from "../world/geometry.ts";

export class Player {
  readonly endurance = new Endurance();
  position = { x: 8, y: 14 };
  readonly inventory = new Inventory();

  readonly health = new Health();

  fluid: Fluid = "blood";
  get leakRate() {
    return this.health.bleeding;
  }

  get wound() {
    return this.health.bleeding;
  }
  blood = 5000;
  stress = 0;
  focus = 0;
  private movementPenalty = 0;
  private firingPenalty = 0;

  target?: Point;

  get patches() {
    return this.inventory.patches.length;
  }

  get pulse() {
    return this.endurance.circulation.pulse;
  }

  get pressure() {
    return this.endurance.circulation.pressure;
  }

  private hall: RelayHall;
  constructor(hall: RelayHall) {
    this.hall = hall;
  }

  get cover() {
    if (this.target) return this.hall.firstCover(this.position, this.target);
  }

  get accuracy() {
    return this.target
      ? this.accuracyAt(this.target, this.cover)
      : this.aimQuality;
  }

  get aimQuality() {
    const strain = this.endurance.circulation.strain;
    const ceiling = 99 * (1 - this.movementPenalty) * (1 - 0.55 * strain);
    const base = this.inventory.active?.definition.accuracy ?? 85;

    const injury = Math.max(0, 4200 - this.blood) * 0.036;
    const aim = base + this.focus * 0.65 - this.stress * 0.35 - injury;

    return Math.max(
      0.1,
      Math.round(
        Math.min(ceiling, aim) -
          this.firingPenalty -
          this.health.pain * 0.4 -
          Math.min(15, this.health.injury * 0.05),
      ),
    );
  }

  get spread() {
    return aimSpread(this.aimQuality);
  }

  accuracyAt(point: Point, cover?: Tile) {
    const range = distance(this.position, point);
    const accuracy = hitChance(range, this.spread);
    if (!cover || range <= distance(this.position, cover)) return accuracy;

    return accuracy * (1 - cover.projectileBlock);
  }

  disturbAim(amount: number) {
    this.firingPenalty = Math.min(100, this.firingPenalty + amount);
  }

  private updateAim() {
    const pace = this.endurance.pace;
    const target =
      pace === "SPRINTING" || pace === "COLLAPSED"
        ? 1
        : pace === "WALKING"
          ? 0.45
          : 0;
    const ticks = target > this.movementPenalty ? 16 : 32;

    this.movementPenalty += (target - this.movementPenalty) / ticks;
    this.firingPenalty = Math.max(0, this.firingPenalty - 0.45);
  }

  get dead() {
    return this.blood <= 2000;
  }

  step(steady: boolean) {
    this.stress = Math.max(0, this.stress - 0.22);
    if (steady && this.target) this.focus = Math.min(60, this.focus + 2);

    this.blood -= this.wound / 20;
    this.endurance.step(this);
    this.updateAim();

    if (this.dead) return;
    return this.health.step(this.inventory);
  }
}
