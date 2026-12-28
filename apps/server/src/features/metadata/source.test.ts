import { afterEach, describe, expect, it, vi } from "vitest";
import { get } from "./source.ts";

const url = new URL("https://openlibrary.org/isbn/1.json");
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
