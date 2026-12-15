import { describe, expect, it } from "vitest";
import { seriesPayload } from "./queries";

const existing = [
  { id: "s1", name: "Dune" },
  { id: "s2", name: "Ärger im Café" },
];

describe("seriesPayload", () => {
  it("clears seriesId and position when no series is chosen", () => {
    expect(seriesPayload(existing, null, 2)).toEqual({
      seriesId: null,
      seriesPosition: null,
    });
    expect(seriesPayload(existing, undefined, 2)).toEqual({
      seriesId: null,
      seriesPosition: null,
    });
    expect(seriesPayload(existing, { name: "   " }, 2)).toEqual({
      seriesId: null,
      seriesPosition: null,
    });
  });

  it("sends seriesId when a series id is chosen", () => {
    expect(seriesPayload(existing, { id: "s1" }, 1.5)).toEqual({
      seriesId: "s1",
      seriesPosition: 1.5,
    });
  });

  it("matches an existing series by folded name and sends its id", () => {
    expect(seriesPayload(existing, { name: "  arger im cafe " }, 3)).toEqual({
      seriesId: "s2",
      seriesPosition: 3,
    });
  });

  it("sends trimmed seriesName without seriesId for an unknown name", () => {
    const payload = seriesPayload(existing, { name: "  Foundation  " }, 1);
    expect(payload).toEqual({
      seriesName: "Foundation",
      seriesPosition: 1,
    });
    expect("seriesId" in payload).toBe(false);
  });
});
