import { leaveTrail } from "../world/Fluids.ts";
import { SystemMenu } from "./SystemMenu.ts";
import { Weapon } from "./Weapon.ts";
import { weapons } from "./weaponCatalog.ts";
import type { Play } from "../audio/Effects.ts";
import { MedicalMenu } from "./MedicalMenu.ts";
import { Explosions } from "./Explosions.ts";
import { Visibility } from "../world/Visibility.ts";
import { ProjectileFlight } from "./ProjectileFlight.ts";
import { InventoryMenu } from "../inventory/InventoryMenu.ts";
import {
  patch,
  grenade,
  shells,
  cell,
  rifleMagazine,
  type Magazine,
  type Item,
} from "../inventory/Item.ts";
import { Pulse } from "./Pulse.ts";
import { Targeting } from "./Targeting.ts";
import { same, type Point } from "../world/geometry.ts";
import { RelayHall } from "../world/RelayHall.ts";
import { Player } from "./Player.ts";
import { Sentry } from "./Sentry.ts";

export class Game {
  readonly system = new SystemMenu();
  readonly hall = new RelayHall();
  readonly sight = new Visibility(this.hall);
  readonly player = new Player(this.hall);
  readonly medical = new MedicalMenu(this.player);
  readonly inventory = this.player.inventory;
  readonly menu = new InventoryMenu(this.inventory);
  readonly caster = new Weapon(weapons.caster, this.inventory.body);

  readonly explosions = new Explosions();
  readonly shotgun = new Weapon(weapons.shotgun, this.inventory.body);
  readonly rifle = new Weapon(weapons.rifle, this.inventory.body);
  private cooldown = 0;

  enemies = [
    { x: 25, y: 14 },
    { x: 40, y: 8 },
    { x: 46, y: 22 },
    { x: 33, y: 40 },
    { x: 65, y: 15 },
    { x: 79, y: 42 },
    { x: 98, y: 44 },
  ].map((p, i) => new Sentry(p, i % 2 === 1));
  items: (Point & { item: Item })[] = [
    { ...this.player.position, item: this.caster },
    { x: 7, y: 14, item: this.shotgun },
    { x: 7, y: 15, item: shells(10) },
    { x: 8, y: 13, item: grenade() },
    { x: 8, y: 15, item: grenade() },
    { x: 9, y: 13, item: grenade(true) },
    { x: 9, y: 15, item: grenade(true) },
    { x: 55, y: 30, item: grenade() },
    { x: 72, y: 40, item: grenade(true) },
    { x: 40, y: 34, item: shells(8) },
    { x: 9, y: 14, item: this.rifle },
    { x: 10, y: 14, item: rifleMagazine(50, 20) },
    { x: 10, y: 12, item: cell() },
    { x: 22, y: 18, item: patch() },
    { x: 36, y: 10, item: cell() },
    {
      x: 12,
      y: 14,
      item: {
        kind: "cargo",
        name: "Relay battery",
        symbol: "B",
        grams: 7200,
        volume: 3700,
      },
    },
  ];
  readonly targeting = new Targeting(this);
  notice?: { message: string; until: number };
  impact?: { message: string; until: number };
  tick = 0;
  sprintSelected = false;
  logs: string[] = [];
  trace: Point[] = [];
  flights: ProjectileFlight[] = [];
  flash = 0;
  incoming?: "hit" | "miss";
  end = "";

  readonly lastSeen = new Map<Sentry, Point>();

  refreshSight() {
    this.sight.update(this.player.position, this.tick);

    for (const [enemy, point] of this.lastSeen) {
      if (this.sight.sees(point)) this.lastSeen.delete(enemy);
    }

    for (const enemy of this.enemies) {
      if (this.sight.sees(enemy.position))
        this.lastSeen.set(enemy, { ...enemy.position });
    }
  }

  readonly sound: Play;

  constructor(sound: Play = () => {}) {
    this.sound = sound;
    this.refreshSight();
    this.log("Reach the cyan > airlock. Watch for red sentries.");
    this.log("Shotgun west, grenades north and south. G to collect or ready.");
    this.log("G to collect. Pulse caster here, rifle and spare mag east.");
  }

  log(s?: string) {
    if (!s) return;

    this.logs.unshift(this.time + "   " + s);
    if (this.logs.length > 5) this.logs.pop();
  }

