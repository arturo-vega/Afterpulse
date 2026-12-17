import type { Armor, Medication } from "../items/Item.ts";
import type { Inventory } from "../../inventory/Inventory.ts";

const analgesic = { duration: 900, onset: 100, fade: 240 };
const stim = { duration: 600, onset: 60, fade: 160 };
const flinchRecoveryTicks = 20;
const applicationTicks = 40;
const regrowthTicks = 90 * 20;

// smooth both ends of each dose independently, including overlapping doses.
function strength(doses: number[], profile: typeof stim) {
  let total = 0;

  for (const remaining of doses) {
    const t = Math.min(
      1,
      (profile.duration - remaining) / profile.onset,
      remaining / profile.fade,
    );

    total += t * t * (3 - 2 * t);
  }

  return total;
}

// keep active bleeding separate from damage that still needs to heal.
class BodyPart {
  name: string;
  rate = 0;
  sealed = 0;
  private covered = 0;

  get bandage() {
    return this.covered > 0;
  }

  // a later wound on the same limb can bleed without reopening the first.
  set bandage(applied: boolean) {
    this.covered = applied ? this.rate : 0;
  }

  constructor(name: string) {
    this.name = name;
  }

  get bleeding() {
    return this.rate - this.covered;
  }

  get status() {
    if (this.bleeding) return "BLEEDING  -" + this.bleeding + " ML/S";
    if (this.bandage) return "BANDAGED";
    return this.sealed ? "SEALED" : "HEALTHY";
  }
}

