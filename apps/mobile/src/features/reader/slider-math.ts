export type SliderRange = { min: number; max: number; step?: number };

const thumbReach = 22;

export function valueAt(
  pageX: number,
  left: number,
  width: number,
  { min, max, step }: SliderRange,
): number {
  const share = Math.min(1, Math.max(0, (pageX - left) / width));
  const raw = min + share * (max - min);
  return step ? Math.min(max, Math.round(raw / step) * step) : raw;
}

/** How far a touch at `pageX` lies from the thumb's centre, or null when it is not on the thumb. */
export function thumbGrip(
  pageX: number,
  left: number,
  width: number,
  value: number,
  { min, max }: SliderRange,
): number | null {
  const share = max > min ? (value - min) / (max - min) : 0;
  const centre = left + Math.min(1, Math.max(0, share)) * width;
  const offset = pageX - centre;
  return Math.abs(offset) <= thumbReach ? offset : null;
}
