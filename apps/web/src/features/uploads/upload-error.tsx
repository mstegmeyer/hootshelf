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
  const errorMessage = useErrorMessage();
  if (!error) return null;
  if (error instanceof UploadStopped) {
    return <FormError>{t(`${kind}.stopped`)}</FormError>;
  }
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
  return (
    <FormError>
      {code === "unsupported_file"
        ? t(`${kind}.unsupported`)
        : code === "unreadable_file"
          ? t(`${kind}.unreadable`)
          : code === "file_too_large"
            ? t(`${kind}.tooLarge`)
            : code === "upload_incomplete"
              ? t("incomplete")
              : code === "beyond_end"
                ? t("beyondEnd")
                : errorMessage(error)}
    </FormError>
  );
}
