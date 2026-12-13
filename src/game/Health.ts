import type { Inventory } from "../inventory/Inventory.ts";

class BodyPart {
  name: string;
  rate = 0;
  bandage = 0;

  constructor(name: string) {
    this.name = name;
  }

  get bleeding() {
    return this.bandage ? 0 : this.rate;
  }

  get status() {
    if (this.bandage) return "BANDAGED  " + Math.ceil(this.bandage / 20) + " S";
    if (this.rate) return "BLEEDING  -" + this.rate + " ML/S";
    return "NOTHING TO DO";
  }
}

export class Health {
  readonly parts = [
    "HEAD",
    "TORSO",
    "STOMACH",
    "LEFT ARM",
    "RIGHT ARM",
    "LEFT LEG",
    "RIGHT LEG",
  ].map((name) => new BodyPart(name));
  pain = 0;
  care?: { part: BodyPart; seal: boolean; ticks: number };

  get bleeding() {
    return this.parts.reduce((sum, p) => sum + p.bleeding, 0);
  }

  get injury() {
    return this.parts.reduce((sum, p) => sum + p.rate, 0);
  }

  get worst() {
    return this.parts.reduce((a, b) =>
      b.bleeding > a.bleeding || (!a.rate && b.rate) ? b : a,
    );
  }

  gunshot() {
    const rate = 40 + Math.floor(Math.random() * 85);
    const part = this.randomPart();
    this.hit(rate, part);
    return part;
  }

  randomPart() {
    return this.parts[Math.floor(Math.random() * this.parts.length)];
  }

  hit(rate: number, part = this.randomPart()) {
    this.care = undefined;
    this.breakBandages(0.35);
    part.bandage = 0;
    part.rate += rate;
    this.pain = Math.min(100, this.pain + 25);
    return "Wounded! " + part.name + "   [B] BANDAGE   [M] MEDICAL";
  }

  breakBandages(chance: number) {
    let broken = false;
    for (const part of this.parts) {
      if (!part.bandage || Math.random() >= chance) continue;
      part.bandage = 0;
      broken = true;
    }
    if (broken) return "Bandage broke. Bleeding resumed.";
  }

  start(part: BodyPart, seal: boolean, inventory: Inventory) {
    if (!part.rate) return "Nothing to do.";
    if (!seal && part.bandage) return "Already bandaged.";
    if (seal && !inventory.patches.length) return "No Seal Patch on body.";
    this.care = { part, seal, ticks: seal ? 40 : 20 };
    return (seal ? "Sealing " : "Bandaging ") + part.name + ". Hold position.";
  }

  step(inventory: Inventory) {
    this.pain = Math.max(0, this.pain - 0.025);
    let message;
    for (const part of this.parts) {
      if (!part.bandage) continue;
      part.bandage--;
      if (!part.bandage) message = part.name + " bandage expired.";
    }

    if (!this.care) return message;
    this.care.ticks--;
    if (this.care.ticks) return message;
    const { part, seal } = this.care;
    this.care = undefined;
    this.pain = Math.min(100, this.pain + (seal ? 15 : 5));
    if (!seal) {
      part.bandage = 60 * 20;
      return part.name + " bandaged.";
    }

    inventory.body.remove(inventory.patches[0]);
    part.rate = 0;
    part.bandage = 0;
    return part.name + " sealed.";
  }
}
