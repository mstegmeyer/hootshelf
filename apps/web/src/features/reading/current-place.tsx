import { type ComponentProps, useState } from "react";
import { useHeard } from "../audiobooks/use-heard";
import { PageEdge } from "./page-edge";
import type { Place } from "./place-saver";
import { ProgressDialog } from "./progress-dialog";
import { useLogged } from "./use-logged";

/** Where a book being read stands, with the dialog for exact days. */
export function CurrentPlace({
  book,
  readingId,
  isWaiting,
  ...listed
}: Omit<ComponentProps<typeof PageEdge>, "onOpenDialog">) {
  const { page, time } = useLogged(book.id, listed);
  const reached = { book, page, time };
  const heard = useHeard(book.id, time ?? 0);
  const inTime = time !== null || (page === null && book.audiobookOnly);
  const [dialog, setDialog] = useState<{
    start?: Place;
    opener: HTMLElement;
  }>();
  return (
    <>
      <PageEdge
        {...reached}
        time={inTime ? heard : null}
        readingId={readingId}
        isWaiting={isWaiting}
        onOpenDialog={(opener, start) => setDialog({ opener, start })}
      />
      {dialog && (
        <ProgressDialog
          {...reached}
          timeOnly={book.audiobookOnly}
          start={dialog.start}
          onClose={() => setDialog(undefined)}
          closeFocus={() => dialog.opener}
        />
      )}
    </>
  );
}
