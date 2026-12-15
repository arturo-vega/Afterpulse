import { distance, type Point } from "../world/geometry.ts";

// actors occupy a sphere centered at aim height, in tile units.
export const actorRadius = 0.38;
const referenceRange = 8;

// convert aim quality into the spread used to sample shots.
export function aimSpread(quality: number) {
  return (
    (actorRadius / Math.sqrt(referenceRange ** 2 - actorRadius ** 2)) *
    Math.sqrt((100 - quality) / quality)
  );
}

// truncate the long tail and normalize both sampling and prediction.
const maxSlope = 0.32;

function retainedMass(spread: number) {
  return 1 / (1 + (spread / maxSlope) ** 2);
}

// estimate how much of the spread falls inside the target at this range.
export function hitChance(range: number, spread: number) {
  return Math.min(
    100,
    100 /
      retainedMass(spread) /
      (1 +
        Math.max(0, range * range - actorRadius ** 2) *
          (spread / actorRadius) ** 2),
  );
}

// offset the line of aim sideways and vertically.
export function shotDirection(origin: Point, target: Point, spread: number) {
  const range = distance(origin, target) || 1;
  const x = (target.x - origin.x) / range;
  const y = (target.y - origin.y) / range;

  const roll = Math.random() * retainedMass(spread);
  const radius = spread * Math.sqrt(roll / (1 - roll));
  const angle = Math.random() * Math.PI * 2;
  const side = radius * Math.cos(angle);

  return { dx: x - side * y, dy: y + side * x, rise: radius * Math.sin(angle) };
}