// manage wounds, treatment progress, pain, and overlapping doses.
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
  flinchTicks = 0;
  private flinchCooldown = 0;
  private pendingFlinch = false;
  private bandageBroke = false;

  private hurt(amount: number) {
    this.pain = Math.min(100, this.pain + amount);
    if (amount > 0 && this.effectivePain > 0) this.flinch();
  }

  private flinch() {
    this.pendingFlinch = true;
    this.flinchTicks = 3;
    this.flinchCooldown = flinchRecoveryTicks;
  }

  // recover over one second even if pain remains high after the flash.
  get flinchPenalty() {
    return 30 * (this.flinchCooldown / flinchRecoveryTicks);
  }

  // one collapse check per flinch, even if several pellets land together.
  painStep() {
    if (this.flinchTicks) this.flinchTicks--;
    if (this.flinchCooldown) this.flinchCooldown--;

    const pain = this.effectivePain;

    if (
      !this.flinchCooldown &&
      pain > 0 &&
      Math.random() < (pain / 100) ** 2 * 0.035
    )
      this.flinch();

    const flinched = this.pendingFlinch;
    this.pendingFlinch = false;

    return flinched && pain >= 80 && Math.random() < 0.25 + (pain - 80) * 0.03;
  }

  care?: {
    part: BodyPart;
    label: "BANDAGING" | "SEALING" | "REGROWING";
    ticks: number;
  };

  infusion = 0;
  regrowth?: { part: BodyPart; ticks: number; injury: number };
  painkillers: number[] = [];
  stimulants: number[] = [];
  private toxicity = 0;
  fatalOverdose = false;

  get painkillerEffect() {
    return Math.min(1, strength(this.painkillers, analgesic));
  }

  get stimEffect() {
    return Math.min(1, strength(this.stimulants, stim));
  }

  get effectivePain() {
    return Math.max(
      0,
      this.pain - 40 * this.painkillerEffect - 30 * this.stimEffect,
    );
  }

  get pulseBoost() {
    const load = strength(this.stimulants, stim);
    return Math.round(36 * load + 80 * Math.max(0, load - 1));
  }

  get overdose() {
    return (
      strength(this.stimulants, stim) >= 1.5 ||
      strength(this.painkillers, analgesic) >= 2.5
    );
  }

  // check treatment eligibility before consuming a supply.
  use(name: Medication, inventory: Inventory, part: BodyPart) {
    const item = inventory.supplies.find(
      (i) => i.kind === "medicine" && i.name === name,
    );

    if (item?.kind !== "medicine") return "No " + name + " on body.";
    if (this.care) return "Treatment in progress.";

    if (name === "Nu-Flesh") {
      if (!part.rate && !part.sealed) return "Select an injury.";
      if (this.regrowth) return "Regrowth already in progress.";

      this.care = { part, label: "REGROWING", ticks: applicationTicks };
      this.hurt(10);
    } else if (name === "Re-Blood") {
      if (this.infusion) return "Re-Blood already attached.";
      this.infusion = 400;
    } else if (name === "Painkillers")
      this.painkillers.push(analgesic.duration);
    else this.stimulants.push(stim.duration);

    inventory.consume(item);

    return name + " applied.";
  }

  get bleeding() {
    return this.parts.reduce((sum, p) => sum + p.bleeding, 0);
  }

  get injury() {
    return this.parts.reduce((sum, p) => sum + p.rate + p.sealed, 0);
  }

  get worst() {
    return this.parts.reduce((a, b) =>
      b.bleeding > a.bleeding ||
      (!a.rate && (b.rate || (!a.sealed && b.sealed)))
        ? b
        : a,
    );
  }

  // account for hit location and armor before applying a wound.
  gunshot(
    source: "rifle" | "pellet" | "energy",
    armor?: Armor,
    part = this.randomPart(),
    damage = 1,
  ) {
    // spread the same risk across the five pellets of a shotgun blast.
    this.breakBandages(source === "pellet" ? 0.004 : 0.02);

    const glancing = Math.random() < 0.24;

    const location =
      part.name === "HEAD"
        ? 1.4
        : part.name === "TORSO"
          ? 1.15
          : part.name === "STOMACH"
            ? 1
            : 0.65;

    const base = { rifle: 32, pellet: 11, energy: 44 }[source];

    let rate = Math.max(
      1,
      Math.round(base * damage * location * (glancing ? 0.2 : 1)),
    );

    let outcome = glancing ? "glancing" : "solid";

    if (
      armor &&
      armor.condition > 0 &&
      ["HEAD", "TORSO", "STOMACH"].includes(part.name)
    ) {
      const strength = (armor.condition / 100) * (armor.plated ? 1 : 0.72);
      const catchChance =
        { rifle: 0.72, pellet: 0.9, energy: 0.28 }[source] * strength;
      const roll = Math.random();

      armor.condition = Math.max(
        0,
        armor.condition - { rifle: 9, pellet: 3, energy: 14 }[source],
      );

      if (roll < catchChance) {
        this.care = undefined;
        this.hurt(glancing ? 4 : 10);

        return { part, rate: 0, outcome: "armor stopped" };
      }

      if (roll < catchChance + (1 - catchChance) * strength) {
        rate = Math.max(1, Math.round(rate * (1 - 0.7 * strength)));
        outcome = "armor softened";
      }
    }

    this.hit(rate, part, glancing ? 6 : Math.min(30, Math.ceil(rate * 0.65)));

    return { part, rate, outcome };
  }

  randomPart() {
    return this.parts[Math.floor(Math.random() * this.parts.length)];
  }

  // interrupt ongoing care and add the new injury to the selected part.
  hit(rate: number, part = this.randomPart(), pain = 25) {
    this.care = undefined;
    part.rate += rate;
    this.hurt(pain);

    return "Wounded! " + part.name + "   [B] BANDAGE   [M] MEDICAL";
  }

  // roll once per event regardless of how many wounds are dressed.
  breakBandages(chance: number) {
    const dressed = this.parts.filter((part) => part.bandage);
    if (!dressed.length || Math.random() >= chance) return;

    dressed[Math.floor(Math.random() * dressed.length)].bandage = false;
    this.bandageBroke = true;
  }

  // reserve treatment time for the selected wound.
  start(part: BodyPart, seal: boolean, inventory: Inventory) {
    if (this.care) return "Treatment in progress.";
    if (!part.rate) return "Nothing to do.";
    if (!seal && !part.bleeding) return "Already bandaged.";
    if (seal && !inventory.patches.length) return "No Seal Patch on body.";

    this.care = {
      part,
      label: seal ? "SEALING" : "BANDAGING",
      ticks: seal ? 40 : 20,
    };

    return (seal ? "Sealing " : "Bandaging ") + part.name + ". Hold position.";
  }

  // advance healing and drug effects, then finish any treatment due this tick.
  step(inventory: Inventory, pulse: number) {
    let message = this.bandageBroke
      ? "Bandage broke. Bleeding resumed."
      : undefined;
    this.bandageBroke = false;

    if (this.regrowth && --this.regrowth.ticks === 0) {
      const { part, injury } = this.regrowth;
      // leave later hits and any subsequent seals intact.
      part.sealed -= injury;
      this.regrowth = undefined;
      message = part.name + " healed.";
    }

    // bandaging and sealing stop bleeding. only regrowth removes the injury.
    const ongoing = Math.min(90, this.injury * 0.42 + (this.regrowth ? 8 : 0));
    this.pain = Math.max(ongoing, this.pain - 0.12);

    if (this.infusion) this.infusion--;

    const wasOverdosed = this.overdose;

    for (const doses of [this.painkillers, this.stimulants]) {
      for (let i = doses.length - 1; i >= 0; i--)
        if (--doses[i] <= 0) doses.splice(i, 1);
    }

    if (this.overdose) {
      if (!wasOverdosed) message = "OVERDOSE!";

      // overlapping stim effects become more dangerous as exertion raises pulse.
      this.toxicity +=
        strength(this.stimulants, stim) >= 1.5
          ? Math.max(1, (pulse - 190) / 12)
          : 1;

      if (this.toxicity >= 120) {
        this.fatalOverdose = true;

        return strength(this.stimulants, stim) >= 1.5
          ? "Fatal cardiac overload."
          : "Fatal overdose.";
      }
    } else this.toxicity = Math.max(0, this.toxicity - 1);

    if (!this.care || --this.care.ticks) return message;

    const { part, label } = this.care;
    this.care = undefined;

    if (label === "REGROWING") {
      part.sealed += part.rate;
      part.rate = 0;
      part.bandage = false;

      this.regrowth = {
        part,
        ticks: regrowthTicks - applicationTicks,
        injury: part.sealed,
      };

      return part.name + " regrowing.";
    }

    if (label === "BANDAGING") {
      this.hurt(5);
      part.bandage = true;
      return part.name + " bandaged.";
    }

    if (!inventory.patches.length) return "Seal patch unavailable.";

    inventory.consume(inventory.patches[0]);
    this.hurt(15);
    part.sealed += part.rate;
    part.rate = 0;
    part.bandage = false;

    return part.name + " sealed.";
  }
}
