import { afterEach, describe, expect, it, vi } from "vitest";
import { get } from "./source.ts";

const url = new URL("https://openlibrary.org/api/volumes/brief/isbn/1.json");
const timeout = () =>
  Promise.reject(
    new DOMException(
      "The operation was aborted due to timeout",
      "TimeoutError",
    ),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("asking a source", () => {
  it("asks once more after a timeout", async () => {
    const fetch = vi
      .fn()
      .mockImplementationOnce(timeout)
      .mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    expect((await get(url)).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks once more after an answer that may pass", async () => {
    for (const status of [429, 500, 503]) {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status }))
        .mockResolvedValueOnce(new Response("{}"));
      vi.stubGlobal("fetch", fetch);
      expect((await get(url)).status).toBe(200);
      expect(fetch).toHaveBeenCalledTimes(2);
    }
  });

  it("gives up after the second try", async () => {
    const fetch = vi.fn().mockImplementation(timeout);
    vi.stubGlobal("fetch", fetch);
    await expect(get(url)).rejects.toThrow("timeout");
    expect(fetch).toHaveBeenCalledTimes(2);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 502 })),
    );
    await expect(get(url)).rejects.toThrow("openlibrary.org answered 502");
  });

  it("takes other answers as they are", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    await expect(get(url)).rejects.toThrow("answered 404");
    expect(fetch).toHaveBeenCalledOnce();
  });
});

describe("downloading a cover", () => {
  it("asks once more when the image host stalls", async () => {
    const { downloadCover } = await import("./service.ts");
    const { pathsIn, loadConfig } = await import("../../config.ts");
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = mkdtempSync(join(tmpdir(), "hootshelf-cover-"));
    const { catalogues } = loadConfig(
      pathsIn({
        dataDir: dir,
        ebookDir: join(dir, "e"),
        audiobookDir: join(dir, "a"),
      }),
      {},
    );
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const fetch = vi
      .fn()
      .mockImplementationOnce(timeout)
      .mockResolvedValueOnce(
        new Response(png, { headers: { "content-type": "image/png" } }),
      );
    vi.stubGlobal("fetch", fetch);
    const cover = await downloadCover(
      catalogues,
      "https://covers.openlibrary.org/b/id/1-L.jpg",
    );
    expect(cover.contentType).toBe("image/png");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
