import { describe, expect, it } from "vitest";
import {
  gettingStartedKey,
  gettingStartedSteps,
  readGettingStarted,
  writeGettingStarted,
} from "./getting-started-steps";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("readGettingStarted", () => {
  it("starts shown with nothing clicked", () => {
    expect(readGettingStarted(memoryStorage())).toEqual({
      hidden: false,
      phoneOpened: false,
    });
  });

  it("ignores what it cannot read", () => {
    for (const stored of ["not json", "null", "[1]", '{"hidden":"yes"}']) {
      expect(
        readGettingStarted(memoryStorage({ [gettingStartedKey]: stored })),
      ).toEqual({ hidden: false, phoneOpened: false });
    }
  });
});

describe("writeGettingStarted", () => {
  it("keeps earlier changes", () => {
    const storage = memoryStorage();
    writeGettingStarted(storage, { phoneOpened: true });
    expect(writeGettingStarted(storage, { hidden: true })).toEqual({
      hidden: true,
      phoneOpened: true,
    });
    expect(readGettingStarted(storage)).toEqual({
      hidden: true,
      phoneOpened: true,
    });
  });
});

describe("gettingStartedSteps", () => {
  const fresh = { books: 0, locations: 0 };

  it("gives admins the people step first", () => {
    expect(
      gettingStartedSteps({
        isAdmin: true,
        userCount: 1,
        summary: fresh,
        phoneOpened: false,
      }),
    ).toEqual([
      { step: "people", done: false },
      { step: "places", done: false },
      { step: "books", done: false },
      { step: "phone", done: false },
    ]);
  });

  it("leaves the people step out for members", () => {
    expect(
      gettingStartedSteps({
        isAdmin: false,
        userCount: 0,
        summary: fresh,
        phoneOpened: false,
      }).map(({ step }) => step),
    ).toEqual(["places", "books", "phone"]);
  });

  it("marks steps done from the data", () => {
    expect(
      gettingStartedSteps({
        isAdmin: true,
        userCount: 2,
        summary: { books: 3, locations: 1 },
        phoneOpened: true,
      }).every(({ done }) => done),
    ).toBe(true);
  });
});
