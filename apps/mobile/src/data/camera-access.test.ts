import { describe, expect, it } from "vitest";
import { cameraStep, systemAsked } from "./camera-access.ts";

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

describe("systemAsked", () => {
  const denied = { status: "denied", canAskAgain: false };

  it("counts a denial that took a while as an answer to the dialog", () => {
    expect(systemAsked(denied, 2000)).toBe(true);
  });

  it("sees that the system did not ask when the request came back at once", () => {
    expect(systemAsked(denied, 20)).toBe(false);
  });

  it("counts a grant as asked however fast it came", () => {
    expect(systemAsked({ status: "granted", canAskAgain: true }, 20)).toBe(
      true,
    );
  });
});
