import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { buttonVariants } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { instanceQuery } from "../../lib/session";
import type { BookDetail } from "../books/queries";

/** For a book on the user's wishlist, unless the instance turns it off. */
export function BuyLink({ book }: { book: BookDetail }) {
  const { t } = useTranslation("reading");
  const { data: instance } = useQuery(instanceQuery);
  const isbn = book.isbns[0];
  if (!instance?.capabilities.buyLink || !isbn) return null;
  return (
    <div className="flex flex-col gap-2">
      <a
        href={t("buy.url", { isbn })}
        target="_blank"
        rel="noopener noreferrer sponsored"
        className={cn(
          buttonVariants({ variant: "secondary" }),
          "h-[38px] md:self-start",
        )}
      >
        <ArrowUpRight aria-hidden size={16} />
        {t("buy.link")}
      </a>
      <p className="text-[13px] text-ink-muted leading-5">{t("buy.note")}</p>
    </div>
  );
}
