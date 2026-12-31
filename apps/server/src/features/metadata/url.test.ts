import dns, { type LookupAddress } from "node:dns";
import { createServer, get, type RequestListener } from "node:http";
import { syncBuiltinESMExports } from "node:module";
import {
  type AddressInfo,
  createServer as createTcpServer,
  type LookupFunction,
  type Server,
} from "node:net";
import os from "node:os";
import { gzipSync } from "node:zlib";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { createTestApp } from "../../test/app.ts";
import { isPublicIp, resolveBookUrl } from "./url.ts";

async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  onTestFinished(() => {
    server.close();
  });
  return (server.address() as AddressInfo).port;
}

/** A shop on this computer, reached with the lookup `toThisComputer`. */
const openShop = async (answer: RequestListener) =>
  `http://shop.example.test:${await listen(createServer(answer))}`;

const toThisComputer: LookupFunction = (_hostname, _options, callback) =>
  callback(null, [{ address: "127.0.0.1", family: 4 }]);

/** A service on this computer that no link may reach. */
async function openPrivateService() {
  const service = { port: 0, connections: 0 };
  const server = createTcpServer((socket) => {
    service.connections += 1;
    socket.destroy();
  });
  service.port = await listen(server);
  return service;
}

const privateAddress = { address: "127.0.0.1", family: 4 };
// The wrong family makes connecting to it fail at once, without a network.
const publicAddress = { address: "203.0.113.10", family: 6 };

/** Stands in for the name server: gives these answers in turn, whoever asks. */
function answerLookupsWith(...answers: (LookupAddress[] | Error)[]) {
  const next = () => (answers.length > 1 ? answers.shift() : answers[0]);
  vi.spyOn(dns, "lookup").mockImplementation(((
    _hostname: string,
    _options: dns.LookupAllOptions,
    callback: (error: Error | null, addresses?: LookupAddress[]) => void,
  ) => {
    const answer = next();
    if (answer instanceof Error) callback(answer);
    else callback(null, answer);
  }) as typeof dns.lookup);
  vi.spyOn(dns.promises, "lookup").mockImplementation((async () => {
    const answer = next();
    if (answer instanceof Error) throw answer;
    return answer;
  }) as unknown as typeof dns.promises.lookup);
  // For modules that import the functions by name.
  syncBuiltinESMExports();
}

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
});

