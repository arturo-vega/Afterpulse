# Afterpulse

Use Node 24 and run `npm ci` to install dependencies.

- `npm run dev` starts the game.
- `npm test` runs the simulation tests.
- `npm run build` checks types and builds the game in `dist/`.
- `npm run check` runs a Playwright smoke test with the dev server running on port 5173. Set `CHROME` to a local Chromium executable if needed.

## Project layout

- `src/main.ts` runs the fixed 20 Hz loop.
- `src/game/` contains the simulation. Game coordinates players, weapons, and enemies.
- `src/inventory/` defines gear, storage, carried weight and inventory navigation.
- `src/world/` defines the relay hall, tile materials, grid visibility and grid geometry.
- `src/input/` handles keyboard events, held keys and restarts.
- `src/render/` draws the map and HUD at display resolution with bitmap map symbols and monospace HUD text.
- `tests/` contains the gameplay tests and browser smoke check.

## Menu and debug tools

Enter pauses the map. Choose Keybinds, Debug, or Restart with Up/Down and Enter. Escape goes back. Edit the physical key codes in `src/input/bindings.ts` to change the keyboard mappings and the key reference.

In Debug, Tab or Left/Right switches between Items, Objects, Actors and Levels. Enter drops a fresh copy of the selected item on your tile. For objects and actors, Enter opens a map cursor. Move it with the direction keys, press Enter to place, or Delete to remove from the current category. The cursor stays active for repeated edits. Debug visibility does not add unexplored tiles to map memory. Dummies appear as D and stay stationary.

## World and health

Each tile stores its floor, blood stains and one optional world object. Object definitions live in `src/world/Objects.ts`. Destroying an object preserves the floor. Volatile barrels detonate when destroyed during play. Removing one in Debug is silent.

Bleeding leaves permanent stains for the current run. M opens medical care, B applies a temporary bandage and Enter applies a Seal Patch to a selected wound. Time continues during medical care and inventory management.

## Inventory

Press `I` to open inventory in place of the map. Time keeps running. Use Tab or Left/Right to switch columns and Up/Down to select an item. Enter or T transfers it. D drops it on the current tile. I or Escape closes the inventory.

Use `/` to drop the worn rucksack or wear it again on the same tile. A cyan R marks the dropped pack. G on the pack opens its contents without wearing it. G inside the menu picks up loose gear on that tile.

| Storage | Total volume | Largest item |
| --- | ---: | ---: |
| Uniform | 8 L | 4 L |
| Rucksack | 36 L | 16 L |

Loose gear goes to the body first and then to an accessible pack if needed. Only body items are ready to use. The pack total includes its 1.50 kg empty weight. A fitted cell counts toward the caster's weight and fits inside its volume.

The HUD shows the weight of carried gear in green below 10 kg, yellow from 10 kg and red from 16 kg. The color thresholds are visual cues. Movement speed and exertion change continuously with weight.

## Aiming

Press F to lock onto the nearest sentry with a clear path within 21 tiles. The reticle follows it until the path is blocked or it moves out of range. With no lock available, the reticle starts on the player.

Use a direction to snap to a visible sentry or move one tile if there is no match. Hold Shift to move the cursor one tile at a time without snapping. F sends a pulse along the chosen line. An empty cursor tile does not stop it. Escape cancels aiming.

The accuracy readout estimates the next round’s chance against a stationary actor centered on the reticle. The shotgun shows the center pellet’s chance. Movement, strain, wounds, pain and accumulated recoil widen the spread. Each round follows its sampled line until it intersects an actor, obstacle, floor or ceiling. Rifle rounds can overlap in flight and are spaced at least 100 ms apart.

## Equipment controls

The pulse caster starts at your feet. The 3.7 mm caseless rifle is one tile east, with a spare magazine another tile east. Pickups use G. The rifle starts with 30/30, a separate chambered round and a 20/50 spare.

