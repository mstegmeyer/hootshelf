import { describe, expect, it } from "vitest";
import { footerBottom } from "./footer-bottom.ts";

describe("footerBottom", () => {
  it("lets the iPhone's footer sit in the home indicator's margin", () => {
    expect(footerBottom(34, "ios")).toBe(28);
    expect(footerBottom(0, "ios")).toBe(12);
  });

  it("stands clear of Android's navigation bar, gestures or three buttons", () => {
    expect(footerBottom(24, "android")).toBe(30);
    expect(footerBottom(48, "android")).toBe(54);
    expect(footerBottom(0, "android")).toBe(12);
  });
});
