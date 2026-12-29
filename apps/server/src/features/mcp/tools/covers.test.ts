import { readdirSync, rmSync, truncateSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../../../test/app.ts";
import { connectMcp } from "../../../test/mcp.ts";

// The hardest picture to compress.
const noise = { type: "gaussian", mean: 128, sigma: 60 } as const;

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
  const { call } = await connectMcp(app.app, secret);
  const add = async (title: string): Promise<string> =>
    (await send("/books", { title, copy: {} })).id;
  const setCover = async (
    bookId: string,
    background: string,
    [width, height]: [number, number],
  ) => {
    const image = await sharp({
      create:
        background === "noise"
          ? { width, height, channels: 3, background: "black", noise }
          : { width, height, channels: 3, background },
    })
      .png()
      .toBuffer();
    const body = new FormData();
    body.set("file", new File([new Uint8Array(image)], "cover"));
    const res = await app.app.request(`/api/v1/books/${bookId}/cover`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body,
    });
    expect(res.status).toBe(200);
  };
  return { ...app, call, add, setCover };
}

const look = async (picture: { data: string }) => {
  const image = sharp(Buffer.from(picture.data, "base64"));
  const { width, format } = await image.metadata();
  const { dominant } = await image.stats();
  return { width, format, isRed: dominant.r > dominant.b };
};

describe("get_covers", () => {
  it("shows small pictures in the order of the books that have one", async () => {
    const { call, add, setCover } = await setup();
    const emma = await add("Emma");
    const momo = await add("Momo");
    const dune = await add("Dune");
    await setCover(emma, "red", [600, 900]);
    await setCover(dune, "blue", [90, 140]);

    const { isError, data, pictures } = await call("get_covers", {
      bookIds: [dune, momo, emma],
    });
    expect(isError).toBe(false);
    expect(data).toEqual({
      covers: [
        { bookId: dune, title: "Dune", picture: 1, width: 90, height: 140 },
        { bookId: momo, title: "Momo" },
        { bookId: emma, title: "Emma", picture: 2, width: 600, height: 900 },
      ],
    });
    expect(pictures).toEqual([
      { type: "image", mimeType: "image/jpeg", data: expect.any(String) },
      { type: "image", mimeType: "image/jpeg", data: expect.any(String) },
    ]);
    const [first, second] = pictures as unknown as { data: string }[];
    expect(first && (await look(first))).toEqual({
      width: 90,
      format: "jpeg",
      isRed: false,
    });
    expect(second && (await look(second))).toEqual({
      width: 240,
      format: "jpeg",
      isRed: true,
    });
  });

  it("shows no more than claude.ai takes and names the books left", async () => {
    const { call, add, setCover } = await setup();
    const bookIds: string[] = [];
    for (const title of ["a", "b", "c", "d", "e", "f"]) {
      const id = await add(title);
      await setCover(id, "noise", [240, 360]);
      bookIds.push(id);
    }
    const first = await call("get_covers", { bookIds });
    const shown = first.data.covers.length;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(6);
    expect(first.pictures).toHaveLength(shown);
    expect(
      JSON.stringify([first.data, first.pictures]).length,
    ).toBeLessThanOrEqual(150_000);
    expect(first.data.left).toEqual(bookIds.slice(shown));

    const second = await call("get_covers", { bookIds: first.data.left });
    expect(second.data.covers[0]).toMatchObject({
      bookId: bookIds[shown],
      picture: 1,
    });
  });

  it("answers the others when one book is unknown or its picture is gone or damaged", async () => {
    const { call, add, setCover, paths } = await setup();
    const emma = await add("Emma");
    await setCover(emma, "red", [60, 90]);
    rmSync(paths.coversDir, { recursive: true });
    const dune = await add("Dune");
    await setCover(dune, "noise", [60, 90]);
    for (const name of readdirSync(paths.coversDir)) {
      truncateSync(join(paths.coversDir, name), 900);
    }
    const momo = await add("Momo");
    await setCover(momo, "red", [60, 90]);
    const unknown = "00000000-0000-4000-8000-000000000000";

    const { isError, data, pictures } = await call("get_covers", {
      bookIds: [emma, unknown, dune, momo],
    });
    expect(isError).toBe(false);
    expect(data.covers).toEqual([
      { bookId: emma, title: "Emma", problem: "The cover file is missing" },
      { bookId: unknown, problem: "Book not found" },
      { bookId: dune, title: "Dune", problem: "The cover file is damaged" },
      { bookId: momo, title: "Momo", picture: 1, width: 60, height: 90 },
    ]);
    expect(pictures).toHaveLength(1);
  });
});
