import { Terminal } from "./Terminal.ts";
import type { Security } from "./Security.ts";
import type { Ballistics } from "./items/catalog.ts";
import { manageAmmo } from "./items/Ammo.ts";
import { Container } from "../inventory/Container.ts";
import { direction } from "../input/bindings.ts";
import { shotDirection } from "./Aim.ts";
import { panelPhase } from "./levels/Layouts.ts";
import { Acoustics, loudness } from "../world/Acoustics.ts";
import { Zombie } from "./entities/Zombie.ts";
import type { ZombieMadness } from "./levels/ZombieMadness.ts";
import type { Conflict } from "./levels/Conflict.ts";
import type { RentDue } from "./levels/RentDue.ts";
import { Human } from "./entities/Human.ts";
import { maps, placePickups, type LevelId } from "./levels/Levels.ts";
import { leaveTrail, gore, splatter } from "../world/Fluids.ts";
import { SystemMenu } from "./SystemMenu.ts";
import { Weapon } from "./items/Weapon.ts";
import { brassKnuckles, weapons } from "./items/weaponCatalog.ts";
import type { Play } from "../audio/Effects.ts";
import { MedicalMenu } from "./MedicalMenu.ts";
import { Explosions } from "./Explosions.ts";
import { Visibility } from "../world/Visibility.ts";
import { ProjectileFlight } from "./entities/ProjectileFlight.ts";
import { InventoryMenu } from "../inventory/InventoryMenu.ts";
import {
  looseAmmo,
  loadedMagazine,
  medicine,
  medications,
  shells,
  type Magazine,
  type Item,
} from "./items/Item.ts";
import { Pulse } from "./entities/Pulse.ts";
import { Targeting } from "./Targeting.ts";
import { distance, same, type Point } from "../world/geometry.ts";
import { RelayHall } from "../world/RelayHall.ts";
import { Player } from "./entities/Player.ts";
import { Sentry, type IncomingShot } from "./entities/Sentry.ts";

// coordinate one run, from level setup through extraction or death.
export class Game {
  readonly acoustics: Acoustics;
  readonly system = new SystemMenu();
  readonly hall: RelayHall;
  readonly sight: Visibility;

  readonly player: Player;
  readonly terminal = new Terminal();
  security?: Security;
  readonly medical: MedicalMenu;
  readonly inventory: Player["inventory"];
  readonly menu: InventoryMenu;

  readonly caster: Weapon;
  readonly explosions: Explosions;
  readonly shotgun: Weapon;
  readonly rifle: Weapon;

  private cooldown = 0;
  private lastReply?: { actor: Human; until: number };
  private warmRifles = new Map<Weapon, Point>();

  enemies: Sentry[] = [];
  humans: Human[] = [];
  items: (Point & { item: Item })[] = [];

  readonly targeting = new Targeting(this);

  notice?: { message: string; until: number };
  impact?: { message: string; until: number };
  examine?: Point;
  objective?: Item;
  rent?: RentDue;
  conflict?: Conflict;
  zombieMadness?: ZombieMadness;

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
  readonly logEntries: { time: string; message: string; highlight: boolean }[] =
    [];

  get logs() {
    return this.logEntries.map(({ time, message }) => time + "   " + message);
  }

  pulseTrace?: Pulse;
  trace: Point[] = [];
  flights: ProjectileFlight[] = [];
  incomingShots: IncomingShot[] = [];
  flash = 0;
  incoming?: "hit" | "miss";

  end = "";
  madness = false;

  readonly corpses: (Point & { name: string })[] = [];

  private complaintUntil = 0;

  get awaitingComplaint() {
    return this.end === "CONNECTION ENDING";
  }

  get canRestart() {
    return !!this.end && !this.awaitingComplaint && !this.complaintUntil;
  }

  readonly lastSeen = new Map<Sentry, Point>();

  // update visibility and remember where sentries were last seen.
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

  constructor(sound: Play = () => {}, level: LevelId = "rent") {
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
    placePickups(this);
    this.refreshSight();
  }

  // keep a short notice visible long enough to read.
  feedback(message?: string) {
    if (message && (!this.notice || this.notice.until - this.tick <= 20))
      this.notice = { message, until: this.tick + 20 };
  }

  // retain each seating attempt even when the next press replaces the prompt.
  readonly logSeating = (message: string) => this.log(message, true);

  log(message?: string, highlight = false) {
    if (!message) return;

    this.logEntries.unshift({ time: this.time, message, highlight });

    if (this.logEntries.length > 5) this.logEntries.pop();
  }

