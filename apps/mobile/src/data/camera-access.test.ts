import { describe, expect, it } from "vitest";
import { cameraStep } from "./camera-access.ts";

describe("cameraStep", () => {
  it("waits while the permission is not read yet", () => {
    expect(cameraStep(null)).toBe("loading");
  });

  it("asks when the permission was not asked for yet", () => {
    expect(cameraStep({ status: "undetermined", canAskAgain: true })).toBe(
      "ask",
    );
  });

  it("offers to ask again after one denial while the system allows it", () => {
    expect(cameraStep({ status: "denied", canAskAgain: true })).toBe(
      "denied-retry",
    );
  });

  it("sends to the settings once the system no longer allows asking", () => {
    expect(cameraStep({ status: "denied", canAskAgain: false })).toBe(
      "denied-settings",
    );
  });

  it("uses the camera once it is granted", () => {
    expect(cameraStep({ status: "granted", canAskAgain: false })).toBe(
      "granted",
    );
    expect(cameraStep({ status: "granted", canAskAgain: true })).toBe(
      "granted",
    );
  });
});
