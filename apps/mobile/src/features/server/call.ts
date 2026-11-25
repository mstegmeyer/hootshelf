import { useTranslation } from "react-i18next";
import { createApi } from "../../data/api.ts";
import { getSession } from "../session/session.ts";
import { refresh } from "../sync/refresh.ts";

export type Api = ReturnType<typeof createApi>;

/** The server's answer to a request it refused: `{ error: { code, message } }`. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Further fields the server sent with the error, such as a book's id. */
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** The request got no answer. */
export class Unreachable extends Error {}

// From the body types of every response, as the web's `unwrap`: which one
// inference picks depends on the order of the union.
type Success<Res extends { json(): Promise<unknown> }> = Exclude<
  Awaited<ReturnType<Res["json"]>>,
  { error: unknown }
>;

/**
 * Sends a request that needs the server, as the signed-in user, and returns
 * the body of its success. Throws `ApiError` when the server refuses it and
 * `Unreachable` when no answer comes. Both a missing answer and an expired
 * session start a refresh, which records what it finds: the app then shows
 * itself offline, or the sign-in screen.
 */
export async function callServer<
  Res extends { ok: boolean; status: number; json(): Promise<unknown> },
>(request: (api: Api) => Promise<Res>): Promise<Success<Res>> {
  const { server, token } = getSession();
  if (server === null || token === null) throw new Unreachable();
  let res: Res;
  try {
    res = await request(createApi(server, token));
  } catch {
    refresh();
    throw new Unreachable();
  }
  if (!res.ok) {
    if (res.status === 401) refresh();
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string } & Record<string, unknown>;
    } | null;
    const {
      code = "internal",
      message = String(res.status),
      ...details
    } = body?.error ?? {};
    throw new ApiError(res.status, code, message, details);
  }
  // A delete answers 204 without a body to read.
  if (res.status === 204) return undefined as Success<Res>;
  return (await res.json()) as Success<Res>;
}

export const errorCode = (error: Error | null) =>
  error instanceof ApiError ? error.code : undefined;

/** The message for an error that a screen does not explain itself. */
export function useErrorMessage() {
  const { t } = useTranslation();
  return (error: Error) =>
    error instanceof Unreachable ? t("errors.network") : t("errors.generic");
}
