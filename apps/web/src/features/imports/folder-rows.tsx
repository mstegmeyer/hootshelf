import { formatPath, isCertainMatch } from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { BookCover } from "../books/book-cover";
import { CoverButton } from "../books/cover-picker";
import type { BookMatch, Candidate } from "../books/queries";
import type { Option } from "./choices";
import { type Answer, DecisionRow } from "./decision-row";
import type { FolderItem } from "./folder-import";
import { FetchButton, LookupStatus } from "./lookup-tools";
import type { RowLookup } from "./lookups";

export type Details = {
  coverUrl: string | null;
  title?: string;
  subtitle?: string | null;
  authors?: string[];
  language?: string | null;
};

/** How an item reads in the list of what is ready. */
export type Described = {
  title: string;
  authors: string[];
  lines: string[];
  coverUrl: string | null;
  badge?: string;
};

export type Picked = { pick: Candidate; candidates: Candidate[] };

export function Cover({
  id,
  title,
  authors,
  coverUrl,
}: {
  id: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
}) {
  return (
    <BookCover
      id={id}
      title={title}
      authors={authors}
      imageUrl={coverUrl}
      size="small"
      className="shrink-0"
    />
  );
}

/** A row of what is ready, with the tools for it. */
export function ReadyRow<T extends FolderItem>({
  item,
  view,
  option,
  onOption,
  onCover,
  onChoose,
  sourceName,
  onFetch,
  onRevert,
  children,
}: {
  item: T;
  view: Described & {
    lookup: RowLookup<Candidate, unknown> | undefined;
    isNew: boolean;
    shown: unknown;
  };
  option: Option;
  onOption: (option: Option | undefined) => void;
  /** Given when another cover can be chosen. */
  onCover?: () => void;
  /** Opens the search for another book. */
  onChoose: () => void;
  sourceName: string;
  onFetch: () => void;
  onRevert: () => void;
  /** The search, while it is open. */
  children: ReactNode;
}) {
  const { t } = useTranslation("imports");
  const isLeftOut = option === "skip";
  const attached =
    option !== "new" && !isLeftOut
      ? item.matches.find((match) => `attach:${match.book.id}` === option)
      : undefined;
  const picture = <Cover id={item.key} {...view} />;
  return (
    <li
      aria-label={view.title}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-border border-t px-4 py-3 first:border-t-0"
    >
      {onCover ? (
        <CoverButton
          label={item.book.title}
          onClick={onCover}
          badgeClassName="-right-1.5 -bottom-1.5 size-5"
        >
          {picture}
        </CoverButton>
      ) : (
        picture
      )}
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold text-sm">{view.title}</span>
          {view.badge && (
            <span className="shrink-0 rounded-full bg-accent-tint px-2 font-medium text-accent-hover text-xs leading-[18px]">
              {view.badge}
            </span>
          )}
        </div>
        {view.lines.map((line) => (
          <p
            key={line}
            className="truncate text-[13px] text-ink-muted leading-[18px]"
          >
            {line}
          </p>
        ))}
        {attached && (
          <p className="text-[13px] leading-[18px]">
            {t("actions.attach", { title: attached.book.title })}
          </p>
        )}
        {isLeftOut && (
          <p className="text-[13px] leading-[18px]">{t("leftOut")}</p>
        )}
        {view.isNew && view.lookup && (
          <LookupStatus
            lookup={view.lookup}
            title={item.book.title}
            onChoose={onChoose}
          />
        )}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-1">
        {view.isNew && !item.problem && (
          <FetchButton
            title={item.book.title}
            source={sourceName}
            isFetched={view.shown !== null}
            isFetching={view.lookup?.state === "fetching"}
            onFetch={onFetch}
            onRevert={onRevert}
          />
        )}
        {attached && (
          <Button variant="ghost" size="small" onClick={() => onOption("new")}>
            {t("itsNew")}
          </Button>
        )}
        <Button
          variant="ghost"
          size="small"
          aria-label={`${t(isLeftOut ? "putBack" : "leaveOut")}: ${view.title}`}
          onClick={() => onOption(isLeftOut ? undefined : "skip")}
        >
          {t(isLeftOut ? "putBack" : "leaveOut")}
        </Button>
      </div>
      {children}
    </li>
  );
}

