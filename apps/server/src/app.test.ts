import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { maxBodyBytes } from "./api/body-limit.ts";
import { createTestApp } from "./test/app.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

/** A built web app: its page, an asset and a file at the top. */
function webApp() {
  const dir = mkdtempSync(join(tmpdir(), "hootshelf-web-"));
  dirs.push(dir);
  mkdirSync(join(dir, "assets"));
  writeFileSync(
    join(dir, "index.html"),
    "<!doctype html><head><title>Hootshelf</title></head>",
  );
  writeFileSync(join(dir, "assets", "index-abc123.js"), "console.log(1)");
  writeFileSync(join(dir, "assets", "transcriber-Ab_1-c.js"), "1");
  writeFileSync(
    join(dir, "assets", "index-abc123.js.gz"),
    gzipSync("console.log(1)"),
  );
  writeFileSync(join(dir, "favicon.svg"), "<svg/>");
  writeFileSync(join(dir, "manifest.webmanifest"), "{}");
  writeFileSync(join(dir, "apple-touch-icon.png"), "png");
  return dir;
}

const production = () =>
  createTestApp({ NODE_ENV: "production" }, { webDir: webApp() });

const errorCode = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;

describe("a shared wishlist's page", () => {
  it("is the web app under a title that names no one", async () => {
    const { app } = production();
    for (const [language, title] of [
      ["de-DE,de;q=0.9", "Eine Wunschliste"],
      ["nl", "Een verlanglijst"],
      ["pt-PT,pt;q=0.9,es;q=0.8,en;q=0.7", "Una lista de deseos"],
      ["en;q=0.5, it-CH;q=0.9", "Una lista dei desideri"],
      ["pt-PT", "A wishlist"],
      ["*", "A wishlist"],
    ] as const) {
      const res = await app.request("/wish/abc", {
        headers: { "accept-language": language },
      });
      const page = await res.text();
      expect(page).toContain(`<title>${title}</title>`);
      expect(page).toContain(`<meta property="og:title" content="${title}">`);
      expect(page).toContain(
        '<meta name="robots" content="noindex, nofollow">',
      );
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("cache-control")).toBe("no-cache");
      expect(res.headers.get("content-security-policy")).toContain(
        "script-src 'self'",
      );
    }
  });
});

describe("security headers", () => {
  const pagePolicy =
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' blob:; img-src 'self' blob: data:; font-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' blob:; frame-src blob:; object-src blob:; form-action 'self'; base-uri 'none'";

  it("come with API responses, errors and the web app", async () => {
    const { app } = production();
    for (const path of [
      "/api/v1/instance",
      "/api/v1/nothing",
      "/",
      "/library",
    ]) {
      const res = await app.request(path);
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(res.headers.get("x-frame-options"), path).toBe("DENY");
      expect(res.headers.get("referrer-policy"), path).toBe("same-origin");
      expect(res.headers.get("content-security-policy"), path).toBe(pagePolicy);
    }
  });

  it("loosens the policy only for the script that transcribes", async () => {
    const { app } = production();
    const policy = async (path: string) =>
      (await app.request(path)).headers.get("content-security-policy");

    expect(await policy("/assets/transcriber-Ab_1-c.js")).toBe(
      "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co",
    );
    for (const path of ["/assets/index-abc123.js", "/"]) {
      expect(await policy(path), path).toBe(pagePolicy);
    }
  });
});

describe("request bodies", () => {
  const tooLarge = JSON.stringify({ name: "x".repeat(maxBodyBytes) });

  it("are refused over the limit by their length", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const res = await request("/api/v1/locations", {
      method: "POST",
      token,
      headers: { "content-length": String(tooLarge.length) },
      body: JSON.parse(tooLarge),
    });
    expect(res.status).toBe(413);
    expect(await errorCode(res)).toBe("body_too_large");
  });

  it("are refused over the limit while they arrive without a length", async () => {
    const { app, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const bytes = new TextEncoder().encode(tooLarge);
    const res = await app.request("/api/v1/locations", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: new ReadableStream({
        start(controller) {
          for (let at = 0; at < bytes.length; at += 64 * 1024) {
            controller.enqueue(bytes.subarray(at, at + 64 * 1024));
          }
          controller.close();
        },
      }),
      duplex: "half",
    } as RequestInit);
    expect(res.status).toBe(413);
    expect(await errorCode(res)).toBe("body_too_large");
  });

  it("are refused before signing in", async () => {
    const { request } = createTestApp();
    const res = await request("/api/v1/session", {
      method: "POST",
      body: JSON.parse(tooLarge),
    });
    expect(res.status).toBe(413);
  });
});

describe("the web app", () => {
  it("serves its page for app paths, to be asked for again", async () => {
    const { app } = production();
    for (const path of ["/", "/library", "/books/123"]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(200);
      expect(await res.text()).toContain("<title>Hootshelf");
      expect(res.headers.get("cache-control"), path).toBe("no-cache");
    }
  });

  it("serves assets for good", async () => {
    const { app } = production();
    const res = await app.request("/assets/index-abc123.js");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    const icon = await app.request("/favicon.svg");
    expect(icon.status).toBe(200);
    expect(icon.headers.get("cache-control")).toBe("public, max-age=86400");
  });

  it("sends an asset compressed to clients that accept it", async () => {
    const { app } = production();
    const get = (headers: Record<string, string>) =>
      app.request("/assets/index-abc123.js", { headers });

    const zipped = await get({ "accept-encoding": "gzip, deflate, br" });
    expect(zipped.headers.get("content-encoding")).toBe("gzip");
    expect(zipped.headers.get("vary")).toBe("Accept-Encoding");
    expect(zipped.headers.get("content-type")).toContain("text/javascript");
    expect(zipped.headers.get("cache-control")).toContain("immutable");
    expect(gunzipSync(await zipped.arrayBuffer()).toString()).toBe(
      "console.log(1)",
    );

    const plain = await get({});
    expect(plain.headers.get("content-encoding")).toBeNull();
    expect(await plain.text()).toBe("console.log(1)");
  });

  it("serves the manifest and icons without sign-in, for a day", async () => {
    const { app } = production();
    const manifest = await app.request("/manifest.webmanifest");
    expect(manifest.status).toBe(200);
    expect(manifest.headers.get("content-type")).toContain(
      "application/manifest+json",
    );
    expect(manifest.headers.get("cache-control")).toBe("public, max-age=86400");
    const touch = await app.request("/apple-touch-icon.png");
    expect(touch.status).toBe(200);
    expect(touch.headers.get("content-type")).toBe("image/png");
  });

  it("answers 404 for a missing asset, not the page", async () => {
    const { app } = production();
    const res = await app.request("/assets/missing.js");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBeNull();
  });

  it("leaves unknown API paths to the API's 404", async () => {
    const { app } = production();
    for (const path of [
      "/api/other",
      "/api/v2/books",
      "/api",
      // Asked for by clients of `/mcp` that know OAuth.
      "/.well-known/oauth-protected-resource/mcp",
      "/.well-known/oauth-authorization-server",
    ]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(404);
      expect(await errorCode(res)).toBe("not_found");
    }
  });
});

describe("what may be kept of the API's answers", () => {
  it("is nothing, unless a route says otherwise", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    for (const path of ["/api/v1/reading/positions", "/api/v1/nowhere"]) {
      const res = await request(path, { token });
      expect(res.headers.get("cache-control"), path).toBe("no-store");
    }
  });
});
