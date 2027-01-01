import { describe, expect, test } from "vitest";
import { genreGroups } from "./genre-groups.ts";

const g = (label: string, bookCount: number) => ({ label, bookCount });
const compare = new Intl.Collator("de").compare;

describe("genreGroups", () => {
  test("puts the used genres first, each group by name", () => {
    const { used, unused } = genreGroups(
      [g("Zoologie", 1), g("Äpfel", 3), g("Krimi", 0)],
      compare,
    );
    expect(used.map((x) => x.label)).toEqual(["Äpfel", "Zoologie"]);
    expect(unused.map((x) => x.label)).toEqual(["Krimi"]);
  });

  test("of no genres", () => {
    expect(genreGroups([], compare)).toEqual({ used: [], unused: [] });
  });
});
