import type { Game } from "../game/Game.ts";
import { distance } from "../world/geometry.ts";
import { synthesize, sampleRate, type Cue, type Play } from "./Effects.ts";

export function lampVolume({ hall, player }: Game) {
  let volume = 0;
  for (const tile of hall.tiles) {
    const radius = tile.object?.light?.humRadius;
    if (!radius) continue;
    const proximity = Math.max(0, 1 - distance(tile, player.position) / radius);
    volume = Math.max(volume, proximity ** 2);
  }
  return volume;
}

export class Soundscape {
  private context?: AudioContext;
  private hum?: GainNode;
  private output?: AudioNode;
  private buffers = new Map<string, AudioBuffer>();
  private lastGame?: Game;
  private revision = -1;
  private position = "";

  unlock = () => {
    if (typeof AudioContext === "undefined") return;
    if (!this.context) {
      const ctx = (this.context = new AudioContext());
      this.output = ctx.createDynamicsCompressor();
      this.output.connect(ctx.destination);
      this.hum = ctx.createGain();
      this.hum.gain.value = 0;
      this.hum.connect(this.output);
      const source = this.source(ctx, "hum");
      source.loop = true;
      source.connect(this.hum);
      source.start();
    }
    if (this.context.state === "suspended") void this.context.resume();
  };

  private source(ctx: AudioContext, cue: Cue | "hum") {
    let buffer = this.buffers.get(cue);
    if (!buffer) {
      const samples = synthesize(cue);
      buffer = ctx.createBuffer(1, samples.length, sampleRate);
      buffer.getChannelData(0).set(samples);
      this.buffers.set(cue, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    return source;
  }

  play: Play = (cue, delay = 0) => {
    if (!this.context || !this.output || document.hidden) return;
    const source = this.source(this.context, cue);
    source.connect(this.output);
    source.start(this.context.currentTime + delay);
  };

  update(game: Game) {
    if (!this.context || !this.hum) return;
    const { x, y } = game.player.position;
    const position = x + "," + y;
    if (
      this.lastGame === game &&
      this.position === position &&
      this.revision === game.hall.revision
    )
      return;
    this.lastGame = game;
    this.position = position;
    this.revision = game.hall.revision;
    this.hum.gain.setTargetAtTime(
      lampVolume(game),
      this.context.currentTime,
      0.075,
    );
  }

  visibility = () => {
    if (!this.context) return;
    if (document.hidden) void this.context.suspend();
    else void this.context.resume();
  };
}
