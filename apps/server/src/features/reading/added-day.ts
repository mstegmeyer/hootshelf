import { zoneShifts } from "@hootshelf/core";
import { type SQL, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";

/**
 * `"book"."created_at"` as a `YYYY-MM-DD` day in the client's time zone
 * (UTC without one), with the zone's offsets over the household's added
 * books written out as a `case`. Mirrored by the phone's
 * `apps/mobile/src/data/reading.ts`.
 */
export function addedDay(db: Db, timeZone: string | undefined): SQL {
  const range = timeZone
    ? db.get<{ from: number | null; to: number | null }>(sql`
        select min("created_at") as "from", max("created_at") as "to"
        from "book" where "created_by" is not null
      `)
    : undefined;
  const shifts = zoneShifts(timeZone, range?.from ?? 0, range?.to ?? 0);
  const number = (value: number) => sql.raw(String(Math.trunc(value)));
  const last = shifts.at(-1)?.offset ?? 0;
  const offset =
    shifts.length === 1
      ? number(last)
      : sql`case ${sql.join(
          shifts.flatMap(({ offset, until }) =>
            until === null
              ? []
              : [
                  sql`when "book"."created_at" < ${number(until)} then ${number(offset)}`,
                ],
          ),
          sql` `,
        )} else ${number(last)} end`;
  return last === 0 && shifts.length === 1
    ? sql`strftime('%Y-%m-%d', "book"."created_at" / 1000, 'unixepoch')`
    : sql`strftime('%Y-%m-%d', ("book"."created_at" + ${offset}) / 1000, 'unixepoch')`;
}
