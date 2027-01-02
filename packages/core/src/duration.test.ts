import { expect, it } from "vitest";
import { clock, countdown, fromParts, toParts } from "./duration.ts";

it("writes a time as h:mm:ss", () => {
  expect(clock(0)).toBe("0:00:00");
  expect(clock(12_005_000)).toBe("3:20:05");
  expect(clock(760_000)).toBe("0:12:40");
});

it("splits milliseconds into hours, minutes and seconds", () => {
  expect(toParts(36_300_000)).toEqual({ hours: 10, minutes: 5, seconds: 0 });
});

it("reads typed parts, counting an empty one as 0 beside a filled one", () => {
  expect(fromParts({ hours: "3", minutes: "20", seconds: "5" })).toBe(
    12_005_000,
  );
  expect(fromParts({ hours: "", minutes: "90", seconds: "" })).toBe(5_400_000);
  expect(fromParts({ hours: "2", minutes: "", seconds: "" })).toBe(7_200_000);
  expect(fromParts({ hours: "", minutes: "", seconds: "" })).toBeNull();
});

it("counts down without hours once none are left", () => {
  expect(countdown(898_000)).toBe("14:58");
  expect(countdown(9_000)).toBe("0:09");
  expect(countdown(3_605_000)).toBe("1:00:05");
});
