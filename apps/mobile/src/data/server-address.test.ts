import { describe, expect, test } from "vitest";
import {
  addressProblem,
  candidateOrigins,
  homeDomains,
  isLocalNetwork,
  serverOrigin,
} from "./server-address.ts";

describe("serverOrigin", () => {
  test("assumes https when no scheme is typed", () => {
    expect(serverOrigin("books.example.net")).toBe("https://books.example.net");
    expect(serverOrigin("192.168.1.20:3000")).toBe("https://192.168.1.20:3000");
    expect(serverOrigin("localhost:3000")).toBe("https://localhost:3000");
  });

  test("keeps a typed http or https scheme and port", () => {
    expect(serverOrigin("http://192.168.1.20:3000")).toBe(
      "http://192.168.1.20:3000",
    );
    expect(serverOrigin("https://books.example.net")).toBe(
      "https://books.example.net",
    );
  });

  test("lower-cases the scheme and host and trims whitespace", () => {
    expect(serverOrigin("  HTTPS://Books.Example.Net \n")).toBe(
      "https://books.example.net",
    );
    expect(serverOrigin("HTTP://NAS.LOCAL")).toBe("http://nas.local");
  });

  test("drops credentials, path, query and fragment", () => {
    expect(
      serverOrigin(
        "https://user:secret@books.example.net/library/books?x=1#top",
      ),
    ).toBe("https://books.example.net");
    expect(serverOrigin("http://nas.local:8080/app")).toBe(
      "http://nas.local:8080",
    );
    expect(serverOrigin("books.example.net?x=1")).toBe(
      "https://books.example.net",
    );
    expect(serverOrigin("books.example.net#top")).toBe(
      "https://books.example.net",
    );
  });

  test("keeps the brackets of an IPv6 host", () => {
    expect(serverOrigin("http://[fd12:3456::1]:3000/x")).toBe(
      "http://[fd12:3456::1]:3000",
    );
    expect(serverOrigin("[::1]")).toBe("https://[::1]");
  });

  test("rejects other schemes", () => {
    expect(serverOrigin("ftp://books.example.net")).toBeUndefined();
    expect(serverOrigin("file:///etc/passwd")).toBeUndefined();
    expect(serverOrigin("ws://books.example.net")).toBeUndefined();
  });

  test("rejects input without a host", () => {
    expect(serverOrigin("")).toBeUndefined();
    expect(serverOrigin("   ")).toBeUndefined();
    expect(serverOrigin("https://")).toBeUndefined();
    expect(serverOrigin("https:///path")).toBeUndefined();
    expect(serverOrigin("://books.example.net")).toBeUndefined();
    expect(serverOrigin("user@")).toBeUndefined();
  });

  test("rejects garbage", () => {
    expect(serverOrigin("not an address")).toBeUndefined();
    expect(serverOrigin("books.example.net:abc")).toBeUndefined();
    expect(serverOrigin("[not-ipv6]")).toBeUndefined();
    expect(serverOrigin("mailto:someone")).toBeUndefined();
  });
});

describe("isLocalNetwork", () => {
  test("accepts private IPv4 ranges at their boundaries", () => {
    for (const host of [
      "10.0.0.1",
      "10.255.255.255",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.0.1",
      "192.168.255.255",
      "169.254.0.1",
      "169.254.255.255",
      "127.0.0.1",
      "127.1.2.3",
    ]) {
      expect(isLocalNetwork(host), host).toBe(true);
    }
  });

  test("rejects public IPv4 addresses and their neighbours", () => {
    for (const host of [
      "8.8.8.8",
      "11.0.0.1",
      "9.255.255.255",
      "172.15.255.255",
      "172.32.0.1",
      "192.167.1.1",
      "192.169.1.1",
      "169.253.1.1",
      "169.255.1.1",
      "126.0.0.1",
      "128.0.0.1",
    ]) {
      expect(isLocalNetwork(host), host).toBe(false);
    }
  });

  test("treats malformed dotted numbers as names with dots", () => {
    for (const host of ["192.168.1", "10.0.0.256", "10.0.0.1.1", "010.0.0.1"]) {
      expect(isLocalNetwork(host), host).toBe(false);
    }
  });

  test("accepts IPv6 loopback, link-local and unique-local, with or without brackets", () => {
    for (const host of [
      "::1",
      "[::1]",
      "0:0:0:0:0:0:0:1",
      "fe80::1",
      "[fe80::1]",
      "febf::1",
      "fe80::1%en0",
      "fc00::1",
      "fd12:3456:789a::1",
      "[FD12:3456::1]",
      "fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff",
    ]) {
      expect(isLocalNetwork(host), host).toBe(true);
    }
  });

  test("rejects other IPv6 addresses", () => {
    for (const host of [
      "::",
      "::2",
      "2001:db8::1",
      "[2606:4700::1111]",
      "fec0::1",
      "fe00::1",
      "fb00::1",
      "fe::1",
      "::ffff:192.168.1.1",
    ]) {
      expect(isLocalNetwork(host), host).toBe(false);
    }
  });

  test("accepts names without a dot", () => {
    for (const host of ["localhost", "nas", "raspberrypi", "NAS"]) {
      expect(isLocalNetwork(host), host).toBe(true);
    }
  });

  test("accepts .local names", () => {
    expect(isLocalNetwork("nas.local")).toBe(true);
    expect(isLocalNetwork("My-Pi.LOCAL")).toBe(true);
  });

  test("accepts names under each home domain", () => {
    expect(homeDomains).toEqual([
      "home.arpa",
      "fritz.box",
      "lan",
      "internal",
      "home",
    ]);
    for (const host of [
      "nas.home.arpa",
      "nas.fritz.box",
      "nas.lan",
      "nas.internal",
      "nas.home",
      "a.b.nas.lan",
      "NAS.Fritz.Box",
    ]) {
      expect(isLocalNetwork(host), host).toBe(true);
    }
  });

  test("rejects public names, also ones that merely look like a home domain", () => {
    for (const host of [
      "books.example.net",
      "example.com",
      "nas.localhost.com",
      "mylan.example.com",
      "nashome.com",
      "nas.lan.example.com",
      "xhome.arpa",
      "fritz.box.example.com",
    ]) {
      expect(isLocalNetwork(host), host).toBe(false);
    }
  });

  test("treats a bare home domain with a dot as a public name", () => {
    expect(isLocalNetwork("lan")).toBe(true);
    expect(isLocalNetwork("home.arpa")).toBe(false);
    expect(isLocalNetwork("fritz.box")).toBe(false);
  });
});

