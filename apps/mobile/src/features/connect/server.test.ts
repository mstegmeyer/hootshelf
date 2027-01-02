import { describe, expect, it, vi } from "vitest";
import { syncFormat } from "../../data/pull.ts";
import {
  checkServer,
  checkTimeoutSeconds,
  signIn,
  verifySameServer,
} from "./server.ts";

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
      if (url === "https://books.example.net/api/v1/session") {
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
        url: "https://books.example.net/api/v1/session",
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

  it("rejects an uninitialized Hootshelf server as needsSetup", async () => {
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

    expect(result).toEqual({ ok: false, problem: "needsSetup" });
    expect(sessionCalled).toBe(false);
  });

  it("reports expired when get-session returns null or 401", async () => {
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
      expect(result).toEqual({ ok: false, problem: "expired" });
    }
  });

  it("reports a server error from get-session as unreachable, not expired", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      if (String(input).endsWith("/api/v1/instance")) return instanceOk();
      return new Response("{}", { status: 503 });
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
      reason: "HTTP 503",
    });
  });

  it("reports expired without a token or user, and asks the server nothing", async () => {
    let calls = 0;
    const fakeFetch: typeof fetch = async () => {
      calls += 1;
      return instanceOk();
    };

    expect(
      await verifySameServer(
        "https://books.example.net",
        null,
        "user-1",
        fakeFetch,
      ),
    ).toEqual({ ok: false, problem: "expired" });
    expect(
      await verifySameServer(
        "https://books.example.net",
        "tok",
        null,
        fakeFetch,
      ),
    ).toEqual({ ok: false, problem: "expired" });
    expect(calls).toBe(0);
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

describe("signIn", () => {
  it("posts to /api/v1/session with token: true and returns token and user", async () => {
    const fakeFetch: typeof fetch = async (input, init) => {
      expect(String(input)).toBe("https://books.example.net/api/v1/session");
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({
        email: "ada@example.com",
        password: "password123",
        token: true,
      });
      return new Response(
        JSON.stringify({
          token: "tok-123",
          user: {
            id: "u1",
            name: "Ada",
            email: "ada@example.com",
            role: "admin",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    expect(
      await signIn(
        "https://books.example.net",
        "ada@example.com",
        "password123",
        fakeFetch,
      ),
    ).toEqual({
      ok: true,
      token: "tok-123",
      user: { id: "u1", name: "Ada", role: "admin" },
    });
  });

  it("calls an address that is none invalid, as a wrong password", async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: { code: "bad_request", message: "Invalid email" },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );

    expect(
      await signIn("https://books.example.net", "ada", "secret", fakeFetch),
    ).toEqual({ ok: false, error: "invalid" });
  });

  it("maps invalid_credentials to invalid", async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "invalid_credentials",
            message: "Invalid email or password",
          },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );

    expect(
      await signIn(
        "https://books.example.net",
        "ada@example.com",
        "wrong",
        fakeFetch,
      ),
    ).toEqual({ ok: false, error: "invalid" });
  });
});

describe("checkServer", () => {
  it("falls back to http when https fails on a local host without a scheme", async () => {
    const urls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      urls.push(String(input));
      if (String(input).startsWith("https:")) {
        throw new Error(
          "fetch failed: A TLS error caused the secure connection to fail.",
        );
      }
      return instanceOk();
    };
    const check = await checkServer("localhost:3917", fakeFetch);
    expect(check).toMatchObject({
      found: true,
      origin: "http://localhost:3917",
    });
    expect(urls).toEqual([
      "https://localhost:3917/api/v1/instance",
      "http://localhost:3917/api/v1/instance",
    ]);
  });

  it("reports one plain message when both tries fail", async () => {
    const fakeFetch: typeof fetch = async () => {
      throw new Error("fetch failed: Could not connect");
    };
    expect(await checkServer("192.168.1.20:3000", fakeFetch)).toEqual({
      found: false,
      problem: "unreachable",
      reason: "",
    });
  });

  it("leaves Android's exception names out of the reason", async () => {
    const fakeFetch: typeof fetch = async () => {
      throw new Error(
        "fetch failed: javax.net.ssl.SSLHandshakeException: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.",
      );
    };
    expect(await checkServer("https://hootshelf.example", fakeFetch)).toEqual({
      found: false,
      problem: "unreachable",
      reason: "Trust anchor for certification path not found.",
    });
  });

  it("does not fall back when a scheme was typed", async () => {
    let calls = 0;
    const fakeFetch: typeof fetch = async () => {
      calls += 1;
      throw new Error("fetch failed: nope");
    };
    const check = await checkServer("https://localhost:3917", fakeFetch);
    expect(check).toEqual({
      found: false,
      problem: "unreachable",
      reason: "nope",
    });
    expect(calls).toBe(1);
  });
});
