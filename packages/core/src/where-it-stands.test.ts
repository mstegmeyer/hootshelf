import { expect, test } from "vitest";
import { type StandingMatch, whereItStands } from "./where-it-stands.ts";

const match = (has: Partial<StandingMatch> = {}): StandingMatch => ({
  book: { id: "b" },
  copies: [],
  files: [],
  borrowed: null,
  ...has,
});
const home = (...path: string[]) => ({ location: { path }, loan: null });
const lent = { location: null, loan: { contactName: "Lena" } };

test("a copy at home says its place", () => {
  expect(
    whereItStands([match({ copies: [home("Study", "Big shelf")] })]),
  ).toEqual({ bookId: "b", text: "here", place: "Big shelf" });
});

test("a place without a name of its own stands under its room", () => {
  expect(whereItStands([match({ copies: [home("Study", "")] })])).toEqual({
    bookId: "b",
    text: "here",
    place: "Study",
  });
});

test("a copy in no place names none", () => {
  const copy = { location: null, loan: null };
  expect(whereItStands([match({ copies: [copy] })])).toEqual({
    bookId: "b",
    text: "here",
  });
});

test("a lent copy says who has it", () => {
  expect(whereItStands([match({ copies: [lent] })])).toEqual({
    bookId: "b",
    text: "lent",
    person: "Lena",
  });
});

test("of two copies with one lent, the one at home is said", () => {
  expect(
    whereItStands([match({ copies: [lent, home("Big shelf")] })]),
  ).toMatchObject({ text: "here", place: "Big shelf" });
});

test("a file says whether it is read or heard", () => {
  expect(whereItStands([match({ files: [{ format: "epub" }] })])).toMatchObject(
    { text: "file", format: "ebook" },
  );
  expect(
    whereItStands([match({ files: [{ format: "audio" }] })]),
  ).toMatchObject({ text: "file", format: "audiobook" });
});

test("a borrowed book says from whom", () => {
  expect(whereItStands([match({ borrowed: { contactName: "Ben" } })])).toEqual({
    bookId: "b",
    text: "borrowed",
    person: "Ben",
  });
});

test("a book that is known but not held stands nowhere", () => {
  expect(whereItStands([match()])).toBeNull();
  expect(whereItStands([])).toBeNull();
});
