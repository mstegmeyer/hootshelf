import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const src = join(import.meta.dirname, "..");
const gone = [
  "loans",
  "statistics",
  "more",
  "reading",
  "locations",
  "genres",
  "account",
  "server",
  "not-sent",
  "to-add",
];
const route = new RegExp(`["'\`]/(${gone.join("|")})["'\`/?]`);

test("nothing leads to a page that is gone", () => {
  const found = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
    .filter((file) => route.test(readFileSync(join(src, file), "utf8")));
  expect(found).toEqual([]);
});