describe("isPublicIp", () => {
  it("allows public IPv4 and IPv6 addresses and rejects private/loopback ones", () => {
    expect(isPublicIp("93.184.216.34")).toBe(true);
    expect(isPublicIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(true);
    expect(isPublicIp("2001:4860:4860::8888")).toBe(true);
    expect(isPublicIp("127.0.0.1")).toBe(false);
    expect(isPublicIp("10.0.0.1")).toBe(false);
    expect(isPublicIp("172.16.5.1")).toBe(false);
    expect(isPublicIp("192.168.1.10")).toBe(false);
    expect(isPublicIp("169.254.169.254")).toBe(false);
    expect(isPublicIp("168.63.129.16")).toBe(false);
    expect(isPublicIp("::1")).toBe(false);
    expect(isPublicIp("0:0:0:0:0:0:0:1")).toBe(false);
    expect(isPublicIp("fc00::1")).toBe(false);
    expect(isPublicIp("fe80::1")).toBe(false);
    expect(isPublicIp("fec0::1")).toBe(false);
    expect(isPublicIp("ff02::1")).toBe(false);
  });

  it("judges an IPv6 address that stands for an IPv4 one by that one", () => {
    expect(isPublicIp("::ffff:127.0.0.1")).toBe(false);
    expect(isPublicIp("::ffff:192.168.1.1")).toBe(false);
    expect(isPublicIp("::ffff:5db8:d822")).toBe(true);
    expect(isPublicIp("64:ff9b::a00:1")).toBe(false);
    expect(isPublicIp("64:ff9b::5db8:d822")).toBe(true);
  });

  it("rejects the outdated ways to write an IPv4 address as an IPv6 one", () => {
    expect(isPublicIp("::a00:1")).toBe(false);
    expect(isPublicIp("2002:a00:1::")).toBe(false);
    expect(isPublicIp("2001:0:a00:1::")).toBe(false);
  });
});

describe("resolveBookUrl", () => {
  it("returns an ISBN directly from the URL without opening it", async () => {
    const lookup = vi.fn(toThisComputer);

    const result = await resolveBookUrl(
      "https://www.amazon.de/Der-Vorleser-Bernhard-Schlink/dp/3257229534/ref=sr_1_1",
      lookup,
    );
    expect(result).toEqual({
      isbn13: "9783257229530",
      query: "Der Vorleser Bernhard Schlink",
    });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("follows short-link redirects and stops as soon as the target URL has an ISBN", async () => {
    const lookup = vi.fn(toThisComputer);
    const shop = await openShop((_req, res) => {
      res.writeHead(302, {
        location:
          "https://www.amazon.de/Der-Vorleser/dp/3257229534/ref=cm_sw_r",
      });
      res.end();
    });

    const result = await resolveBookUrl(`${shop}/d/abc123`, lookup);
    expect(result).toEqual({
      isbn13: "9783257229530",
      query: "Der Vorleser",
    });
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("fetches a Thalia-style page and extracts ISBN and title from JSON-LD", async () => {
    const shop = await openShop((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(
        `<html><head>
          <title>Der Vorleser | Thalia</title>
          <script type="application/ld+json">
            {"@type":"Book","name":"Der Vorleser","author":{"name":"Bernhard Schlink"},"isbn":"978-3-257-22953-0"}
          </script>
        </head></html>`,
      );
    });

    const result = await resolveBookUrl(
      `${shop}/shop/home/artikeldetails/A1063195462`,
      toThisComputer,
    );
    expect(result).toEqual({
      isbn13: "9783257229530",
      query: "Der Vorleser Bernhard Schlink",
    });
  });

  it("asks for compressed pages, as Amazon sends others a bot check", async () => {
    const shop = await openShop((req, res) => {
      const isBrowser = req.headers["accept-encoding"]?.includes("gzip");
      res.writeHead(200, {
        "content-type": "text/html",
        ...(isBrowser && { "content-encoding": "gzip" }),
      });
      res.end(
        isBrowser
          ? gzipSync("<title>Der Vorleser</title>")
          : "<title>Amazon.de</title>",
      );
    });

    const result = await resolveBookUrl(`${shop}/dp/B00X`, toThisComputer);
    expect(result).toEqual({ isbn13: null, query: "Der Vorleser" });
  });

  const packedPage = gzipSync("<title>Der Vorleser</title>");
  it.each([
    ["the old name of gzip", "x-gzip", packedPage],
    ["gzip in capitals", "GZIP", packedPage],
    ["no end", "gzip", packedPage.subarray(0, -8)],
  ])("reads a compressed page with %s", async (_what, encoding, body) => {
    const shop = await openShop((_req, res) => {
      res.writeHead(200, {
        "content-type": "text/html",
        "content-encoding": encoding,
      });
      res.end(body);
    });

    const result = await resolveBookUrl(`${shop}/dp/B00X`, toThisComputer);
    expect(result).toEqual({ isbn13: null, query: "Der Vorleser" });
  });

  it("reads a page that comes with long headers", async () => {
    const shop = await openShop((_req, res) => {
      res.writeHead(200, {
        "content-type": "text/html",
        "content-security-policy": "x".repeat(30_000),
      });
      res.end("<title>Der Vorleser</title>");
    });

    const result = await resolveBookUrl(`${shop}/A1063195462`, toThisComputer);
    expect(result.query).toBe("Der Vorleser");
  });

  it.each([200, 302, 404])(
    "hangs up on an answer with status %i that does not end",
    async (status) => {
      const hungUp = Promise.withResolvers<void>();
      const shop = await openShop((_req, res) => {
        const writeOn = () => {
          while (!res.destroyed && res.write(" ".repeat(65_536)));
        };
        res.on("drain", writeOn).on("close", hungUp.resolve);
        res.writeHead(status, {
          "content-type": "text/html",
          ...(status === 302 && {
            location: "https://example.org/Der-Vorleser/9783257229530",
          }),
        });
        res.write("<title>Der Vorleser</title>");
        writeOn();
      });

      const result = await resolveBookUrl(
        `${shop}/Der-Vorleser`,
        toThisComputer,
      );
      expect(result.query).toBe("Der Vorleser");
      await hungUp.promise;
    },
  );

  it.each<[string, RequestListener]>([
    ["does not answer", () => {}],
    [
      "stops within the page",
      (_req, res) => {
        res.writeHead(200, { "content-type": "text/html" });
        res.write("<title>Shop</title>");
      },
    ],
  ])("gives up on a shop that %s", async (_what, answer) => {
    const soon = AbortSignal.timeout(50);
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(soon);
    const shop = await openShop(answer);

    const result = await resolveBookUrl(`${shop}/Der-Vorleser`, toThisComputer);
    expect(result).toEqual({ isbn13: null, query: "Der Vorleser" });
  });

  it("gives up on a shop that wants to switch to another protocol", async () => {
    const server = createTcpServer((socket) => {
      socket.once("data", () => {
        socket.end(
          "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
        );
      });
    });

    const result = await resolveBookUrl(
      `http://shop.example.test:${await listen(server)}/Der-Vorleser`,
      toThisComputer,
    );
    expect(result).toEqual({ isbn13: null, query: "Der Vorleser" });
  });

  it("rejects private hosts, non-http schemes, and redirects to private hosts", async () => {
    await expect(
      resolveBookUrl("http://127.0.0.1:3000/secret", toThisComputer),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      resolveBookUrl("http://localhost/secret", toThisComputer),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      resolveBookUrl("file:///etc/passwd", toThisComputer),
    ).rejects.toMatchObject({ status: 400 });

    const shop = await openShop((_req, res) => {
      res.writeHead(302, {
        location: "http://169.254.169.254/latest/meta-data/",
      });
      res.end();
    });
    await expect(
      resolveBookUrl(`${shop}/x`, toThisComputer),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("leaves the ports of other services alone", async () => {
    const lookup = vi.fn(toThisComputer);

    await expect(
      resolveBookUrl("http://mail.example.test:25/", lookup),
    ).rejects.toMatchObject({ status: 400 });
    expect(lookup).not.toHaveBeenCalled();
  });

  describe("on a server whose own addresses are public ones", () => {
    const ownAddress = (address: string, cidr: string | null) =>
      ({
        address,
        cidr,
        family: address.includes(":") ? "IPv6" : "IPv4",
      }) as os.NetworkInterfaceInfo;
    beforeEach(() => {
      vi.spyOn(os, "networkInterfaces").mockReturnValue({
        eth0: [
          ownAddress("203.0.113.70", "203.0.113.70/26"),
          ownAddress("2001:db8:1:200::5", "2001:db8:1:200::5/64"),
          ownAddress("2001:db8:2:300::5", null),
        ],
      });
      syncBuiltinESMExports();
    });

    it.each([
      "203.0.113.70",
      "203.0.113.100",
      "2001:db8:1:200::99",
      "2001:db8:1:2ff::1",
      "2001:db8:2:300::99",
      "::ffff:203.0.113.100",
    ])("refuses %s, as itself and behind a name", async (address) => {
      const host = address.includes(":") ? `[${address}]` : address;
      await expect(
        resolveBookUrl(`http://${host}:8080/`),
      ).rejects.toMatchObject({ status: 400 });

      answerLookupsWith([publicAddress, { address, family: 6 }]);
      await expect(
        resolveBookUrl("http://shop.example.test:8080/"),
      ).rejects.toMatchObject({ status: 400 });
    });

    it.each(["203.0.113.10", "2001:db8:1:300::1"])(
      "opens pages at %s, in another network",
      async (address) => {
        // The wrong family makes connecting to it fail at once.
        const family = address.includes(":") ? 4 : 6;
        answerLookupsWith([{ address, family }]);
        expect(
          await resolveBookUrl("http://shop.example.test/Der-Vorleser"),
        ).toEqual({ isbn13: null, query: "Der Vorleser" });
      },
    );
  });

  describe.each(["http", "https"])("over %s", (scheme) => {
    it("refuses a name that leads to a private address", async () => {
      const service = await openPrivateService();
      answerLookupsWith([privateAddress]);

      await expect(
        resolveBookUrl(`${scheme}://shop.example.test:${service.port}/x`),
      ).rejects.toMatchObject({ status: 400 });
      expect(service.connections).toBe(0);
    });

    it("refuses a name that has a private address besides a public one", async () => {
      const service = await openPrivateService();
      answerLookupsWith([publicAddress, privateAddress]);

      await expect(
        resolveBookUrl(`${scheme}://shop.example.test:${service.port}/x`),
      ).rejects.toMatchObject({ status: 400 });
      expect(service.connections).toBe(0);
    });

    it("connects only to the address it checked", async () => {
      const service = await openPrivateService();
      answerLookupsWith([publicAddress], [privateAddress]);

      await resolveBookUrl(`${scheme}://shop.example.test:${service.port}/x`);
      expect(service.connections).toBe(0);
    });

    it("does not open a page when looking up its name fails", async () => {
      const service = await openPrivateService();
      answerLookupsWith(new Error("SERVFAIL"), [privateAddress]);

      const result = await resolveBookUrl(
        `${scheme}://shop.example.test:${service.port}/Der-Vorleser`,
      );
      expect(result).toEqual({ isbn13: null, query: "Der Vorleser" });
      expect(service.connections).toBe(0);
    });
  });

  it("does not use a connection that was opened without the check", async () => {
    const shop = await openShop((_req, res) => res.end());
    const { promise: isIdle, resolve } = Promise.withResolvers<void>();
    get(shop, { lookup: toThisComputer }, (res) => {
      res.resume().on("close", () => setImmediate(resolve));
    });
    await isIdle;
    answerLookupsWith([privateAddress]);

    await expect(resolveBookUrl(`${shop}/x`)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("falls back gracefully when the remote page fails or blocks scraping", async () => {
    const shop = await openShop((_req, res) => {
      res.writeHead(403, { "content-type": "text/html" });
      res.end("<title>Blocked</title>");
    });

    const result = await resolveBookUrl(
      `${shop}/Klara-und-die-Sonne/dp/B08XYZ1234`,
      toThisComputer,
    );
    expect(result).toEqual({
      isbn13: null,
      query: "Klara und die Sonne",
    });
  });

  it("falls back gracefully when the connection breaks off within the page", async () => {
    const shop = await openShop((req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.write("<title>Shop</title>", () => req.socket.resetAndDestroy());
    });

    const result = await resolveBookUrl(
      `${shop}/Klara-und-die-Sonne/dp/B08XYZ1234`,
      toThisComputer,
    );
    expect(result).toEqual({
      isbn13: null,
      query: "Klara und die Sonne",
    });
  });

  it("exposes GET /api/v1/metadata/url behind authentication", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin();

    const unauth = await request(
      "/api/v1/metadata/url?url=https%3A%2F%2Fwww.amazon.de%2Fdp%2F3257229534",
    );
    expect(unauth.status).toBe(401);

    const ok = await request(
      "/api/v1/metadata/url?url=https%3A%2F%2Fwww.amazon.de%2Fdp%2F3257229534",
      { token },
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({
      isbn13: "9783257229530",
      query: null,
    });

    const blocked = await request(
      "/api/v1/metadata/url?url=http%3A%2F%2F127.0.0.1%3A3000%2F",
      { token },
    );
    expect(blocked.status).toBe(400);
  });
});
