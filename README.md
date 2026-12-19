# Afterpulse

Use Node 24 and run `npm ci` to install dependencies.

- `npm run dev` starts the game.
- `npm test` runs the simulation tests.
- `npm run build` checks types and builds the game in `dist/`.
- `npm run check` runs a Playwright smoke test with the dev server running on port 5173. Set `CHROME` to a local Chromium executable if needed.

## Project layout

- `src/main.ts` runs the fixed 20 Hz loop.
- `src/game/` contains the simulation. Game coordinates players, weapons, and enemies.
- `src/game/entities/` contains the player, NPCs, sentries, projectiles and shared physiology.
- `src/game/items/` defines pickups, weapon behavior and ammunition handling.
- `src/game/levels/` contains map builders, starting gear, pickup locations and scripted encounters.
- `src/inventory/` handles storage, carried weight and inventory navigation.
- `src/world/` defines the relay hall, tile materials, grid visibility and grid geometry.
- `src/input/` handles keyboard events, held keys and restarts.
- `src/render/` draws the map and HUD at display resolution with bitmap map symbols and monospace HUD text.
- `tests/` contains the gameplay tests and browser smoke check.

## Starting a run

New runs start in **Rent's Due**. Use Up and Down to pick a loadout and Enter to deploy. Q switches weapons. The menu lists fitted magazines separately from extra magazines.

- Operator carries the launcher rifle with five magazines, the Standard with two, plated Kevlar, a helmet, a medkit and two hand grenades. One grenade starts in the rucksack. The Standard uses its own 25-round magazines. V toggles automatic fire, which builds heat faster.
- Cowboy carries the Hunter, Dirty Gun, 36 spare shells, 30 spare .44 rounds and unplated Kevlar with a helmet. C opens or closes the selected weapon. The Hunter drops both shells when opened. U opens and empties the Hunter. On the Dirty Gun, open the cylinder with C before pressing U to empty it. R adds one round while open.
- Naked starts with empty pockets and no rucksack or armor.

In Relay Hall the Archaic rifle is three tiles east and two north of spawn. Its spare magazine is one tile farther east.

M shows medkit stock and lets you use supplies carried on your body. In inventory select the kit and press R to pack one compatible supply from the same container, U to remove the last supply or ? to inspect limits.

## Adding pickups

Each key is an item ID and must be unique across the files in [src/game/items](src/game/items).

- [weapons.json](src/game/items/weapons.json) contains guns, ammunition, magazines, shells, cells, spent casings, hand grenades and launcher payloads.
- [medicine.json](src/game/items/medicine.json) contains medications. [medkits.json](src/game/items/medkits.json) defines kit limits and [patches.json](src/game/items/patches.json) defines seal patches.
- [armor.json](src/game/items/armor.json) contains armor and [cargo.json](src/game/items/cargo.json) contains ordinary carryable items and quest items.

The game uses the same catalog for level pickups, loadouts, the debug item list and inspection text. A new item using an existing behavior needs only data edits. A new mechanic, such as a medicine with a new effect, still needs behavior in TypeScript.

For example, add this entry to `cargo.json`.

```json
{
  "transitPass": {
    "kind": "cargo",
    "name": "Transit pass",
    "symbol": "=",
    "grams": 14,
    "volume": 8,
    "description": "Valid until midnight."
  }
}
```

- Open **Debug → Items** to spawn it, or put `{ "x": 16, "y": 28, "id": "transitPass" }` in the `rent` array in [pickups.json](src/game/levels/pickups.json). Coordinates use tiles, starting at zero in the upper left. Scripted drops such as Gandere's money still appear when the event happens.
- To start with one, add `"transitPass": 1` to the loadout's `gear.items`. Use `cargo` for ordinary carryable objects. For specialized equipment, copy a similar entry and give it a unique ID.
- `grams` and `volume` use grams and milliliters. For loose ammo, shells and spent cases these values apply to one unit. Use `count` on a map placement for a stack and `debugCount` on the catalog entry for the default debug stack. Guns, magazines and medkits specify empty weight. Contents add weight as they change.
- A gun's `magazine` identifies the only magazine or cell that fits. Its `ammunition` points to the round, shell or cell that supplies `damage`, `splatterRange` and optional `casing`. Damage is per projectile, including each shotgun pellet. Location, glancing hits and armor affect human wounds.
- Each round sets `armorStopChance` (0 to 1 against intact plated armor) and `armorWear` (condition lost per armored hit). A magazine's `caliber` identifies its loose ammo. Set `factorySealed` on magazines that trigger the warranty warning when opened.

