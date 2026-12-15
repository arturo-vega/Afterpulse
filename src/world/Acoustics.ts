import { Width, Height, type RelayHall } from "./RelayHall.ts";
import type { Point } from "./geometry.ts";

export const speakerStrength = 38;

export const loudness = {
  energy: 24,
  rifle: 38,
  archaic: 72,
  shotgun: 46,
  launcher: 32,
  explosion: 60,
};

const index = (p: Point) => p.y * Width + p.x;

// track persistent music and short sounds as they spread through the map.
export class Acoustics {
  private hall: RelayHall;
  private music = new Uint8Array(Width * Height);
  private muffled = new Uint8Array(Width * Height);
  speakersActive = false;
  private revision = -1;
  private echoes: { field: Uint8Array; tick: number }[] = [];

  constructor(hall: RelayHall) {
    this.hall = hall;
  }

  // process louder paths first because sound can travel around a wall.
  private spread(
    sources: { point: Point; strength: number }[],
    field: Uint8Array,
    muffled?: Uint8Array,
  ) {
    const buckets: number[][] = [];

    for (const { point, strength } of sources) {
      const i = index(point);
      field[i] = Math.max(field[i], strength);
      (buckets[strength] ??= []).push(i);
    }

    for (let level = buckets.length - 1; level > 1; level--) {
      for (const i of buckets[level] ?? []) {
        if (field[i] !== level) continue;

        for (const j of [i - 1, i + 1, i - Width, i + Width]) {
          const tile = this.hall.tiles[j];

          if (
            !tile ||
            tile.vacuum ||
            Math.abs(tile.x - this.hall.tiles[i].x) > 1
          )
            continue;

          const loss = tile.opaque
            ? tile.object?.definition.door
              ? 17
              : 30
            : 1;

          const next = level - loss;
          if (next <= field[j]) continue;

          field[j] = next;

          if (muffled) muffled[j] = tile.opaque ? 1 : muffled[i];

          (buckets[next] ??= []).push(j);
        }
      }
    }
  }

  // rebuild speaker coverage when a door or sound source changes.
  musicAt(p: Point) {
    if (this.revision !== this.hall.acousticRevision) {
      this.revision = this.hall.acousticRevision;
      this.music.fill(0);

      const speakers = this.hall.tiles.flatMap((tile) => {
        const obj = tile.object;

        return obj?.definition.speaker && obj.powered
          ? [
              {
                point: tile,
                strength: Math.ceil(
                  (speakerStrength * obj.hp) / obj.definition.maxHp,
                ),
              },
            ]
          : [];
      });

      this.speakersActive = speakers.length > 0;
      this.muffled.fill(0);
      this.spread(speakers, this.music, this.muffled);
    }

    return this.music[index(p)];
  }

  musicMuffledAt(p: Point) {
    this.musicAt(p);
    return !!this.muffled[index(p)];
  }

  // return a lookup for how loudly each tile heard this event.
  emit(point: Point, strength: number, tick: number) {
    const field = new Uint8Array(Width * Height);
    this.spread([{ point, strength }], field);
    this.echoes.push({ field, tick });

    return (p: Point) => field[index(p)];
  }

  advance(tick: number) {
    this.echoes = this.echoes.filter((e) => tick - e.tick < 15);
  }

  // combine the local music level with recent sounds.
  levelAt(p: Point, tick: number) {
    return this.echoes.reduce(
      (peak, e) =>
        Math.max(peak, e.field[index(p)] * (1 - (tick - e.tick) / 15)),
      this.musicAt(p),
    );
  }
}