  get time() {
    return [Math.floor(this.tick / 1200), Math.floor(this.tick / 20) % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
  }

  wait() {
    for (let i = 0; i < 20 && !this.end; i++) this.step();
  }

  // route directional input to the active cursor or start a stride.
  move(
    dx: number,
    dy: number,
    sprint = this.player.target ? false : this.sprintSelected,
  ) {
    if (this.system.open || this.end || this.player.health.care) return;

    if (
      this.terminal.open ||
      this.menu.open ||
      this.medical.open ||
      this.player.endurance.collapsed
    )
      return;

    if (this.adjacentPickup) return;

    if (this.examine) {
      const next = { x: this.examine.x + dx, y: this.examine.y + dy };
      if (this.hall.contains(next)) this.examine = next;
      return;
    }

    if (this.player.target)
      return this.targeting.select({ x: dx, y: dy }, sprint);

    const a = this.player.position;
    const p = { x: a.x + dx, y: a.y + dy };

    if (!this.hall.contains(p)) return;

    this.player.focus = 0;

    if (this.player.endurance.moving || (!dx && !dy)) return;
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) return;
    if (this.hall.at(p).object?.definition.terminal && this.hall.clear(a, p)) {
      this.explosions.ready = false;
      this.triggerHeld = false;
      return this.terminal.show(p);
    }

    if (!this.hall.canMove(a, p, true)) return;

    const actor = this.actorAt(p);

    if (actor) {
      if (!this.hall.canMove(a, p)) return;
      return this.bump(actor);
    }

    this.player.endurance.stride(sprint, this.inventory.loadFactor);

    if (this.hall.setDoor(p, true)) {
      this.refreshSight();
      return;
    }

    this.player.position = p;
    this.rent?.enter(this);

    const pile = this.pileSummary(p);

    if (pile) this.log(pile);

    leaveTrail(this.hall, this.player, a);
    this.acoustics.emit(p, sprint ? 12 : 5, this.tick);
    this.sound("step", 0, sprint ? 1 : 0.7);
    this.refreshSight();

    if (same(p, this.hall.exit)) {
      if (this.zombieMadness && !this.zombieMadness.unlocked)
        return this.log(
          `Central airlock locked. Hold out until ${this.zombieMadness.unlockTime}.`,
        );

      if (this.rent && !this.carryingObjective)
        return this.log("You need the Rent Money to leave.");

      if (this.level === "club" && !this.madness)
        return this.log("Exit locked. The DJ is still alive.");

      if (!this.objective || this.carryingObjective) this.end = "EXTRACTED";
      else
        this.log(
          "Airlock secured. Bring back the flight recorder from the bridge.",
        );
    }
  }

  // leave both actors in place and suppress repeated dialogue while held.
  private bump(actor: Human | Sentry) {
    if (actor instanceof Human && actor.dead) return;

    if (
      actor instanceof Human &&
      !actor.hostile &&
      !this.rent?.isTarget(actor)
    ) {
      if (this.system.debug.invisible) return;
      if (this.lastReply?.actor === actor && this.tick < this.lastReply.until)
        return;

      this.lastReply = { actor, until: this.tick + 20 };
      this.log(actor.name + ' says "Fuck off"');
      return;
    }

    const weapon = this.inventory.active;
    const { damage, recovery } = weapon?.definition.melee ?? brassKnuckles;
    const name = weapon?.name ?? "brass knuckles";

    this.player.endurance.swing(recovery);

    if (actor instanceof Zombie) {
      actor.damage(damage);
    } else if (actor instanceof Human) {
      actor.blood -= damage * 30;
      actor.health.hit(Math.ceil(damage / 4));
      if (!this.system.debug.invisible) actor.frighten(this.tick);
    } else if (actor.meleeHit(damage)) {
      this.disable(actor);
      return this.reportImpact(actor.name + " disabled.");
    }

    this.reportImpact("You hit " + actor.name + " with " + name + ".");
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

  // full bright changes the view without writing to sight memory or lighting.
  canSee(p: Point) {
    return this.system.debug.fullBright || this.sight.sees(p);
  }

  // describe only what the player can see on the selected tile.
  observation(p: Point) {
    if (!this.canSee(p)) return "This tile is out of sight.";

    const tile = this.hall.at(p);

    const actor = this.actorAt(p);

    if (actor)
      return (
        actor.name +
        (actor instanceof Human
          ? actor.endurance.collapsed
            ? " is collapsed."
            : actor.health.care
              ? " is bandaging."
              : actor.hostile
                ? " is " + actor.state + "."
                : " is " + actor.state + "."
          : " is standing here.")
      );

    const corpse = this.corpses.find((body) => same(body, p));
    if (corpse) return corpse.name + " corpse.";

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
        drops[0].item.name + ". " + (drops[0].item.description ?? "")
      );

    if (this.inventory.atPack(p)) return "A rucksack lies here.";
    if (same(this.hall.exit, p) && this.zombieMadness)
      return this.zombieMadness.unlocked
        ? "Central airlock open."
        : `Central airlock locked until ${this.zombieMadness.unlockTime}.`;

    if (same(this.hall.exit, p) && this.rent)
      return this.carryingObjective
        ? "Way out to the street."
        : "You need the Rent Money to leave.";

    if (same(this.hall.exit, p) && this.level === "club")
      return this.madness ? "East exit unlocked." : "Locked until the DJ dies.";

    if (same(this.hall.exit, p))
      return this.objective
        ? "Your secured boarding airlock."
        : "The exit airlock.";

    if (tile.room) return tile.room + " deck.";

    return tile.floor.material === "light panel"
      ? "A lit dance-floor panel."
      : "A stretch of " + tile.floor.material + " floor.";
  }

