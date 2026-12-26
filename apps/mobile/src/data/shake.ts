/** One reading of the accelerometer: `at` in milliseconds, the axes in g, gravity included. */
export type Motion = { at: number; x: number; y: number; z: number };

/** A shake has at least this many swings back and forth, over at least this long, within the window. */
const swings = 5;
const lastsMs = 500;
const windowMs = 1200;
/** A swing moves the phone this hard, in g. Turning over in bed stays under it, or makes one or two. */
const strong = 0.8;
/** Closer swings are one: a phone that is put down hard rings for a moment. */
const apartMs = 60;
/** Whoever goes on shaking means the same shake. */
const restMs = 2000;

const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

function isShaken(motions: Motion[]) {
  // Shaking goes both ways, so what is left on average is gravity.
  const gravity = {
    x: mean(motions.map(({ x }) => x)),
    y: mean(motions.map(({ y }) => y)),
    z: mean(motions.map(({ z }) => z)),
  };
  const turns: Motion[] = [];
  for (const { at, ...motion } of motions) {
    const x = motion.x - gravity.x;
    const y = motion.y - gravity.y;
    const z = motion.z - gravity.z;
    if (Math.hypot(x, y, z) < strong) continue;
    const last = turns.at(-1);
    const turnsBack =
      !last ||
      (at - last.at >= apartMs && x * last.x + y * last.y + z * last.z < 0);
    if (turnsBack) turns.push({ at, x, y, z });
  }
  const [first] = turns;
  const last = turns.at(-1);
  return (
    turns.length >= swings &&
    first !== undefined &&
    last !== undefined &&
    last.at - first.at >= lastsMs
  );
}

/** Takes the readings as they come and answers whether the phone was shaken, once for each shake. */
export function shakeDetector(): (motions: Motion[]) => boolean {
  let recent: Motion[] = [];
  let restsUntil = Number.NEGATIVE_INFINITY;
  return (motions) => {
    const now = motions.at(-1)?.at;
    if (now === undefined) return false;
    recent = [...recent, ...motions].filter(
      ({ at }) => at >= restsUntil && now - at <= windowMs,
    );
    if (!isShaken(recent)) return false;
    recent = [];
    restsUntil = now + restMs;
    return true;
  };
}
