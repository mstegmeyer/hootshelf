import { randomUUID } from "node:crypto";
import { testClock } from "../../test/clock.ts";
import { setup } from "../reading/test-setup.ts";

export type Wish = {
  id: string;
  title: string;
  isbn: string | null;
  coverUrl: string | null;
  coverColorIndex?: number;
  mark?: "taken" | "mine" | null;
};
export type PublicList = {
  name: string;
  own: boolean;
  buyLink: boolean;
  items: Wish[];
};
export type Household = {
  items: {
    user: { id: string; name: string };
    wishes: { id: string; mark: "taken" | "mine" | null }[];
  }[];
};

/**
 * An admin who shares a wishlist of two books, and a member. `visit` calls a
 * public route as somebody without an account, from `address`.
 */
export async function wishSetup(env: Record<string, string> = {}) {
  const clock = testClock(Date.parse("2026-12-01T12:00:00Z"));
  const app = await setup(clock, env);
  const wish = (title: string, isbns: string[] = []) =>
    app.addBook({
      title,
      authors: ["Michael Ende"],
      isbns,
      wantToRead: true,
    });
  const momo = await wish("Momo", ["9783522202107"]);
  clock.advance(1000);
  const emma = await wish("Emma");
  const token = (await app.call("/reading/wishlist-link", "POST")).body
    .token as string;

  const visit = async (
    path: string,
    {
      method = "GET",
      body,
      marks = [] as string[],
      as,
      address,
    }: {
      method?: string;
      body?: unknown;
      marks?: string[];
      /** The bearer token of a signed-in visitor. */
      as?: string;
      address?: string;
    } = {},
  ) => {
    const res = await app.app.request(
      `/api/v1/wishlist/${path}`,
      {
        method,
        headers: {
          "content-type": "application/json",
          ...(marks.length > 0 && { "x-wish-marks": marks.join(",") }),
          ...(as && { authorization: `Bearer ${as}` }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      address ? { incoming: { socket: { remoteAddress: address } } } : {},
    );
    const text = await res.text();
    return {
      status: res.status,
      headers: res.headers,
      body: res.headers.get("content-type")?.includes("json")
        ? JSON.parse(text)
        : null,
    };
  };
  const list = async (options?: Parameters<typeof visit>[1]) =>
    (await visit(token, options)).body as PublicList;
  const wishes = Object.fromEntries(
    (await list()).items.map((item) => [item.title, item.id]),
  ) as { Momo: string; Emma: string };
  const mark = (
    wishId: string,
    markId: string = randomUUID(),
    options?: Parameters<typeof visit>[1],
  ) =>
    visit(`${token}/books/${wishId}/mark`, {
      method: "PUT",
      body: { markId },
      ...options,
    });
  return { ...app, clock, momo, emma, token, visit, list, wishes, mark };
}
