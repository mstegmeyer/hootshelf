import { expect, test } from "vitest";
import { spineLayouts } from "./spine-layout.ts";

test("spines stand beside each other with a little air, after the margin", () => {
  expect(spineLayouts([24, 64, 30], 16)).toEqual([
    { length: 25.5, offset: 16, index: 0 },
    { length: 65.5, offset: 41.5, index: 1 },
    { length: 31.5, offset: 107, index: 2 },
  ]);
  expect(spineLayouts([], 16)).toEqual([]);
});
