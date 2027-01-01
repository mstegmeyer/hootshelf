import { describe, expect, it } from "vitest";
import { isStatusBarLight, wantLight } from "./status-bar.ts";

describe("the light status bar", () => {
  it("stays while a page still wants it, whatever the order", () => {
    const behind = wantLight();
    const opened = wantLight();
    behind();
    expect(isStatusBarLight()).toBe(true);
    opened();
    expect(isStatusBarLight()).toBe(false);
  });
});
