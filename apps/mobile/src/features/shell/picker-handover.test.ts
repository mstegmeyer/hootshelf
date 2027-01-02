import { describe, expect, it } from "vitest";
import {
  cancelPick,
  type PickRequest,
  pickRequest,
  placesToPick,
  startPick,
  takePick,
} from "./picker-handover.ts";

const request = (title: string): PickRequest => ({
  kind: "genre",
  title,
  value: null,
  onPick: () => {},
});

describe("picker handover", () => {
  it("answers a request at most once", () => {
    const asked = request("Genre");
    const token = startPick(asked);

    expect(pickRequest(token)).toBe(asked);
    expect(takePick(token)).toBe(asked);
    expect(takePick(token)).toBeUndefined();
  });

  it("keeps the requests of pickers below one another apart", () => {
    const below = request("Location");
    const above = request("Inside");
    const belowToken = startPick(below);
    const aboveToken = startPick(above);

    expect(takePick(aboveToken)).toBe(above);
    expect(takePick(belowToken)).toBe(below);
  });

  it("drops a cancelled request", () => {
    const token = startPick(request("Genre"));

    cancelPick(token);
    cancelPick(undefined);

    expect(takePick(token)).toBeUndefined();
  });
});

describe("the places to pick from", () => {
  const places = [
    { id: "living", parentId: null, name: "Living room" },
    { id: "shelf", parentId: "living", name: "Big shelf" },
    { id: "board", parentId: "shelf", name: "Top board" },
    { id: "study", parentId: null, name: "Study" },
  ];
  const ids = (request: Parameters<typeof placesToPick>[1]) =>
    placesToPick(places, request).map(({ id }) => id);

  it("are all of them", () => {
    expect(ids({})).toEqual(["living", "shelf", "board", "study"]);
  });

  it("are not the excluded one and what is inside it", () => {
    expect(ids({ exclude: "shelf" })).toEqual(["living", "study"]);
  });

  it("are only those of a check, in the order of the places", () => {
    expect(ids({ within: ["board", "shelf"] })).toEqual(["shelf", "board"]);
  });
});
