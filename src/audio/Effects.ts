export type Cue =
  | "roundIn"
  | "roundOut"
  | "step"
  | "shotgun"
  | "energy"
  | "rifle"
  | "archaic"
  | "pump"
  | "rack"
  | "remove"
  | "loadShell"
  | "loadLauncher"
  | "smack"
  | "insert"
  | "launcher"
  | "explosion";

export type Play = (cue: Cue, delay?: number, volume?: number) => void;

export const sampleRate = 24000;
const tau = 2 * Math.PI;

// build the sound once so repeated cues can reuse the same samples.
export function synthesize(cue: Cue | "hum") {
  const seconds =
    cue === "hum"
      ? 2
      : cue === "explosion"
        ? 1.6
        : cue === "shotgun"
          ? 0.8
          : 0.45;

  const samples = new Float32Array(sampleRate * seconds);
  let seed = 1789;

  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }

  // layer a falling tone with filtered noise and a short attack
  function layer(
    start: number,
    length: number,
    hz: number,
    volume: number,
    texture: number,
    cutoff: number,
  ) {
    let phase = 0;
    let filtered = 0;
    const alpha = 1 - Math.exp((-tau * cutoff) / sampleRate);
    const offset = Math.round(start * sampleRate);

    for (
      let i = 0;
      i < length * sampleRate && offset + i < samples.length;
      i++
    ) {
      const t = i / sampleRate;
      const envelope = Math.min(1, t * 1200) * Math.exp((-6 * t) / length);
      phase += (tau * hz * (1 + 1.4 * Math.exp(-60 * t))) / sampleRate;
      filtered += alpha * (noise() - filtered);

      samples[offset + i] +=
        envelope *
        volume *
        ((1 - texture) * Math.sin(phase) + texture * filtered * 2);
    }
  }

  function clack(start: number, hz: number) {
    layer(start, 0.055, hz, 0.29, 0.77, 6800);
    layer(start + 0.009, 0.085, hz * 0.35, 0.22, 0.5, 2100);
  }

  switch (cue) {
    case "roundIn":
      layer(0, 0.032, 1640, 0.26, 0.54, 7200);
      layer(0.012, 0.045, 760, 0.18, 0.3, 4200);
      break;

    case "roundOut":
      layer(0, 0.135, 2100, 0.13, 0.88, 6000);
      layer(0.035, 0.095, 3100, 0.09, 0.32, 7600);
      layer(0.078, 0.04, 1240, 0.17, 0.45, 5300);
      break;

    case "hum":
      for (let i = 0; i < samples.length; i++) {
        const t = (tau * i) / sampleRate;

        samples[i] =
          (0.035 * Math.sin(120 * t) +
            0.012 * Math.sin(240 * t) +
            0.006 * Math.sin(480 * t) +
            0.003 * Math.sin(1920 * t)) *
          (0.89 + 0.11 * Math.sin(3.5 * t));
      }

      break;

    case "step":
      layer(0, 0.19, 84, 0.23, 0.56, 620);
      layer(0.042, 0.15, 150, 0.11, 0.95, 2500);
      break;

    case "energy":
      layer(0, 0.075, 1150, 0.23, 0.35, 6500);
      layer(0.003, 0.32, 285, 0.38, 0.06, 3100);
      layer(0.025, 0.41, 570, 0.15, 0.08, 2600);
      break;

    case "archaic":
      layer(0, 0.18, 235, 1, 1, 7800);
      layer(0.003, 0.69, 75, 0.95, 0.68, 1400);
      layer(0.09, 0.85, 113, 0.35, 1, 2100);
      break;

    case "rifle":
      layer(0, 0.073, 320, 0.68, 0.85, 7400);
      layer(0.002, 0.26, 92, 0.6, 0.56, 1400);
      layer(0.067, 0.35, 120, 0.18, 1, 2300);
      break;

    case "shotgun":
      layer(0, 0.16, 160, 0.85, 0.94, 5100);
      layer(0.003, 0.54, 63, 0.84, 0.55, 960);
      layer(0.078, 0.71, 95, 0.46, 0.96, 1900);
      break;

    case "launcher":
      layer(0, 0.27, 82, 0.63, 0.57, 1200);
      break;

    case "explosion":
      layer(0, 0.21, 119, 0.9, 0.85, 3500);
      layer(0.009, 1.18, 43, 0.91, 0.52, 470);
      layer(0.085, 1.5, 68, 0.86, 0.93, 930);
      layer(0.26, 1.3, 52, 0.49, 0.87, 380);
      break;

    case "remove":
      clack(0, 1350);
      layer(0.04, 0.24, 330, 0.18, 0.98, 3300);
      break;

    case "loadShell":
      layer(0, 0.12, 410, 0.18, 0.95, 3600);
      clack(0.09, 1750);
      break;

    case "loadLauncher":
      layer(0, 0.22, 210, 0.23, 0.88, 1900);
      layer(0.15, 0.19, 108, 0.42, 0.44, 900);
      clack(0.23, 740);
      break;

    case "smack":
      layer(0, 0.095, 125, 0.54, 0.7, 1800);
      clack(0.012, 890);
      break;

    case "insert":
      layer(0, 0.22, 180, 0.18, 0.94, 1800);
      clack(0.08, 560);
      clack(0.105, 1620);
      break;

    case "pump":
    case "rack": {
      const gap = cue === "pump" ? 0.21 : 0.095;
      layer(0, gap, 240, 0.24, 0.92, 3200);
      clack(gap * 0.4, 620);
      layer(gap, 0.15, 190, 0.23, 0.94, 2900);
      clack(gap + 0.055, 910);
    }
  }

  for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(samples[i]);

  return samples;
}
