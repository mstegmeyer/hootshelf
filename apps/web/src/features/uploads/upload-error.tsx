import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { UploadStopped } from "./upload";

export type UploadKind = "ebook" | "audiobook";

/** Why an upload was not taken, with a link to the book that has it. */
export function UploadError({
  kind,
  error,
  onOpenBook,
}: {
  kind: UploadKind;
  error: Error | null;
  onOpenBook?: () => void;
}) {
  const { t } = useTranslation("uploads");
  const reasonOf = useUploadReason();
  if (!error) return null;
  const code = error instanceof ApiError ? error.code : undefined;
  if (code === "duplicate_file" && error instanceof ApiError) {
    return (
      <FormError>
        {t(`${kind}.duplicate`)}{" "}
        <Link
          to="/books/$bookId"
          params={{ bookId: String(error.details.bookId) }}
          onClick={onOpenBook}
        >
          {t("openBook")}
        </Link>
      </FormError>
    );
  }
  return <FormError>{reasonOf(kind, error)}</FormError>;
}

/** The same in words alone, for where no link can stand. */
export function useUploadReason() {
  const { t } = useTranslation("uploads");
  const errorMessage = useErrorMessage();
  const { t: tBooks } = useTranslation("books");
  return (
    kind: UploadKind,
    error: Error,
    book?: { title: string | null; format: string },
  ) => {
    if (error instanceof UploadStopped) return t(`${kind}.stopped`);
    const code = error instanceof ApiError ? error.code : undefined;
    if (code === "duplicate_file") return t(`${kind}.duplicate`);
    if (code === "unsupported_file") return t(`${kind}.unsupported`);
    if (code === "unreadable_file") return t(`${kind}.unreadable`);
    if (code === "file_too_large") return t(`${kind}.tooLarge`);
    if (code === "upload_incomplete") return t("incomplete");
    if (code === "beyond_end") return t("beyondEnd");
    if (code === "format_exists" && book) return t(`hasOne.${kind}`, book);
    if (code === "not_found" && book) return tBooks("page.notFound");
    return errorMessage(error);
  };
}
