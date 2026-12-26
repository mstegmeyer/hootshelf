import { describe, expect, it } from "vitest";
import {
  cancelPick,
  type PickRequest,
  pickRequest,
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
