import { describe, expect, it } from "vitest";
import {
  gettingStartedKey,
  gettingStartedSteps,
  readGettingStarted,
  showsGettingStarted,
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
      seenOpen: false,
    });
  });

  it("ignores what it cannot read", () => {
    for (const stored of ["not json", "null", "[1]", '{"hidden":"yes"}']) {
      expect(
        readGettingStarted(memoryStorage({ [gettingStartedKey]: stored })),
      ).toEqual({ hidden: false, phoneOpened: false, seenOpen: false });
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
      seenOpen: false,
    });
    expect(readGettingStarted(storage)).toEqual({
      hidden: true,
      phoneOpened: true,
      seenOpen: false,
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

describe("showsGettingStarted", () => {
  const shown = { hidden: false, seenOpen: false };
  const setUp = gettingStartedSteps({
    isAdmin: true,
    userCount: 3,
    summary: { books: 31, locations: 3 },
    phoneOpened: false,
  });

  it("shows for a fresh household", () => {
    const steps = gettingStartedSteps({
      isAdmin: true,
      userCount: 1,
      summary: { books: 0, locations: 0 },
      phoneOpened: false,
    });
    expect(showsGettingStarted(shown, steps)).toBe(true);
  });

  it("stays away from a set-up household on a new browser", () => {
    expect(showsGettingStarted(shown, setUp)).toBe(false);
  });

  it("keeps the phone step for a household seen setting up", () => {
    expect(showsGettingStarted({ ...shown, seenOpen: true }, setUp)).toBe(true);
  });

  it("hides once every step is done", () => {
    const done = gettingStartedSteps({
      isAdmin: true,
      userCount: 3,
      summary: { books: 31, locations: 3 },
      phoneOpened: true,
    });
    expect(showsGettingStarted({ ...shown, seenOpen: true }, done)).toBe(false);
  });

  it("hides when hidden", () => {
    const steps = gettingStartedSteps({
      isAdmin: false,
      userCount: 0,
      summary: { books: 0, locations: 0 },
      phoneOpened: false,
    });
    expect(showsGettingStarted({ hidden: true, seenOpen: true }, steps)).toBe(
      false,
    );
  });
});
