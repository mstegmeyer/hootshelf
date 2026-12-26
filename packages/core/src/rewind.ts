const minute = 60_000;

/**
 * Where playing goes on after a pause: a little before `place`, more the longer
 * ago it was reached, but never before `floor`, the chapter's start.
 */
export function placeAfterPause({
  reachedAt,
  now,
  place,
  floor,
}: {
  /** When the place was reached, on this or another device. */
  reachedAt: number;
  now: number;
  place: number;
  floor: number;
}) {
  const pause = now - reachedAt;
  const back =
    pause < 10_000
      ? 0
      : pause < 10 * minute
        ? 5_000
        : pause < 24 * 60 * minute
          ? 15_000
          : 30_000;
  return Math.min(place, Math.max(floor, place - back));
}
