import { expect, it } from "vitest";
import {
  dayIn,
  isTimeZone,
  localTimeZone,
  zoneOffset,
  zoneShifts,
} from "./time-zone.ts";

const hour = 3_600_000;

it("knows IANA time zones and nothing else", () => {
  expect(isTimeZone("Europe/Berlin")).toBe(true);
  expect(isTimeZone("UTC")).toBe(true);
  expect(isTimeZone("Mars/Olympus")).toBe(false);
  expect(isTimeZone("")).toBe(false);
});

it("gives the offset in effect at an instant", () => {
  expect(zoneOffset("Europe/Berlin", Date.UTC(2026, 0, 10, 12))).toBe(hour);
  expect(zoneOffset("Europe/Berlin", Date.UTC(2026, 6, 10, 12))).toBe(2 * hour);
  expect(zoneOffset("America/New_York", Date.UTC(2026, 0, 10, 12))).toBe(
    -5 * hour,
  );
  expect(zoneOffset("Asia/Kolkata", Date.UTC(2026, 0, 10, 12))).toBe(
    5.5 * hour,
  );
});

it("dates a timestamp in the zone's calendar, in UTC without one", () => {
  // 23:30 on 9 January in the Azores (UTC-1 in winter).
  const lateEvening = Date.UTC(2026, 0, 10, 0, 30);
  expect(dayIn(lateEvening, "Atlantic/Azores")).toBe("2026-01-09");
  expect(dayIn(lateEvening)).toBe("2026-01-10");
  // 00:30 on 10 July there, in summer time (UTC+0).
  expect(dayIn(Date.UTC(2026, 6, 10, 0, 30), "Atlantic/Azores")).toBe(
    "2026-07-10",
  );
});

it("finds the changes of offset between two instants", () => {
  const shifts = zoneShifts(
    "Europe/Berlin",
    Date.UTC(2026, 0, 1),
    Date.UTC(2026, 11, 31),
  );
  expect(shifts).toEqual([
    { offset: hour, until: Date.UTC(2026, 2, 29, 1) },
    { offset: 2 * hour, until: Date.UTC(2026, 9, 25, 1) },
    { offset: hour, until: null },
  ]);
});

it("has one stretch for UTC or a zone without changes", () => {
  expect(zoneShifts(undefined, 0, Date.UTC(2026, 0, 1))).toEqual([
    { offset: 0, until: null },
  ]);
  expect(
    zoneShifts("Asia/Tokyo", Date.UTC(2020, 0, 1), Date.UTC(2026, 0, 1)),
  ).toEqual([{ offset: 9 * hour, until: null }]);
});

it("names the device's own time zone", () => {
  expect(isTimeZone(localTimeZone())).toBe(true);
});
