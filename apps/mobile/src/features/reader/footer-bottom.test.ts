import { describe, expect, it } from "vitest";
import { footerBottom, sideMargin } from "./footer-bottom.ts";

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

describe("sideMargin", () => {
  it("keeps the usual margin where no cutout or bar stands at the side", () => {
    expect(sideMargin(24, 0)).toBe(24);
  });

  it("moves in from a side cutout or navigation bar that is wider", () => {
    expect(sideMargin(24, 48)).toBe(48);
    expect(sideMargin(16, 16)).toBe(16);
  });
});
