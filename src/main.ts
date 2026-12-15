import { Soundscape } from "./audio/Soundscape.ts";
import { Keyboard } from "./input/Keyboard.ts";
import { Renderer } from "./render/Renderer.ts";

const renderer = new Renderer(document.querySelector("canvas")!);
const audio = new Soundscape();

window.addEventListener("keydown", audio.unlock, true);
window.addEventListener("pointerdown", audio.unlock);
document.addEventListener("visibilitychange", audio.visibility);

const input = new Keyboard(audio.play, true);
const tickMs = 50;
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

  if (input.choosing) return renderer.loadout(input.selection);

  audio.update(input.game);
  renderer.draw(input.game);
}

renderer.loadout(input.selection);
requestAnimationFrame(frame);