  // use the same occupant for movement, contact and examination.
  private actorAt(p: Point) {
    return (
      this.humans.find((h) => same(h.position, p)) ??
      this.enemies.find((e) => same(e.position, p))
    );
  }

  occupied(p: Point) {
    // keep the central exit free of patrolling guards and pursuing zombies.
    if (this.zombieMadness && same(p, this.hall.exit)) return true;

    return same(this.player.position, p) || !!this.actorAt(p);
  }

  // let nearby actors react to the same sound the player hears.
  emit(cue: keyof typeof loudness, origin: Point, delay = 0) {
    const heard = this.acoustics.emit(origin, loudness[cue], this.tick);

    if (!this.system.debug.invisible || !same(origin, this.player.position)) {
      for (const human of this.humans)
        if (heard(human.position) >= 9) human.hear(this.tick, origin);
    }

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
    if (!door) return this.feedback("No matching door in reach.");
    if (!open && this.occupied(door)) return this.feedback("Doorway occupied.");

    if (open) {
      const { endurance } = this.player;
      if (endurance.moving || endurance.collapsed) return;
      endurance.stride(this.sprintSelected, this.inventory.loadFactor);
    }

    this.hall.setDoor(door, open);
    this.refreshSight();
  }

  private dropOverflow = (item: Magazine) => {
    this.items.push({ ...this.player.position, item });

    const name = item.kind === "cell" ? "Cell" : "Magazine";
    const message = name + " dropped on the ground. No room in inventory.";
    this.notice = { message, until: this.tick + 60 };
    this.log(message);
  };

  triggerHeld = false;

  private get canRepeat() {
    const weapon = this.inventory.active;

    return (
      !this.player.endurance.collapsed &&
      weapon?.mode === "auto" &&
      !weapon.launcher?.active &&
      weapon.chambered &&
      !this.explosions.ready &&
      this.player.target &&
      !same(this.player.target, this.player.position) &&
      !this.end
    );
  }

  // remember whether a held key can repeat this action.
  pressTrigger() {
    this.triggerHeld = !!this.canRepeat;
    this.action("KeyF");
  }

  // route commands through the active menu and track equipment changes.
  action(key: string) {
    if (this.awaitingComplaint) {
      if (key === "KeyN") this.end = "SIGNAL LOST";

      if (key === "KeyY") {
        this.complaintUntil = this.explosions.dropComplaint(this);
        this.end = this.complaintUntil ? "COMPLAINT FILED" : "SIGNAL LOST";
      }

      return;
    }

    if (this.end) return;

    if (this.menu.open && this.menu.inspecting) {
      if (["Escape", "Enter", "Inspect", "KeyI"].includes(key))
        this.menu.inspecting = undefined;
      return;
    }

    if (key !== "KeyF") this.triggerHeld = false;

    if (this.system.open) return this.system.input(this, key);
    if (this.terminal.open) return this.terminal.input(this, key);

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
      ? this.menu.pile
        ? this.menu.side === "pack"
          ? this.dropsAt(this.menu.pile)[this.menu.index]?.item
          : this.inventory[this.menu.destination].items[this.menu.index]
        : this.inventory[this.menu.side].items[this.menu.index]
      : this.inventory.active;

    if (selected?.kind !== "gun") return this.handle(key);

    const before = selected.magazine;
    this.handle(key);

    if (selected.magazine === before) return;
    if (before) this.sound("remove");
    if (selected.magazine) this.sound("insert");
  }

