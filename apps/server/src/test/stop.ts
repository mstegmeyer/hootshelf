import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import type { Db } from "../db/client.ts";
import { setMeta } from "../db/meta.ts";
import { meta } from "../db/schema.ts";
import { pendingEntries } from "../features/files/replacements.ts";

/**
 * Keeps what the server, stopped at this moment, would leave. The returned
 * function, called once the change under way has rolled back, brings `dirs`
 * and the `meta` table back to it, which is what the next start finds.
 */
export function stopHere(db: Db, dirs: string[]) {
  const saved = mkdtempSync(join(tmpdir(), "hootshelf-stop-"));
  dirs.forEach((dir, i) => {
    cpSync(dir, join(saved, String(i)), {
      recursive: true,
      verbatimSymlinks: true,
    });
  });
  const rows = db.select().from(meta).all();
  return () => {
    dirs.forEach((dir, i) => {
      rmSync(dir, { recursive: true, force: true });
      cpSync(join(saved, String(i)), dir, {
        recursive: true,
        verbatimSymlinks: true,
      });
    });
    db.delete(meta).run();
    for (const row of rows) setMeta(db, row.key, row.value);
    rmSync(saved, { recursive: true, force: true });
  };
}

/**
 * Stops the server, as a crash or a kill would, just before the next commit
 * of a recorded file change: that commit fails, and `restore()`, called once
 * the change has rolled back, brings `dirs` and the `meta` table back to how
 * they were at that moment.
 */
export function stopBeforeCommit(db: Db, dirs: string[]) {
  let restoreStopped: (() => void) | null = null;
  const transaction = db.transaction.bind(db);
  const spy = vi
    .spyOn(db, "transaction")
    .mockImplementation((...args: Parameters<Db["transaction"]>) => {
      if (restoreStopped === null && pendingEntries(db).length > 0) {
        restoreStopped = stopHere(db, dirs);
        throw new Error("Stopped before the commit");
      }
      return transaction(...args);
    });
  return {
    restore() {
      spy.mockRestore();
      if (restoreStopped === null) throw new Error("No commit was stopped");
      restoreStopped();
    },
  };
}
