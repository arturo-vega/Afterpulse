export const Black = "#030704",
  Green = "#57e87a",
  Bright = "#a4ff9b",
  Dim = "#43995a",
  Rule = "#27603b",
  Red = "#ff5555",
  Cyan = "#58ddff",
  Gold = "#ffbd51";

export class Drawing {
  protected ink: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.ink = canvas.getContext("2d", { alpha: false })!;
  }

  protected rect(x: number, y: number, w: number, h: number, color: string) {
    this.ink.fillStyle = color;
    this.ink.fillRect(x, y, w, h);
  }
}

export function painColor(pain: number) {
  return pain ? Gold : Dim;
}