## Editing loadouts

Edit [src/game/levels/loadouts.json](src/game/levels/loadouts.json). Copy an entry, change its name, quote and gear, and put it where you want it in the menu. The game generates the equipment list from the same data it uses to fill the inventory. The development server reloads changes. Rebuild with `npm run build` before publishing an updated game.

- `weapons` lists weapons in switch order. Use an ID with `"kind": "gun"` from [weapons.json](src/game/items/weapons.json). An optional `magazine` must match the gun's catalog entry.
- `items` maps individual supplies to quantities. For magazines and cells, use `3.9 mm 50-round`, `3.9 mm 25-round`, `7.62x39mm 30-round` or `cell`. These counts exclude fitted magazines.
- Loose ammunition uses `shells`, `.44`, `3.9 mm` or `7.62x39mm`. Other supplies include `medkit`, `patch`, `grenade`, `payload` (rifle grenade) and medication names.
- `armor` accepts `none`, `kevlar` or `plated`. Both armor types include a helmet.
- `rucksack` is true or false. Weapons get space first, followed by items in JSON order. Each item goes on the body if possible, then into the rucksack if available. Loose rounds can split between both. The menu shows packed quantities. Anything that fits nowhere is discarded with a warning in the browser console when the loadouts are read.

The rifle and Standard share loose 3.9 mm rounds. This kit adds two spare rifle magazines, one spare pistol magazine and 25 loose rounds.

```json
{
  "weapons": [{ "id": "rifle" }, { "id": "standard" }],
  "items": { "3.9 mm 50-round": 2, "3.9 mm 25-round": 1, "3.9 mm": 25 },
  "armor": "kevlar",
  "rucksack": true
}
```

## Menu and debug tools

Enter pauses the map. Choose Keybinds, Debug, or Restart with Up/Down and Enter. Escape goes back. In **Keybinds**, use Left or Right to switch between QWERTY and French AZERTY. The browser saves your choice when local storage is available. Controls keep their physical positions. The shortcuts in this guide use QWERTY.

| Action | QWERTY | AZERTY |
| --- | --- | --- |
| Switch weapon | Q | A |
| Medical | M | , |
| Wear or drop gear | / | ! |
| Inspect item | Shift + / | Shift + ! |

Edit the physical key codes in `src/input/bindings.ts` to change the keyboard mappings and the key reference.

In Debug, Tab or Left/Right switches between Items, Objects, Actors, Cheats and Levels. Enter drops a fresh copy of the selected item on your tile. For objects and actors, Enter opens a map cursor. Move it with the direction keys, press Enter to place, or Delete to remove from the current category. The cursor stays active for repeated edits. Debug visibility does not add unexplored tiles to map memory. Dummies appear as D and stay stationary.

Under **Debug → Cheats**, select a cheat and press Enter to toggle it for the current run. **Full bright** reveals live terrain, actors and items without changing exploration memory, light levels or enemy perception. **God mode** blocks incoming shots, zombie strikes and blast damage. Existing wounds still need treatment. **Invisibility** clears pursuit and prevents units from noticing you or your gunfire. NPCs can still fight each other. You still occupy your tile and can take damage from stray shots and explosions.

## World and health

Each tile stores its floor, blood stains and one optional world object. Object definitions live in `src/world/Objects.ts`. Destroying an object preserves the floor. Volatile barrels detonate when destroyed during play. Removing one in Debug is silent.

Open wounds leave intermittent drops that persist for the run. Shots can spray blood beyond the target, with larger calibers leaving longer sprays. Close explosions can destroy living enemies and corpses. Press M, select a wound with Up/Down and press Enter to highlight an available treatment. Choose with Up/Down and press Enter again to use it. Escape returns to the wound list. B is the only treatment shortcut. It bandages the selected wound in the menu or the worst bleed on the map. Time continues during treatment. Only supplies carried on the body are available. Look for + at (10,15) in Relay Hall or (12,25) in the Dance Club.

