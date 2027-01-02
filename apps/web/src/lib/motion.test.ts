import { expect, it } from "vitest";
import { milliseconds } from "./motion";

it.each([
  ["520ms", 520],
  [".52s", 520],
  ["1e-5s", 0.01],
  ["0.01ms", 0.01],
])("reads %s", (time, ms) => {
  expect(milliseconds(time)).toBeCloseTo(ms, 6);
});
