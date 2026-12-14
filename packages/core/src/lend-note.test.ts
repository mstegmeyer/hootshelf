import { expect, it } from "vitest";
import { lendNote } from "./lend-note.ts";

const member = (name: string, status: string) => ({
  user: { name },
  status,
});

it("says nothing when nobody reads or wants the book", () => {
  expect(lendNote(null, [])).toBeNull();
  expect(
    lendNote({ status: "read", page: 300, time: null }, [
      member("Theo", "read"),
      member("Ben", "abandoned"),
    ]),
  ).toBeNull();
});

it("names the lender's place while reading", () => {
  expect(lendNote({ status: "reading", page: 450, time: null }, [])).toEqual({
    mine: { page: 450, time: null },
    reading: [],
    wanting: [],
  });
});

it("counts only the lender's own reading, not wanting", () => {
  expect(lendNote({ status: "want", page: null, time: null }, [])).toBeNull();
});

it("names the members reading and wanting the book", () => {
  expect(
    lendNote(undefined, [
      member("Theo", "want"),
      member("Ben", "reading"),
      member("Ida", "want"),
      member("Lu", "read"),
    ]),
  ).toEqual({ mine: null, reading: ["Ben"], wanting: ["Theo", "Ida"] });
});
