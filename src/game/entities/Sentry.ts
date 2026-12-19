import { CombatMovement } from "./CombatMovement.ts";
import { splatter } from "../../world/Fluids.ts";
import { Container } from "../../inventory/Container.ts";
import { Weapon } from "../items/Weapon.ts";
import { weapons } from "../items/weaponCatalog.ts";
import type { Fluid } from "../../world/Fluids.ts";
import { distance, ray, type Point } from "../../world/geometry.ts";
import type { Game } from "../Game.ts";

// move toward the player and attack when there is a clear line of sight.
export class Sentry {
  readonly name: string = "Sentry";
  readonly glyph: string = "d";
  position: Point;
  fluid: Fluid | undefined = "oil";
  leakRate = 0;
  spillOnDeath = 8;

  readonly weapon: Weapon;
  private combatMovement = new CombatMovement();
  private integrity = 60;

  constructor(position: Point, energy = false) {
    this.weapon = new Weapon(
      energy ? weapons.caster : weapons.plainRifle,
      new Container(8000, 4000),
    );

    this.position = position;
  }

  // accumulate melee damage until the chassis gives way.
  meleeHit(damage: number) {
    this.integrity -= damage;
    return this.integrity <= 0;
  }

  step(game: Game) {
    game.reloadEnemy(this, this.weapon);
    if (game.system.debug.invisible) {
      this.combatMovement.reset();
      return;
    }

    const { player, hall, tick } = game;
    const range = distance(this.position, player.position);

    if (range <= 13 && hall.clear(this.position, player.position)) {
      const next = this.combatMovement.step(
        game,
        this.position,
        player.position,
        13,
        tick % 14 === 0,
      );
      if (next) this.position = next;

      if (tick % 70 === 0) attack(game, this.position, this.weapon);
      return;
    }

    this.combatMovement.reset();
    if (range > 21 || tick % 14) return;

    const next = ray(this.position, player.position)[0];

    if (
      !next ||
      !hall.canMove(this.position, next, true) ||
      game.occupied(next)
    )
      return;

    if (hall.setDoor(next, true)) return;

    this.position = next;
  }
}

// animate resolved shots independently so simultaneous attacks stay visible.
export interface IncomingShot {
  origin: Point;
  target: Point;
  start: number;
  duration: number;
  spacing?: number;
}

// resolve an incoming attack and show the result to the player.
export function attack(
  game: Game,
  position: Point,
  weapon: Weapon,
  chance = 0.5,
) {
  if (!weapon.spend()) return;

  const energy = weapon.family === "energy";
  game.emit(weapon.definition.sound, position);
  if (!game.flash) game.trace = [];
  game.flash = 5;

  const roll = Math.random();
  const cover = game.hall.firstCover(position, game.player.position);
  const coverChance = cover?.projectileBlock ?? 0;
  const intercepted = cover && roll >= 1 - coverChance;
  const target = intercepted ? cover : game.player.position;

  const until = game.tick + 5;
  game.sight.flash([position], 8, until);

  if (energy) {
    game.trace = ray(position, target);
    game.sight.flash(game.trace, 5, until);
  } else {
    const volley = weapon.definition.volley;
    const speed = volley ? 3 : 4;

    game.incomingShots.push({
      origin: { ...position },
      target: { x: target.x, y: target.y },
      start: game.tick,
      duration: Math.max(2, Math.ceil(distance(position, target) / speed)),
      spacing: volley?.spacing,
    });
  }

  if (intercepted) {
    game.incoming ??= "miss";

    game.damageObject(cover);
    return;
  }

  if (roll >= chance * (cover ? 1 - coverChance : 1)) {
    game.incoming ??= "miss";
    return;
  }

  game.incoming = "hit";
  if (game.system.debug.godMode) return;

  const source = energy ? "energy" : weapon.tube ? "pellet" : "rifle";
  const hit = game.player.receiveHit(source, weapon.ammunition);
  let bleeding = hit.rate;

  if (weapon.tube) {
    for (let i = 1; i < 5; i++)
      if (Math.random() < chance && !game.player.dead)
        bleeding += game.player.receiveHit(source, weapon.ammunition).rate;
  }

  if (bleeding)
    splatter(
      game.hall,
      position,
      game.player.position,
      game.player.fluid,
      weapon.splatterRange,
    );

  if (weapon.tube)
    return game.log(
      "Shotgun hit! " +
        (bleeding ? "-" + bleeding + " ML/S" : "Armor stopped."),
    );

  game.log(
    (hit.rate ? "Wounded! " : "Hit! ") +
      hit.part.name +
      " (" +
      hit.outcome +
      ")" +
      (hit.rate ? "  -" + hit.rate + " ML/S" : ""),
  );
}