  get time() {
    return [Math.floor(this.tick / 1200), Math.floor(this.tick / 20) % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
  }

  wait() {
    for (let i = 0; i < 20 && !this.end; i++) this.step(true);
  }

  move(
    dx: number,
    dy: number,
    sprint = this.player.target ? false : this.sprintSelected,
  ) {
    if (this.system.open || this.end || this.player.health.care) return;

    if (this.menu.open || this.medical.open || this.player.endurance.collapsed)
      return;

    if (this.player.target)
      return this.targeting.select({ x: dx, y: dy }, sprint);

    const a = this.player.position;
    const p = { x: a.x + dx, y: a.y + dy };

    if (!this.hall.contains(p)) return;

    this.player.focus = 0;

    if (this.player.endurance.moving || (!dx && !dy)) return;
    if (!this.hall.canMove(a, p)) return;
    if (this.enemies.some((e) => same(e.position, p))) return;

    if (sprint) this.log(this.player.health.breakBandages(0.08));
    this.player.position = p;
    leaveTrail(this.hall, this.player, a);
    this.sound("step");
    this.refreshSight();
    this.player.endurance.stride(
      Math.hypot(dx, dy),
      sprint,
      this.inventory.loadFactor,
    );
    if (same(p, this.hall.exit)) this.end = "EXTRACTED";
  }

  private dropOverflow = (item: Magazine) => {
    this.items.push({ ...this.player.position, item });
    const name = item.kind === "cell" ? "Cell" : "Magazine";
    const message = name + " dropped on the ground. No room in inventory.";
    this.notice = { message, until: this.tick + 60 };
    this.log(message);
  };

  action(key: string) {
    if (this.system.open) return this.system.input(this, key);
    if (key === "Enter" && !this.menu.open && !this.medical.open && !this.end)
      return this.system.show();
    if (key !== "KeyU" && key !== "KeyR") return this.handle(key);

    const selected = this.menu.open
      ? this.inventory[this.menu.side].items[this.menu.index]
      : this.inventory.active;
    if (selected?.kind !== "gun") return this.handle(key);
    const before = selected.magazine;
    this.handle(key);
    if (selected.magazine === before) return;
    if (before) this.sound("remove");
    if (selected.magazine) this.sound("insert");
  }

  private handle(key: string) {
    if (this.end) return;
    if (this.medical.open) return this.log(this.medical.input(key));

    if (key === "KeyM") {
      this.menu.open = false;
      this.explosions.ready = false;
      this.player.target = undefined;
      this.player.focus = 0;
      return this.medical.show();
    }
    if (this.player.health.care) return;

    if (key === "KeyB") {
      const { health } = this.player;
      if (health.bleeding) {
        this.menu.open = false;
        this.explosions.ready = false;
        this.player.target = undefined;
        this.player.focus = 0;
      }
      return this.log(health.start(health.worst, false, this.inventory));
    }

    const position = this.player.position;
    if (key === "Slash" || key === "NumpadDivide") {
      this.menu.message = "";
      this.log(this.inventory.wear(position));
      return;
    }

    if (this.menu.open) {
      if (key === "KeyG") return this.collect();
      if (key === "KeyD") {
        const item = this.menu.drop();
        if (item) this.items.push({ ...position, item });
        return;
      }
      return this.menu.input(key, position, this.dropOverflow);
    }

    if (key === "KeyI" || (key === "KeyG" && this.inventory.atPack(position))) {
      this.explosions.ready = false;
      this.player.target = undefined;
      this.player.focus = 0;
      return this.menu.show(key === "KeyG");
    }

    if (key === "Escape") {
      this.explosions.ready = false;
      this.player.target = undefined;
      this.player.focus = 0;
      return;
    }

    if (key === "KeyG" && this.items.some((item) => same(position, item)))
      return this.collect();
    if (key === "KeyG" || key === "Grenade")
      return this.explosions.prepare(this);

    const trigger = key === "KeyF";
    if (this.explosions.ready) {
      if (trigger && this.player.target)
        this.explosions.throw(this, this.player.target);
      return;
    }

    if (key === "KeyQ") return this.log(this.inventory.cycle());
    const weapon = this.inventory.active;
    if (!weapon) return this.log("No weapon equipped.");

    if (key === "KeyD") {
      this.inventory.body.remove(weapon);
      this.player.target = undefined;
      this.items.push({ ...position, item: weapon });
      return this.log(weapon.name + " dropped.");
    }
    if (key === "KeyF" && !this.player.target) return this.targeting.select();
    if (trigger) return this.fire();
    return weapon.input(key, this, this.dropOverflow);
  }

  private collect() {
    const { position } = this.player;
    const { body, pack, ground } = this.inventory;
    const canPack = !ground || this.inventory.atPack(position);
    let message = "Nothing here.";

    for (const drop of this.items) {
      if (!same(drop, position)) continue;

      const { item } = drop;
      const error = body.add(item);
      if (error && (!canPack || pack.add(item))) {
        message = error;
        continue;
      }

      this.items.splice(this.items.indexOf(drop), 1);
      if (!error && item.kind === "gun") this.inventory.equip(item);
      message = error
        ? "Packed " + item.name + "."
        : "Collected " +
          item.name +
          (item.kind === "gun" ? ". F to aim." : ".");
      break;
    }

    if (this.menu.open) this.menu.message = message;
    this.log(message);
  }

  private fire() {
    const target = this.player.target;
    const weapon = this.inventory.active;
    if (!weapon || !target || this.cooldown) return;
    if (same(this.player.position, target))
      return this.log("Move the reticle first.");

    if (weapon.launcher?.active) return this.explosions.launch(this, target);

    const energy = weapon.family === "energy";
    const count = weapon.spend();
    if (!count)
      return this.log(
        energy ? "Caster unavailable. Check link." : "Chamber empty.",
      );

    const penalty = weapon.fireMode.penalty;
    this.cooldown = 7;
    this.flash = energy ? 4 : 0;
    this.trace = [];

    for (let i = 0; i < count; i++) {
      this.sound(weapon.definition.sound, i / 20);
      const roll = Math.random();
      const coverHit = this.hall.intercepted(
        this.player.position,
        target,
        roll,
      );
      const scattered = !coverHit && roll * 100 >= this.player.accuracy;
      this.player.disturbAim(penalty);
      if (weapon.definition.volley) {
        for (const pellet of Pulse.volley(this, target, scattered, coverHit))
          this.flights.push(new ProjectileFlight(pellet, this.tick + 1));
        continue;
      }
      const pulse = new Pulse(this, target, {
        scattered,
        coverHit,
        flight: !energy,
      });
      if (!energy) {
        this.flights.push(new ProjectileFlight(pulse, this.tick + 1 + i));
        continue;
      }
      this.trace = pulse.path;
      this.resolveImpact(pulse.impact, pulse.path[pulse.path.length - 1]);
    }

    this.sight.flash(
      energy ? [this.player.position, ...this.trace] : [this.player.position],
      energy ? 5 : 8,
      this.tick + 1,
    );
    this.refreshSight();
    this.player.focus = energy
      ? 0
      : Math.max(0, this.player.focus - count * penalty);
    this.player.stress = Math.min(
      55,
      this.player.stress + (energy ? 12 : count * 2),
    );

    if (energy && weapon.charge && Math.random() < 0.08) {
      weapon.phase = "fault";
      this.log("Phase fault. C to synchronize.");
    }
  }

  private advanceFlights() {
    if (!this.flights.length) return;

    this.flights = this.flights.filter((flight) => !flight.finished(this.tick));
    for (const flight of this.flights) {
      const hit = flight.advance(this.tick);
      if (!hit) continue;
      if (flight.launcherOrigin)
        this.explosions.impact(this, flight.launcherOrigin, hit.point);
      else this.resolveImpact(hit.impact, hit.point);
    }
  }

  disable(enemy: Sentry) {
    const index = this.enemies.indexOf(enemy);
    if (index < 0) return false;
    this.enemies.splice(index, 1);
    if (enemy.fluid)
      this.hall.at(enemy.position).spill(enemy.fluid, enemy.spillOnDeath);
    return true;
  }

  private resolveImpact(impact: Pulse["impact"], point: Point) {
    if (typeof impact !== "string") {
      if (!this.disable(impact)) return;
      if (this.player.target && same(this.player.target, point))
        this.player.target = undefined;
      return this.reportImpact(impact.name + " disabled.");
    }

    if (impact === "reticle") return;
    if (impact !== "tile") return this.reportImpact("Hit " + impact + ".");

    const tile = this.hall.at(point);
    const name = tile.object?.definition.name.toLowerCase() ?? tile.material;
    this.damageObject(point);

    this.reportImpact(name + (tile.hp ? " hit." : " destroyed."));
  }

  damageObject(point: Point, amount = 1) {
    const destroyed = this.hall.damage(point, amount);
    if (destroyed?.explosive) this.explosions.queue(this.tick, point);
  }

  private reportImpact(message: string) {
    this.impact = { message, until: this.tick + 25 };
    this.log(message);
  }

  step(steady = false) {
    if (this.system.open || this.end) return;

    this.tick++;
    this.advanceFlights();
    this.explosions.step(this);
    if (this.cooldown) this.cooldown--;
    if (this.flash) this.flash--;
    if (!this.flash) this.incoming = undefined;

    leaveTrail(this.hall, this.player);
    this.log(this.player.step(steady));
    if (this.player.dead) {
      this.medical.open = false;
      this.menu.open = false;
      this.end = "SIGNAL LOST";
      return;
    }

    for (const enemy of this.enemies) {
      const previous = enemy.position;
      if (this.tick >= 160) enemy.step(this);
      if (!same(previous, enemy.position))
        leaveTrail(this.hall, enemy, previous);
      leaveTrail(this.hall, enemy);
    }
    this.refreshSight();
    this.targeting.update();
  }
}
