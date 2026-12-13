import { descriptions } from "../inventory/descriptions.ts";
import { direction } from "../input/bindings.ts";
import { inView } from "../world/Viewport.ts";
import { shotDirection } from "./Aim.ts";
import { panelPhase } from "../world/Layouts.ts";
import { Acoustics, loudness } from "../world/Acoustics.ts";
import { Human } from "./Human.ts";
import { maps, type LevelId } from "./Levels.ts";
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
import type { Magazine, Item } from "../inventory/Item.ts";
import { Pulse } from "./Pulse.ts";
import { Targeting } from "./Targeting.ts";
import { same, type Point } from "../world/geometry.ts";
import { RelayHall } from "../world/RelayHall.ts";
import { Player } from "./Player.ts";
import { Sentry } from "./Sentry.ts";

export class Game {
  readonly acoustics: Acoustics;
  readonly system = new SystemMenu();
  readonly hall: RelayHall;
  readonly sight: Visibility;
  readonly player: Player;
  readonly medical: MedicalMenu;
  readonly inventory: Player["inventory"];
  readonly menu: InventoryMenu;
  readonly caster: Weapon;
  readonly explosions: Explosions;
  readonly shotgun: Weapon;
  readonly rifle: Weapon;
  private cooldown = 0;

  enemies: Sentry[] = [];
  humans: Human[] = [];
  items: (Point & { item: Item })[] = [];
  readonly targeting = new Targeting(this);
  notice?: { message: string; until: number };
  impact?: { message: string; until: number };
  examine?: Point;
  objective?: Item;
  get carryingObjective() {
    const item = this.objective;
    return (
      !!item &&
      (this.inventory.body.items.includes(item) ||
        (!this.inventory.ground && this.inventory.pack.items.includes(item)))
    );
  }
  adjacentPickup = false;
  tick = 0;
  sprintSelected = false;
  logs: string[] = [];
  pulseTrace?: Pulse;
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

  readonly level: LevelId;
  constructor(sound: Play = () => {}, level: LevelId = "relay") {
    this.sound = sound;
    this.level = level;
    this.hall = new RelayHall(maps[level].layout);
    this.sight = new Visibility(this.hall);
    this.player = new Player(this.hall);
    this.medical = new MedicalMenu(this.player);
    this.inventory = this.player.inventory;
    this.menu = new InventoryMenu(this.inventory);
    this.caster = new Weapon(weapons.caster, this.inventory.body);
    this.explosions = new Explosions();
    this.shotgun = new Weapon(weapons.shotgun, this.inventory.body);
    this.rifle = new Weapon(weapons.rifle, this.inventory.body);
    this.acoustics = new Acoustics(this.hall);
    maps[level].populate(this);
    this.refreshSight();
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

    if (this.adjacentPickup) return;
    if (this.examine) {
      const next = { x: this.examine.x + dx, y: this.examine.y + dy };
      if (this.hall.contains(next) && inView(this.player.position, next))
        this.examine = next;
      return;
    }
    if (this.player.target)
      return this.targeting.select({ x: dx, y: dy }, sprint);

    const a = this.player.position;
    const p = { x: a.x + dx, y: a.y + dy };

    if (!this.hall.contains(p)) return;

    this.player.focus = 0;

    if (this.player.endurance.moving || (!dx && !dy)) return;
    if (this.occupied(p)) return;
    if (!this.hall.canMove(a, p, true)) return;
    this.player.endurance.stride(sprint, this.inventory.loadFactor);
    if (this.hall.setDoor(p, true)) {
      this.refreshSight();
      return this.log("Door opened.");
    }

    if (sprint) this.log(this.player.health.breakBandages(0.08));
    this.player.position = p;
    const pile = this.pileSummary(p);
    if (pile) this.log(pile);
    leaveTrail(this.hall, this.player, a);
    this.acoustics.emit(p, sprint ? 12 : 5, this.tick);
    this.sound("step", 0, sprint ? 1 : 0.7);
    this.refreshSight();
    if (same(p, this.hall.exit)) {
      if (!this.objective || this.carryingObjective) this.end = "EXTRACTED";
      else
        this.log(
          "Airlock secured. Bring back the flight recorder from the bridge.",
        );
    }
  }

  dropsAt(p: Point) {
    return this.items.filter((drop) => same(drop, p));
  }

  pileSummary(p: Point) {
    const drops = this.dropsAt(p);
    if (drops.length < 2) return;
    const item = drops[0].item;
    if (item.kind === "shells" || item.kind === "ammo")
      return "There are " + item.name + " and other items here.";
    return "There is a " + item.name + " and other items here.";
  }

