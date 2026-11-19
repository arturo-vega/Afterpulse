import { Sentry } from "./Sentry.ts";

export class Dummy extends Sentry {
  readonly name = "Dummy";
  readonly glyph = "D";
  override fluid = undefined;
  step() {}
}
