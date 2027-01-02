import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../../components/shell/page-header";
import { HeldRow } from "../../components/ui/held-row";
import { useHeldDeletions } from "../../lib/held";
import type { BookDetail } from "./queries";
import { heldBook } from "./removal";

/**
 * In place of a book whose removal is held, which `children` lead away from:
 * nothing of a book that is about to go can be changed.
 */
export function RemovedBook({
  book,
  children,
}: {
  book: Pick<BookDetail, "id" | "title">;
  children: React.ReactNode;
}) {
  const { t } = useTranslation("books");
  const { subscribe, sending, messageOf } = useHeldDeletions();
  const held = heldBook(book.id);
  const isSending = useSyncExternalStore(subscribe, () => sending().has(held));
  return (
    <EmptyState>
      <HeldRow
        as="div"
        held={held}
        // The same as at the bottom, since this also undoes all that it names.
        label={messageOf(held)}
        slimClassName="flex-wrap justify-center gap-y-1"
      >
        {null}
      </HeldRow>
      {isSending && <p>{t("page.notFound")}</p>}
      {children}
    </EmptyState>
  );
}
