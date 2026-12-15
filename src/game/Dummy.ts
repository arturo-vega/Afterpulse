import { Sentry } from "./Sentry.ts";

// provide a stationary target that leaves no fluid or equipment.
export class Dummy extends Sentry {
  readonly name = "Dummy";
  readonly glyph = "D";
  override fluid = undefined;

  step() {}
}
