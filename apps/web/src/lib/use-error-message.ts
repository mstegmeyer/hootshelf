import type { ErrorCode } from "@hootshelf/server";
import { useTranslation } from "react-i18next";
import { ApiError } from "./api";

/**
 * What the web does with each error code of the server. A code added to the
 * server does not build until it is decided here.
 *
 * - `common`: `useErrorMessage` words it, wherever it happens.
 * - `screen`: the screen that can run into it words it (and falls back to the
 *   generic text elsewhere).
 * - `generic`: no specific text; the generic one is enough.
 */
export const errorHandling = {
  bad_request: "generic",
  validation_failed: "screen",
  unauthorized: "generic",
  forbidden: "generic",
  key_not_allowed: "generic",
  not_found: "screen",
  conflict: "screen",
  internal: "generic",
  setup_done: "generic",
  email_taken: "screen",
  last_admin: "screen",
  own_account: "generic",
  id_taken: "generic",
  isbn_taken: "screen",
  copy_lent: "screen",
  contact_exists: "screen",
  contact_has_loans: "screen",
  ends_before_start: "screen",
  day_in_future: "common",
  due_before_start: "screen",
  reading_changed: "screen",
  already_taken: "screen",
  wishlist_links_off: "screen",
  not_wanted: "screen",
  not_reading: "generic",
  already_finished: "generic",
  not_finished: "generic",
  beyond_last_page: "screen",
  beyond_end: "screen",
  no_duration: "generic",
  duration_from_audiobook: "generic",
  location_not_empty: "generic",
  location_cycle: "screen",
  location_exists: "screen",
  genre_exists: "screen",
  series_exists: "screen",
  series_not_empty: "screen",
  invalid_isbn: "screen",
  invalid_image: "screen",
  metadata_not_found: "screen",
  metadata_unavailable: "screen",
  cover_not_found: "screen",
  unsupported_file: "screen",
  unreadable_file: "screen",
  unsupported_import_format: "screen",
  duplicate_file: "screen",
  format_exists: "screen",
  file_too_large: "screen",
  body_too_large: "generic",
  upload_incomplete: "screen",
  is_audiobook: "generic",
  not_audiobook: "generic",
  invalid_transcript: "generic",
  audiobook_replaced: "screen",
  transcript_moved_on: "screen",
  too_many_files: "generic",
  piece_in_progress: "screen",
  offset_mismatch: "screen",
  invalid_pattern: "screen",
  files_moving: "screen",
  folder_unavailable: "screen",
  sync_format_unsupported: "generic",
  invalid_credentials: "screen",
  wrong_password: "screen",
  password_too_short: "common",
  too_many_requests: "generic",
  demo_locked: "common",
  demo_full: "common",
} as const satisfies Record<ErrorCode, "common" | "screen" | "generic">;

/** A translated message for errors a screen does not handle itself. */
export function useErrorMessage() {
  const { t } = useTranslation(["common", "demo"]);
  return (error: Error) => {
    if (error instanceof ApiError) {
      if (error.code === "demo_locked") return t("demo:locked");
      if (error.code === "demo_full") return t("demo:full");
      if (error.code === "password_too_short") return t("form.passwordHint");
      if (error.code === "day_in_future") return t("errors.dayInFuture");
      return t("errors.generic");
    }
    return t("errors.network");
  };
}