  observation(p: Point) {
    if (!this.sight.sees(p)) return "This tile is out of sight.";
    const tile = this.hall.at(p);
    const actor = [...this.humans, ...this.enemies].find((a) =>
      same(a.position, p),
    );
    if (actor)
      return (
        actor.name +
        (actor instanceof Human
          ? " is " + actor.state + "."
          : " is standing here.")
      );
    const object = tile.object;
    if (object) {
      const def = object.definition;
      const state = def.door
        ? object.open
          ? "Open"
          : "Closed"
        : def.lightSource
          ? object.light
            ? "Lit"
            : "Unlit"
          : object.hp < def.maxHp
            ? "Damaged"
            : "";
      return (
        [state, def.material, def.name.toLowerCase()]
          .filter(Boolean)
          .join(" ") +
        ". " +
        (tile.blocked ? "Blocks movement." : "You can walk here.")
      );
    }
    const drops = this.dropsAt(p);
    if (drops.length)
      return (
        this.pileSummary(p) ??
        drops[0].item.name + ". " + (descriptions[drops[0].item.name] ?? "")
      );
    if (this.inventory.atPack(p)) return "A rucksack lies here.";
    if (same(this.hall.exit, p))
      return this.objective
        ? "Your secured boarding airlock."
        : "The exit airlock.";
    if (tile.room) return tile.room + " deck.";
    return tile.floor.material === "light panel"
      ? "A lit dance-floor panel."
      : "A stretch of " + tile.floor.material + " floor.";
  }

  occupied(p: Point) {
    return (
      same(this.player.position, p) ||
      this.enemies.some((e) => same(e.position, p)) ||
      this.humans.some((h) => same(h.position, p))
    );
  }

  emit(cue: keyof typeof loudness, origin: Point, delay = 0) {
    const heard = this.acoustics.emit(origin, loudness[cue], this.tick);
    for (const human of this.humans)
      if (heard(human.position) >= 9) human.frighten(this.tick);
    this.sound(cue, delay, heard(this.player.position) / loudness[cue]);
  }

