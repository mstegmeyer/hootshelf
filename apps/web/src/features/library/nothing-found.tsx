import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { useHeld } from "../../lib/held";
import { heldBook } from "../books/removal";
import { useHeldBooks } from "../books/use-held-books";
import { useFind } from "../find/use-find";
import { emptyAdvice } from "./empty-advice";
import type { Filter } from "./library-filters";
import { facetsQuery, suggestionsQuery } from "./queries";
import {
  filterCount,
  type LibraryFilters,
  type LibrarySearch,
  noFilters,
} from "./search";

/** In place of the books when none fits: what to take away to see some. */
export function NothingFound({
  filters,
  named,
  onChange,
}: {
  filters: LibraryFilters;
  /** The same filters with their names. */
  named: Filter[];
  onChange: (changes: Partial<LibrarySearch>) => void;
}) {
  const { t } = useTranslation("library");
  const find = useFind();
  const { data: facets } = useQuery(facetsQuery(filters, useHeldBooks()));
  const advice = facets && emptyAdvice(filters, facets);
  const dropped = named.find((filter) => filter.key === advice?.drop);
  const name = dropped?.chosen ?? dropped?.label;
  const { q } = filters;
  return (
    <EmptyState>
      <h2 className="text-balance font-[560] font-serif text-[1.4375rem] text-ink leading-[1.2]">
        {useHeading(filters, named)}
      </h2>
      {advice && (
        <p className="mt-2 text-[0.9375rem]">
          {t("nothing.without", { filter: name, count: advice.count })}
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
        {dropped && (
          <Button onClick={() => onChange(dropped.write(undefined))}>
            {t("nothing.drop", { filter: name })}
          </Button>
        )}
        <Button
          variant={dropped ? "secondary" : "primary"}
          onClick={() => onChange({ ...noFilters, q: undefined })}
        >
          {q ? t("clearFilters") : t("nothing.clear")}
        </Button>
      </div>
      {q && (
        <div className="mt-5 flex flex-col items-center gap-2">
          <Suggestions q={q} />
          <button
            type="button"
            onClick={() => find.open({ text: q })}
            className="cursor-pointer font-semibold text-accent hover:text-accent-hover"
          >
            {t("lookUpInCatalogues", { q })}
          </button>
        </div>
      )}
    </EmptyState>
  );
}

/** Says it in a sentence where only a place, or a place and a format are set. */
function useHeading(filters: LibraryFilters, named: Filter[]): ReactNode {
  const { t } = useTranslation("library");
  const { q, location, format } = filters;
  const where = named.find((filter) => filter.key === "location");
  const place = where?.gone ? undefined : where?.chosen;
  const isSentence = filterCount(filters) === (format ? 2 : 1);
  return !q && place && location !== "none" && isSentence
    ? t(`nothing.${format ?? "book"}`, { place })
    : t("noMatches");
}

/** "Did you mean": books close to a search with a typo, if any. */
function Suggestions({ q }: { q: string }) {
  const { t } = useTranslation("library");
  const headingId = useId();
  const { has } = useHeld();
  const { data } = useQuery(suggestionsQuery(q));
  const items = data?.items.filter((item) => !has(heldBook(item.id))) ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="my-2">
      <p id={headingId}>{t("didYouMean")}</p>
      <ul className="mt-1 flex flex-col items-center gap-1">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              to="/books/$bookId"
              params={{ bookId: item.id }}
              className="font-semibold"
            >
              {item.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