- Q cycles weapons on the body. V cycles the rifle's semi-auto, burst and full-auto modes. Each press resolves one, two or five shots respectively, limited by remaining rounds.
- On the map, U removes the fitted magazine and R fits the fullest spare on the body only when the magazine slot is empty. Pressing R with a magazine already fitted smacks it into the well. If the removed magazine cannot fit, it drops on the current tile and a white notice appears for three seconds.
- C cycles the rifle in game. An ejected round appears as loose ammo at your feet. After running empty, the HUD shows when C is needed. The caster keeps its original sync action.
- In inventory, U on the rifle ejects its magazine intact into the current column. R fits a magazine when empty. On a separate magazine, U and R move one round per press between the magazine and loose stacks in that column. Energy cells stay sealed.

## Debug levels

Press Enter, choose **Debug**, and switch to **Levels** with Tab or the left/right arrows. Select **Dance Club**, **Relay Hall**, or **Procedural Starship** and press Enter to start a fresh run. Restart reloads the current level.

In the club, walk east from the hallway to the dance floor. Walk into a metal door to open it, or use Shift+O and Shift+C to open or close a door within one tile. A closed door blocks sight and muffles noise. Speakers marked **S** play the club track. Each hit reduces that speaker’s range. Cyan **@** characters are neutral dancers. They turn gold and sprint away when they hear gunfire or a blast. The LIGHT and SOUND meters measure conditions at your tile.

The procedural starship starts at the boarding collar after the drill has sealed the breach. Explore the small compartments and branching service passages, collect the flight recorder on the bridge with G, and carry it back to the boarding airlock. Each run grows a new network of furnished rooms, with the bridge at the end of a long branch. The hull separates pressurized decks from exterior vacuum.

To add a level, register its name, layout builder and population function in `src/game/Levels.ts`. The builder sets terrain, fixtures and exits. The population function sets the spawn, actors and gear. Registered levels appear in the debug menu.

## Exploration

Press X to examine the map. Move the cursor with the direction keys to read about visible actors, objects, loose gear, and terrain. Press X or Escape to return.

Tap a direction to move immediately. Releasing it advances the remaining travel time for that tile, including enemy turns, bleeding and countdowns. Hold a direction for continuous movement in real time. Diagonal and cardinal steps take the same time. Sprinting, carried weight and fatigue affect the duration of each stride.

The 65 × 35 viewport follows the player through a 109 × 57 hall. The HUD shows local brightness and movement speed. Unseen tiles stay black. Gray tiles show the last terrain observed there. Lost contacts leave a grey marker at their last observed position.

Visibility depends on light at the destination. A clear line through darkness still reveals distant lit areas. Dim, dark and pitch-black destinations have sight limits of 10, 5 and 2 tiles respectively. Lamps appear as L and turn off on the first hit. Firing and explosions briefly illuminate the map.

## Additional game controls

- G picks up a single item, opens a transfer list for a pile, or readies a carried hand grenade on an empty tile. Shift+G followed by a direction opens the ground list for that adjacent tile. Choose your own tile with Numpad 5, Space, Enter or G to perform the normal G action. Use Up/Down and Enter to take items, Tab to switch sides, and Escape to close. N readies a grenade over loot. Move the reticle, then press F to throw. Escape cancels. The two-second countdown keeps running in inventory.
- T toggles the rifle's launcher mode. The HUD shows the payload state. R loads a carried rifle grenade. Impacts within five tiles produce a thump. More distant impacts start a 0.3-second countdown on landing. Terrain changes on detonation.
- The shotgun starts west of the player, with shells one tile south of it. V toggles pump and semi-auto. R adds one shell to the tube. C cycles the chamber and U empties it. Ejected shells appear on the map.

## Fluid trails

Add a palette to `src/world/Fluids.ts` and set an actor's `fluid` to its key. The built-in palettes are `blood`, `oil`, `ichor` and `bile`. A positive `leakRate` leaves a trail and pools while stationary. For enemies, `spillOnDeath` controls the final deposit. Leave `fluid` undefined for dry actors. Floors can also receive deposits directly through `tile.spill("oil", 8)`. Different fluids accumulate separately.
