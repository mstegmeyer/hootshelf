import { describe, expect, it } from "vitest";
import { isLocalOnlyHost } from "./phone-app";

describe("isLocalOnlyHost", () => {
  it.each([
    "localhost",
    "LOCALHOST",
    "localhost.",
    "hootshelf.localhost",
    "127.0.0.1",
    "127.1.2.3",
    "[::1]",
    "::1",
  ])("finds %s reachable only on this computer", (host) => {
    expect(isLocalOnlyHost(host)).toBe(true);
  });

  it.each([
    "192.168.1.20",
    "books.example.org",
    "localhost.example.org",
    "mylocalhost",
    "[fe80::1]",
    "10.0.0.127",
  ])("lets other devices use %s", (host) => {
    expect(isLocalOnlyHost(host)).toBe(false);
  });
});
