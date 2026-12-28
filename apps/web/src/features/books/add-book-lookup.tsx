import { isInLibrary, parseBookQuery } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { BookCover } from "./book-cover";
import { CoverButton, CoverPicker, type PickedCover } from "./cover-picker";
import { type Candidate, lookupIsbn, searchCatalogues } from "./queries";

/** The cover chosen for a book that is not added yet. */
export type CandidateCover = {
  picked: (PickedCover & { previewUrl: string }) | undefined;
  /** False when the book is one the library has, which keeps its cover. */
  canPick: boolean;
  onPick: (cover: PickedCover | undefined) => void;
};

type SearchProps = {
  /** Fills the field with this and looks it up or searches for it. */
  initialQuery?: string;
  /** The book to confirm; the results show while there is none. */
  chosen: Candidate | undefined;
  /** A book was found or picked. */
  onChoose: (candidate: Candidate) => void;
  /** "Not the right book?": back to the results. */
  onNotRight: (candidate: Candidate) => void;
  /** Something else is being looked for. */
  onNewSearch: () => void;
  /** Manual entry, with the ISBN when there is one. */
  onManual: (isbn?: string) => void;
  coverOf: (candidate: Candidate) => CandidateCover;
  /** The ownership and the add buttons for the chosen book. */
  children: (candidate: Candidate) => ReactNode;
};

/** Runs `run` once when the search opens with a value, as if it was entered. */
function useInitialRun(
  value: string | undefined,
  run: (value: string) => void,
) {
  const ran = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on mount
  useEffect(() => {
    if (ran.current || !value?.trim()) return;
    ran.current = true;
    run(value);
  }, []);
}

const errorCode = (error: Error | null) =>
  error instanceof ApiError ? error.code : undefined;

/** The errors shown with their own message. */
const lookupCodes = ["metadata_not_found", "metadata_unavailable"];

/**
 * One field for both ways of finding a book: an ISBN is looked up, anything
 * else is searched for by title or author.
 */
export function BookSearch({
  initialQuery,
  chosen,
  onChoose,
  onNotRight,
  onNewSearch,
  onManual,
  coverOf,
  children,
}: SearchProps) {
  const { t } = useTranslation("books");
  const id = useId();
  const [query, setQuery] = useState(initialQuery ?? "");
  const lookup = useMutation({ mutationFn: lookupIsbn, onSuccess: onChoose });
  const search = useMutation({ mutationFn: searchCatalogues });
  /** The ISBN that was looked up last, if it was one. */
  const isbn = lookup.variables;
  const run = (value: string) => {
    const asked = parseBookQuery(value);
    if (!asked) return;
    lookup.reset();
    search.reset();
    onNewSearch();
    if (asked.kind === "isbn") lookup.mutate(asked.isbn13);
    else search.mutate(asked.text);
  };
  useInitialRun(initialQuery, run);

  if (chosen) {
    return (
      <div className="flex flex-col gap-5">
        <CandidateCard
          candidate={chosen}
          cover={coverOf(chosen)}
          onNotRight={onNotRight}
        />
        {children(chosen)}
      </div>
    );
  }

  const error = lookup.error ?? search.error;
  const code = errorCode(error);
  const results = lookup.data ? [lookup.data] : search.data;
  const manual = (
    <Button variant="secondary" onClick={() => onManual(isbn)}>
      {t("lookup.enterManually")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          run(query);
        }}
        className="flex flex-col gap-1.5"
      >
        <label
          htmlFor={id}
          className="font-semibold text-[13px] leading-[18px]"
        >
          {t("add.field")}
        </label>
        <div className="flex gap-2">
          <input
            id={id}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={200}
            autoComplete="off"
            // Opening the dialog and "Add and enter next" start typing here.
            // biome-ignore lint/a11y/noAutofocus: the field is the dialog's purpose
            autoFocus
            className="h-10 min-w-0 flex-1 rounded-lg border border-control bg-surface px-3 text-ink text-sm"
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={lookup.isPending || search.isPending}
          >
            {t("lookup.search")}
          </Button>
        </div>
      </form>
      {(lookup.isPending || search.isPending) && (
        <p role="status" className="text-ink-muted text-sm">
          {t("lookup.searching")}
        </p>
      )}
      {code === "metadata_not_found" && (
        <Problem text={t("lookup.notFound")}>{manual}</Problem>
      )}
      {code === "metadata_unavailable" && (
        <Problem text={t("lookup.unavailable")}>
          <Button variant="secondary" onClick={() => run(query)}>
            {t("lookup.tryAgain")}
          </Button>
          {manual}
        </Problem>
      )}
      {error && !lookupCodes.includes(code ?? "") && (
        <UnexpectedError error={error} />
      )}
      {results?.length === 0 && (
        <Problem text={t("lookup.noResults")}>{manual}</Problem>
      )}
      {results && results.length > 0 && (
        <>
          <ul aria-label={t("lookup.results")} className="flex flex-col">
            {results.map((candidate, index) => (
              // A result list is replaced as a whole, never reordered, and
              // results without an ISBN have nothing else unique.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              <li key={index} className="border-border border-t">
                <SearchResult candidate={candidate} onPick={onChoose} />
              </li>
            ))}
          </ul>
          <p className="border-border border-t pt-3 text-ink-muted text-sm">
            {t("lookup.notInList")}{" "}
            <button
              type="button"
              onClick={() => onManual(isbn)}
              className="cursor-pointer font-semibold text-accent underline hover:text-accent-hover"
            >
              {t("lookup.enterByHand")}
            </button>
          </p>
        </>
      )}
    </div>
  );
}

