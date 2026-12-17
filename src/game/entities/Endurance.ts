import { ticksPerSecond } from "../timing.ts";
import { Circulation } from "./Circulation.ts";
import type { Player } from "./Player.ts";

const depletionRate = 0.04;

// track available effort, movement timing, and recovery from collapse.
export class Endurance {
  readonly circulation = new Circulation();
  speedFactor = 1;

  private reserve = 1;
  private strideTicks = 0;
  private sprinting = false;
  private sprintTicks = 0;
  private active = false;
  private balance = 1;
  private painTicks = 0;
  private bloodTicks?: number;

  get collapsed() {
    return !!this.bloodTicks || this.painTicks > 0 || this.balance < 1;
  }

  get moving() {
    return this.strideTicks > 0;
  }

  get pace() {
    if (this.collapsed) return "COLLAPSED";
    if (!this.active) return "RESTING";

    return this.sprinting ? "SPRINTING" : "WALKING";
  }

  speed(sprint: boolean, loadFactor: number) {
    if (this.collapsed) return 0;

    const walk = 1.4 + 1.6 * this.reserve;
    const boost = sprint ? 3 * (1 - (1 - this.reserve) ** 3) : 0;

    return ((walk + boost) * this.speedFactor) / loadFactor;
  }

  // charge movement time when the actor starts a step.
  stride(sprint: boolean, loadFactor: number) {
    const speed = this.speed(sprint, loadFactor);
    if (!speed) return;

    this.sprinting = sprint;
    // carry fractional ticks across strides to preserve the average speed
    this.strideTicks += ticksPerSecond / speed;
  }

  // use the stride timer so a held direction repeats only after recovery.
  swing(ticks: number) {
    this.sprinting = false;
    this.strideTicks = ticks;
  }

  // update fatigue and balance even when the actor is standing still.
  step(player: Player) {
    const wasCollapsed = this.collapsed;

    if (player.health.effectivePain < 60) this.painTicks = 0;
    else if (this.painTicks) this.painTicks--;

    if (player.health.painStep()) this.painTicks = 80;

    // give stabilized actors a way back up even without an infusion.
    if (!player.criticalBlood) this.bloodTicks = undefined;
    else if (this.bloodTicks === undefined || player.wound)
      this.bloodTicks = 4 * ticksPerSecond;
    else if (this.bloodTicks) this.bloodTicks--;

    if (this.collapsed) this.strideTicks = 0;

    this.active = this.moving;

    const demand = this.active
      ? (this.sprinting ? 1.35 : 0.35) * player.inventory.loadFactor
      : 0;

    const injury = Math.min(1, player.health.injury / 120);
    const loss = 1 - Math.max(0, player.blood) / 5000;
    this.circulation.step(demand, loss, injury, player.stress);

    const capacity = (1 - loss) ** 1.5 * (1 - injury * 0.35);
    const supply = (0.45 + this.circulation.aerobicSupport * 0.55) * capacity;

    this.updateReserve(capacity, supply - demand, player.pulse);
    this.strideTicks = this.moving ? this.strideTicks - 1 : 0;

    // test only on impact with the ground or after five uninterrupted seconds.
    if (!wasCollapsed && this.collapsed) player.health.breakBandages(0.04);

    this.sprintTicks = this.pace === "SPRINTING" ? this.sprintTicks + 1 : 0;

    if (this.sprintTicks >= 5 * ticksPerSecond) {
      this.sprintTicks = 0;
      player.health.breakBandages(0.01);
    }
  }

  private updateReserve(capacity: number, surplus: number, pulse: number) {
    // approach the current recovery ceiling gradually as the pulse settles
    const strain = this.circulation.strain;
    const ceiling = capacity * (1 - 0.55 * strain);
    const gap = ceiling - this.reserve;
    const recovery = (this.active ? 0.035 : 0.12) * ceiling;

    const change =
      surplus < 0
        ? depletionRate * surplus
        : Math.min(recovery, gap * 0.18, surplus * 0.14);

    this.reserve = Math.max(0, this.reserve + change / ticksPerSecond);

    if (this.collapsed) {
      this.balance = Math.min(1, this.balance + ceiling / (3 * ticksPerSecond));
      return;
    }

    if (this.reserve > 0 || pulse < 165 || !this.active) return;

    this.reserve = 0;
    this.balance = 0;
    this.strideTicks = 0;
    this.active = false;
  }
}
