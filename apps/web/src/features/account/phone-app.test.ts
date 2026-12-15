import { describe, expect, it } from "vitest";
import { connectLink, isLocalOnlyHost } from "./phone-app";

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

describe("connectLink", () => {
  it("carries the address and the e-mail", () => {
    expect(connectLink("http://192.168.1.20:3000", "ben@example.com")).toBe(
      "hootshelf://connect?server=http%3A%2F%2F192.168.1.20%3A3000&email=ben%40example.com",
    );
  });

  it("escapes characters that would end a part of the link", () => {
    const link = connectLink("https://books.example.org", "a+b&c=d@x.org");
    const query = new URLSearchParams(link.slice(link.indexOf("?")));
    expect(query.get("server")).toBe("https://books.example.org");
    expect(query.get("email")).toBe("a+b&c=d@x.org");
  });
});
