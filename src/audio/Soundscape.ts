import type { Game } from "../game/Game.ts";
import { speakerStrength } from "../world/Acoustics.ts";
import { distance } from "../world/geometry.ts";
import { synthesize, sampleRate, type Cue, type Play } from "./Effects.ts";

const rentTrack = new URL("../../resntsdue.opus", import.meta.url).href;
const clubTrack = new URL("../../cocaine.opus", import.meta.url).href;

// use the strongest nearby light to set the background hum.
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

// mix short effects, the lamp hum, and the current level music.
export class Soundscape {
  private context?: AudioContext;

  private musicTrack?: HTMLAudioElement;
  private musicFilter?: BiquadFilterNode;
  private muffled = false;
  private musicLevel = -1;
  private wantsMusic = false;
  private musicGain?: GainNode;

  private hum?: GainNode;
  private output?: AudioNode;
  private buffers = new Map<string, AudioBuffer>();

  private lastGame?: Game;
  private revision = -1;
  private position = "";

  // start audio on the first user gesture the browser accepts.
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
    if (this.wantsMusic && this.musicTrack?.paused)
      void this.musicTrack.play().catch(() => {});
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

  play: Play = (cue, delay = 0, volume = 1) => {
    if (!this.context || !this.output || document.hidden) return;

    const source = this.source(this.context, cue);
    const gain = this.context.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(this.output);
    source.start(this.context.currentTime + delay);
  };

  // stop the outgoing level during loadout selection or a silent level.
  pauseMusic() {
    if (!this.wantsMusic) return;

    this.wantsMusic = false;
    this.musicTrack?.pause();
  }

  // the rent soundtrack plays everywhere without affecting what actors hear.
  private updateMusic(game: Game, context: AudioContext) {
    const rent = game.level === "rent";
    const music = rent
      ? speakerStrength
      : game.acoustics.musicAt(game.player.position);

    if (!rent && !game.acoustics.speakersActive) return this.pauseMusic();

    const url = rent ? rentTrack : clubTrack;

    if (!this.musicTrack) {
      const track = new Audio(url);

      track.loop = true;
      this.musicGain = context.createGain();
      this.musicGain.gain.value = 0;

      this.musicFilter = context.createBiquadFilter();
      this.musicFilter.type = "lowpass";
      this.musicFilter.frequency.value = 20000;

      context.createMediaElementSource(track).connect(this.musicFilter);
      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.output!);
      this.musicTrack = track;
    }

    if (this.musicTrack.src !== url) {
      this.pauseMusic();
      this.musicTrack.src = url;
      this.musicLevel = -1;
    }

    if (!this.wantsMusic) {
      this.wantsMusic = true;
      void this.musicTrack.play().catch(() => {});
    }

    const muffled =
      !rent && game.acoustics.musicMuffledAt(game.player.position);

    if (
      this.musicGain &&
      (music !== this.musicLevel || muffled !== this.muffled)
    ) {
      this.muffled = muffled;

      this.musicFilter?.frequency.setTargetAtTime(
        muffled ? 650 : 20000,
        context.currentTime,
        0.09,
      );

      this.musicLevel = music;

      const volume = rent
        ? 0.65 * 0.25
        : (muffled ? 0.13 : 0.65) * (music / speakerStrength) ** 1.4;

      this.musicGain.gain.setTargetAtTime(volume, context.currentTime, 0.09);
    }
  }

  // follow the listener as they move between rooms.
  update(game: Game) {
    if (!this.context || !this.hum) return;

    this.updateMusic(game, this.context);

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
