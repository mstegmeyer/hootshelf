import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import { useGenreName } from "../genres/queries";
import type { BookDetail, Candidate } from "./queries";
import { sectionTitle } from "./section-title";

/** What the book is about and what the library knows of it. */
export function Details({ book }: { book: BookDetail }) {
  const { t } = useTranslation(["books", "genres"]);
  const format = useFormat();
  const genreName = useGenreName();
  return (
    <>
      {book.description && (
        <p className="max-w-[38em] whitespace-pre-line text-[15px] leading-6">
          {book.description}
        </p>
      )}
      <section aria-labelledby="details-title" className="flex flex-col gap-3">
        <h2 id="details-title" className={sectionTitle}>
          {t("details.title")}
        </h2>
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm leading-5 md:grid-cols-[140px_minmax(0,1fr)]">
          <dt className="text-ink-muted">{t("genres:genre")}</dt>
          <dd>{book.genre ? genreName(book.genre) : t("genres:none")}</dd>
          <dt className="text-ink-muted">{t("details.isbn")}</dt>
          <dd className="tabular-nums">
            {book.isbns.length > 0 ? book.isbns.join(" · ") : t("details.none")}
          </dd>
          <dt className="text-ink-muted">{t("details.added")}</dt>
          <dd>
            {book.createdBy
              ? t("details.addedBy", {
                  date: format.date(book.createdAt),
                  name: book.createdBy.name,
                })
              : format.date(book.createdAt)}
          </dd>
          <dt className="text-ink-muted">{t("details.metadata")}</dt>
          <dd>
            {book.sources.length > 0
              ? format.list(
                  book.sources.map((source) =>
                    t(`sources.${source as Candidate["sources"][number]}`),
                  ),
                )
              : t("details.manual")}
          </dd>
        </dl>
      </section>
    </>
  );
}
