import type { AppType, ErrorCode } from "@hootshelf/server";
import { hc } from "hono/client";

/** What the bodies of all `keepalive` requests under way may have together. */
const keepaliveLimit = 64 * 1024;
let keptAlive = 0;

/** Leaves `keepalive` out where the browser would refuse the request for it. */
const fetchWithinLimit = async (url: RequestInfo | URL, init?: RequestInit) => {
  if (!init?.keepalive) return fetch(url, init);
  const size = new Blob([String(init.body ?? "")]).size;
  if (keptAlive + size > keepaliveLimit) {
    return fetch(url, { ...init, keepalive: false });
  }
  keptAlive += size;
  try {
    return await fetch(url, init);
  } finally {
    keptAlive -= size;
  }
};

/** Typed client for `/api/v1`, generated from the server's route types. */
export const api = hc<AppType>("/", { fetch: fetchWithinLimit }).api.v1;

export class ApiError extends Error {
  readonly status: number;
  /** One of the server's error codes, or `internal` for an answer without one. */
  readonly code: ErrorCode;
  /** Extra fields the server sent with the error, such as an id. */
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// From the body types of every response, not one inferred from them: which
// one inference picks depends on the order of the union.
type Success<Res extends { json(): Promise<unknown> }> = Exclude<
  Awaited<ReturnType<Res["json"]>>,
  { error: unknown }
>;

/** Returns the JSON body of a successful response and throws ApiError otherwise. */
export async function unwrap<
  Res extends { ok: boolean; status: number; json(): Promise<unknown> },
>(request: Promise<Res>): Promise<Success<Res>> {
  const res = await request;
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code: ErrorCode; message: string } & Record<string, unknown>;
    } | null;
    const {
      code = "internal",
      message = res.status.toString(),
      ...details
    } = body?.error ?? {};
    throw new ApiError(res.status, code, message, details);
  }
  if (res.status === 204) return undefined as Success<Res>;
  return (await res.json()) as Success<Res>;
}