/** An item that needs a decision, with its possible answers. */
export function Question<T extends FolderItem>({
  item,
  described,
  lookup,
  formats,
  onDecide,
  onChoose,
  children,
}: {
  item: T;
  described: Described;
  lookup: RowLookup<Candidate, unknown> | undefined;
  /** Of the item's files. */
  formats: (string | null)[];
  onDecide: (option: Option, candidate?: Picked) => void;
  onChoose: () => void;
  /** The search, while it is open. */
  children: ReactNode;
}) {
  const { t } = useTranslation("imports");
  const candidates = lookup?.state === "unsure" ? lookup.candidates : [];
  const isTaken = item.problem?.code === "format_exists";
  // The server names no book with its refusal: it takes the first certain one.
  const holding = item.matches.filter(({ files }) =>
    files.some(({ format }) => formats.includes(format)),
  );
  const taken = isTaken
    ? (
        holding.find((match) => isCertainMatch(item.book.title, match)) ??
        holding[0]
      )?.book
    : undefined;

  const matchAnswer = (match: BookMatch): Answer => {
    const place = match.copies.find((copy) => copy.location)?.location;
    return {
      key: `attach:${match.book.id}`,
      label: match.book.title,
      sub: place ? t("addTo", { place: formatPath(place.path) }) : t("addToIt"),
      cover: <Cover {...match.book} />,
      onClick: () => onDecide(`attach:${match.book.id}`),
    };
  };
  const answers: Answer[] = [
    ...(isTaken ? [] : item.matches.map(matchAnswer)),
    ...candidates.map((candidate) => ({
      key: `${candidate.isbn13 ?? candidate.title}/${candidate.publisher}`,
      label: candidate.title,
      sub: [
        candidate.authors.join(", "),
        candidate.publisher,
        candidate.publishedYear,
        candidate.isbn13,
      ]
        .filter(Boolean)
        .join(" · "),
      cover: (
        <Cover
          id={candidate.isbn13 ?? candidate.title}
          title={candidate.title}
          authors={candidate.authors}
          coverUrl={candidate.coverPreviewUrl}
        />
      ),
      onClick: () => onDecide("new", { pick: candidate, candidates }),
    })),
    { key: "new", label: t("itsNew"), onClick: () => onDecide("new") },
    { key: "skip", label: t("leaveOut"), onClick: () => onDecide("skip") },
    ...(isTaken
      ? []
      : [{ key: "look", label: t("lookFor"), onClick: onChoose }]),
  ];
  return (
    <DecisionRow
      id={item.key}
      title={described.title}
      question={t(isTaken ? "hereAlready" : "couldBe", {
        title: [described.title, ...described.lines].join(" · "),
      })}
      answers={answers}
    >
      {lookup?.state === "unsure" && lookup.otherBook && (
        <p className="text-[13px] leading-[18px]">
          {t("fetch.otherBook", { title: lookup.otherBook })}
        </p>
      )}
      {taken && (
        <p className="text-sm">
          <Link to="/books/$bookId" params={{ bookId: taken.id }}>
            {t("replaceFile", { title: taken.title })}
          </Link>
        </p>
      )}
      {children}
    </DecisionRow>
  );
}

/** An item that cannot be read, or is in the library already. */
export function TroubleRow({
  described,
  text,
  bookId,
}: {
  described: Described;
  text: string;
  bookId?: string | null;
}) {
  const { t } = useTranslation("imports");
  return (
    <li
      aria-label={described.title}
      className="flex flex-col border-border border-t px-4 py-3 text-sm first:border-t-0"
    >
      <span className="font-semibold">{described.title}</span>
      <span className="break-words text-[13px] text-ink-muted leading-[18px]">
        {described.lines.join(" · ")}
      </span>
      <span>
        {text}
        {bookId && (
          <>
            {" "}
            <Link to="/books/$bookId" params={{ bookId }}>
              {t("openBook")}
            </Link>
          </>
        )}
      </span>
    </li>
  );
}
