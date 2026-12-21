// Days of timestamps in a client's IANA time zone. A fixed offset would put
// a summer timestamp on the wrong day in winter, so the offset is looked up
// for each instant.

// Offsets change at most a few times a year, never twice within a week and
// back, so sampling weekly finds every change.
const stepMs = 7 * 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Whether `value` names a time zone this runtime knows, such as `Europe/Berlin`. */
export function isTimeZone(value: string): boolean {
  if (value === "") return false;
  try {
    formatterFor(value);
    return true;
  } catch {
    return false;
  }
}

/** How far the zone's clock is ahead of UTC at `ms`, in milliseconds. */
export function zoneOffset(timeZone: string, ms: number): number {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(ms)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  const local = Date.UTC(
    parts.year ?? 1970,
    (parts.month ?? 1) - 1,
    parts.day ?? 1,
    (parts.hour ?? 0) % 24,
    parts.minute ?? 0,
    parts.second ?? 0,
  );
  return local - Math.floor(ms / 1000) * 1000;
}

/** The `YYYY-MM-DD` day of `ms` in the zone, or in UTC without one. */
export function dayIn(ms: number, timeZone?: string): string {
  const offset = timeZone ? zoneOffset(timeZone, ms) : 0;
  return new Date(ms + offset).toISOString().slice(0, 10);
}

/** One stretch of time with the same offset; `until` is where the next one starts. */
export type ZoneShift = { offset: number; until: number | null };

/**
 * The zone's offsets from `from` to `to`, oldest first: the last stretch has
 * `until: null` and also covers everything later, the first everything
 * earlier. A client's days for many timestamps then come from one lookup
 * (in SQL, a `case` over `until`). Without a zone, UTC.
 */
export function zoneShifts(
  timeZone: string | undefined,
  from: number,
  to: number,
): ZoneShift[] {
  if (!timeZone) return [{ offset: 0, until: null }];
  const shifts: ZoneShift[] = [];
  let offset = zoneOffset(timeZone, from);
  let at = from;
  while (at < to) {
    const next = Math.min(at + stepMs, to);
    const nextOffset = zoneOffset(timeZone, next);
    if (nextOffset !== offset) {
      // The first millisecond with the new offset lies in (at, next].
      let low = at;
      let high = next;
      while (high - low > 1) {
        const middle = Math.floor((low + high) / 2);
        if (zoneOffset(timeZone, middle) === offset) low = middle;
        else high = middle;
      }
      shifts.push({ offset, until: high });
      offset = nextOffset;
    }
    at = next;
  }
  shifts.push({ offset, until: null });
  return shifts;
}

/** This device's IANA time zone, to send where the server dates timestamps. */
export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
