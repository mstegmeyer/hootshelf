import { describe, expect, test } from "vitest";
import { genreGroups, placeGenres } from "./genre-groups.ts";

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

describe("placeGenres", () => {
  const of = (label: string, bookCount = 1) => ({
    id: label,
    label,
    bookCount,
  });
  const idle = () => false;
  const first = placeGenres(
    null,
    [of("C"), of("A"), of("Z", 0)],
    compare,
    idle,
  );

  test("begins with each group by name", () => {
    expect(first).toEqual({ used: ["A", "C"], unused: ["Z"] });
  });

  test("keeps the order and the group when names and counts change", () => {
    const renamed = [{ ...of("C"), label: "0" }, of("A", 0), of("Z", 2)];
    expect(placeGenres(first, renamed, compare, idle)).toEqual(first);
  });

  test("puts a new genre at its place, and drops a deleted one", () => {
    const genres = [of("A"), of("B"), of("D")];
    expect(placeGenres(first, genres, compare, idle).used).toEqual([
      "A",
      "B",
      "D",
    ]);
  });

  test("puts a new genre at the end of its group while typing", () => {
    const genres = [of("A"), of("B"), of("C"), of("Z", 0), of("Y", 0)];
    expect(placeGenres(first, genres, compare, () => true)).toEqual({
      used: ["A", "C", "B"],
      unused: ["Z", "Y"],
    });
  });
});
