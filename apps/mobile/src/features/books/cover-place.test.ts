import { describe, expect, it, test, vi } from "vitest";
import { coverUrls } from "../../data/library.ts";
import { coverCloths } from "../../theme.ts";
import {
  coverColor,
  coverKey,
  coverPlace,
  coverTransition,
  forgetFits,
  knownFit,
  rememberFit,
} from "./cover-place.ts";

const thumbnail = "/api/v1/books/dune/cover?size=thumb&v=a.jpg";

describe("a cover's place without its picture", () => {
  it("has the cover's own colour, with text that is readable on it", () => {
    expect(coverPlace("dune", `${thumbnail}&c=d4321f`)).toEqual({
      backgroundColor: "#d4321f",
      color: "#ffffff",
    });
    expect(coverPlace("dune", `${thumbnail}&c=8dbb55`)).toEqual({
      backgroundColor: "#8dbb55",
      color: "#14201b",
    });
  });

  it("has the book's cloth colour when there is no tone or no cover", () => {
    const cloth = { backgroundColor: coverColor("dune"), color: "#ffffff" };
    expect(coverCloths).toContain(cloth.backgroundColor);
    expect(coverPlace("dune", thumbnail)).toEqual(cloth);
    expect(coverPlace("dune", null)).toEqual(cloth);
  });
});

describe("the change to a cover's picture", () => {
  const file = "file:///thumbnails/dune.jpg";
  const fromServer = { uri: `https://books.example${thumbnail}` };

  it("fades in over the place's colour, once", () => {
    expect(coverTransition(null, undefined)).toEqual({
      duration: 160,
      skipOnCacheHit: "all",
    });
  });

  it("never fades on Android, where a picture that follows would stay unseen", () => {
    vi.stubEnv("EXPO_OS", "android");
    expect(coverTransition(null, undefined)).toBeNull();
    vi.unstubAllEnvs();
  });

  it("shows a thumbnail stored on the phone at once", () => {
    expect(coverTransition(file, undefined)).toBeNull();
  });

  it("does not fade where a thumbnail stands in, stored or not", () => {
    expect(coverTransition(file, { uri: file })).toBeNull();
    expect(coverTransition(null, fromServer)).toBeNull();
  });
});

describe("the fit of a cover seen before", () => {
  const addresses = (coverPath: string, tone: string | null) => {
    const { thumbnailUrl, coverUrl } = coverUrls("dune", coverPath, tone);
    return [thumbnailUrl ?? "", coverUrl ?? ""] as const;
  };

  it("has one key for the thumbnail and the full cover, with and without a tone", () => {
    const keys = [
      ...addresses("a.jpg", null),
      ...addresses("a.jpg", "#d4321f"),
    ].map(coverKey);
    expect(new Set(keys).size).toBe(1);
  });

  it("has another key for the book's next cover and for a catalogue's", () => {
    const [thumbnailUrl] = addresses("a.jpg", null);
    expect(coverKey(addresses("b.jpg", null)[0])).not.toBe(
      coverKey(thumbnailUrl),
    );
    const found = "https://covers.example/1.jpg?size=large&v=a.jpg";
    expect(coverKey(found)).toBe(found);
  });

  it("is known for the full cover once the thumbnail was seen", () => {
    const [thumbnailUrl, coverUrl] = addresses("square.jpg", null);
    expect(knownFit(coverKey(coverUrl))).toBe("cover");
    rememberFit(coverKey(thumbnailUrl), "contain");
    expect(knownFit(coverKey(coverUrl))).toBe("contain");
  });
});

test("a new session starts with no cover's fit", () => {
  rememberFit("/a", "contain");
  forgetFits();
  expect(knownFit("/a")).toBe("cover");
});
