import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { SearchResult } from "../books/add-book-lookup";
import type { Candidate } from "../books/queries";

/** What the catalogues found for a book of the import folder, to pick from. */
export function EditionDialog({
  description,
  candidates,
  onPick,
  onClose,
}: {
  /** The book as its file describes it. */
  description: string;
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
        describedBy={descriptionId}
      >
        <p id={descriptionId} className="text-ink-muted text-sm">
          {description}
        </p>
        <ul className="flex flex-col">
          {candidates.map((candidate, index) => (
            // The list never changes, and results without an ISBN have
            // nothing else unique.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <li key={index} className="border-border border-t">
              <SearchResult candidate={candidate} onPick={onPick} />
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
