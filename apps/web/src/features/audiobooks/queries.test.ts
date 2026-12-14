import { describe, expect, it } from "vitest";
import { hasPlayableAudioFile, isAudioFileMissing } from "./queries";

describe("isAudioFileMissing", () => {
  it("is true only when the matching audio file is marked missing", () => {
    const files = [
      { id: "a1", format: "audio" as const, missing: true },
      { id: "a2", format: "audio" as const, missing: false },
      { id: "e1", format: "epub" as const, missing: true },
    ];
    expect(isAudioFileMissing(files, "a1")).toBe(true);
    expect(isAudioFileMissing(files, "a2")).toBe(false);
    expect(isAudioFileMissing(files, "e1")).toBe(false);
    expect(isAudioFileMissing(files, "other")).toBe(false);
  });
});

describe("hasPlayableAudioFile", () => {
  it("is true only when the matching audio file exists and is not missing", () => {
    const files = [
      { id: "a1", format: "audio" as const, missing: true },
      { id: "a2", format: "audio" as const, missing: false },
      { id: "e1", format: "epub" as const, missing: false },
    ];
    expect(hasPlayableAudioFile(files, "a2")).toBe(true);
    expect(hasPlayableAudioFile(files, "a1")).toBe(false);
    expect(hasPlayableAudioFile(files, "e1")).toBe(false);
    expect(hasPlayableAudioFile(files, "other")).toBe(false);
  });
});
