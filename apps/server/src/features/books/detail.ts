import { existsSync } from "node:fs";
import { join } from "node:path";
import * as queries from "@hootshelf/queries";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { audiobookMissing } from "../audiobooks/store.ts";
import { bookNotFound } from "./find.ts";
import { librarySource } from "./library.ts";

export function getBook(
  db: Db,
  { ebookDir, audiobookDir }: Paths,
  id: string,
  userId: string,
) {
  const found = queries.getBook(
    db,
    librarySource,
    id,
    userId,
    (file, tracks) =>
      file.format === "audio"
        ? audiobookMissing(audiobookDir, file, tracks)
        : !existsSync(join(ebookDir, file.path)),
  );
  if (!found) throw bookNotFound();
  return found;
}
