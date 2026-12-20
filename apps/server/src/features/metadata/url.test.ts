import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { isPublicIp, resolveBookUrl } from "./url.ts";

const publicResolve = async () => [{ address: "93.184.216.34" }];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("isPublicIp", () => {
  it("allows public IPv4 and IPv6 addresses and rejects private/loopback ones", () => {
    expect(isPublicIp("93.184.216.34")).toBe(true);
    expect(isPublicIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(true);
    expect(isPublicIp("127.0.0.1")).toBe(false);
    expect(isPublicIp("10.0.0.1")).toBe(false);
    expect(isPublicIp("172.16.5.1")).toBe(false);
    expect(isPublicIp("192.168.1.10")).toBe(false);
    expect(isPublicIp("169.254.169.254")).toBe(false);
    expect(isPublicIp("::1")).toBe(false);
    expect(isPublicIp("fc00::1")).toBe(false);
    expect(isPublicIp("fe80::1")).toBe(false);
    expect(isPublicIp("::ffff:127.0.0.1")).toBe(false);
    expect(isPublicIp("::ffff:192.168.1.1")).toBe(false);
  });
});

describe("resolveBookUrl", () => {
  it("returns an ISBN directly from the URL without fetching", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await resolveBookUrl(
      "https://www.amazon.de/Der-Vorleser-Bernhard-Schlink/dp/3257229534/ref=sr_1_1",
      publicResolve,
    );
    expect(result).toEqual({
      isbn13: "9783257229530",
      query: "Der Vorleser Bernhard Schlink",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("follows short-link redirects and stops as soon as the target URL has an ISBN", async () => {
    const fetchSpy = vi.fn(async () => {
      return new Response(null, {
        status: 302,
        headers: {
          location:
            "https://www.amazon.de/Der-Vorleser/dp/3257229534/ref=cm_sw_r",
        },
      });
    });
    vi.stubGlobal("fetch", fetchSpy);

    const result = await resolveBookUrl(
      "https://amzn.eu/d/abc123",
      publicResolve,
    );
    expect(result).toEqual({
      isbn13: "9783257229530",
      query: "Der Vorleser",
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("fetches a Thalia-style page and extracts ISBN and title from JSON-LD", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          `<html><head>
            <title>Der Vorleser | Thalia</title>
            <script type="application/ld+json">
              {"@type":"Book","name":"Der Vorleser","author":{"name":"Bernhard Schlink"},"isbn":"978-3-257-22953-0"}
            </script>
          </head></html>`,
          {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          },
        );
      }),
    );

    const result = await resolveBookUrl(
      "https://www.thalia.de/shop/home/artikeldetails/A1063195462",
      publicResolve,
    );
    expect(result).toEqual({
      isbn13: "9783257229530",
      query: "Der Vorleser Bernhard Schlink",
    });
  });

  it("rejects private hosts, non-http schemes, and redirects to private hosts", async () => {
    await expect(
      resolveBookUrl("http://127.0.0.1:3000/secret", publicResolve),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      resolveBookUrl("http://localhost/secret", publicResolve),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      resolveBookUrl("file:///etc/passwd", publicResolve),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      resolveBookUrl("https://evil.example.org/book", async () => [
        { address: "10.0.0.5" },
      ]),
    ).rejects.toMatchObject({ status: 400 });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data/" },
        });
      }),
    );
    await expect(
      resolveBookUrl("https://short.example.org/x", publicResolve),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("falls back gracefully when the remote page fails or blocks scraping", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Blocked", { status: 403 })),
    );
    const result = await resolveBookUrl(
      "https://www.amazon.de/Klara-und-die-Sonne/dp/B08XYZ1234",
      publicResolve,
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
