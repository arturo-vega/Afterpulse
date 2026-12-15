const dt = 1 / 20;

// move one simulation tick toward the target reading.
function approach(current: number, target: number, seconds: number) {
  return current + (target - current) * (dt / seconds);
}

// track exertion and blood loss between updates to the vital signs display.
export class Circulation {
  private workload = 0;
  private sustained = 0;
  private alert = 0;
  private exercise = 0;
  private drift = 0;
  private breath = 0;
  private ticks = 0;

  private systolic = 118;
  private diastolic = 76;

  pulse = 72;
  pressure = { systolic: 118, diastolic: 76 };

  get strain() {
    return Math.min(1, (this.alert + this.exercise + this.drift) / 120);
  }

  get aerobicSupport() {
    return Math.min(1, this.exercise / 92);
  }

  // update the underlying strain before sampling the monitor.
  step(demand: number, loss: number, injury: number, stress: number) {
    this.ticks++;

    const alarm = 155 * loss + 14 * injury + stress * 0.65;
    this.alert = approach(this.alert, alarm, alarm > this.alert ? 5 : 22);

    this.updateEffort(demand);
    this.updatePressure(loss);
    this.sample();
  }

  private updateEffort(demand: number) {
    // separate recent work from sustained effort so brief stops don't reset it
    this.workload = approach(
      this.workload,
      demand,
      demand > this.workload ? 5 : 2,
    );

    this.sustained = approach(this.sustained, demand > 0 ? 1 : 0, 7);

    const target = 80 * this.workload * this.sustained ** 2;

    this.exercise = approach(
      this.exercise,
      target,
      target > this.exercise ? 17 : 14,
    );

    this.drift = approach(this.drift, 14 * this.workload, 60);
  }

  private updatePressure(loss: number) {
    // early compensation narrows pulse pressure before both readings fall
    const compensation = Math.min(1, loss / 0.25);
    const deficit = Math.min(1, Math.max(0, loss - 0.18) / 0.42);
    const effort = this.exercise / 100;
    const tension = Math.max(0, this.alert - 155 * loss);

    const upper =
      118 +
      (54 * effort + 0.42 * tension) * (1 - deficit) -
      64 * deficit ** 1.5;

    const lower =
      76 - 3 * effort + 0.22 * tension + 6 * compensation - 46 * deficit ** 1.4;

    this.systolic = approach(this.systolic, upper, 2);
    this.diastolic = approach(this.diastolic, lower, 2);
  }

  private sample() {
    const slowWave =
      Math.sin(this.ticks * dt * 0.58) + 0.6 * Math.sin(this.ticks * dt * 0.21);
    const breathsPerMinute = 14 + 24 * this.strain + slowWave;
    this.breath += (2 * Math.PI * breathsPerMinute * dt) / 60;

    // sample at monitor cadence without feeding breathing variation back into fatigue
    if (this.ticks % 10) return;

    const respiratoryWave = Math.sin(this.breath) * (1 - 0.8 * this.strain);

    this.pulse = Math.round(
      72 + 120 * this.strain + 2.6 * respiratoryWave + slowWave,
    );

    this.pressure = {
      systolic: Math.round(this.systolic + slowWave - 1.4 * respiratoryWave),
      diastolic: Math.round(this.diastolic + 0.7 * slowWave - respiratoryWave),
    };
  }
}
