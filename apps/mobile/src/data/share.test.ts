import { expect, it } from "vitest";
import { shareOf } from "./share.ts";

it("measures an entry against the total of its own unit", () => {
  expect(
    shareOf({ page: 120, time: null }, { pageCount: 400, duration: null }),
  ).toBe(0.3);
  expect(
    shareOf(
      { page: null, time: 21_600_000 },
      { pageCount: 400, duration: 36_000_000 },
    ),
  ).toBe(0.6);
  expect(
    shareOf({ page: 500, time: null }, { pageCount: 400, duration: null }),
  ).toBe(1);
  expect(
    shareOf({ page: null, time: 5 }, { pageCount: 400, duration: null }),
  ).toBeNull();
  expect(
    shareOf({ page: 10, time: null }, { pageCount: null, duration: 100 }),
  ).toBeNull();
});
