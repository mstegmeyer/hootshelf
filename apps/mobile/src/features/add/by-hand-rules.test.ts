import { expect, test } from "vitest";
import { wrongFields } from "./by-hand-rules.ts";

const fine = { title: "Momo", pageCount: "", publishedYear: "" };

test("an empty title alone leaves the folded fields folded", () => {
  expect(wrongFields({ ...fine, title: " " })).toEqual({
    title: true,
    folded: false,
  });
});

test("a wrong page count or year is among the folded fields", () => {
  expect(wrongFields({ ...fine, pageCount: "0" }).folded).toBe(true);
  expect(wrongFields({ ...fine, publishedYear: "12345" }).folded).toBe(true);
  expect(wrongFields(fine)).toEqual({ title: false, folded: false });
});
