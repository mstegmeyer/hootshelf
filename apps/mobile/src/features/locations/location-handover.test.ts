import { describe, expect, it, vi } from "vitest";
import {
  cancelLocationRequest,
  completeLocationRequest,
  startLocationRequest,
} from "./location-handover.ts";

describe("location handover", () => {
  it("delivers the created id once to the matching request", () => {
    const onCreated = vi.fn();
    const request = startLocationRequest(onCreated);

    expect(completeLocationRequest(request, "loc-1")).toBe(true);
    expect(onCreated).toHaveBeenCalledExactlyOnceWith("loc-1");

    expect(completeLocationRequest(request, "loc-2")).toBe(false);
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it("ignores completions without a request or with an unknown token", () => {
    const onCreated = vi.fn();
    const request = startLocationRequest(onCreated);

    expect(completeLocationRequest(undefined, "loc-1")).toBe(false);
    expect(completeLocationRequest("other", "loc-1")).toBe(false);
    expect(onCreated).not.toHaveBeenCalled();

    expect(completeLocationRequest(request, "loc-1")).toBe(true);
    expect(onCreated).toHaveBeenCalledExactlyOnceWith("loc-1");
  });

  it("does not fire after the request is cancelled", () => {
    const onCreated = vi.fn();
    const request = startLocationRequest(onCreated);

    cancelLocationRequest(request);
    expect(completeLocationRequest(request, "loc-1")).toBe(false);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("ignores stale completions and cancellations after a newer request starts", () => {
    const first = vi.fn();
    const second = vi.fn();
    const firstId = startLocationRequest(first);
    const secondId = startLocationRequest(second);

    expect(completeLocationRequest(firstId, "loc-1")).toBe(false);
    cancelLocationRequest(firstId);
    expect(first).not.toHaveBeenCalled();

    expect(completeLocationRequest(secondId, "loc-2")).toBe(true);
    expect(second).toHaveBeenCalledExactlyOnceWith("loc-2");
  });
});
