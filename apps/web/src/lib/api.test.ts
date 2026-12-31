import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, unwrap } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

const respond = (status: number, body?: unknown) =>
  Promise.resolve(
    new Response(body === undefined ? null : JSON.stringify(body), { status }),
  );

it("returns the body of a successful response", async () => {
  await expect(unwrap(respond(200, { id: "b1" }))).resolves.toEqual({
    id: "b1",
  });
});

it("returns nothing for 204 No Content", async () => {
  await expect(unwrap(respond(204))).resolves.toBeUndefined();
});

it("throws the server's error with its extra fields", async () => {
  const error = await unwrap(
    respond(409, {
      error: { code: "isbn_taken", message: "Taken", bookId: "b1" },
    }),
  ).catch((e: unknown) => e);

  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({
    status: 409,
    code: "isbn_taken",
    message: "Taken",
    details: { bookId: "b1" },
  });
});

it("throws an internal error when the body is not the API's error", async () => {
  const error = await unwrap(
    Promise.resolve(new Response("Bad Gateway", { status: 502 })),
  ).catch((e: unknown) => e);

  expect(error).toMatchObject({
    status: 502,
    code: "internal",
    message: "502",
    details: {},
  });
});

describe("a request that has to outlive the page", () => {
  const setup = () => {
    const answers: (() => void)[] = [];
    const fetch = vi.fn(
      (_url: string, _init: RequestInit) =>
        new Promise<Response>((resolve) =>
          answers.push(() => resolve(new Response("{}"))),
        ),
    );
    vi.stubGlobal("fetch", fetch);
    const remove = (books: number) =>
      api.books.remove.$post(
        { json: { bookIds: Array(books).fill(crypto.randomUUID()) } },
        { init: { keepalive: true } },
      );
    const kept = () => fetch.mock.calls.map(([, init]) => init.keepalive);
    return { answers, remove, kept };
  };

  it("goes without `keepalive` when browsers would refuse it", async () => {
    const { answers, remove, kept } = setup();
    const large = remove(2000);
    expect(kept()).toEqual([false]);
    answers[0]?.();
    await large;
  });

  it("counts what else is on its way", async () => {
    const { answers, remove, kept } = setup();
    const first = remove(1000);
    void remove(1000);
    expect(kept()).toEqual([true, false]);
    answers[0]?.();
    await first;
    void remove(1000);
    expect(kept()).toEqual([true, false, true]);
  });
});