| Treatment | Effect |
| --- | --- |
| Bandage | Stops bleeding without expiring. Walking and short sprints are safe. Sustained sprints, collapsing and gunfire can dislodge it. |
| Seal Patch | Permanently closes the current bleed. The underlying injury continues to hurt. |
| Nu-Flesh | Two seconds to apply, then tissue regrows in the background for 88 seconds with mild soreness. Hits interrupt application. |
| Re-Blood | Restores 50 mL/s for twenty seconds. The sidebar shows the infusion in green alongside any bleeding in red. |
| Painkillers | Builds over five seconds and fades over the final twelve seconds of its 45-second duration. |
| Stimpack | Pain relief, readiness, aim recovery and pulse build over three seconds and fade over the last eight seconds of the 30-second effect. |

The game rolls once per five seconds of continuous sprinting (1%), once when the character falls (4%) and on projectile hits (2% per bullet or energy hit, 0.4% per pellet). Each roll can break at most one bandage. New wounds on a treated limb can bleed while the old wound stays covered.

Repeated medication can cause a fatal overdose. Watch the active effects and pulse before using more. These effects are fictional game rules.

Injuries keep causing pain until tissue regrows. Brief red flashes around the screen mark flinches. Higher pain makes flinches more likely. Each flinch drops readiness by 30 points and widens shot spread. The penalty fades over one second even if pain stays high. A flinch can trigger collapse at 80 or more pain. Players and living NPCs also collapse below 3,000 mL of blood. They can recover after four seconds without bleeding or as soon as Re-Blood restores them to 3,000 mL, provided pain and exhaustion allow it. Exhaustion can cause collapse during exertion with an empty reserve and a pulse of at least 165. A red ! marks a downed character. Players can still use medical care. Human guards (H) and dancers can self-bandage while down or out of sight of the player. Guards may delay treatment. Once started, bandaging takes one second for everyone. They can stand again when recovered. Hostile characters use red letters, neutrals use yellow and friendly Security guards use green. Automatic targeting skips downed humans. Neither automatic targeting nor directional aim snaps to Security. Shift and direction keys still move the reticle freely.

Each guard waits 3.5 seconds after spotting you or firing. Losing sight and spotting you again restarts the wait. Once in range and ready, guards roll independently each tick for a 50% chance of firing over one second. Guards check the direct projectile path before firing. If another actor blocks it, they try a clear alternative target, then take one random step if possible and check again. If still blocked, they wait another 3.5 seconds without spending ammunition. Guards with 3.9 mm rifles choose a two-round burst on 20% of firing opportunities with a clear shot.

Unarmed humans sprint from visible hostiles, including zombies. A civilian remembers you as a threat if you shoot at them or hit them with a stray round. Other bystanders can still panic temporarily at the sound.

Armed zombies have a 10% chance per eligible second to start shooting. Once a burst begins, its rounds are spaced 100 ms apart. The `aggression` setting on each character runs from 0 to 100.

Unarmored guards lose more blood on impact than the player, and unarmored civilians are more vulnerable still. Guards start with a shotgun or a plain 3.9 mm rifle. The plain rifle shares the firing modes of the launcher variant. Guards and sentries with 3.9 mm rifles start with a full 50-round magazine. Armed enemies reload from unlimited reserves between attacks and discard their empty magazines or cells. Shotguns refill their tubes. Dropped guns retain a random amount of their remaining ammunition. Spare ammunition drops 25% of the time and a random medication has a separate 10% chance to drop.

Gunshots can graze or land solidly. Bleeding depends on the projectile and body region. Both Kevlar and plated Kevlar include a helmet and cover the head, torso and stomach. A stop causes pain without bleeding. Partial protection reduces bleeding. Each covered hit wears down the kit, and its remaining condition determines protection.