  private removingArmor = false;

  private wearGear(position: Point) {
    const inv = this.inventory;
    const drop = this.dropsAt(position).find((d) => d.item.kind === "armor");

    const selected = this.menu.open
      ? inv[this.menu.side].items[this.menu.index]
      : undefined;

    const stored = selected?.kind === "armor" ? selected : undefined;
    const gear = stored ?? drop?.item;

    if (!inv.armor && gear?.kind === "armor") {
      if (stored) inv[this.menu.side].remove(stored);
      else if (drop) this.items.splice(this.items.indexOf(drop), 1);

      inv.armor = gear;
      this.removingArmor = false;
      this.menu.index = 0;

      return this.log(gear.name + " + helmet worn.");
    }

    if (
      inv.armor &&
      (!inv.packGrams ||
        (inv.ground && (this.removingArmor || !inv.atPack(position))))
    ) {
      this.items.push({ ...position, item: inv.armor });
      this.log(inv.armor.name + " + helmet dropped.");
      inv.armor = undefined;
      this.removingArmor = false;
      return;
    }

    this.removingArmor = !!inv.armor && !inv.ground;
    this.log(inv.wear(position));
  }

  // give open overlays first access to commands before map actions.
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
        return this.feedback("No reachable items there.");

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
      this.wearGear(position);
      return;
    }

    if (this.menu.open) {
      if (key === "KeyG") return this.collect();

      if (key === "KeyD") {
        const item = this.menu.drop();

        if (item) {
          this.items.push({ ...position, item });
          this.log(this.menu.message);
        }

        return;
      }

      return this.menu.input(
        key,
        position,
        this.dropOverflow,
        this.sound,
        this.logSeating,
      );
    }

    // a survivor already on the airlock can leave without stepping away first.
    if (
      key === "KeyG" &&
      this.zombieMadness?.unlocked &&
      same(position, this.hall.exit)
    ) {
      this.end = "EXTRACTED";
      return;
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
    if (trigger && this.player.endurance.collapsed) return;

    if (this.explosions.ready) {
      if (trigger && this.player.target)
        this.explosions.throw(this, this.player.target);
      return;
    }

    if (key === "KeyQ") return this.feedback(this.inventory.cycle());

    const weapon = this.inventory.active;
    if (!weapon) return this.feedback("No weapon equipped.");

    if (key === "KeyD") {
      this.inventory.body.remove(weapon);
      this.player.target = undefined;
      this.items.push({ ...position, item: weapon });

      return this.log(weapon.name + " dropped.");
    }

    if (trigger && (!this.player.target || same(this.player.target, position)))
      return this.targeting.select();
    if (trigger) return this.fire();

    return weapon.input(key, this, this.dropOverflow);
  }

  // try ready storage first, then the rucksack if it is within reach.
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
    else if (!message.startsWith("Collected ")) this.feedback(message);
  }

  // keep the ground pile and the selected inventory column in sync.
  private pileInput(key: string, p: Point) {
    const menu = this.menu;

    if (key === "Escape" || key === "KeyI") {
      menu.open = false;
      menu.pile = undefined;
      return;
    }

    if (key === "KeyP") {
      if (
        this.inventory.ground &&
        !this.inventory.atPack(this.player.position)
      ) {
        menu.message = "Rucksack out of reach.";
        return;
      }

      menu.destination = menu.destination === "body" ? "pack" : "body";

      if (menu.side === "body") menu.index = 0;

      menu.message = "";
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
    const carried = this.inventory[menu.destination];

    const ground = new Container(
      Infinity,
      Infinity,
      drops.map((d) => d.item),
    );

    const source = taking ? ground : carried;
    const items = source.items;
    const d = direction(key);

    if (d) {
      menu.index = Math.max(0, Math.min(items.length - 1, menu.index + d[1]));
      menu.message = "";
      return;
    }

    const item = items[menu.index];
    if (!item) return;

    if (key === "KeyU" || key === "KeyR") {
      menu.message = manageAmmo(
        source,
        item,
        key === "KeyU",
        taking ? undefined : this.dropOverflow,
        this.sound,
        this.logSeating,
      );

      if (taking) {
        this.items = this.items.filter(
          (d) => !drops.includes(d) || items.includes(d.item),
        );

        for (const gear of items)
          if (!drops.some((d) => d.item === gear))
            this.items.push({ ...p, item: gear });
      }

      menu.index = Math.max(0, items.indexOf(item));
      return;
    }

    if (key === "Inspect") {
      menu.inspecting = item;
      return;
    }

    if (!["Enter", "KeyT", "KeyG"].includes(key)) return;

    if (taking) {
      const error = carried.add(item);

      if (!error) {
        this.items.splice(this.items.indexOf(drops[menu.index]), 1);
        if (menu.destination === "body" && item.kind === "gun")
          this.inventory.equip(item);
      }

      menu.message = error ?? "Transferred " + item.name + ".";
    } else {
      carried.remove(item);
      this.items.push({ ...p, item });
      menu.message = "Dropped " + item.name + ".";
      this.log(menu.message);
    }

    const remaining = taking ? this.dropsAt(p).length : carried.items.length;
    menu.index = Math.max(0, Math.min(menu.index, remaining - 1));
  }

  // keep tracking hot weapons after they leave the player's hands.
  private updateHeat() {
    for (const [weapon, lastTarget] of this.warmRifles) {
      const count = weapon.cookOff();

      if (!count) {
        weapon.cool();

        if (!weapon.heat) this.warmRifles.delete(weapon);

        continue;
      }

      const held = this.inventory.active === weapon;

      const origin =
        this.items.find((drop) => drop.item === weapon) ??
        ((this.inventory.pack.items.includes(weapon) &&
          this.inventory.ground) ||
          this.player.position);

      const aim =
        held && this.player.target && !same(origin, this.player.target)
          ? this.player.target
          : lastTarget;

      const target = same(origin, aim)
        ? { x: origin.x + (origin.x > 1 ? -1 : 1), y: origin.y }
        : aim;

      // two rounds per 50 ms simulation tick, staggered in audio.
      for (let i = 0; i < count; i++) {
        this.emit(weapon.definition.sound, origin, i / 40);

        const direction = shotDirection(origin, target, this.player.spread);
        const coverHit = this.hall.intercepted(origin, target, Math.random());

        const pulse = new Pulse(this, target, {
          origin,
          direction,
          coverHit,
          flight: true,
        });

        this.flights.push(
          new ProjectileFlight(
            pulse,
            this.tick + 1,
            undefined,
            "rifle",
            weapon.ammunition,
          ),
        );

        if (held) this.player.disturbAim(weapon.fireMode.penalty);
      }

      if (held) this.player.focus = 0;

      this.sight.flash([origin], 8, this.tick + 1);
    }
  }

  // a deliberate shot counts even if the round misses.
  private threatenTarget(target: Point) {
    if (this.system.debug.invisible) return;

    const actor = this.actorAt(target);
    if (actor instanceof Human && this.hall.clear(this.player.position, target))
      actor.threatenedByPlayer = true;
  }

  // resolve instant effects now and queue moving projectiles for later ticks.
  private fire() {
    const target = this.player.target;
    const weapon = this.inventory.active;
    if (!weapon || !target || this.cooldown) return;
    if (same(this.player.position, target))
      return this.feedback("Move the reticle first.");

    if (weapon.launcher?.active) {
      if (weapon.launcher.loaded) {
        this.threatenTarget(target);
        this.cooldown = 2;
      }
      return this.explosions.launch(this, target);
    }

    if (weapon.breech?.open) return this.feedback("[C] Close first.");
    if (weapon.overheated) return;

    const energy = weapon.family === "energy";
    const count = weapon.spend();

    if (!count)
      return this.feedback(
        energy ? "Caster unavailable. Check link." : "Chamber empty.",
      );

    if (weapon.family === "brass" && !weapon.breech)
      weapon.dropCases(this, count);

    if (weapon.family === "caseless") {
      this.warmRifles.set(weapon, { ...target });
      weapon.addHeat(count);

      if (weapon.overheated) {
        this.triggerHeld = false;
        this.log(weapon.name + " overheated! Cook-off!");
      }
    }

    this.cooldown = 2 * count;
    this.flash = energy ? 4 : 0;
    this.trace = [];

    this.threatenTarget(target);
    this.fireRounds(this.player, weapon, target, count);
    this.refreshSight();

    if (energy && weapon.charge && Math.random() < 0.08) {
      weapon.phase = "fault";
      this.log("Phase fault. C to synchronize.");
    }
  }

  // keep enemy timing decisions separate from shared ballistics.
  fireAtPlayer(shooter: Human, weapon: Weapon) {
    return this.fireAt(shooter, weapon, this.player.position);
  }

  // faction combat uses the same projectiles, cover and recoil as attacks on the player.
  fireAt(shooter: Human, weapon: Weapon, target: Point) {
    if (shooter.dead || shooter.endurance.collapsed || shooter.health.care)
      return false;
    if (!this.hall.clear(shooter.position, target)) return false;

    const count = weapon.spend();
    if (!count) return false;

    if (!this.flash) this.trace = [];
    if (same(target, this.player.position)) this.incoming ??= "miss";
    this.flash = 5;
    this.fireRounds(shooter, weapon, target, count);

    return true;
  }

  // sample each round from its shooter's current focus, readiness and recoil.
  private fireRounds(
    shooter: Player,
    weapon: Weapon,
    target: Point,
    count: number,
  ) {
    const energy = weapon.family === "energy";
    const penalty = weapon.fireMode.penalty;

    for (let i = 0; i < count; i++) {
      this.emit(weapon.definition.sound, shooter.position, i / 10);

      const direction = shotDirection(shooter.position, target, shooter.spread);

      const coverHit = this.hall.intercepted(
        shooter.position,
        target,
        Math.random(),
      );

      shooter.disturbAim(penalty);

      const volley = weapon.definition.volley;

      if (volley) {
        const pellets = Pulse.volley(
          this,
          target,
          direction,
          volley.spacing,
          shooter,
          coverHit,
        );

        for (const pellet of pellets)
          this.flights.push(
            new ProjectileFlight(
              pellet,
              this.tick + 1 + 2 * i,
              undefined,
              "pellet",
              weapon.ammunition,
            ),
          );

        continue;
      }

      const pulse = new Pulse(this, target, {
        shooter,
        direction,
        coverHit,
        flight: !energy,
      });

      if (!energy) {
        this.flights.push(
          new ProjectileFlight(
            pulse,
            this.tick + 1 + 2 * i,
            undefined,
            "rifle",
            weapon.ammunition,
          ),
        );

        continue;
      }

      this.pulseTrace = pulse;
      this.trace = pulse.path;
      this.resolveImpact(
        pulse.impact,
        pulse.path[pulse.path.length - 1],
        "energy",
        weapon.ammunition,
        shooter.position,
        shooter,
      );
    }

    this.sight.flash(
      energy ? [shooter.position, ...this.trace] : [shooter.position],
      energy ? 5 : 8,
      this.tick + 1,
    );

    shooter.focus = energy ? 0 : Math.max(0, shooter.focus - count * penalty);
  }

  // check each projectile against the current positions of actors.
  private advanceFlights() {
    if (this.incomingShots.length)
      this.incomingShots = this.incomingShots.filter(
        (shot) => this.tick < shot.start + shot.duration,
      );

    if (!this.flights.length) return;

    this.flights = this.flights.filter((flight) => !flight.finished(this.tick));

    for (const flight of this.flights) {
      const hit = flight.advance(this.tick);
      if (!hit) continue;

      if (flight.launcherOrigin)
        this.explosions.impact(this, flight.launcherOrigin, hit.point);
      else
        this.resolveImpact(
          hit.impact,
          hit.point,
          flight.source,
          flight.round,
          flight.origin,
          flight.shooter,
        );
    }
  }

  // track discarded magazines and loot by the same ground entry identity.
  private dropEnemyItem(position: Point, item: Item, battle?: Conflict) {
    const entry = { x: position.x, y: position.y, item };
    this.items.push(entry);
    battle?.track(this.items, entry, 40);
  }

  // reload between attacks without adding supplies to a lootable inventory.
  reloadEnemy(actor: Human | Sentry, weapon: Weapon) {
    const discarded = weapon.reloadEnemy();
    if (!discarded) return;

    const battle =
      actor instanceof Human && actor.assignment ? this.conflict : undefined;
    this.dropEnemyItem(actor.position, discarded, battle);
  }

  private dropWeapon(position: Point, weapon: Weapon, battle?: Conflict) {
    weapon.prepareEnemyDrop();
    weapon.changeOwner(this.inventory.body);
    this.dropEnemyItem(position, weapon, battle);

    if (Math.random() < 0.25) {
      const spare = weapon.definition.magazine
        ? loadedMagazine(weapon.definition.magazine)
        : weapon.definition.volley
          ? shells(5)
          : looseAmmo(weapon.definition.capacity ?? 1, weapon.caliber);

      this.dropEnemyItem(position, spare, battle);
    }

    if (Math.random() < 0.1) {
      const name = medications[Math.floor(Math.random() * medications.length)];
      this.dropEnemyItem(position, medicine(name), battle);
    }
  }

  disable(enemy: Sentry) {
    const index = this.enemies.indexOf(enemy);
    if (index < 0) return false;

    this.enemies.splice(index, 1);

    if (enemy.fluid) {
      this.hall.at(enemy.position).spill(enemy.fluid, enemy.spillOnDeath);
      this.dropWeapon(enemy.position, enemy.weapon);
    }

    return true;
  }

  // apply the hit using the shot's original direction and damage.
  private resolveImpact(
    impact: Pulse["impact"],
    point: Point,
    source: "energy" | "rifle" | "pellet",
    round: Ballistics,
    origin: Point,
    shooter: Player,
  ) {
    const reach = round.splatterRange;

    if (impact === "player") {
      if (this.player.dead) return;

      this.incoming = "hit";
      this.flash = 5;
      if (this.system.debug.godMode) return;

      const { part, rate, outcome } = this.player.receiveHit(source, round);

      if (rate) splatter(this.hall, origin, point, this.player.fluid, reach);

      return this.log(
        (rate ? "Wounded! " : "Hit! ") +
          part.name +
          " (" +
          outcome +
          ")" +
          (rate ? "  -" + rate + " ML/S" : ""),
      );
    }

    if (impact instanceof Human) {
      const hidden = shooter === this.player && this.system.debug.invisible;
      if (!hidden && shooter === this.player) impact.threatenedByPlayer = true;
      const { part, rate, outcome } = impact.receiveHit(source, round);
      if (!hidden) impact.frighten(this.tick);

      if (rate || impact instanceof Zombie)
        splatter(
          this.hall,
          origin,
          point,
          impact.fluid,
          reach,
          impact.assignment?.blood,
        );

      return this.reportImpact(
        impact.name +
          " hit in the " +
          part.name.toLowerCase() +
          " (" +
          outcome +
          ").",
      );
    }

    if (typeof impact !== "string") {
      if (!this.disable(impact)) return;

      // held fire keeps its aim point even after the sentry disappears.
      if (
        !this.triggerHeld &&
        this.player.target &&
        same(this.player.target, point)
      )
        this.player.target = undefined;

      return this.reportImpact(impact.name + " disabled.");
    }

    if (impact === "tile") this.damageObject(point);
  }

  damageObject(point: Point, amount = 1) {
    const destroyed = this.hall.damage(point, amount);
    if (destroyed?.explosive) this.explosions.queue(this.tick, point);
  }

  private reportImpact(message: string) {
    this.impact = { message, until: this.tick + 25 };
    this.log(message);
  }

  // bring back intact bodies without interrupting the club speakers.
  private startMadness() {
    this.madness = true;

    // only people still alive after this tick carry equipment into madness.
    this.humans = this.humans.map((h) => {
      const gun = h.inventory.active;
      if (gun) h.inventory.body.remove(gun);
      return new Zombie(this, h.position, gun);
    });

    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const body = this.corpses[i];
      if (body.name === "Player") continue;

      let position = { x: body.x, y: body.y };

      if (this.occupied(position)) {
        const free = this.hall.tiles.find(
          (t) =>
            Math.abs(t.x - body.x) <= 1 &&
            Math.abs(t.y - body.y) <= 1 &&
            this.hall.canMove(body, t) &&
            !this.occupied(t),
        );

        if (free) position = { x: free.x, y: free.y };
      }

      this.humans.push(new Zombie(this, position));
      this.corpses.splice(i, 1);
    }

    // fill the nearest free floor tiles without covering the exit or stacking bodies.
    const exit = this.hall.exit;
    const candidates = this.hall.tiles.filter(
      (tile) => !tile.blocked && !same(tile, exit) && !this.occupied(tile),
    );
    candidates.sort((a, b) => distance(a, exit) - distance(b, exit));

    for (const { x, y } of candidates.slice(0, 5))
      this.humans.push(new Zombie(this, { x, y }));

    this.log("MADNESS MODE. The dead are moving. Get to the east exit >.");
  }

  // resolve all deaths from this tick before deciding who can rise.
  private collectCorpses() {
    if (!this.humans.some((h) => h.dead)) return;

    const madness =
      this.level === "club" &&
      !this.madness &&
      this.humans.some((h) => h.name === "DJ" && h.dead);

    let guardsLost = 0;
    this.humans = this.humans.filter((h) => {
      if (h.dead && h.name === "Guard") guardsLost++;
      if (!h.dead) return true;

      const weapon = h.inventory.active;

      if (weapon) {
        h.inventory.body.remove(weapon);
        this.dropWeapon(
          h.position,
          weapon,
          h.assignment ? this.conflict : undefined,
        );
      }

      if (h.destroyed)
        gore(this.hall, h.position, h.fluid, h.assignment?.blood);
      else {
        const body = { ...h.position, name: h.name };
        this.corpses.push(body);
        if (h.assignment) this.conflict?.track(this.corpses, body, 20);
      }

      if (this.sight.sees(h.position)) this.log(h.name + " died.");

      this.rent?.dropMoney(this, h);

      return false;
    });

    if (guardsLost) this.security?.casualties(this, guardsLost);
    if (madness) this.startMadness();
  }

  // advance the simulation by one tick, including any pending death sequence.
  step() {
    if (this.complaintUntil) {
      this.tick++;
      this.acoustics.advance(this.tick);
      this.advanceFlights();
      this.explosions.step(this);
      this.collectCorpses();
      this.refreshSight();

      if (this.tick >= this.complaintUntil + 4) {
        this.complaintUntil = 0;
        this.end = "SIGNAL LOST";
      }

      return;
    }

    if (this.system.open || this.end) return;

    this.tick++;
    this.acoustics.advance(this.tick);

    if (this.tick % 12 === 0 && this.hall.pulsingLamps.size) {
      for (const tile of this.hall.pulsingLamps)
        this.hall.setPower(tile, panelPhase(tile.x, tile.y, this.tick) !== 0);
    }

    this.advanceFlights();
    this.updateHeat();
    this.explosions.step(this);

    const consolePoint = this.terminal.position;
    if (consolePoint && !this.hall.at(consolePoint).object?.definition.terminal)
      this.terminal.position = undefined;

    if (this.cooldown) this.cooldown--;
    if (this.flash) this.flash--;
    if (!this.flash) this.incoming = undefined;

    leaveTrail(this.hall, this.player);

    const collapsed = this.player.endurance.collapsed;
    this.log(this.player.step());

    if (!collapsed && this.player.endurance.collapsed) {
      this.log("You collapsed.");
      this.triggerHeld = false;
      this.player.target = undefined;
      this.explosions.ready = false;
    } else if (
      collapsed &&
      !this.player.endurance.collapsed &&
      !this.player.dead
    )
      this.log("You got back up.");

    if (this.player.dead) {
      this.terminal.position = undefined;
      this.medical.open = false;
      this.menu.open = false;
      this.menu.inspecting = undefined;

      this.examine = undefined;
      this.player.target = undefined;
      this.triggerHeld = false;
      this.explosions.ready = false;
      this.flash = 0;

      this.collectCorpses();
      this.corpses.push({ ...this.player.position, name: "Player" });
      this.log("You died.");

      this.end = this.inventory.body.items.some(
        (item) => item.kind === "grenade",
      )
        ? "CONNECTION ENDING"
        : "SIGNAL LOST";

      return;
    }

    this.sight.update(this.player.position, this.tick);

    for (const human of this.humans) {
      const down = human.endurance.collapsed;
      human.act(this);

      if (!this.sight.sees(human.position)) continue;

      if (!human.dead && !down && human.endurance.collapsed)
        this.log(human.name + " collapsed.");
      else if (!human.dead && down && !human.endurance.collapsed)
        this.log(human.name + " got back up.");
    }

    this.collectCorpses();
    this.conflict?.reinforce(this);
    this.zombieMadness?.step(this);

    for (const enemy of this.enemies) {
      const previous = enemy.position;

      if (this.tick >= 160) enemy.step(this);
      if (!same(previous, enemy.position))
        leaveTrail(this.hall, enemy, previous);

      leaveTrail(this.hall, enemy);
    }

    this.refreshSight();
    this.targeting.update();

    if (this.triggerHeld) {
      if (!this.canRepeat) this.triggerHeld = false;
      else if (!this.cooldown) this.fire();
    }
  }
}
