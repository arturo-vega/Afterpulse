import { Human } from "./Human.ts";
import { attack } from "./Sentry.ts";
import type { Game } from "./Game.ts";
import type { Weapon } from "./Weapon.ts";
import { distance, type Point } from "../world/geometry.ts";

// pursue the player with inherited equipment and a separate damage limit.
export class Zombie extends Human {
  private integrity = 115;
  private nextAttack: number;
  private remaining = 0;

  constructor(game: Game, position: Point, weapon?: Weapon) {
    super(game.hall, { ...position }, "Zombie");

    this.endurance.speedFactor = 0.5;
    this.state = "hunting";
    this.fluid = "ichor";
    this.nextAttack = game.tick + 20 + (position.x % 12);

    if (weapon) {
      weapon.changeOwner(this.inventory.body);
      this.inventory.body.add(weapon);
    }
  }

  override get dead() {
    return this.destroyed;
  }

  // ignore sound and fear while pursuing the player.
  override hear() {}

  override frighten() {}

  damage(amount: number) {
    this.integrity -= amount;
    if (this.integrity <= 0) this.destroyed = true;
  }

  // record impact damage without starting a bleeding wound.
  override receiveHit(source: "rifle" | "pellet" | "energy", damage = 1) {
    const part = this.health.randomPart();

    this.damage({ rifle: 32, pellet: 11, energy: 44 }[source] * damage);

    return { part, rate: 0, outcome: this.destroyed ? "destroyed" : "torn" };
  }

  // choose between a close strike, a ranged attack, and pursuit.
  override act(game: Game) {
    if (this.dead) return;

    this.endurance.step(this);

    // finish the current stride before choosing another action.
    if (this.endurance.moving || this.endurance.collapsed) return;

    const p = game.player.position;
    const range = distance(this.position, p);
    const weapon = this.inventory.active;

    if (range <= 1.5 && game.hall.clear(this.position, p)) {
      if (game.tick >= this.nextAttack) {
        this.nextAttack = game.tick + 32;
        game.player.blood -= 160;
        game.log("Zombie strike. " + game.player.health.hit(7));
      }

      return;
    }

    if (weapon?.chambered && range <= 12 && game.hall.clear(this.position, p)) {
      if (game.tick < this.nextAttack) return;

      if (!this.remaining) {
        if (Math.random() < 0.3 && weapon.selectMode("auto"))
          this.remaining = 4;
        else weapon.selectMode("semi");
      }

      attack(game, this.position, weapon, (this.accuracyAt(p) / 100) * 0.4);

      if (this.remaining) this.remaining--;

      this.nextAttack = game.tick + (this.remaining ? 2 : 65);
      return;
    }

    this.remaining = 0;
    this.follow(game, p, false);
  }
}