/** A search result, told apart from others by what its edition states. */
export function SearchResult({
  candidate,
  onPick,
}: {
  candidate: Candidate;
  onPick: (candidate: Candidate) => void;
}) {
  const { t } = useTranslation("books");
  const format = useFormat();
  const edition = [
    candidate.publisher,
    candidate.format && t(`copies.formats.${candidate.format}`),
    candidate.language && format.language(candidate.language),
    candidate.isbn13 && `${t("form.isbns")} ${candidate.isbn13}`,
  ].filter(Boolean);

  return (
    <button
      type="button"
      onClick={() => onPick(candidate)}
      className="flex w-full cursor-pointer items-center gap-3 px-2 py-2 text-left hover:bg-sidebar"
    >
      <BookCover
        id={candidate.isbn13 ?? candidate.title}
        title={candidate.title}
        authors={candidate.authors}
        imageUrl={candidate.coverPreviewUrl}
        size="spine"
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold text-sm leading-5">
          {candidate.title}
        </span>
        <span className="text-[13px] leading-[18px]">
          {[candidate.authors.join(", "), candidate.publishedYear]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {edition.length > 0 && (
          <span className="text-[13px] text-ink-muted leading-[18px]">
            {edition.join(" · ")}
          </span>
        )}
      </span>
      {isInLibrary(candidate.matches) && (
        <span className="shrink-0 rounded-full bg-sidebar px-2.5 py-0.5 font-medium text-accent text-xs">
          {t("add.inYourLibrary")}
        </span>
      )}
    </button>
  );
}

function Problem({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <p role="alert" className="text-sm">
        {text}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function UnexpectedError({ error }: { error: Error }) {
  const errorMessage = useErrorMessage();
  return <FormError>{errorMessage(error)}</FormError>;
}

/** The book a lookup found, as the add board shows it. */
export function CandidateCard({
  candidate,
  imageUrl = candidate.coverPreviewUrl,
  cover,
  onNotRight,
}: {
  candidate: Candidate;
  imageUrl?: string | null;
  cover: CandidateCover;
  onNotRight: (candidate: Candidate) => void;
}) {
  const { t } = useTranslation("books");
  const format = useFormat();
  const language = candidate.language && format.language(candidate.language);
  const facts = [
    candidate.publisher,
    candidate.publishedYear,
    candidate.format && t(`copies.formats.${candidate.format}`),
    language,
    candidate.pageCount && t("page.pages", { count: candidate.pageCount }),
    candidate.series &&
      (candidate.series.position !== null
        ? `${candidate.series.name} #${candidate.series.position}`
        : candidate.series.name),
  ].filter(Boolean);
  const sources = format.list(
    candidate.sources.map((source) => t(`sources.${source}`)),
  );
  const [picking, setPicking] = useState(false);
  const picked = cover.canPick ? cover.picked : undefined;
  const image = (
    <BookCover
      id={candidate.isbn13 ?? candidate.title}
      title={candidate.title}
      authors={candidate.authors}
      imageUrl={picked?.previewUrl ?? imageUrl}
      size="small"
    />
  );

  return (
    <div className="flex gap-4 rounded-xl border border-border bg-ground p-4">
      {cover.canPick ? (
        <CoverButton
          onClick={() => setPicking(true)}
          badgeClassName="-right-1.5 -bottom-1.5 size-7"
        >
          {image}
        </CoverButton>
      ) : (
        image
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold font-serif text-lg leading-6">
          {candidate.title}
        </span>
        <span className="text-sm">{candidate.authors.join(", ")}</span>
        {facts.length > 0 && (
          <span className="text-[13px] text-ink-muted leading-[18px]">
            {facts.join(" · ")}
          </span>
        )}
        <span className="mt-auto pt-1 text-[13px] text-ink-muted leading-[18px]">
          {t("lookup.foundOn", { sources })} ·{" "}
          <button
            type="button"
            onClick={() => onNotRight(candidate)}
            className="cursor-pointer text-accent underline hover:text-accent-hover"
          >
            {t("lookup.notRight")}
          </button>
        </span>
      </div>
      <CoverPicker
        open={picking}
        onOpenChange={setPicking}
        isbns={candidate.isbn13 ? [candidate.isbn13] : []}
        language={candidate.language}
        currentCover={
          imageUrl
            ? {
                previewUrl: imageUrl,
                // An EPUB's own cover is no catalogue's.
                url:
                  imageUrl === candidate.coverPreviewUrl
                    ? candidate.coverUrl
                    : null,
              }
            : null
        }
        picked={picked}
        onUse={(next) => {
          cover.onPick(next);
          setPicking(false);
        }}
      />
    </div>
  );
}
