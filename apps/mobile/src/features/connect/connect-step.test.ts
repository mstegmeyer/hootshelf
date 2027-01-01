import { describe, expect, it } from "vitest";
import { firstStep } from "./connect-step.ts";

describe("firstStep", () => {
  const fresh = { server: "", camera: "available" } as const;

  it("starts with the camera", () => {
    expect(firstStep(fresh)).toBe("camera");
  });

  it.each(["refused", "missing"] as const)(
    "starts with the address for a camera that is %s",
    (camera) => {
      expect(firstStep({ ...fresh, camera })).toBe("address");
    },
  );

  it("goes to signing in with a link or a known server", () => {
    const link = "https://books.example.net";
    expect(firstStep({ ...fresh, link })).toBe("signIn");
    expect(firstStep({ server: link, camera: "missing" })).toBe("signIn");
  });
});