In Relay Hall, look for [ at (11,13) and (11,15). Press / over a kit or select one in inventory and press / to wear it. With both items worn, / drops the rucksack first and a second press drops armor. Put the armor back on first, then the pack.

Human characters leave walkable corpses where they die. If you die carrying a hand grenade on your body, Y files a complaint and N declines it. Restart becomes available after the complaint resolves.

## Inventory

Press `I` to open inventory in place of the map. Press `?` on a carried or ground item to open its description page. Escape returns to the same selection. Time keeps running. Use Tab or Left/Right to switch columns and Up/Down to select an item. Enter or T transfers it. D drops it on the current tile. I or Escape closes the inventory.

In the ground transfer screen, P toggles the left column between body and accessible rucksack. Tab changes sides. U and R unload and load the selected magazine or rifle using items in the same column.

Use `/` to drop the worn rucksack or wear it again on the same tile. A cyan R marks the dropped pack. G on the pack opens its contents without wearing it. G inside the menu picks up loose gear on that tile.

| Storage | Total volume | Largest item |
| --- | ---: | ---: |
| Uniform | 8 L | 4 L |
| Rucksack | 36 L | 16 L |

Loose gear goes to the body first and then to an accessible pack if needed. Only body items are ready to use. Packed items count at 60% of their normal weight and use their full volume. The empty pack still weighs 1.50 kg. A fitted cell counts toward the caster's weight and fits inside its volume.

The HUD shows the weight of carried gear in green below 10 kg, yellow from 10 kg and red from 16 kg. The color thresholds are visual cues. Movement speed and exertion change continuously with weight.

## Aiming

Press F to lock onto the nearest visible threat with a clear path. Guards can be acquired anywhere in the viewport. Robotic sentries retain their 21-tile limit. The reticle follows it until the path is blocked or it moves out of range. With no lock available, the reticle starts on the player.

Use a direction to snap to a visible actor or move one tile if there is no match. Hold Shift to move the cursor one tile at a time without snapping, even past walls. Blue marks where a centered shot can reach based on visible and remembered obstacles. The line shows one dot per step, counting diagonals as one step. When a known obstacle blocks the shot, the dots stop there and a red outline marks the tile you selected. An undiscovered wall can still stop a bullet. F sends a pulse along the chosen line. An empty cursor tile does not stop it. Escape cancels aiming.

Readiness recovers as you stand still and catch your breath. Keeping the reticle on a target improves aim automatically, with diminishing gains over 3 seconds. Space advances one second.

The chance-to-hit readout estimates the next round’s chance against a stationary actor centered on the reticle. The shotgun shows the center pellet’s chance. Movement, strain, wounds, flinches and accumulated recoil widen the spread. Each round follows its sampled line until it intersects an actor, obstacle, floor or ceiling. Guards and armed zombies use the same projectile paths, recoil and collisions as the player. You can sidestep a shot in flight, and a bystander or closing door can intercept it. Robotic sentries still resolve hits immediately. Pulse caster shots leave a beam. Rifle rounds can overlap in flight and are spaced at least 100 ms apart.

## Equipment controls

The pulse caster starts at your feet. The 3.9 mm caseless rifle is one tile east, with a spare magazine another tile east. Pickups use G. The rifle starts with a full 50-round magazine, a separate chambered round and a full 50-round spare.

- Q cycles weapons on the body. V cycles the rifle's semi-auto, burst and full-auto modes. Semi fires once and burst fires twice. In full-auto, press F to aim, then hold F to fire every 100 ms. Release F to stop. Holding F after a kill keeps firing at the last aimed tile until you release F or the weapon stops firing.
- The launcher rifle and Standard hide their heat levels. During an overheat the held weapon name flashes red. A cook-off empties the chamber and magazine at four times normal speed, even after releasing F. Inserting a magazine alone is safe in-game. Cycling it with C while the name still flashes triggers another cook-off.
- On the map, U removes the fitted magazine and R prefers loaded factory magazines and fits the fullest matching spare on the body only when the magazine slot is empty. Pressing R with a magazine already fitted smacks it into the well. If the removed magazine cannot fit, it drops on the current tile and a white notice appears for three seconds.
- Adding or removing a round by hand permanently marks a caseless magazine white in inventory. This applies to the Standard’s 25-round 3.9 mm magazines and the 50-round 3.9 mm rifle magazines. After the warranty warning, keep pressing R until the magazine seats. The effort varies each time. Both the remaining rounds and capacity cycle through false readings in white until you fit a factory magazine. Eject the magazine to check its actual contents.
- C cycles the rifle in game. An ejected round appears as loose ammo at your feet. After running empty, the HUD shows when C is needed. The caster keeps its original sync action.
- In inventory, U on the rifle ejects its magazine intact into the current column. R fits a magazine when empty. On a separate magazine, U and R move one round per press between the magazine and loose stacks in that column. Energy cells stay sealed.

## Conflict

Select **Debug → Levels → Conflict** or open `?level=conflict`. You start in the south supply room beside a rifle and spare magazine. The southern exit is behind you. Explore the side corridors for civilians, medical supplies and other weapons.

Five green Security guards march from the west barracks and five red Rebels from the east. Each soldier picks a random rally point in their half of the central rotunda and wanders nearby when idle. Floor lights illuminate the arena until destroyed. Ranged enemies stop advancing once they have a target in range. Every two seconds in combat they have a 50% chance to move within a 5×5 square around their current position while keeping a clear shot. Rebels also target you. Security holds fire if you block its line to a Rebel, but stray rounds can still hit you. Every 30 seconds each team replaces missing soldiers at its barracks.

The battle retains the newest 20 faction bodies, 40 faction drops and 70 distinct blood tiles across both teams. Other actors, player drops and map pickups are exempt.

## Zombie Madness

Open **Debug → Levels → Zombie Madness** or use `?level=zombies`. You start on the central airlock with ten friendly Security guards. They defend random points in the rotunda without reinforcements. Armed humans try to step away from zombies within two tiles. Guards can still fire at the nearest clear target on the same tick. The main hall and the north and south approaches keep their lamps. The rest of the map has no permanent light sources.

Waves of 20, 25 and 30 unarmed zombies arrive at 0:15, 1:15 and 2:15 respectively. Each group of five spawns in a random room. Zombies head toward the airlock and hunt the nearest visible survivor, including civilians. Once they reach the airlock, they can track the nearest player or Security guard through darkness and walls whenever nobody is visible.

Starting at 3:00, five more zombies arrive in a random room every five seconds until you escape or die. All arrivals are silent. At 4:00, step onto the central **>** to escape, or press G if already standing there. You can leave while zombies are still alive.

## Debug levels

Press Enter, choose **Debug**, and switch to **Levels** with Tab or the left/right arrows. Select **Rent's Due**, **Dance Club**, **Relay Hall**, **Conflict**, **Zombie Madness**, or **Space Station** and press Enter to start a fresh run. Restart reloads the current level.

In the Dance Club, kill the DJ **J** in the north booth and leave through the east exit **>**. The loop hallway runs behind the booth and past seven side rooms. Guards **H** patrol some rooms. Neutral Civillians **C** wander and flee danger without dancing.

The DJ’s death starts **MADNESS MODE** and spawns five additional unarmed zombies at the east exit. The club speakers keep playing `resntsdue.opus` on repeat. Everyone else in the club turns, and intact bodies rise, including the DJ. Zombies **Z** pursue you through doors. Only people still alive when the DJ dies keep their weapons. Corpses rise unarmed, and dropped gear stays on the floor. Armed zombies sometimes fire automatic bursts. They spill green ichor on impact and never bleed out.

Walk east from the entrance to the dance floor. Walk into a metal door to open it, or use Shift+O and Shift+C to open or close a door within one tile. A closed door blocks sight and muffles noise. Speakers marked **S** play the club track. Each hit reduces that speaker’s range. Yellow **D** characters are neutral dancers. They sprint away when they hear gunfire or a blast. The LIGHT and SOUND meters measure conditions at your tile.

Choose **Rent's Due** under Enter → Debug → Levels or append `?level=rent` to the game URL. Cross the courtyard and head east through the apartment hallway. Gandere [G] lives behind the last door. When Gandere dies, he drops Rent Money [$]. Press G to pick it up and carry it back through the hall to the west street exit [>].

Open **Space Station** with `?level=station`. Follow the promenade east from the docks or take the parallel service halls. The station has no required mission. Step onto **>** at the docks to leave.

Move north into the **U** terminal at arrival. Use Up/Down and Enter to disconnect or restore grid power, then Escape to leave. Time keeps running. Terminals stay online during outages and emergency wall lights switch to dim red. Both window types admit light. Shots and nearby explosions break regular panes **=**. Reinforced panes **%** stay intact.

Each run starts with 52 civilians and 56 guards. Guards are allied on a quarter of runs. Hostile guards stay near their posts at low security, patrol the halls after six guard deaths and receive up to 12 reinforcements at the docks after sixteen deaths. Allied runs skip escalation.

To add a level, register its name, layout builder and population function in `src/game/levels/Levels.ts`. The builder sets terrain, fixtures and exits. The population function sets the spawn, actors and scripted drops. Add a matching array in `src/game/levels/pickups.json` for fixed pickups. Use an empty array for a level with none. Use `selectableLevels` to control menu and URL access. Shared objects and furniture arrangements live in `src/world/Objects.ts` and `src/world/Furniture.ts`.

## Exploration

Move into an enemy to strike with your active gun or brass knuckles if unarmed. Hold the direction to keep swinging. Attacks use no ammunition. Inspect a gun to see its melee damage and recovery time. Bumping a neutral character prompts a reply.

Press X to examine the map. The camera follows the cursor and the description stays in the upper right. Visibility still comes from your character. Move the cursor with the direction keys to read about visible actors, objects, loose gear, and terrain. Press X or Escape to return.

Tap a direction to move immediately. Releasing it advances the remaining travel time for that tile, including enemy turns, bleeding and countdowns. Hold a direction for continuous movement in real time. Diagonal and cardinal steps take the same time. Sprinting, carried weight and fatigue affect the duration of each stride.

The 65 × 35 viewport follows the player through a 109 × 57 hall. The HUD shows local brightness and movement speed. Unseen tiles stay black. Gray tiles show the last terrain observed there. Lost contacts leave a grey marker at their last observed position.

Sight, light and centered shots all stop at a solid wall corner, even across a single diagonal step. You can aim at the wall itself. Low cover still allows sight and can intercept rounds. Visibility depends on light at the destination. A clear line through darkness still reveals distant lit areas. Dim, dark and pitch-black destinations have sight limits of 10, 5 and 2 tiles respectively. Characters, sight and light pass through all lamp tiles. Shots pass lamps unless you aim directly at them. Standard lamps appear as L and turn off on the first hit. Firing and explosions briefly illuminate the map.

## Additional game controls

- G picks up a single item, opens a transfer list for a pile, or readies a carried hand grenade on an empty tile. Shift+G followed by a direction opens the ground list for that adjacent tile. Choose your own tile with Numpad 5, Space, Enter or G to perform the normal G action. Use Up/Down and Enter to take items, Tab to switch sides, and Escape to close. N readies a grenade over loot. Move the reticle, then press F to throw. Hand throws use your aim spread and have a 20-tile limit. If a grenade hits something early, it can bounce up to half the remaining distance. Escape cancels. The two-second countdown keeps running in inventory.
- T toggles the rifle's launcher mode. Launched grenades use your aim spread. The HUD shows the payload state. R loads a carried rifle grenade. Impacts within five tiles produce a thump. More distant impacts start a 0.3-second countdown on landing. Terrain changes on detonation.
- The shotgun starts west of the player, with shells one tile south of it. V toggles pump and semi-auto. R adds one shell to the tube. C cycles the chamber and U empties it. Ejected shells appear on the map.

## Fluid trails

Add a palette to `src/world/Fluids.ts` and set an actor's `fluid` to its key. The built-in palettes are `blood`, `oil`, `ichor` and `bile`. A positive `leakRate` leaves a trail and pools while stationary. For enemies, `spillOnDeath` controls the final deposit. Leave `fluid` undefined for dry actors. Floors can also receive deposits directly through `tile.spill("oil", 8)`. Different fluids accumulate separately.
