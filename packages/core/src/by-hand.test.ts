import { expect, test } from "vitest";
import { wrongFields } from "./by-hand.ts";

const fine = { title: "Momo", pageCount: "", publishedYear: "" };

test("without a title only the title is wrong", () => {
  expect(wrongFields({ ...fine, title: " " })).toEqual({
    title: true,
    pageCount: false,
    publishedYear: false,
    folded: false,
  });
});

test("a wrong page count or year is among the folded fields", () => {
  expect(wrongFields({ ...fine, pageCount: "0" })).toMatchObject({
    pageCount: true,
    folded: true,
  });
  expect(wrongFields({ ...fine, publishedYear: "12345" })).toMatchObject({
    publishedYear: true,
    folded: true,
  });
  expect(wrongFields(fine).folded).toBe(false);
});
