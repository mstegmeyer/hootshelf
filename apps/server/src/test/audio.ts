import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const fixtures = join(
  import.meta.dirname,
  "..",
  "features",
  "audiobooks",
  "fixtures",
);

/** Copies a committed audio fixture to `to`, making its folder. */
export function copyFixture(name: string, to: string) {
  mkdirSync(dirname(to), { recursive: true });
  cpSync(join(fixtures, name), to);
}
