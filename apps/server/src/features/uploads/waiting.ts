import type { Paths } from "../../config.ts";
import { audioGroupsByName } from "../audiobooks/groups.ts";
import { listingOnce } from "../files/listing.ts";
import { allGroupsAfter } from "./batch.ts";

async function countOf(groups: AsyncGenerator<unknown>) {
  let count = 0;
  for await (const _ of groups) count++;
  return count;
}

/**
 * How many books the import folders hold, by the names in them alone. It is
 * asked for often, maybe of a slow disk, so it lists each folder once and
 * opens no file.
 */
export async function countWaiting(
  paths: Pick<Paths, "ebookImportDir" | "importDir">,
) {
  const list = listingOnce();
  return {
    ebooks: await countOf(allGroupsAfter(paths, "", list)),
    audiobooks: await countOf(audioGroupsByName(paths.importDir, list)),
  };
}
