import { expect, it } from "vitest";
import { ApiError, unwrap } from "./api";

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