describe("addressProblem", () => {
  test("asks for https when plain http goes to a public host", () => {
    expect(addressProblem("http://books.example.net")).toBe("needsHTTPS");
    expect(addressProblem("http://8.8.8.8:3000")).toBe("needsHTTPS");
    expect(addressProblem("http://172.32.0.1")).toBe("needsHTTPS");
    expect(addressProblem("http://[2001:db8::1]")).toBe("needsHTTPS");
  });

  test("allows plain http inside the home network", () => {
    expect(addressProblem("http://192.168.1.20:3000")).toBeUndefined();
    expect(addressProblem("http://nas")).toBeUndefined();
    expect(addressProblem("http://nas.local")).toBeUndefined();
    expect(addressProblem("http://nas.fritz.box:8080")).toBeUndefined();
    expect(addressProblem("http://[fd12:3456::1]:3000")).toBeUndefined();
    expect(addressProblem("http://[::1]")).toBeUndefined();
  });

  test("allows https to any host", () => {
    expect(addressProblem("https://books.example.net")).toBeUndefined();
    expect(addressProblem("https://192.168.1.20")).toBeUndefined();
  });

  test("works on what serverOrigin returns", () => {
    const typed = serverOrigin("HTTP://Books.Example.Net/path");
    expect(typed).toBeDefined();
    expect(addressProblem(typed ?? "")).toBe("needsHTTPS");
    expect(
      addressProblem(serverOrigin("http://NAS.LAN") ?? ""),
    ).toBeUndefined();
  });
});

describe("candidateOrigins", () => {
  test("tries https, then http, for a local host without a scheme", () => {
    expect(candidateOrigins("localhost:3917")).toEqual([
      "https://localhost:3917",
      "http://localhost:3917",
    ]);
    expect(candidateOrigins("192.168.1.20:3000")).toEqual([
      "https://192.168.1.20:3000",
      "http://192.168.1.20:3000",
    ]);
  });
  test("tries only a typed scheme", () => {
    expect(candidateOrigins("http://192.168.1.20:3000")).toEqual([
      "http://192.168.1.20:3000",
    ]);
    expect(candidateOrigins("https://nas.local")).toEqual([
      "https://nas.local",
    ]);
  });
  test("tries only https for a host outside the local network", () => {
    expect(candidateOrigins("books.example.net")).toEqual([
      "https://books.example.net",
    ]);
  });
  test("has no candidate for an invalid address", () => {
    expect(candidateOrigins("ftp://nas.local")).toEqual([]);
  });
});

test("takes no encoded or numeric form of an internet address as local", () => {
  for (const address of [
    "http://books%2eexample%2enet",
    "books%2eexample%2enet",
  ]) {
    expect(serverOrigin(address), address).toBeUndefined();
    expect(candidateOrigins(address), address).toEqual([]);
  }
  for (const host of [
    "books%2eexample%2enet",
    "134744072",
    "0x8080808",
    "0X8080808",
    "0x",
    "8.8.2056",
  ]) {
    expect(isLocalNetwork(host), host).toBe(false);
  }
  for (const host of ["134744072", "0x8080808", "8.8.2056"]) {
    expect(addressProblem(`http://${host}`), host).toBe("needsHTTPS");
    expect(candidateOrigins(host), host).toEqual([`https://${host}`]);
    expect(serverOrigin(`https://${host}`), host).toBe(`https://${host}`);
  }
  for (const host of [
    "nas",
    "0xnas",
    "nas2",
    "192.168.1.20",
    "[fe80::1%en0]",
  ]) {
    expect(isLocalNetwork(host), host).toBe(true);
    expect(serverOrigin(`http://${host}`), host).toBe(`http://${host}`);
  }
});
