import type { Ballistics } from "../items/catalog.ts";
import { aimSpread, hitChance } from "../Aim.ts";
import type { Fluid } from "../../world/Fluids.ts";
import type { Tile } from "../../world/Tile.ts";
import { type RelayHall } from "../../world/RelayHall.ts";
import { Health } from "./Health.ts";
import { Inventory } from "../../inventory/Inventory.ts";
import { Endurance } from "./Endurance.ts";
import { distance, same, type Point } from "../../world/geometry.ts";

const fullFocus = 300;
const focusPerTick = fullFocus / 60;

// combine health, movement, carried gear, and aim for a single actor.
export class Player {
  readonly endurance = new Endurance();
  position = { x: 8, y: 14 };
  readonly inventory = new Inventory();

  readonly health = new Health();

  fluid: Fluid = "blood";
  dripDelay = 0;

  get leakRate() {
    return this.health.bleeding;
  }

  get wound() {
    return this.health.bleeding;
  }

  get criticalBlood() {
    return this.blood < 3000;
  }

  get infusionRate() {
    return !this.dead && this.health.infusion ? 50 : 0;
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
    return this.endurance.circulation.pulse + this.health.pulseBoost;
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

  // combine exertion, injury, and stress into a single aim modifier.
  get readiness() {
    const strain = this.endurance.circulation.strain;
    const bloodLoss = Math.max(0, 4200 - this.blood) * 0.036;

    const condition =
      100 -
      this.stress * 0.45 -
      bloodLoss -
      Math.min(25, this.health.injury * 0.1);

    const ready =
      condition * (1 - this.movementPenalty) * (1 - 0.55 * strain) +
      20 * this.health.stimEffect;

    return Math.max(0, Math.min(100, ready) - this.health.flinchPenalty);
  }

  get aimQuality() {
    const base = this.inventory.active?.definition.accuracy ?? 85;

    // gain most of the benefit early while keeping the same maximum accuracy.
    const settled = 1 - (1 - this.focus / fullFocus) ** 2;
    const quality = (base * (0.62 + 0.38 * settled) * this.readiness) / 100;

    return Math.max(6, quality - this.firingPenalty);
  }

  get spread() {
    return aimSpread(this.aimQuality);
  }

  // apply the cover penalty only when the obstacle is closer than the target.
  accuracyAt(point: Point, cover?: Tile) {
    const range = distance(this.position, point);
    const accuracy = hitChance(range, this.spread);
    if (!cover || range <= distance(this.position, cover)) return accuracy;

    return accuracy * (1 - cover.projectileBlock);
  }

  disturbAim(amount: number) {
    this.firingPenalty = Math.min(48, this.firingPenalty + amount);
  }

  // smooth changes in movement and let the last shot's penalty fade.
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

    this.firingPenalty = Math.max(
      0,
      this.firingPenalty - (0.45 + 0.35 * this.health.stimEffect),
    );
  }

  protected get unarmoredLoss() {
    return 16;
  }

  // apply immediate blood loss separately from continued bleeding.
  receiveHit(source: "rifle" | "pellet" | "energy", round?: Ballistics) {
    const hit = this.health.gunshot(
      source,
      this.inventory.armor,
      undefined,
      round,
    );

    const exposed = hit.outcome === "solid" || hit.outcome === "glancing";
    this.blood -= hit.rate * (exposed ? this.unarmoredLoss : 16);
    this.stress = 55;

    return hit;
  }

  get dead() {
    return this.blood <= 2000 || this.health.fatalOverdose;
  }

  // advance recovery, blood volume, and aim together each tick.
  step() {
    if (this.dripDelay) this.dripDelay--;

    this.stress = Math.max(0, this.stress - 0.22);

    if (this.target && !same(this.target, this.position))
      this.focus = Math.min(fullFocus, this.focus + focusPerTick);
    else this.focus = 0;

    const infusion = this.infusionRate;
    if (infusion) this.blood = Math.min(5000, this.blood + infusion / 20);

    this.blood -= this.wound / 20;
    this.endurance.step(this);
    this.updateAim();

    if (this.dead) return;

    return this.health.step(this.inventory, this.pulse);
  }
}
