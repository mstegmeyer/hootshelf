import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ownershipJson } from "./ownership";

const none = { locationId: "", format: "", person: null, dueOn: "" };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 2, 8, 0, 30) });
});
afterEach(() => {
  vi.useRealTimers();
});

it("adds a copy to the library, at a place and in a format if chosen", () => {
  expect(ownershipJson({ ...none, kind: "library" })).toEqual({
    copy: { locationId: null, format: null },
  });
  expect(
    ownershipJson({
      ...none,
      kind: "library",
      locationId: "l1",
      format: "hardcover",
    }),
  ).toEqual({ copy: { locationId: "l1", format: "hardcover" } });
});

it("borrows from a known or a new person, from the reader's today", () => {
  expect(
    ownershipJson({ ...none, kind: "borrowed", person: { id: "p1" } }),
  ).toEqual({ borrowedFrom: { id: "p1" }, borrowedOn: "2026-03-08" });
  expect(
    ownershipJson({ ...none, kind: "borrowed", person: { name: " Lena " } }),
  ).toEqual({ borrowedFrom: { name: "Lena" }, borrowedOn: "2026-03-08" });
});

it("borrows until a due day if one is set", () => {
  expect(
    ownershipJson({
      ...none,
      kind: "borrowed",
      person: { id: "p1" },
      dueOn: "2026-04-01",
    }),
  ).toEqual({
    borrowedFrom: { id: "p1" },
    borrowedOn: "2026-03-08",
    borrowedDueOn: "2026-04-01",
  });
});

it("puts the book on the reading list", () => {
  expect(ownershipJson({ ...none, kind: "reading-list" })).toEqual({
    wantToRead: true,
  });
});
