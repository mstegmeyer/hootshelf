import { type File, UploadType } from "expo-file-system";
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

/** The error for a refused request, from the body it was answered with. */
function refusal(status: number, body: unknown) {
  if (status === 401) refresh();
  const {
    code = "internal",
    message = String(status),
    ...details
  } = (
    body as {
      error?: { code?: string; message?: string } & Record<string, unknown>;
    } | null
  )?.error ?? {};
  return new ApiError(status, code, message, details);
}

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
    throw refusal(res.status, await res.json().catch(() => null));
  }
  // A delete answers 204 without a body to read.
  if (res.status === 204) return undefined as Success<Res>;
  return (await res.json()) as Success<Res>;
}

/**
 * Sends a file of the phone as the form field `file` to the address `url`
 * gives, and returns the body of the success, with the errors of
 * `callServer`. The system reads the file from disk as it sends it: `fetch`
 * with a form would hold all of it in memory, which a large e-book does not
 * fit. `Success` is the route's answer, as `InferResponseType` gives it.
 */
export async function sendFile<Success>(
  url: (api: Api) => URL,
  file: File,
  method: "POST" | "PUT" = "POST",
): Promise<Success> {
  const { server, token } = getSession();
  if (server === null || token === null) throw new Unreachable();
  let res: { status: number; body: string };
  try {
    res = await file.upload(url(createApi(server, token)).toString(), {
      httpMethod: method,
      uploadType: UploadType.MULTIPART,
      fieldName: "file",
      mimeType: file.type || undefined,
      headers: { Authorization: `Bearer ${token}` },
      sessionType: "foreground",
    });
  } catch {
    refresh();
    throw new Unreachable();
  }
  let body: unknown = null;
  try {
    body = JSON.parse(res.body);
  } catch {
    // An answer that is not JSON, such as from a proxy, is refused below.
  }
  if (res.status < 200 || res.status > 299 || body === null) {
    throw refusal(res.status, body);
  }
  return body as Success;
}

export const errorCode = (error: Error | null) =>
  error instanceof ApiError ? error.code : undefined;

/** The message for an error that a screen does not explain itself. */
export function useErrorMessage() {
  const { t } = useTranslation(["common", "demo"]);
  return (error: Error) => {
    if (error instanceof Unreachable) return t("errors.network");
    const code = errorCode(error);
    if (code === "demo_locked") return t("demo:locked");
    if (code === "demo_full") return t("demo:full");
    return t("errors.generic");
  };
}
