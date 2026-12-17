import { ticksPerSecond } from "./game/timing.ts";
import { Soundscape } from "./audio/Soundscape.ts";
import { maps, type LevelId } from "./game/levels/Levels.ts";
import { Keyboard } from "./input/Keyboard.ts";
import { Renderer } from "./render/Renderer.ts";

const renderer = new Renderer(document.querySelector("canvas")!);
const audio = new Soundscape();

window.addEventListener("keydown", audio.unlock, true);
window.addEventListener("pointerdown", audio.unlock);
document.addEventListener("visibilitychange", audio.visibility);

// let a shared link open the selected level at the loadout screen.
const requested = new URLSearchParams(location.search).get("level");
const level = (Object.keys(maps) as LevelId[]).find((id) => id === requested);
const input = new Keyboard(audio.play, true, level);
const tickMs = 1000 / ticksPerSecond;
let last = performance.now();

// run fixed simulation steps and redraw early when input changes the screen.
function frame(now: number) {
  requestAnimationFrame(frame);

  if (now - last < tickMs && !input.dirty) return;

  while (now - last >= tickMs) {
    last += tickMs;
    input.step();
  }

  input.dirty = false;

  if (input.choosing) {
    audio.pauseMusic();
    return renderer.loadout(input.selection);
  }

  audio.update(input.game);
  renderer.draw(input.game);
}

renderer.loadout(input.selection);
requestAnimationFrame(frame);
