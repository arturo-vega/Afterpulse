export const uiFont =
  '13px "SFMono-Regular", Consolas, "Liberation Mono", monospace';

export const Black = "#030704",
  Green = "#57e87a",
  Bright = "#a4ff9b",
  Dim = "#43995a",
  Rule = "#27603b",
  Red = "#ff5555",
  Yellow = "#ffde54",
  Cyan = "#58ddff",
  Gold = "#ffbd51";

// share canvas primitives and text layout across the interface.
export class Drawing {
  protected ink: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.ink = canvas.getContext("2d", { alpha: false })!;
  }

  // wrap at word boundaries using the current font's measured width.
  protected paragraph(
    text: string,
    x: number,
    y: number,
    width: number,
    lineHeight: number,
  ) {
    let line = "";

    for (const word of text.split(/\s+/)) {
      const next = line ? line + " " + word : word;

      if (line && this.ink.measureText(next).width > width) {
        this.ink.fillText(line, x, y);
        y += lineHeight;
        line = word;
      } else line = next;
    }

    this.ink.fillText(line, x, y);
  }

  protected rect(x: number, y: number, w: number, h: number, color: string) {
    this.ink.fillStyle = color;
    this.ink.fillRect(x, y, w, h);
  }
}

export function painColor(pain: number) {
  return pain ? Gold : Dim;
}
