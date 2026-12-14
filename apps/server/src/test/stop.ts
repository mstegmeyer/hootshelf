import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import type { Db } from "../db/client.ts";
import { setMeta } from "../db/meta.ts";
import { meta } from "../db/schema.ts";
import { pendingEntries } from "../features/files/replacements.ts";

/**
 * Stops the server, as a crash or a kill would, just before the next commit
 * of a recorded file change: that commit fails, and `restore()`, called once
 * the change has rolled back, brings `dirs` and the `meta` table back to how
 * they were at that moment, which is what the next start finds.
 */
export function stopBeforeCommit(db: Db, dirs: string[]) {
  const saved = mkdtempSync(join(tmpdir(), "hootshelf-stop-"));
  let rows: { key: string; value: string }[] | null = null;
  const transaction = db.transaction.bind(db);
  const spy = vi
    .spyOn(db, "transaction")
    .mockImplementation((...args: Parameters<Db["transaction"]>) => {
      if (rows === null && pendingEntries(db).length > 0) {
        dirs.forEach((dir, i) => {
          cpSync(dir, join(saved, String(i)), { recursive: true });
        });
        rows = db.select().from(meta).all();
        throw new Error("Stopped before the commit");
      }
      return transaction(...args);
    });
  return {
    restore() {
      spy.mockRestore();
      if (rows === null) throw new Error("No commit was stopped");
      dirs.forEach((dir, i) => {
        rmSync(dir, { recursive: true, force: true });
        cpSync(join(saved, String(i)), dir, { recursive: true });
      });
      db.delete(meta).run();
      for (const row of rows) setMeta(db, row.key, row.value);
      rmSync(saved, { recursive: true, force: true });
    },
  };
}
