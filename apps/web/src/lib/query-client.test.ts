import { expect, it, vi } from "vitest";
import { ApiError } from "./api";
import {
  createAppQueryClient,
  isUnauthorizedError,
  shouldRetryQuery,
} from "./query-client";

it("does not retry 4xx ApiErrors", () => {
  expect(shouldRetryQuery(0, new ApiError(400, "bad_request", "Bad"))).toBe(
    false,
  );
  expect(shouldRetryQuery(0, new ApiError(401, "unauthorized", "No"))).toBe(
    false,
  );
  expect(shouldRetryQuery(0, new ApiError(404, "not_found", "Missing"))).toBe(
    false,
  );
  expect(
    shouldRetryQuery(0, new ApiError(429, "too_many_requests", "Slow down")),
  ).toBe(false);
});

it("retries 5xx ApiErrors and network errors up to 3 times", () => {
  const serverError = new ApiError(500, "internal", "Boom");
  const networkError = new TypeError("Failed to fetch");

  expect(shouldRetryQuery(0, serverError)).toBe(true);
  expect(shouldRetryQuery(2, serverError)).toBe(true);
  expect(shouldRetryQuery(3, serverError)).toBe(false);

  expect(shouldRetryQuery(0, networkError)).toBe(true);
  expect(shouldRetryQuery(3, networkError)).toBe(false);
});

it("identifies only 401 unauthorized ApiErrors", () => {
  expect(isUnauthorizedError(new ApiError(401, "unauthorized", "No"))).toBe(
    true,
  );
  expect(
    isUnauthorizedError(new ApiError(401, "invalid_credentials", "Wrong")),
  ).toBe(false);
  expect(isUnauthorizedError(new ApiError(403, "forbidden", "Nope"))).toBe(
    false,
  );
  expect(isUnauthorizedError(new Error("boom"))).toBe(false);
});

it("invokes onUnauthorized when a query fails with 401 unauthorized", async () => {
  const onUnauthorized = vi.fn();
  const client = createAppQueryClient(onUnauthorized);

  await expect(
    client.fetchQuery({
      queryKey: ["protected"],
      queryFn: async () => {
        throw new ApiError(401, "unauthorized", "Not signed in");
      },
    }),
  ).rejects.toBeInstanceOf(ApiError);

  expect(onUnauthorized).toHaveBeenCalledTimes(1);
});

it("does not invoke onUnauthorized for 401 invalid_credentials or 500 errors", async () => {
  const onUnauthorized = vi.fn();
  const client = createAppQueryClient(onUnauthorized);

  await expect(
    client.fetchQuery({
      queryKey: ["login"],
      queryFn: async () => {
        throw new ApiError(401, "invalid_credentials", "Wrong");
      },
    }),
  ).rejects.toBeInstanceOf(ApiError);

  await expect(
    client.fetchQuery({
      queryKey: ["server-fail"],
      queryFn: async () => {
        throw new ApiError(500, "internal", "Boom");
      },
      retry: false,
    }),
  ).rejects.toBeInstanceOf(ApiError);

  expect(onUnauthorized).not.toHaveBeenCalled();
});
