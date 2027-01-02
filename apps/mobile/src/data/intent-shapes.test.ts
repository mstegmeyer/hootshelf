import { createTestApp } from "@hootshelf/server/test";
import { asc } from "drizzle-orm";
import { expect, test } from "vitest";
import type { Intents } from "./queue-types.ts";
import { queuedChange } from "./schema.ts";
import { sampleHousehold, samples } from "./test/samples.ts";

const advice =
  "The stored shape of a queued change has changed. Changes queued by the " +
  "previous app version are still waiting in this shape, so a changed shape " +
  "needs either a step in `keptMigrations` (schema.ts) that rewrites waiting " +
  "rows, or `send` in sync.ts reading both shapes. If that is done, update " +
  "the snapshot with `vitest run -u`.";

test("every kind of queued change keeps the shape the last app version stored", async () => {
  const h = await sampleHousehold(createTestApp());
  let next = 0;
  const actor = { userId: h.actor.userId, newId: () => `id-${++next}` };
  const run = { ...h, actor };

  for (const kind of Object.keys(samples) as (keyof Intents)[]) {
    await samples[kind](run);
  }

  const rows = h.db
    .select()
    .from(queuedChange)
    .orderBy(asc(queuedChange.seq))
    .all();
  expect(new Set(rows.map((row) => row.kind))).toEqual(
    new Set(Object.keys(samples)),
  );

  // Ids the server made are random; name them.
  const names: [string, string][] = [
    [h.admin.id, "user"],
    [h.lena, "lena"],
    [h.hobbitLoan, "hobbit-loan"],
    [run.extra.emma, "emma"],
    [run.extra.spare, "spare"],
    [run.extra.spareCopy, "copy-spare"],
    [run.extra.shelf, "shelf"],
    [run.extra.wanted, "wanted"],
    [run.extra.wantedLater, "wanted-later"],
    ...Object.entries(h.books).map(([n, id]): [string, string] => [id, n]),
    ...Object.entries(h.copies).map(([n, id]): [string, string] => [
      id,
      `copy-${n}`,
    ]),
  ];
  const stable = (value: unknown) => {
    let text = JSON.stringify(value, null, 2);
    for (const [id, name] of names) text = text.replaceAll(id, `<${name}>`);
    return text.replace(
      /"([a-z]*[iI]d|bookIds)": "?[0-9a-f]{8}-[0-9a-f-]{27}/g,
      (_, key) => `"${key}": "<server id>`,
    );
  };
  const text = `${rows
    .map(
      (row) =>
        `${row.kind}\n${stable({ intent: row.intent, refs: row.refs })}\n`,
    )
    .join("\n")}`;

  try {
    await expect(text).toMatchFileSnapshot("./__snapshots__/intent-shapes.txt");
  } catch (error) {
    throw new Error(
      `${advice}\n\n${error instanceof Error ? error.message : String(error)}`,
    );
  }
});
