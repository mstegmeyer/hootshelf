import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { syncFormats } from "../sync/service.ts";
import { wishSetup } from "./test-setup.ts";

/**
 * Whoever wished for a book must never learn that somebody is going to give it.
 * This asks the server everything its wisher can ask, before and after others
 * mark the books, and wants the same answers.
 */
async function surprise() {
  const app = await wishSetup();
  const ben = await app.addMember("Ben", "ben@example.com");
  await ben.call("/books", "POST", {
    title: "Frankenstein",
    authors: ["Mary Shelley"],
    wantToRead: true,
  });
  const signedIn = await app.request("/api/v1/session", {
    method: "POST",
    body: { email: "admin@example.com", password: "password123" },
  });
  const cookie = signedIn.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const session = (await app.call("/session")).body as {
    user: { id: string };
  };

  // Every value a path parameter of this app might take here.
  const values = [
    app.momo,
    app.emma,
    app.wishes.Momo,
    app.wishes.Emma,
    session.user.id,
    app.token,
  ];
  const paths = app.app.routes
    .filter((r) => r.method === "GET" && r.path.startsWith("/api/v1/"))
    .flatMap(({ path }) => {
      if (!path.includes(":")) return [path];
      // Unknown links are rate limited, which would make answers differ.
      const shared = path.startsWith("/api/v1/wishlist/");
      return values.map((value) =>
        path
          .replace(":token{.+}", ":token")
          .replace(":token", shared ? app.token : value)
          .replace(/:\w+(\{[^}]*\})?/g, value),
      );
    });
  const query = "?year=2026&today=2026-12-01";

  const answer = async (path: string, init: RequestInit) => {
    const res = await app.app.request(path, init);
    const headers = [...res.headers].filter(
      ([name]) => !["date", "set-cookie"].includes(name),
    );
    return {
      status: res.status,
      headers,
      body: Buffer.from(await res.arrayBuffer()).toString("base64"),
    };
  };
  const everything = async () => {
    const answers: Record<string, unknown> = {};
    const signedInAs: Record<string, Record<string, string>> = {
      bearer: { authorization: `Bearer ${app.adminToken}` },
      cookie: { cookie },
    };
    for (const [who, headers] of Object.entries(signedInAs)) {
      for (const path of new Set(paths)) {
        answers[`${who} GET ${path}`] = await answer(path + query, { headers });
      }
      for (const format of syncFormats) {
        answers[`${who} sync ${format}`] = await answer("/api/v1/sync/pull", {
          method: "POST",
          headers: {
            ...headers,
            "content-type": "application/json",
            origin: "http://localhost",
          },
          body: JSON.stringify({ format }),
        });
      }
    }
    return answers;
  };
  return { ...app, ben, everything };
}

describe("a wishlist's surprise", () => {
  it("answers its wisher the same before and after a book is taken", async () => {
    const { everything, mark, ben, wishes, list, adminToken } =
      await surprise();
    const before = await everything();
    expect(await everything()).toEqual(before);
    expect(Object.keys(before).length).toBeGreaterThan(50);

    expect((await mark(wishes.Momo)).status).toBe(204);
    const byMember = await ben.call(
      `/reading/wishes/${wishes.Emma}/mark`,
      "PUT",
      { markId: randomUUID() },
    );
    expect(byMember.status).toBe(204);
    // Others do see it.
    expect((await list()).items.map((item) => item.mark)).toEqual([
      "taken",
      "taken",
    ]);
    // The wisher gets no field for it at all.
    for (const item of (await list({ as: adminToken })).items) {
      expect(item).not.toHaveProperty("mark");
    }

    expect(await everything()).toEqual(before);
  });

  it("refuses the wisher's own marks alike for a taken and a free book", async () => {
    const { mark, visit, call, wishes, token, adminToken } = await surprise();
    await mark(wishes.Momo);
    const attempts = async (wishId: string) => {
      const markId = randomUUID();
      const path = `${token}/books/${wishId}/mark`;
      const own = `/reading/wishes/${wishId}/mark`;
      return [
        await mark(wishId, markId, { as: adminToken }),
        await visit(path, { method: "DELETE", as: adminToken }),
        await visit(`${path}?undo=true`, { method: "DELETE", as: adminToken }),
        await call(own, "PUT", { markId }),
        await call(own, "DELETE"),
        await call(`${own}?undo=true`, "DELETE"),
      ].map(({ status, body }) => ({ status, body }));
    };
    const taken = await attempts(wishes.Momo);
    expect(taken.map((a) => a.status)).toEqual([403, 403, 403, 403, 403, 403]);
    expect(await attempts(wishes.Emma)).toEqual(taken);
  });

  it("removes a wish alike whether it was taken or not", async () => {
    const { mark, clear, wishes, momo, emma } = await surprise();
    await mark(wishes.Momo);
    expect(await clear(momo)).toEqual(await clear(emma));
  });
});
