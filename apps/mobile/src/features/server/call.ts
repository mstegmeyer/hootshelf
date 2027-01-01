import { randomUUID } from "expo-crypto";
import {
  File,
  FileMode,
  Paths,
  type UploadOptions,
  UploadType,
} from "expo-file-system";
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
 * with a form would hold all of it in memory. `Success` is the route's
 * answer, as `InferResponseType` gives it.
 */
export function sendFile<Success>(
  url: (api: Api) => URL,
  file: File,
  method: "POST" | "PUT" = "POST",
): Promise<Success> {
  return transfer(url, file, {
    httpMethod: method,
    uploadType: UploadType.MULTIPART,
    fieldName: "file",
    mimeType: file.type || undefined,
  });
}

/** The size of the pieces an upload is sent in; the server takes 16 MB. */
const pieceBytes = 8 * 1024 * 1024;

/**
 * Sends a file of the phone to the server as an upload, in pieces, and
 * returns the upload's id for `POST /books` or `POST /books/{id}/files`. A
 * file larger than one piece is copied a piece at a time to the cache, from
 * where the system sends it, so that no more than one piece is in memory.
 * Errors as `callServer`.
 */
export async function sendUpload(
  file: File,
  name = file.name,
  /** Told how much of it the server holds, from 0 to 1. */
  onProgress?: (share: number) => void,
) {
  const { id } = await callServer((api) => api.uploads.$post({ json: {} }));
  const total = file.size;
  const handle = total > pieceBytes ? file.open(FileMode.ReadOnly) : null;
  try {
    for (let offset = 0; offset < total; ) {
      const piece = handle ? await copyPiece(handle, offset) : file;
      try {
        const held = await transfer<{ size: number }>(
          (api) =>
            api.uploads[":id"].files.$url({
              param: { id },
              query: { name, offset: String(offset), total: String(total) },
            }),
          piece,
          {
            httpMethod: "PUT",
            uploadType: UploadType.BINARY_CONTENT,
            mimeType: "application/octet-stream",
          },
        );
        offset = held.size;
        onProgress?.(offset / total);
      } finally {
        if (piece !== file && piece.exists) piece.delete();
      }
    }
  } finally {
    handle?.close();
  }
  return id;
}

/** Copies the piece of the file that starts at `offset` to a file of its own. */
async function copyPiece(handle: ReturnType<File["open"]>, offset: number) {
  handle.offset = offset;
  const bytes = await handle.readBytes(pieceBytes);
  const piece = new File(Paths.cache, `upload-${randomUUID()}`);
  piece.create({ overwrite: true });
  await piece.write(bytes);
  return piece;
}

/**
 * Sends a file of the phone with the system's upload, which reads it from
 * disk as it goes, and returns the body of the success.
 */
async function transfer<Success>(
  url: (api: Api) => URL,
  file: File,
  options: UploadOptions,
): Promise<Success> {
  const { server, token } = getSession();
  if (server === null || token === null) throw new Unreachable();
  let res: { status: number; body: string };
  try {
    res = await file.upload(url(createApi(server, token)).toString(), {
      ...options,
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
    if (code === "password_too_short") return t("form.passwordHint");
    if (code === "day_in_future") return t("errors.dayInFuture");
    return t("errors.generic");
  };
}
