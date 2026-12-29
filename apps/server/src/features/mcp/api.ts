import { hc } from "hono/client";
import type { ErrorCode } from "../../api/errors.ts";
import type { AppType } from "../../app.ts";

/** The server's own API, called in the process. */
export type FetchApp = (
  path: string | Request,
  init?: RequestInit,
) => Response | Promise<Response>;

/** Typed client for `/api/v1` with the caller's key, so every rule stays there. */
export function apiFor(fetchApp: FetchApp, secret: string) {
  return hc<AppType>("/", {
    // Hono calls it with the path as a string.
    fetch: fetchApp as typeof fetch,
    headers: { authorization: `Bearer ${secret}` },
  }).api.v1;
}
export type Api = ReturnType<typeof apiFor>;

export class Refusal extends Error {
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

// As in the web app's `lib/api.ts`.
type Success<Res extends { json(): Promise<unknown> }> = Exclude<
  Awaited<ReturnType<Res["json"]>>,
  { error: unknown }
>;

/** Returns the JSON body of a successful response and throws Refusal otherwise. */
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
    throw new Refusal(code, message, details);
  }
  if (res.status === 204) return undefined as Success<Res>;
  return (await res.json()) as Success<Res>;
}

/** For the second change of a tool: a refusal then still tells of the first. */
export async function after<T>(done: string, second: Promise<T>) {
  try {
    return await second;
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    throw new Refusal(error.code, `${done}: ${error.message}`, error.details);
  }
}
