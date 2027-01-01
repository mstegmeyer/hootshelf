import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/ui/field";
import { BookCover } from "../books/book-cover";
import { type BookMatch, bookQuery, type Candidate } from "../books/queries";

/**
 * The household's books that a found one may be, beside the found one as a book
 * of its own. `value` is a book's id, null for "another book", and undefined
 * while nothing is chosen.
 */
export function EditionChoice({
  candidate,
  matches,
  value,
  error,
  onChoose,
}: {
  candidate: Candidate;
  matches: readonly BookMatch[];
  value: string | null | undefined;
  /** Said when adding was pressed without a choice. */
  error: string | null;
  onChoose: (bookId: string | null) => void;
}) {
  const { t } = useTranslation("add");
  const errorId = useId();
  const radio = { describedBy: error ? errorId : undefined };
  return (
    <div className="flex flex-col gap-2">
      <div
        role="radiogroup"
        aria-label={t("edition.ask")}
        className="flex flex-col gap-2"
      >
        <p aria-hidden className="font-semibold text-sm">
          {t("edition.ask")}
        </p>
        <div id={errorId}>
          <FormError>{error}</FormError>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          {matches.map(({ book }) => (
            <Mine
              {...radio}
              key={book.id}
              book={book}
              checked={value === book.id}
              onChoose={() => onChoose(book.id)}
            />
          ))}
          <Edition
            {...radio}
            id={candidate.isbn13 ?? candidate.title}
            title={candidate.title}
            authors={candidate.authors}
            imageUrl={candidate.coverPreviewUrl}
            year={candidate.publishedYear}
            pages={candidate.pageCount}
            note={t("edition.other")}
            checked={value === null}
            onChoose={() => onChoose(null)}
          />
        </div>
      </div>
    </div>
  );
}

type Radio = {
  checked: boolean;
  describedBy?: string;
  onChoose: () => void;
};

function Mine({ book, ...radio }: Radio & { book: BookMatch["book"] }) {
  const { t } = useTranslation("add");
  const { data } = useQuery(bookQuery(book.id));
  return (
    <Edition
      {...radio}
      id={book.id}
      title={book.title}
      authors={book.authors}
      imageUrl={book.thumbnailUrl}
      year={data?.publishedYear}
      pages={data?.pageCount}
      note={t("edition.mine")}
    />
  );
}

function Edition({
  year,
  pages,
  note,
  checked,
  describedBy,
  onChoose,
  ...cover
}: Radio & {
  id: string;
  title: string;
  authors: string[];
  imageUrl: string | null;
  year: number | null | undefined;
  pages: number | null | undefined;
  note: string;
}) {
  const { t } = useTranslation("add");
  const facts = [year, pages && t("edition.pages", { count: pages })]
    .filter(Boolean)
    .join(", ");
  return (
    <label className="relative flex w-32 cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-transparent p-1 text-center has-checked:border-accent has-focus-visible:outline-2 has-focus-visible:outline-accent">
      <input
        type="radio"
        name="add-edition"
        className="absolute inset-0 z-10 size-full cursor-pointer opacity-0"
        aria-label={[cover.title, facts, note].filter(Boolean).join(", ")}
        aria-describedby={describedBy}
        checked={checked}
        onChange={onChoose}
      />
      <BookCover
        {...cover}
        size="small"
        className="aspect-[2/3] h-auto w-[104px]"
      />
      {facts && <span className="text-[13px] text-ink-muted">{facts}</span>}
      <span className="text-[13px]">{note}</span>
    </label>
  );
}
