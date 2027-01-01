import { formatPath, fromIsoDate, placeLine } from "@hootshelf/core";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Library, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { shelvesQuery } from "../library/queries";
import { withoutHeld } from "../library/shelves";
import { loansQuery } from "../loans/queries";
import { CopyPlace, useShownPlace } from "./copy-place";
import { FormatIcon } from "./format-icon";
import type { BookDetail, CopyDetail } from "./queries";
import { heldCopy } from "./removal";
import { Spine } from "./spine";

const line = "inline-flex min-w-0 items-center gap-1.5";

/**
 * Where the book stands: its place, which a press changes, or who has it, or
 * how many copies there are, and the books that stand beside it.
 */
export function PlaceLine({ book }: { book: BookDetail }) {
  const { t } = useTranslation(["books", "library"]);
  const { has } = useHeld();
  const copies = book.copies.filter((copy) => !has(heldCopy(copy.id)));
  const found = placeLine({ copies, files: book.files }, () => "");
  if (!found) return null;

  if (found.kind === "file") {
    const format = book.files.every((file) => file.format === "audio")
      ? "audiobook"
      : "ebook";
    return (
      <span className={line}>
        <FormatIcon format={format} size={16} />
        {t(`library:format.${format}`)}
      </span>
    );
  }
  if (found.kind === "several") {
    return (
      <ToCopies>
        <Library aria-hidden size={16} className="shrink-0" />
        {t("remove.copies", { count: found.count })}
      </ToCopies>
    );
  }
  const copy = copies.find((copy) => !copy.loan) ?? copies[0];
  if (!copy) return null;
  if (found.kind === "lent") {
    return <LentLine bookId={book.id} copy={copy} person={found.person} />;
  }
  // Another copy starts with its own offer and refusal.
  return <HomeLine key={copy.id} bookId={book.id} copy={copy} />;
}

/** Leads to the copies further down. */
function ToCopies({ children }: { children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => {
        const title = document.getElementById("contents-title");
        title?.scrollIntoView({ block: "start" });
        title?.focus({ preventScroll: true });
      }}
      className={cn(line, "cursor-pointer text-left hover:underline")}
    >
      {children}
    </button>
  );
}

function LentLine({
  bookId,
  copy,
  person,
}: {
  bookId: string;
  copy: CopyDetail;
  person: string;
}) {
  const { t } = useTranslation("books");
  const format = useFormat();
  // The copy does not say when it is due.
  const lent = useInfiniteQuery(loansQuery("lent", { bookId }));
  const dueOn = lent.data?.pages
    .flatMap((page) => page.items)
    .find((loan) => loan.copy?.id === copy.id)?.dueOn;
  const place = copy.location?.path.at(-1);
  return (
    <ToCopies>
      <ArrowUpRight aria-hidden size={16} className="shrink-0" />
      <span>
        {dueOn
          ? t("head.hasDue", {
              name: person,
              date: format.date(fromIsoDate(dueOn)),
            })
          : t("head.has", { name: person })}
        {place && `. ${t("head.belongs", { place })}`}
      </span>
    </ToCopies>
  );
}

function HomeLine({ bookId, copy }: { bookId: string; copy: CopyDetail }) {
  const { t } = useTranslation("books");
  const shown = useShownPlace(copy);
  const path = shown ? formatPath(shown.path) : "";
  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: not a group of form fields */}
      <span role="group" aria-label={t("head.moveTitle")} className={line}>
        <CopyPlace
          bookId={bookId}
          copy={copy}
          label={
            path ? t("head.stands", { place: path }) : t("head.standsNowhere")
          }
          className="hover:underline"
        >
          <MapPin aria-hidden size={16} className="shrink-0" />
          {path || t("copies.noLocation")}
        </CopyPlace>
      </span>
      {shown && <Neighbours bookId={bookId} placeId={shown.id} copy={copy} />}
    </>
  );
}

/** The books beside this one on its shelf, four on each side. */
function Neighbours({
  bookId,
  placeId,
  copy,
}: {
  bookId: string;
  placeId: string;
  copy: CopyDetail;
}) {
  const { has } = useHeld();
  const { data } = useQuery(
    shelvesQuery({ location: placeId, sort: "author" }),
  );
  if (!data) return null;
  const { books, copies } = withoutHeld(data, has);
  // Only of this place, not of those inside it, and what is lent is away.
  const standing = books.flatMap((book) =>
    copies
      .filter(
        (other) =>
          other.bookId === book.id &&
          other.locationId === placeId &&
          !other.lent,
      )
      .map((other) => ({ id: other.id, book })),
  );
  const at = standing.findIndex((spine) => spine.id === copy.id);
  if (at < 0) return null;
  const from = Math.max(0, at - 4);
  return (
    <ul className="order-last hidden basis-full items-end gap-0.5 pt-4 min-[700px]:flex">
      {standing.slice(from, at + 5).map(({ id, book }) => (
        <li key={id} className="shrink-0">
          {book.id === bookId ? (
            <span className="block -translate-y-3">
              <Spine book={book} kind={null} scale={0.6} />
            </span>
          ) : (
            <Link
              to="/books/$bookId"
              params={{ bookId: book.id }}
              aria-label={book.title}
              title={book.title}
              className="group/book block opacity-70 outline-none hover:opacity-100 focus-visible:opacity-100"
            >
              <Spine book={book} kind={null} scale={0.6} />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
