import { describe, expect, it } from "vitest";
import { isHomeOnlyAddress, wishlistText } from "./wishlist.ts";

describe("isHomeOnlyAddress", () => {
  it.each([
    "http://localhost:3000",
    "http://127.0.0.1",
    "http://10.1.2.3:3000",
    "http://172.16.0.5",
    "http://172.31.255.1",
    "http://192.168.1.20:3000/wish/abc",
    "http://169.254.1.1",
    "http://nas:3000",
    "http://hootshelf.local",
    "https://books.lan/",
    "http://books.home.arpa",
    "http://[::1]:3000",
    "http://[fd12:3456::1]",
    "http://[fe80::1]:80",
  ])("knows that %s works only at home", (address) => {
    expect(isHomeOnlyAddress(address)).toBe(true);
  });

  it.each([
    "https://books.example.org",
    "http://172.32.0.1",
    "http://8.8.8.8:3000",
    "https://local.example.org",
    "http://[2001:db8::1]",
  ])("takes %s to be reachable from outside", (address) => {
    expect(isHomeOnlyAddress(address)).toBe(false);
  });
});

describe("wishlistText", () => {
  it("lists title and authors under the heading", () => {
    expect(
      wishlistText("Mara’s wishlist", [
        { title: "Momo", authors: ["Michael Ende"] },
        { title: "Dune", authors: ["Frank Herbert", "Brian Herbert"] },
        { title: "Beowulf", authors: [] },
      ]),
    ).toBe(
      "Mara’s wishlist\n• Momo – Michael Ende\n• Dune – Frank Herbert, Brian Herbert\n• Beowulf",
    );
  });
});
