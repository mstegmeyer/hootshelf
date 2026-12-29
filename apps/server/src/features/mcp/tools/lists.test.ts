import { describe, expect, it } from "vitest";
import { createTestApp } from "../../../test/app.ts";
import { connectMcp } from "../../../test/mcp.ts";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const send = async (path: string, body: unknown) => {
    const res = await app.request(`/api/v1${path}`, {
      method: "POST",
      token,
      body,
    });
    expect(res.ok).toBe(true);
    // biome-ignore lint/suspicious/noExplicitAny: each route answers its own shape
    return (await res.json()) as any;
  };
  const { secret } = await send("/account/api-keys", {
    name: "Agent",
    access: "read",
  });
  return { send, ...(await connectMcp(app.app, secret)) };
}

describe("list_series", () => {
  it("names every series with its books, empty ones too", async () => {
    const { call, send } = await setup();
    await send("/series", { name: "Maple Hills" });
    await send("/books", { title: "Dune", seriesName: "Dune", copy: {} });
    expect(await call("list_series")).toEqual({
      isError: false,
      data: {
        series: [
          { name: "Dune", books: 1 },
          { name: "Maple Hills", books: 0 },
        ],
      },
    });
  });
});

describe("list_genres", () => {
  it("names the built-in genres and the household's own, as edit_book takes them", async () => {
    const { call, send } = await setup();
    const { id } = await send("/genres", { name: "Atlas" });
    await send("/books", { title: "World", genreId: id, copy: {} });
    const { isError, data } = await call("list_genres");
    expect(isError).toBe(false);
    expect(data.genres).toContainEqual({ name: "Atlas", books: 1 });
    expect(data.genres).toContainEqual({ name: "Science fiction", books: 0 });
  });
});
