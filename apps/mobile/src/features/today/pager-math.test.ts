import { expect, test } from "vitest";
import { pagerPlace } from "./pager-math.ts";

test("says between which two books the pager stands", () => {
  expect(pagerPlace(0, 148, 3)).toEqual({ from: 0, to: 1, share: 0, near: 0 });
  expect(pagerPlace(222, 148, 3)).toEqual({
    from: 1,
    to: 2,
    share: 0.5,
    near: 2,
  });
});

test("stays within the books however far it is pulled", () => {
  expect(pagerPlace(-40, 148, 3)).toEqual({
    from: 0,
    to: 1,
    share: 0,
    near: 0,
  });
  expect(pagerPlace(900, 148, 3)).toEqual({
    from: 2,
    to: 2,
    share: 0,
    near: 2,
  });
  expect(pagerPlace(0, 148, 1)).toEqual({ from: 0, to: 0, share: 0, near: 0 });
});
