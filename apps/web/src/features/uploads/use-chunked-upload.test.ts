import { describe, expect, it } from "vitest";
import { ApiError } from "../../lib/api";
import { UploadStopped } from "./upload";
import {
  shouldCancelRemembered,
  visibleUploadError,
} from "./use-chunked-upload";

describe("visibleUploadError", () => {
  it("hides null and AbortError", () => {
    expect(visibleUploadError(null)).toBeNull();
    expect(
      visibleUploadError(new DOMException("Cancelled", "AbortError")),
    ).toBeNull();
  });

  it("keeps API errors and UploadStopped visible", () => {
    const apiError = new ApiError(409, "duplicate_file", "Duplicate");
    const stopped = new UploadStopped();
    expect(visibleUploadError(apiError)).toBe(apiError);
    expect(visibleUploadError(stopped)).toBe(stopped);
  });
});

describe("shouldCancelRemembered", () => {
  it("cancels remembered upload on server refusals", () => {
    expect(
      shouldCancelRemembered(new ApiError(400, "unsupported_file", "Bad")),
    ).toBe(true);
    expect(
      shouldCancelRemembered(new ApiError(409, "duplicate_file", "Dup")),
    ).toBe(true);
  });

  it("keeps remembered upload resumable on transient stops or aborts", () => {
    expect(shouldCancelRemembered(new UploadStopped())).toBe(false);
    expect(
      shouldCancelRemembered(new DOMException("Cancelled", "AbortError")),
    ).toBe(false);
    expect(shouldCancelRemembered(new Error("Network down"))).toBe(false);
  });
});
