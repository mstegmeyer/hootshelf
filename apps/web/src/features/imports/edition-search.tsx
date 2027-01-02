import { searchQuery } from "@hootshelf/core";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { BookSearch } from "../books/add-book-lookup";
import type { Candidate } from "../books/queries";

/**
 * Which book of the catalogues a file of the import folder is, searched in its
 * row: from what a search for its title and author finds, or by anything else
 * the user enters.
 */
export function EditionSearch({
  book,
  candidates,
  onPick,
  onClose,
}: {
  book: { title: string; authors: string[] };
  /** What that search found, if it ran before. */
  candidates: Candidate[];
  onPick: (candidate: Candidate) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("imports");
  const { t: tCommon } = useTranslation();
  return (
    <section
      aria-label={`${t("fetch.which")} ${book.title}`}
      className="flex w-full flex-col gap-3 rounded-xl border border-border bg-raised p-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-semibold">{t("fetch.which")}</h4>
        <Button variant="ghost" size="small" onClick={onClose}>
          <X aria-hidden size={16} />
          {tCommon("form.close")}
        </Button>
      </div>
      <BookSearch
        initialQuery={searchQuery(book)}
        initialResults={candidates.length > 0 ? candidates : undefined}
        onChoose={onPick}
      />
    </section>
  );
}