  private door(open: boolean) {
    const p = this.player.position;
    const doors = this.hall.tiles.filter(
      (t) =>
        t.object?.definition.door &&
        t.object.open !== open &&
        Math.max(Math.abs(t.x - p.x), Math.abs(t.y - p.y)) <= 1,
    );
    const range = (t: Point) => Math.hypot(t.x - p.x, t.y - p.y);
    const door = doors.sort((a, b) => range(a) - range(b))[0];
    if (!door) return this.log("No matching door in reach.");
    if (!open && this.occupied(door)) return this.log("Doorway occupied.");
    if (open) {
      const { endurance } = this.player;
      if (endurance.moving || endurance.collapsed) return;
      endurance.stride(this.sprintSelected, this.inventory.loadFactor);
    }
    this.hall.setDoor(door, open);
    this.refreshSight();
    this.log(open ? "Door opened." : "Door closed.");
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
    if (
      key === "Enter" &&
      !this.adjacentPickup &&
      !this.menu.open &&
      !this.medical.open &&
      !this.end
    )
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

  private handle(key: string): void {
    if (this.end) return;
    if (this.adjacentPickup) {
      this.adjacentPickup = false;
      if (["Space", "KeyG", "Enter"].includes(key)) return this.handle("KeyG");
      const d = direction(key);
      if (!d) return;
      const p = {
        x: this.player.position.x + d[0],
        y: this.player.position.y + d[1],
      };
      if (
        !this.hall.contains(p) ||
        !this.hall.clear(this.player.position, p) ||
        !this.dropsAt(p).length
      )
        return this.log("No reachable items there.");
      return this.menu.showPile(p);
    }
    if (this.examine) {
      if (key === "Escape" || key === "KeyX") this.examine = undefined;
      return;
    }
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
    if (this.menu.open && this.menu.pile)
      return this.pileInput(key, this.menu.pile);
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
      return this.menu.input(key, position, this.dropOverflow, this.sound);
    }

    if (
      key === "KeyX" ||
      key === "AdjacentPickup" ||
      (key === "KeyG" && this.dropsAt(position).length > 1)
    ) {
      this.explosions.ready = false;
      this.player.target = undefined;
      this.player.focus = 0;
      if (key === "KeyX") this.examine = { ...position };
      else if (key === "AdjacentPickup") this.adjacentPickup = true;
      else this.menu.showPile(position);
      return;
    }

    if (key === "OpenDoor" || key === "CloseDoor")
      return this.door(key === "OpenDoor");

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
    if (key === "KeyG" || key === "Grenade" || key === "KeyN")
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

  private take(drop: Point & { item: Item }) {
    const { body, pack, ground } = this.inventory;
    const item = drop.item;
    const bodyError = body.add(item);
    if (bodyError) {
      if (ground && !this.inventory.atPack(this.player.position))
        return bodyError;
      const packError = pack.add(item);
      if (packError) return packError;
    }
    this.items.splice(this.items.indexOf(drop), 1);
    if (!bodyError && item.kind === "gun") this.inventory.equip(item);
    return (bodyError ? "Packed " : "Collected ") + item.name + ".";
  }

  private collect() {
    let message = "Nothing here.";
    for (const drop of this.dropsAt(this.player.position)) {
      message = this.take(drop);
      if (!this.items.includes(drop)) break;
    }
    if (this.menu.open) this.menu.message = message;
    this.log(message);
  }

  private pileInput(key: string, p: Point) {
    const menu = this.menu;
    if (key === "Escape" || key === "KeyI") {
      menu.open = false;
      menu.pile = undefined;
      return;
    }
    if (key === "Tab" || key === "ArrowLeft" || key === "ArrowRight") {
      menu.side =
        key === "ArrowLeft" || (key === "Tab" && menu.side === "pack")
          ? "body"
          : "pack";
      menu.index = 0;
      menu.message = "";
      return;
    }
    const drops = this.dropsAt(p);
    const taking = menu.side === "pack";
    const items = taking ? drops.map((d) => d.item) : this.inventory.body.items;
    const d = direction(key);
    if (d) {
      menu.index = Math.max(0, Math.min(items.length - 1, menu.index + d[1]));
      menu.message = "";
      return;
    }
    const item = items[menu.index];
    if (!item) return;
    if (key === "Inspect") {
      menu.message = descriptions[item.name] ?? item.name;
      return;
    }
    if (!["Enter", "KeyT", "KeyG"].includes(key)) return;
    if (taking) menu.message = this.take(drops[menu.index]);
    else {
      this.inventory.body.remove(item);
      this.items.push({ ...p, item });
      menu.message = "Dropped " + item.name + ".";
    }
    const remaining = taking
      ? this.dropsAt(p).length
      : this.inventory.body.items.length;
    menu.index = Math.max(0, Math.min(menu.index, remaining - 1));
  }

  private fire() {
    const target = this.player.target;
    const weapon = this.inventory.active;
    if (!weapon || !target || this.cooldown) return;
    if (same(this.player.position, target))
      return this.log("Move the reticle first.");

    if (weapon.launcher?.active) {
      if (weapon.launcher.loaded) this.cooldown = 2;
      return this.explosions.launch(this, target);
    }

    const energy = weapon.family === "energy";
    const count = weapon.spend();
    if (!count)
      return this.log(
        energy ? "Caster unavailable. Check link." : "Chamber empty.",
      );

    const penalty = weapon.fireMode.penalty;
    this.cooldown = 2 * count;
    this.flash = energy ? 4 : 0;
    this.trace = [];

    for (let i = 0; i < count; i++) {
      this.emit(weapon.definition.sound, this.player.position, i / 10);
      const direction = shotDirection(
        this.player.position,
        target,
        this.player.spread,
      );
      const coverHit = this.hall.intercepted(
        this.player.position,
        target,
        Math.random(),
      );

      this.player.disturbAim(penalty);
      if (weapon.definition.volley) {
        for (const pellet of Pulse.volley(this, target, direction, coverHit))
          this.flights.push(new ProjectileFlight(pellet, this.tick + 1));
        continue;
      }
      const pulse = new Pulse(this, target, {
        direction,
        coverHit,
        flight: !energy,
      });
      if (!energy) {
        this.flights.push(new ProjectileFlight(pulse, this.tick + 1 + 2 * i));
        continue;
      }
      this.pulseTrace = pulse;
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
    if (impact instanceof Human) {
      const part = impact.health.gunshot();
      impact.frighten(this.tick);
      this.hall.at(point).spill("blood", 2);
      return this.reportImpact(
        impact.name + " hit in the " + part.name.toLowerCase() + ".",
      );
    }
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
    this.acoustics.advance(this.tick);
    if (this.tick % 12 === 0 && this.hall.pulsingLamps.size) {
      for (const tile of this.hall.pulsingLamps)
        this.hall.setPower(tile, panelPhase(tile.x, tile.y, this.tick) !== 0);
    }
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

    for (const human of this.humans) human.act(this);
    if (this.humans.some((human) => human.dead))
      this.humans = this.humans.filter((human) => !human.dead);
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
