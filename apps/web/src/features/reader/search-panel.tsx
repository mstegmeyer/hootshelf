import { pageAt, percentAt } from "@hootshelf/core";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import type { BookHit } from "./book-search";
import type { ReaderPalette } from "./settings";
import type { BookSearch } from "./use-book-search";

const hitsPerStep = 100;

export function SearchPanel({
  search,
  pageCount,
  palette,
  focusRequest,
  onSearch,
  onChoose,
  onClose,
}: {
  search: BookSearch | null;
  pageCount: number | null;
  palette: ReaderPalette;
  /** Changes each time the field is to take the cursor. */
  focusRequest: number;
  onSearch: (query: string) => void;
  onChoose: (hit: BookHit) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation(["reader", "common"]);
  const { number } = useFormat();
  const field = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(hitsPerStep);

  // biome-ignore lint/correctness/useExhaustiveDependencies: asked for again
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, [focusRequest]);

  const where = (hit: BookHit) =>
    pageCount !== null && pageCount > 0
      ? t("hitPage", { page: number(pageAt(hit.fraction, pageCount)) })
      : t("percent", { percent: number(percentAt(hit.fraction)) });

  return (
    <section
      aria-label={t("search")}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Also keeps a search field from only emptying itself.
        event.preventDefault();
        onClose();
      }}
      className="flex min-h-0 flex-col max-md:fixed max-md:inset-0 max-md:z-40 max-md:pt-[env(safe-area-inset-top)] max-md:pb-[env(safe-area-inset-bottom)] md:w-80 md:shrink-0 md:border-l"
      style={{
        backgroundColor: palette.surface,
        borderColor: palette.border,
        color: palette.ink,
      }}
    >
      <form
        className="flex shrink-0 items-center gap-1 p-3"
        onSubmit={(event) => {
          event.preventDefault();
          setShown(hitsPerStep);
          onSearch(field.current?.value ?? "");
        }}
      >
        <input
          ref={field}
          type="search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          defaultValue={search?.query}
          onChange={(event) => {
            if (!event.target.value.trim()) onSearch("");
          }}
          aria-label={t("searchPlaceholder")}
          placeholder={t("searchPlaceholder")}
          className="h-9 min-w-0 flex-1 rounded-lg border px-3 text-base md:text-sm"
          style={{
            backgroundColor: palette.page,
            borderColor: palette.border,
          }}
        />
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common:form.close")}
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-opacity hover:opacity-75"
        >
          <X aria-hidden size={20} />
        </button>
      </form>

      <p
        role="status"
        className="shrink-0 px-4 pb-2 text-xs empty:hidden"
        style={{ color: palette.muted }}
      >
        {!search
          ? ""
          : !search.supported
            ? t("searchUnsupported")
            : search.busy
              ? t("searching")
              : search.hits.length === 0
                ? t("noResults")
                : t("results", {
                    count: search.hits.length,
                    formatted: number(search.hits.length),
                  })}
      </p>

      <ul
        className="min-h-0 flex-1 overflow-y-auto"
        onScroll={({ currentTarget: list }) => {
          const left = list.scrollHeight - list.scrollTop - list.clientHeight;
          if (left < list.clientHeight && search && shown < search.hits.length)
            setShown(shown + hitsPerStep);
        }}
      >
        {search?.hits.slice(0, shown).map((hit) => (
          <li
            key={`${hit.index}-${hit.from}`}
            className="border-t"
            style={{ borderColor: palette.border }}
          >
            <button
              type="button"
              onClick={() => onChoose(hit)}
              aria-current={hit === search.chosen || undefined}
              className="flex w-full cursor-pointer flex-col gap-1 border-l-2 border-transparent py-3 pr-4 pl-3.5 text-left hover:opacity-75"
              style={
                hit === search.chosen
                  ? {
                      borderLeftColor: palette.accent,
                      backgroundColor: palette.page,
                    }
                  : undefined
              }
            >
              <span
                className="flex gap-1 text-xs"
                style={{ color: palette.muted }}
              >
                {hit.chapter && (
                  <>
                    <span className="min-w-0 truncate">{hit.chapter}</span>
                    <span aria-hidden>·</span>
                  </>
                )}
                <span className="shrink-0">{where(hit)}</span>
              </span>
              <span className="line-clamp-3 break-words text-sm">
                {hit.before}
                <mark
                  className="font-semibold"
                  style={{
                    backgroundColor: `${palette.accent}33`,
                    color: "inherit",
                  }}
                >
                  {hit.match}
                </mark>
                {hit.after}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
