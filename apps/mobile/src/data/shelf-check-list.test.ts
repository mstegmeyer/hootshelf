import { expect, test } from "vitest";
import type { CheckRow, OpenCheck } from "./shelf-check.ts";
import { shelfLines } from "./shelf-check-list.ts";
import type { ShelfGroup } from "./shelf-check-rules.ts";

const row = (
  key: string,
  group: ShelfGroup,
  placeBefore: string | null,
  settled = false,
) =>
  ({
    key,
    group,
    placeBefore,
    settled,
    copy: placeBefore === null ? null : {},
  }) as CheckRow;

const place = (id: string) => ({ id }) as OpenCheck["scope"][number];

/** Each line in a few words; a book that is here has a tick. */
const linesOf = (
  rows: CheckRow[],
  {
    opened = rows,
    scope = ["room", "a", "b"],
    found = rows.filter(({ group }) => group === "here").length,
    unfolded = false,
  } = {},
) =>
  shelfLines({ rows, scope: scope.map(place), found }, opened, unfolded).map(
    (line) =>
      line.type === "group"
        ? `${line.group} ${line.count}`
        : line.type === "place"
          ? line.locationId
          : `- ${line.row.key}${line.isHere ? " ✓" : ""}`,
  );

const rows = [
  row("dune", "elsewhere", "study"),
  row("faust", "elsewhere", "study", true),
  row("eyre", "here", null),
  row("emma", "missing", "b"),
  row("hobbit", "lent", "a"),
  row("momo", "missing", "a"),
  row("ulysses", "here", "a"),
];

test("the differences come first, by shelf, and what is here is folded", () => {
  expect(linesOf(rows)).toEqual([
    "missing 2",
    "a",
    "- momo",
    "b",
    "- emma",
    "elsewhere 1",
    "- dune",
    "- faust",
    "lent 1",
    "- hobbit",
    "here 2",
  ]);
  expect(linesOf(rows, { unfolded: true }).slice(-4)).toEqual([
    "here 2",
    "- eyre ✓",
    "a",
    "- ulysses ✓",
  ]);
});

test("without places inside there are no shelves", () => {
  const inRoom = [
    row("emma", "missing", "room"),
    row("momo", "missing", "room"),
  ];
  expect(linesOf(inRoom, { scope: ["room"] })).toEqual([
    "missing 2",
    "- emma",
    "- momo",
  ]);
});

test("a row stays where it was when the list was opened, the counts do not", () => {
  const now = [
    row("emma", "here", "b"),
    row("momo", "missing", "a"),
    row("ulysses", "missing", "a"),
  ];
  const options = { opened: rows, unfolded: true };
  expect(linesOf(now, options)).toEqual([
    "missing 1",
    "a",
    "- momo",
    "b",
    "- emma ✓",
    "here 1",
    // The borrowed book whose scan was taken back.
    "- eyre",
    "a",
    "- ulysses",
  ]);
});
