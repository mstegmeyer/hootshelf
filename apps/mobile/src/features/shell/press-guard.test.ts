import { describe, expect, it } from "vitest";
import { createPressGuard } from "./press-guard.ts";

const handlersAreThrough = () => Promise.resolve();

describe("createPressGuard", () => {
  it("lets a touch through that came down while presses were taken", () => {
    const guard = createPressGuard();
    guard.fingerDown(false);
    guard.fingerUp();
    expect(guard.letsThrough()).toBe(true);
  });

  it("stops a touch that came down while presses were ignored", () => {
    const guard = createPressGuard();
    guard.fingerDown(true);
    expect(guard.letsThrough()).toBe(false);
  });

  it("stops it too when React Native reports the finger's leaving first", () => {
    const guard = createPressGuard();
    guard.fingerDown(true);
    guard.fingerUp();
    expect(guard.letsThrough()).toBe(false);
  });

  it("lets a press through that no finger makes", () => {
    expect(createPressGuard().letsThrough()).toBe(true);
  });

  it("forgets a touch once it is over, also one that pressed nothing", async () => {
    const guard = createPressGuard();
    guard.fingerDown(true);
    guard.fingerUp();
    await handlersAreThrough();
    expect(guard.letsThrough()).toBe(true);
  });

  it("asks anew for each touch", async () => {
    const guard = createPressGuard();
    guard.fingerDown(true);
    guard.fingerUp();
    await handlersAreThrough();
    guard.fingerDown(false);
    expect(guard.letsThrough()).toBe(true);
    guard.fingerDown(true);
    expect(guard.letsThrough()).toBe(false);
  });
});
