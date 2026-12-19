import { defaultRound, type Ballistics } from "../items/catalog.ts";
import type { Player } from "./Player.ts";
import { inView } from "../../world/Viewport.ts";
import { Human } from "./Human.ts";
import type { Game } from "../Game.ts";
import type { Weapon } from "../items/Weapon.ts";
import { distance, type Point } from "../../world/geometry.ts";

// pursue the player with inherited equipment and a separate damage limit.
export class Zombie extends Human {
  private reachedCenter = false;
  private integrity = 115;
  private nextAttack: number;
  private remaining = 0;

  constructor(game: Game, position: Point, weapon?: Weapon) {
    super(game.hall, { ...position }, "Zombie");

    this.aggression = 10;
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
  override receiveHit(
    source: "rifle" | "pellet" | "energy",
    round: Ballistics = defaultRound(source),
  ) {
    const part = this.health.randomPart();

    this.damage(round.damage);

    return { part, rate: 0, outcome: this.destroyed ? "destroyed" : "torn" };
  }

  // hunt visible living creatures first. reaching the airlock unlocks pursuit through darkness.
  private prey(game: Game) {
    if (!game.zombieMadness)
      return game.system.debug.invisible ? undefined : game.player;

    if (distance(this.position, game.hall.exit) <= 1.5)
      this.reachedCenter = true;

    let visible: Player | undefined;
    let nearest: Player | undefined;
    let sightRange = Infinity;
    let huntRange = Infinity;

    for (const actor of [game.player, ...game.humans]) {
      if (actor === game.player && game.system.debug.invisible) continue;
      if (actor.dead || actor instanceof Zombie) continue;

      const range = distance(this.position, actor.position);
      if (
        range < sightRange &&
        inView(this.position, actor.position) &&
        game.sight.visibleFrom(this.position, actor.position)
      ) {
        visible = actor;
        sightRange = range;
      }

      if (
        this.reachedCenter &&
        range < huntRange &&
        (actor === game.player ||
          (actor instanceof Human && actor.name === "Security"))
      ) {
        nearest = actor;
        huntRange = range;
      }
    }

    return visible ?? nearest;
  }

  // choose between a close strike, a ranged attack, and pursuit.
  override act(game: Game) {
    if (this.dead) return;

    this.step();

    // finish the current stride before choosing another action.
    if (this.endurance.moving || this.endurance.collapsed) return;

    const victim = this.prey(game);
    if (!victim) {
      this.target = undefined;
      this.remaining = 0;
      if (game.zombieMadness) this.follow(game, game.hall.exit, false);
      return;
    }

    const p = victim.position;
    const range = distance(this.position, p);
    const weapon = this.inventory.active;
    if (weapon) game.reloadEnemy(this, weapon);

    this.target = undefined;

    if (range <= 1.5 && game.hall.clear(this.position, p)) {
      this.combatMovement.reset();
      if (game.tick >= this.nextAttack) {
        this.nextAttack = game.tick + 32;
        if (victim === game.player && game.system.debug.godMode) return;

        victim.blood -= 160;
        const wound = victim.health.hit(7);
        if (victim === game.player) game.log("Zombie strike. " + wound);
        else if (victim instanceof Human) victim.frighten(game.tick);
      }

      return;
    }

    if (weapon?.chambered && range <= 12 && game.hall.clear(this.position, p)) {
      this.target = { ...p };
      const next = this.combatMovement.step(
        game,
        this.position,
        p,
        12,
        !this.remaining,
      );
      if (next) this.walk(game, next, false);

      if (game.tick < this.nextAttack) return;

      // roll once to start a burst, then keep the weapon's automatic cadence.
      if (!this.remaining) {
        if (!this.wantsToFire()) return;

        if (Math.random() < 0.3 && weapon.selectMode("auto"))
          this.remaining = 4;
        else weapon.selectMode("semi");
      }

      if (victim === game.player) game.fireAtPlayer(this, weapon);
      else game.fireAt(this, weapon, p);

      if (this.remaining) this.remaining--;

      this.nextAttack = game.tick + (this.remaining ? 2 : 65);
      return;
    }

    this.combatMovement.reset();
    this.remaining = 0;
    this.follow(game, p, false);
  }
}
