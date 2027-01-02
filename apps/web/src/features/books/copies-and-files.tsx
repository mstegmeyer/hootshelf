import { actionTimes } from "@hootshelf/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AddAudiobookDialog,
  AudiobookRow,
} from "../audiobooks/audiobook-section";
import { audiobookOf } from "../audiobooks/queries";
import { BookLoans } from "../loans/book-loans";
import { UploadRow } from "../uploads/upload-row";
import { useUploadRuns } from "../uploads/upload-runs";
import { AddMenu } from "./add-menu";
import { useAddCopy } from "./copy-place";
import { CopyRow } from "./copy-row";
import { EbookRow, ebookFilesOf, useEbookUpload } from "./ebook-section";
import { useLastToGo } from "./hold-removal";
import type { BookDetail } from "./queries";
import { sectionTitle } from "./section-title";

/** The book's copies and files in one list, with "Add" for more of them. */
export function CopiesAndFiles({ book }: { book: BookDetail }) {
  const { t } = useTranslation(["books", "audiobooks"]);
  const addButton = useRef<HTMLButtonElement>(null);
  const focusAdd = () => addButton.current?.focus();
  const ebookUpload = useEbookUpload(book, () => addButton.current);
  const uploads = useUploadRuns().filter((run) => run.bookId === book.id);
  const isGoing = useLastToGo(book) !== undefined;
  const [isAddingAudiobook, setAddingAudiobook] = useState(false);
  /** The copy made last, whose row offers to take it back for a moment. */
  const [added, setAdded] = useState<string>();
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => {
      // The focus on "Undo" would be lost with it.
      const row = document.activeElement
        ?.closest("[data-new-undo]")
        ?.closest("li");
      // A copy lent meanwhile has no button for its place.
      (
        row?.querySelector<HTMLElement>("[data-place]") ??
        row?.querySelector("button")
      )?.focus();
      setAdded(undefined);
    }, actionTimes.undo);
    return () => clearTimeout(timer);
  }, [added]);
  const copy = useAddCopy(book, ({ id }) => setAdded(id));
  const ebooks = ebookFilesOf(book);
  const audiobook = audiobookOf(book);

  return (
    <section
      aria-labelledby="contents-title"
      className="flex flex-col gap-2 md:gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="contents-title" tabIndex={-1} className={sectionTitle}>
          {t("contents.title")}
        </h2>
        <AddMenu
          ref={addButton}
          book={book}
          hidden={isGoing}
          ebook={ebookUpload}
          audiobook={{
            pick: () => setAddingAudiobook(true),
            pending: uploads.some(
              (run) => run.kind === "audiobook" && run.state === "running",
            ),
          }}
          isAddingCopy={copy.isPending}
          onCopy={copy.add}
        />
      </div>
      {ebookUpload.panel}
      {book.copies.length + book.files.length + uploads.length > 0 && (
        <ul className="rounded-xl border border-border bg-surface">
          {book.copies.map((copy) => (
            <CopyRow
              key={copy.id}
              book={book}
              copy={copy}
              isNew={copy.id === added}
              onUndone={() => setAdded(undefined)}
            />
          ))}
          {ebooks.map((file) => (
            <EbookRow
              key={file.id}
              book={book}
              file={file}
              upload={ebookUpload}
              showRead={ebooks.length > 1}
            />
          ))}
          {audiobook && (
            <AudiobookRow key={audiobook.id} book={book} file={audiobook} />
          )}
          {uploads.map((run) => (
            <UploadRow key={run.id} run={run} onGone={focusAdd} />
          ))}
        </ul>
      )}
      <BookLoans bookId={book.id} />
      {isAddingAudiobook && (
        <AddAudiobookDialog
          book={book}
          closeFocus={() => addButton.current}
          onClose={() => setAddingAudiobook(false)}
        />
      )}
    </section>
  );
}
