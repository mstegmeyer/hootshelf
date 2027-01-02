import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * Every `error.code` of `/api/v1`. Each rule a client may need to tell apart
 * has a code of its own; `bad_request`, `conflict` and the other names of a
 * status are only for what no rule here names, such as an unknown id.
 */
export const errorCodes = [
  "bad_request",
  "validation_failed",
  "unauthorized",
  "forbidden",
  "key_not_allowed",
  "not_found",
  "conflict",
  "internal",
  "setup_done",
  "email_taken",
  "last_admin",
  "own_account",
  "id_taken",
  "isbn_taken",
  "copy_lent",
  "contact_exists",
  "contact_has_loans",
  "ends_before_start",
  "day_in_future",
  "due_before_start",
  "reading_changed",
  "already_taken",
  "wishlist_links_off",
  "not_wanted",
  "not_reading",
  "already_finished",
  "not_finished",
  "beyond_last_page",
  "beyond_end",
  "no_duration",
  "duration_from_audiobook",
  "location_not_empty",
  "location_cycle",
  "location_exists",
  "genre_exists",
  "series_exists",
  "series_not_empty",
  "invalid_isbn",
  "invalid_image",
  "metadata_not_found",
  "metadata_unavailable",
  "cover_not_found",
  "unsupported_file",
  "unreadable_file",
  "unsupported_import_format",
  "duplicate_file",
  "format_exists",
  "file_too_large",
  "body_too_large",
  "upload_incomplete",
  "is_audiobook",
  "not_audiobook",
  "invalid_transcript",
  "audiobook_replaced",
  "transcript_moved_on",
  "too_many_files",
  "piece_in_progress",
  "offset_mismatch",
  "invalid_pattern",
  "files_moving",
  "folder_unavailable",
  "sync_format_unsupported",
  "invalid_credentials",
  "wrong_password",
  "password_too_short",
  "too_many_requests",
  "demo_locked",
  "demo_full",
] as const;

export type ErrorCode = (typeof errorCodes)[number];

/** Extra fields some errors carry next to `code` and `message`. */
export type ErrorDetails = {
  /** The book the request ran into, for `isbn_taken`, `duplicate_file`, `format_exists` and a `copy_lent` of `POST /books/remove`. */
  bookId?: string;
  /** The bytes the server holds of the file, for `piece_in_progress` and `offset_mismatch`. */
  size?: number;
  /** The highest page logged for the book, for `beyond_last_page` of `PATCH /books/{id}`. */
  page?: number;
};

export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ErrorCode;
  readonly details?: ErrorDetails;

  constructor(
    status: ContentfulStatusCode,
    code: ErrorCode,
    message: string,
    details?: ErrorDetails,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errorBody = (
  code: ErrorCode,
  message: string,
  details?: ErrorDetails,
) => ({
  error: { ...details, code, message },
});

/** The code of a file-system error (`ENOENT`, `EXDEV`, …), if it has one. */
export const fsErrorCode = (error: unknown) =>
  error && typeof error === "object" && "code" in error
    ? (error as { code?: unknown }).code
    : undefined;

/** SQLite error code from a `better-sqlite3` or Drizzle error, if any. */
export function sqliteErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("cause" in error) return sqliteErrorCode(error.cause);
  return undefined;
}

/**
 * Turns a unique or foreign-key violation of a write into 409 `conflict`
 * (anything else is rethrown). `afterUnique` runs first on a unique violation,
 * to throw a more specific error when it can tell which rule was broken.
 */
export function throwConstraintConflict(
  error: unknown,
  messages: { unique: string; foreignKey: string; afterUnique?: () => void },
): never {
  const code = sqliteErrorCode(error);
  if (code === "SQLITE_CONSTRAINT_UNIQUE") {
    messages.afterUnique?.();
    throw new ApiError(409, "conflict", messages.unique);
  }
  if (code === "SQLITE_CONSTRAINT_FOREIGNKEY") {
    throw new ApiError(409, "conflict", messages.foreignKey);
  }
  throw error;
}
