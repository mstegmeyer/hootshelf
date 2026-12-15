import { describe, expect, it } from "vitest";
import {
  addressToCheckOnStart,
  connectDetails,
  parseConnectLink,
} from "./connect-link.ts";

describe("parseConnectLink", () => {
  it("reads the server and the e-mail", () => {
    expect(
      parseConnectLink(
        "hootshelf://connect?server=http%3A%2F%2F192.168.1.20%3A3000&email=ben%40example.com",
      ),
    ).toEqual({ server: "http://192.168.1.20:3000", email: "ben@example.com" });
  });

  it("decodes odd characters in the e-mail", () => {
    expect(
      parseConnectLink(
        "hootshelf://connect?server=https%3A%2F%2Fbooks.example.org&email=a%2Bb%26c%3Dd%40x.org",
      ),
    ).toEqual({ server: "https://books.example.org", email: "a+b&c=d@x.org" });
  });

  it("works without an e-mail and drops a path from the server", () => {
    expect(
      parseConnectLink("hootshelf://connect?server=https%3A%2F%2Fb.org%2Fapp"),
    ).toEqual({ server: "https://b.org", email: "" });
  });

  it("refuses links that are not connect links", () => {
    for (const text of [
      "",
      "https://connect?server=https%3A%2F%2Fb.org",
      "hootshelf://other?server=https%3A%2F%2Fb.org",
      "hootshelf://connect",
      "hootshelf://connect?email=a%40b.org",
      "hootshelf://connect?server=",
      "hootshelf://connect?server=ftp%3A%2F%2Fb.org",
      "hootshelf://connect?server=javascript%3Aalert(1)",
      "hootshelf://connect?server=books.example.org",
      "hootshelf://connect?server=%E0%A4%A",
      "hootshelf://connect?server=https%3A%2F%2Fb.org&email=a%20b%40c.org",
    ]) {
      expect(parseConnectLink(text), text).toBeUndefined();
    }
  });
});

describe("connectDetails", () => {
  it("takes the parts the router hands over", () => {
    expect(
      connectDetails("http://nas.local:3000", " ben@example.com "),
    ).toEqual({ server: "http://nas.local:3000", email: "ben@example.com" });
    expect(connectDetails(undefined, "ben@example.com")).toBeUndefined();
    expect(connectDetails("nas.local", "")).toBeUndefined();
  });
});

describe("addressToCheckOnStart", () => {
  const link = { server: "http://nas.local:3000", email: "ben@example.com" };

  it("checks the link's server over a stored address", () => {
    expect(addressToCheckOnStart("https://old.example.org", link)).toBe(
      "http://nas.local:3000",
    );
  });

  it("checks the stored address when there is no link", () => {
    expect(addressToCheckOnStart("https://old.example.org", undefined)).toBe(
      "https://old.example.org",
    );
  });

  it("checks nothing with neither a link nor a stored address", () => {
    expect(addressToCheckOnStart("", undefined)).toBeUndefined();
    expect(addressToCheckOnStart(undefined, undefined)).toBeUndefined();
  });
});
