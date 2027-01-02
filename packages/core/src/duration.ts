const hourMs = 3_600_000;
const minuteMs = 60_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** A place in an audiobook as `h:mm:ss`. */
export function clock(ms: number) {
  const { hours, minutes, seconds } = toParts(ms);
  return `${hours}:${pad(minutes)}:${pad(seconds)}`;
}

/** The time left of something that counts down, without hours when there are none. */
export function countdown(ms: number) {
  const { hours, minutes, seconds } = toParts(ms);
  return hours > 0 ? clock(ms) : `${minutes}:${pad(seconds)}`;
}

export function toParts(ms: number) {
  return {
    hours: Math.floor(ms / hourMs),
    minutes: Math.floor((ms % hourMs) / minuteMs),
    seconds: Math.floor((ms % minuteMs) / 1000),
  };
}

/** All three empty is no time; an empty one beside a filled one counts 0. */
export function fromParts(parts: {
  hours: string;
  minutes: string;
  seconds: string;
}) {
  const { hours, minutes, seconds } = parts;
  if (!hours && !minutes && !seconds) return null;
  const count = (value: string) => Number(value) || 0;
  return (
    count(hours) * hourMs + count(minutes) * minuteMs + count(seconds) * 1000
  );
}
