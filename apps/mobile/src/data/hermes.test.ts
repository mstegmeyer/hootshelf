import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Node has these and the phone's engine, Hermes, does not: a call crashes the
// app while every test passes, and `lib` cannot be narrowed to leave them out.
const missing = /\.toSorted\(|structuredClone\(|crypto\.randomUUID\(/;

const repository = join(import.meta.dirname, "../../../..");

describe("code that runs on the phone", () => {
  it.each(["apps/mobile/src", "packages/core/src", "packages/queries/src"])(
    "calls nothing Hermes lacks in %s",
    (folder) => {
      const root = join(repository, folder);
      const calling = readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((path) => /\.tsx?$/.test(path) && !/\.test\.|test\//.test(path))
        .filter((path) => missing.test(readFileSync(join(root, path), "utf8")));
      expect(calling).toEqual([]);
    },
  );
});
