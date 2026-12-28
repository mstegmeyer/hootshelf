import { searchQuery } from "@hootshelf/core";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { BookSearch } from "../books/add-book-lookup";
import type { Candidate } from "../books/queries";
import type { BatchItem } from "./queries";

/**
 * Which book of the catalogues a file of the import folder is: from what a
 * search for its title and author finds, or by anything else the user enters.
 */
export function EditionDialog({
  item,
  description,
  candidates,
  onPick,
  onClose,
}: {
  item: BatchItem;
  /** The book as its file describes it. */
  description: string;
  /** What that search found, if it ran before. */
  candidates: Candidate[];
  onPick: (candidate: Candidate) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("imports");
  const descriptionId = useId();
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        title={t("fetch.which")}
        layout="sheet"
        className="max-w-[800px]"
        describedBy={descriptionId}
      >
        <p id={descriptionId} className="text-ink-muted text-sm">
          {description}
        </p>
        <BookSearch
          initialQuery={searchQuery(item.book)}
          initialResults={candidates.length > 0 ? candidates : undefined}
          autoFocus={false}
          onChoose={onPick}
        />
      </DialogContent>
    </Dialog>
  );
}
