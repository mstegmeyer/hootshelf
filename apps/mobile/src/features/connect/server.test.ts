import { describe, expect, it, vi } from "vitest";
import { syncFormat } from "../../data/pull.ts";
import { checkTimeoutSeconds, verifySameServer } from "./server.ts";

const instanceOk = () =>
  new Response(
    JSON.stringify({
      setupRequired: false,
      version: "0.3.0",
      syncFormats: [syncFormat],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

describe("verifySameServer", () => {
  it("accepts the normalized origin when the bearer token matches the signed-in user", async () => {
    const seen: { url: string; auth: string | null }[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const auth = new Headers(init?.headers).get("Authorization");
      seen.push({ url, auth });
      if (url === "https://books.example.net/api/v1/instance") {
        return instanceOk();
      }
      if (url === "https://books.example.net/api/auth/get-session") {
        return new Response(
          JSON.stringify({
            user: { id: "user-1", name: "Ada", role: "admin" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`unexpected request: ${url}`);
    };

    const result = await verifySameServer(
      "books.example.net/library",
      "tok-123",
      "user-1",
      fakeFetch,
    );

    expect(result).toEqual({ ok: true, origin: "https://books.example.net" });
    expect(seen).toEqual([
      { url: "https://books.example.net/api/v1/instance", auth: null },
      {
        url: "https://books.example.net/api/auth/get-session",
        auth: "Bearer tok-123",
      },
    ]);
  });

  it("propagates checkServer problems without calling get-session", async () => {
    let calls = 0;
    const fakeFetch: typeof fetch = async () => {
      calls += 1;
      return new Response("hello", { status: 200 });
    };

    expect(
      await verifySameServer(
        "http://books.example.net",
        "tok",
        "u1",
        fakeFetch,
      ),
    ).toEqual({ ok: false, problem: "needsHTTPS" });
    expect(calls).toBe(0);

    expect(
      await verifySameServer(
        "https://books.example.net",
        "tok",
        "u1",
        fakeFetch,
      ),
    ).toEqual({ ok: false, problem: "notHootshelf" });
    expect(calls).toBe(1);
  });

  it("rejects an uninitialized Hootshelf server as differentServer", async () => {
    let sessionCalled = false;
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/instance")) {
        return new Response(
          JSON.stringify({
            setupRequired: true,
            version: "0.3.0",
            syncFormats: [syncFormat],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      sessionCalled = true;
      return new Response("null", { status: 200 });
    };

    const result = await verifySameServer(
      "https://fresh.example.net",
      "tok",
      "user-1",
      fakeFetch,
    );

    expect(result).toEqual({ ok: false, problem: "differentServer" });
    expect(sessionCalled).toBe(false);
  });

  it("rejects when get-session returns null or 401", async () => {
    for (const sessionResponse of [
      () => new Response("null", { status: 200 }),
      () => new Response("{}", { status: 401 }),
    ]) {
      const fakeFetch: typeof fetch = async (input) => {
        if (String(input).endsWith("/api/v1/instance")) return instanceOk();
        return sessionResponse();
      };

      const result = await verifySameServer(
        "https://other.example.net",
        "tok",
        "user-1",
        fakeFetch,
      );
      expect(result).toEqual({ ok: false, problem: "differentServer" });
    }
  });

  it("rejects when get-session returns a different user id", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      if (String(input).endsWith("/api/v1/instance")) return instanceOk();
      return new Response(
        JSON.stringify({
          user: { id: "user-2", name: "Bob", role: "member" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const result = await verifySameServer(
      "https://other.example.net",
      "tok",
      "user-1",
      fakeFetch,
    );
    expect(result).toEqual({ ok: false, problem: "differentServer" });
  });

  it("reports unreachable when get-session throws a network error", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      if (String(input).endsWith("/api/v1/instance")) return instanceOk();
      throw new Error("fetch failed: ECONNRESET");
    };

    const result = await verifySameServer(
      "https://books.example.net",
      "tok",
      "user-1",
      fakeFetch,
    );
    expect(result).toEqual({
      ok: false,
      problem: "unreachable",
      reason: "ECONNRESET",
    });
  });

  it("reports unreachable without a reason when get-session times out", async () => {
    vi.useFakeTimers();
    try {
      const fakeFetch: typeof fetch = (input, init) => {
        if (String(input).endsWith("/api/v1/instance")) {
          return Promise.resolve(instanceOk());
        }
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        });
      };

      const pending = verifySameServer(
        "https://books.example.net",
        "tok",
        "user-1",
        fakeFetch,
      );
      await vi.advanceTimersByTimeAsync(checkTimeoutSeconds * 1000);
      expect(await pending).toEqual({
        ok: false,
        problem: "unreachable",
        reason: undefined,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
