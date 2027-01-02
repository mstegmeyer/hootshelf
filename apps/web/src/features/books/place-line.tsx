import { formatPath } from "@hootshelf/core";
import { ArrowUpRight, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { BookDetail } from "./queries";

/** Where the first copy stands, or who has it. */
export function PlaceLine({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  const copy = book.copies[0];
  if (!copy) return null;
  const Icon = copy.loan ? ArrowUpRight : MapPin;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Icon aria-hidden size={16} className="shrink-0" />
      {copy.loan
        ? t("head.has", { name: copy.loan.contactName })
        : copy.location
          ? formatPath(copy.location.path)
          : t("copies.noLocation")}
    </span>
  );
}
