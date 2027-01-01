import {
  extraIsbns,
  hasReadingUnchanged,
  isbnMatchOf,
  matchesToChoose,
  replacesExistingFile,
} from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { Tabs } from "radix-ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { sessionQuery } from "../../lib/session";
import { AddAudiobook, StagedAudiobookCard } from "../audiobooks/add-audiobook";
import { GenreSelect } from "../genres/genre-select";
import { useSortedGenres } from "../genres/queries";
import { type SeriesChoice, seriesQuery } from "../series/queries";
import { SeriesField } from "../series/series-picker";
import type { Staged, StagedAudiobook } from "../uploads/queries";
import { discardUpload, forgetUpload } from "../uploads/upload";
import {
  type AddBookFlow,
  type BookPayload,
  fromCandidate,
  keepsStatus,
  MatchesChoice,
  planFileOf,
  useAddBook,
} from "./add-book-flow";
import {
  BookSearch,
  CandidateCard,
  type CandidateCover,
} from "./add-book-lookup";
import { EbookUpload } from "./add-book-upload";
import { BookForm, useBookErrorMessage } from "./book-form";
import { CopyFormatPills, copyFormat } from "./copy-dialogs";
import { coverPreview } from "./cover-file";
import type { PickedCover } from "./cover-picker";
import { OwnershipFieldset, type OwnershipKind } from "./ownership";
import { type BookMatch, bookQuery, type Candidate } from "./queries";

type Tab = "search" | "manual" | "upload";
type Intent = "add" | "next";

const intentOf = (value: string | undefined): Intent =>
  value === "next" ? "next" : "add";

/**
 * What happens to a staged file that is not added: its upload is deleted on
 * the server. An import entry stays where it is.
 */
function dropFile(file: Staged | undefined) {
  if (!file) return;
  forgetUpload(file.id);
  void discardUpload(file.id);
}

/** The "Add book" control that shows at this width, else the page's heading. */
function addBookControl() {
  const control = [
    ...document.querySelectorAll<HTMLElement>("[data-add-book]"),
    ...document.querySelectorAll<HTMLElement>("[data-find]"),
  ].find((element) => element.checkVisibility());
  if (control) return control;
  const heading = document.querySelector<HTMLElement>("main h1");
  heading?.setAttribute("tabindex", "-1");
  return heading;
}

/** "Add a book": by a search, by hand or from a file. */
export function AddBookDialog({
  open,
  onOpenChange,
  own,
  start,
  isbn,
  title,
  lookupIsbn,
  byHand,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Preselects how the book is owned; "In our library" otherwise. */
  own?: Exclude<OwnershipKind, "library">;
  /** The added book starts as "Reading" today. */
  start?: boolean;
  /** Opens manual entry with this ISBN filled in. */
  isbn?: string;
  /** Searches for this title. */
  title?: string;
  /** Looks this ISBN up. */
  lookupIsbn?: string;
  /** Opens manual entry with this title filled in, which may be empty. */
  byHand?: string;
  /** Called with the confirmation for every book added. */
  onAdded?: (message: string) => void;
}) {
  const { t } = useTranslation("books");
  /** Something was typed: closing the dialog asks before it is lost. */
  const [typed, setTyped] = useState(false);
  const change = (next: boolean) => {
    if (!next) setTyped(false);
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        title={t("add.title")}
        layout="screen"
        dirty={typed}
        returnFocus={addBookControl}
        className="max-w-[640px]"
      >
        <div onInput={() => setTyped(true)} className="contents">
          <AddBook
            own={own}
            start={start}
            isbn={isbn}
            title={title}
            lookupIsbn={lookupIsbn}
            byHand={byHand}
            onAdded={onAdded}
            onDone={() => change(false)}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AddBook({
  own,
  start,
  isbn,
  title,
  lookupIsbn,
  byHand,
  onAdded,
  onDone,
}: {
  own?: OwnershipKind;
  start?: boolean;
  isbn?: string;
  title?: string;
  lookupIsbn?: string;
  byHand?: string;
  onAdded?: (message: string) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation("books");
  const { t: tAudiobooks } = useTranslation("audiobooks");
  const { data: session } = useQuery(sessionQuery);
  const [tab, setTab] = useState<Tab>(
    isbn || byHand !== undefined ? "manual" : "search",
  );
  const [searchKey, setSearchKey] = useState(0);
  /** The search result to confirm, which takes the place of the tabs. */
  const [chosen, setChosen] = useState<Candidate>();
  /** Manual entry holds a result that was "Not the right book?". */
  const rejected = useRef(false);
  /** Remounts the upload tab, so its file input forgets the file before. */
  const [uploadKey, setUploadKey] = useState(0);
  const [manual, setManual] = useState<{
    key: number;
    values: Partial<BookPayload>;
    coverPreview?: string;
    /** An own image chosen for the lookup's result. */
    cover?: File;
  }>(() => ({
    key: 0,
    values: isbn ? { isbns: [isbn] } : byHand ? { title: byHand } : {},
  }));
  const [picked, setPicked] = useState<{
    candidate: Candidate;
    cover: NonNullable<CandidateCover["picked"]>;
  }>();
  /** The book being confirmed goes to one the library has. */
  const [attaching, setAttaching] = useState(false);
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach(URL.revokeObjectURL), []);
  const pickCover = async (
    candidate: Candidate,
    cover: PickedCover | undefined,
  ) => {
    if (!cover) return setPicked(undefined);
    if ("url" in cover) return setPicked({ candidate, cover });
    const previewUrl = await coverPreview(cover.file);
    if (!previewUrl) return;
    previews.current.push(previewUrl);
    setPicked({ candidate, cover: { file: cover.file, previewUrl } });
  };
  const coverOf = (candidate: Candidate): CandidateCover => ({
    picked: picked?.candidate === candidate ? picked.cover : undefined,
    canPick: !attaching,
    onPick: (cover) => void pickCover(candidate, cover),
  });
  /** The payload and own image with the chosen cover in the lookup's place. */
  const withCover = (candidate: Candidate, payload: BookPayload) => {
    const { picked: chosenCover, canPick } = coverOf(candidate);
    if (!canPick || !chosenCover) return { payload, preview: undefined };
    return "file" in chosenCover
      ? {
          payload: { ...payload, coverUrl: undefined },
          file: chosenCover.file,
          preview: chosenCover.previewUrl,
        }
      : {
          payload: { ...payload, coverUrl: chosenCover.url },
          preview: chosenCover.previewUrl,
        };
  };
  /** An e-book or audiobook the book is added with, instead of an ownership. */
  const [file, setFile] = useState<Staged>();
  const fileRef = useRef(file);
  fileRef.current = file;
  /** Takes another file, or none; the one before is thrown away. */
  const replaceFile = (next: Staged | undefined) => {
    dropFile(fileRef.current);
    setFile(next);
  };
  useEffect(() => () => dropFile(fileRef.current), []);
  const [intent, setIntent] = useState<Intent>("add");
  const [added, setAdded] = useState<string>();
  const toast = useToast();
  const navigate = useNavigate();

  /** Clears the form and the file, and stays on the tab in use. */
  const startNext = () => {
    flow.reset();
    replaceFile(undefined);
    setSearchKey((key) => key + 1);
    setChosen(undefined);
    setPicked(undefined);
    rejected.current = false;
    setManual((m) => ({ key: m.key + 1, values: {} }));
    setUploadKey((key) => key + 1);
  };

  const flow = useAddBook({
    own,
    file,
    start,
    onAdded: ({ bookId, title, statusKept, coverFailed, message }) => {
      onAdded?.(message);
      replaceFile(undefined);
      if (intent === "add") {
        toast({
          message:
            statusKept || coverFailed ? message : t("add.toast", { title }),
          actions: [
            {
              label: t("add.open"),
              onClick: () =>
                void navigate({ to: "/books/$bookId", params: { bookId } }),
            },
          ],
        });
        return onDone();
      }
      setAdded(message);
      startNext();
    },
  });
  const skip = () => (intent === "add" ? onDone() : startNext());
  const pending = flow.isPending ? intent : undefined;

  const createBook = (
    payload: BookPayload,
    cover: File | null,
    next: Intent,
  ) => {
    setIntent(next);
    setAdded(undefined);
    flow.create(payload, cover);
  };
  const addToMatch = (
    match: BookMatch,
    isbn13: string | null,
    next: Intent,
  ) => {
    setIntent(next);
    setAdded(undefined);
    flow.addToMatch(match, isbn13);
  };

  const fillManual = (
    values: Partial<BookPayload>,
    coverPreview?: string,
    cover?: File,
  ) => {
    rejected.current = false;
    setManual((m) => ({ key: m.key + 1, values, coverPreview, cover }));
  };
  const openManual = (...args: Parameters<typeof fillManual>) => {
    fillManual(...args);
    setTab("manual");
  };
  /** The EPUB's own cover is used when the book is added without a URL. */
  const fromEbook = (candidate: Candidate): BookPayload => ({
    ...fromCandidate(candidate),
    coverUrl:
      file?.kind === "ebook" && file.coverUrl
        ? undefined
        : (candidate.coverUrl ?? undefined),
  });
  const fromAudiobook = ({ candidate }: StagedAudiobook): BookPayload => ({
    title: candidate.title,
    subtitle: candidate.subtitle,
    authors: candidate.authors,
    narrators: candidate.narrators,
    description: candidate.description,
    pageCount: null,
    publishedYear: candidate.publishedYear,
    language: candidate.language,
    genreId: candidate.genreId,
    // As the import folder's audiobooks, it may bring a new series.
    series:
      candidate.series &&
      (candidate.series.id
        ? { id: candidate.series.id }
        : { name: candidate.series.name }),
    seriesPosition: candidate.series?.position ?? null,
    isbns: candidate.isbn13 ? [candidate.isbn13] : [],
  });

  const renderCandidateActions = (
    matches: BookMatch[],
    isbn13: string | null,
    defaultGenreId: string | null,
    payload: BookPayload,
    candidate?: Candidate,
  ) => (
    <CandidateActions
      key={`${isbn13 ?? ""}:${payload.title}:${matches.map((m) => m.book.id).join(",")}`}
      matches={matches}
      isbn13={isbn13}
      defaultGenreId={defaultGenreId}
      payload={payload}
      file={file}
      onRemoveFile={() => replaceFile(undefined)}
      flow={flow}
      pending={pending}
      start={start}
      onCreate={(nextPayload, nextIntent) => {
        const chosenCover = candidate && withCover(candidate, nextPayload);
        createBook(
          chosenCover?.payload ?? nextPayload,
          chosenCover?.file ?? null,
          nextIntent,
        );
      }}
      onAttaching={setAttaching}
      onAddToMatch={addToMatch}
      onSkip={skip}
      onOpenBook={onDone}
    />
  );

  // At phone width the tabs share the row equally, under their short names.
  const tabClass =
    "h-10 cursor-pointer font-medium text-ink-muted text-sm data-[state=active]:font-semibold data-[state=active]:text-ink data-[state=active]:shadow-[inset_0_-2px_0_var(--color-accent)] max-sm:h-11 max-sm:px-0.5 max-sm:text-[13px] max-sm:leading-4";
  return (
    <Tabs.Root
      value={tab}
      onValueChange={(value) => {
        setChosen(undefined);
        setTab(value as Tab);
      }}
      className="flex flex-col gap-5"
    >
      <Tabs.List
        hidden={chosen !== undefined}
        className="flex gap-6 overflow-x-auto border-border border-b max-sm:grid max-sm:grid-cols-3 max-sm:gap-1"
      >
        <Tabs.Trigger value="search" className={tabClass}>
          {t("add.tabs.search")}
        </Tabs.Trigger>
        <Tabs.Trigger
          value="manual"
          aria-label={t("add.tabs.manual")}
          className={tabClass}
        >
          <span className="sm:hidden">{t("add.tabs.manualShort")}</span>
          <span className="max-sm:hidden">{t("add.tabs.manual")}</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="upload"
          aria-label={t("add.tabs.upload")}
          className={tabClass}
        >
          <span className="sm:hidden">{t("add.tabs.uploadShort")}</span>
          <span className="max-sm:hidden">{t("add.tabs.upload")}</span>
        </Tabs.Trigger>
      </Tabs.List>
      {added && (
        <p role="status" className="text-accent text-sm">
          {added}
        </p>
      )}
      <Tabs.Content value="search">
        <BookSearch
          key={searchKey}
          // "Add and enter next" starts with an empty field.
          initialQuery={searchKey === 0 ? (lookupIsbn ?? title) : undefined}
          onChoose={(candidate) => {
            flow.reset();
            flow.prefillFormat(candidate);
            setChosen(candidate);
          }}
          onNewSearch={() => {
            if (rejected.current) fillManual({});
          }}
          onManual={(entered) => {
            // What was "not the right book" is there to be corrected.
            if (rejected.current) return setTab("manual");
            flow.prefillFormat(null);
            openManual(entered ? { isbns: [entered] } : {});
          }}
        >
          {chosen && (
            <>
              <CandidateCard
                candidate={chosen}
                cover={coverOf(chosen)}
                onNotRight={(candidate) => {
                  const { payload, preview, file } = withCover(
                    candidate,
                    fromCandidate(candidate),
                  );
                  setChosen(undefined);
                  fillManual(
                    payload,
                    preview ?? candidate.coverPreviewUrl ?? undefined,
                    file,
                  );
                  rejected.current = true;
                }}
              />
              {renderCandidateActions(
                chosen.matches,
                chosen.isbn13,
                chosen.genreId,
                fromCandidate(chosen),
                chosen,
              )}
            </>
          )}
        </BookSearch>
      </Tabs.Content>
      <Tabs.Content value="manual">
        <BookForm
          key={manual.key}
          id="add-book"
          initialValues={manual.values}
          coverUrl={manual.coverPreview ?? manual.values.coverUrl}
          withCover
          seriesSuggestion={manual.values.seriesSuggestion}
          onSubmit={({ sortAs: _, ...values }, chosenFile, nextIntent) => {
            const cover = chosenFile ?? manual.cover ?? null;
            // Empty only counts when there was something to clear.
            const narrators =
              values.narrators.length > 0 || manual.values.narrators
                ? values.narrators
                : undefined;
            createBook(
              {
                ...values,
                narrators,
                // A chosen image replaces the one the lookup found.
                coverUrl: cover ? undefined : manual.values.coverUrl,
                sources: manual.values.sources,
              },
              cover,
              intentOf(nextIntent),
            );
          }}
        >
          <OwnershipOrFile
            file={file}
            onRemoveFile={() => replaceFile(undefined)}
            flow={flow}
            startsReading={start}
            onOpenBook={onDone}
          />
          <CreateButtons pending={pending} />
        </BookForm>
      </Tabs.Content>
      <Tabs.Content value="upload">
        <EbookUpload
          key={uploadKey}
          staged={file?.kind === "ebook" ? file : undefined}
          onChoose={() => setAdded(undefined)}
          onStaged={(staged) => {
            flow.reset();
            replaceFile(staged);
          }}
          onNotRight={(candidate) => {
            const chosenCover = withCover(candidate, fromEbook(candidate));
            openManual(
              chosenCover.payload,
              chosenCover.preview ??
                (file?.kind === "ebook" ? file.coverUrl : undefined) ??
                candidate.coverPreviewUrl ??
                undefined,
              chosenCover.file,
            );
          }}
          onOpenBook={onDone}
          coverOf={coverOf}
        >
          {(candidate) =>
            renderCandidateActions(
              candidate.matches,
              candidate.isbn13,
              candidate.genreId,
              fromEbook(candidate),
              candidate,
            )
          }
        </EbookUpload>
        <section
          aria-labelledby="add-audiobook-title"
          className="mt-6 flex flex-col gap-4 border-border border-t pt-5"
        >
          <h3 id="add-audiobook-title" className="font-semibold text-base">
            {tAudiobooks("add.title")}
          </h3>
          <AddAudiobook
            key={uploadKey}
            onChoose={() => setAdded(undefined)}
            onStaged={(staged) => {
              flow.reset();
              replaceFile(staged);
            }}
            onOpenBook={onDone}
          >
            {session?.user.role === "admin" && (
              <p className="text-ink-muted text-sm">
                <Link to="/settings/import-audiobooks" onClick={onDone}>
                  {tAudiobooks("add.importMany")}
                </Link>
              </p>
            )}
          </AddAudiobook>
          {file?.kind === "audiobook" && (
            <>
              <StagedAudiobookCard
                staged={file}
                onNotRight={() => openManual(fromAudiobook(file))}
              />
              {renderCandidateActions(
                file.candidate.matches,
                file.candidate.isbn13,
                file.candidate.genreId,
                fromAudiobook(file),
              )}
            </>
          )}
        </section>
      </Tabs.Content>
    </Tabs.Root>
  );
}

/**
 * The match choice (when the library already has a matching book), genre
 * selector (when creating a new book), ownership or file details, and the
 * submit buttons for a lookup or upload candidate.
 */
function CandidateActions({
  matches,
  isbn13,
  defaultGenreId,
  payload,
  file,
  onRemoveFile,
  flow,
  pending,
  start,
  onCreate,
  onAddToMatch,
  onSkip,
  onOpenBook,
  onAttaching,
}: {
  matches: BookMatch[];
  isbn13: string | null;
  defaultGenreId: string | null;
  payload: BookPayload;
  file?: Staged;
  onRemoveFile: () => void;
  flow: AddBookFlow;
  pending?: Intent;
  start?: boolean;
  onCreate: (payload: BookPayload, intent: Intent) => void;
  onAddToMatch: (
    match: BookMatch,
    isbn13: string | null,
    intent: Intent,
  ) => void;
  onSkip: () => void;
  onOpenBook: () => void;
  onAttaching: (attaching: boolean) => void;
}) {
  const { t } = useTranslation("books");
  const { t: tAudiobooks } = useTranslation("audiobooks");
  const { t: tTranscripts } = useTranslation("transcripts");
  const format = useFormat();
  const choices = matchesToChoose(matches);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => choices[0]?.book.id ?? null,
  );
  const [genreId, setGenreId] = useState(defaultGenreId ?? "");
  const [series, setSeries] = useState<SeriesChoice | null>(payload.series);
  const [seriesPosition, setSeriesPosition] = useState<number | null>(
    payload.seriesPosition,
  );
  const selectedMatch =
    choices.find((match) => match.book.id === selectedId) ?? null;
  const attaching = selectedMatch !== null;
  useEffect(() => onAttaching(attaching), [attaching, onAttaching]);
  const isExactIsbn = isbnMatchOf(matches) !== null;
  const replacesFile =
    selectedMatch !== null &&
    file !== undefined &&
    replacesExistingFile(selectedMatch, planFileOf(file));
  const replaced = useQuery({
    ...bookQuery(selectedMatch?.book.id ?? ""),
    enabled: replacesFile,
  }).data?.files.find(
    (existing) => existing.format === (file && planFileOf(file).format),
  );
  const factsOf = ({
    format: fileFormat,
    size,
    tracks,
  }: {
    format?: string;
    size: number;
    tracks?: number | null;
  }) =>
    fileFormat === "audio" || (!fileFormat && tracks != null)
      ? t("upload.audiobookFacts", {
          tracks: tAudiobooks("file.tracks", { count: tracks ?? 0 }),
          size: format.fileSize(size),
        })
      : t("upload.fileFacts", {
          format: (fileFormat ?? "").toUpperCase(),
          size: format.fileSize(size),
        });
  const readingKept = start
    ? selectedMatch !== null && keepsStatus(selectedMatch.reading)
    : hasReadingUnchanged(selectedMatch, flow.ownership, file);
  const nothingToAdd =
    selectedMatch !== null &&
    readingKept &&
    !file &&
    flow.ownership.kind === "reading-list" &&
    extraIsbns(selectedMatch, isbn13) === null;

  const submitLabel = !selectedMatch
    ? t("add.submit")
    : replacesFile
      ? file?.kind === "audiobook"
        ? t("upload.replaceAudiobook")
        : t("upload.replaceEbook")
      : isExactIsbn
        ? !file &&
          flow.ownership.kind === "library" &&
          selectedMatch.copies.length > 0
          ? t("duplicate.addCopy")
          : t("duplicate.addToBook")
        : t("same.attach");

  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const nextIntent = intentOf(
          submitter?.getAttribute("value") ?? undefined,
        );
        if (selectedMatch) {
          onAddToMatch(selectedMatch, isbn13, nextIntent);
        } else {
          const { seriesSuggestion: _, ...rest } = payload;
          onCreate(
            {
              ...rest,
              genreId: genreId || null,
              series,
              seriesPosition: series ? seriesPosition : null,
            },
            nextIntent,
          );
        }
      }}
      className="flex flex-col gap-5"
    >
      {matches.length > 0 && (
        <MatchesChoice
          matches={matches}
          selectedId={selectedId}
          onSelect={setSelectedId}
          hasIsbn={isbn13 !== null}
          onOpenBook={onOpenBook}
        />
      )}
      {replacesFile && file && (
        <div
          role="alert"
          className="rounded-xl border border-danger px-3.5 py-3 text-danger text-sm leading-5"
        >
          <p className="font-semibold">
            {file.kind === "ebook"
              ? t("upload.replaceTitle", { format: file.format.toUpperCase() })
              : tAudiobooks("add.replaceTitle")}
          </p>
          <p className="mt-1">
            {file.kind === "ebook"
              ? t("upload.replaceText")
              : tAudiobooks("add.replaceText")}
          </p>
          {file.kind === "audiobook" && (
            <p className="mt-1">{tTranscripts("replaceAudiobook")}</p>
          )}
          {replaced && (
            <p className="mt-1">
              {t("upload.replaceDetail", {
                old: factsOf(replaced),
                new: factsOf(file),
              })}
            </p>
          )}
        </div>
      )}
      <OwnershipOrFile
        file={file}
        onRemoveFile={onRemoveFile}
        flow={flow}
        onOpenBook={onOpenBook}
        withFormat={selectedMatch !== null}
        startsReading={start && !readingKept}
      />
      {!selectedMatch && (
        <Details
          genreId={genreId}
          onGenreChange={setGenreId}
          series={series}
          seriesPosition={seriesPosition}
          seriesSuggestion={payload.seriesSuggestion}
          onSeriesChange={setSeries}
          onSeriesPositionChange={setSeriesPosition}
          format={
            !file && flow.ownership.kind === "library"
              ? flow.ownership.format
              : null
          }
          onFormatChange={(value) =>
            flow.setOwnership({ ...flow.ownership, format: value })
          }
        />
      )}
      {readingKept && (
        <p className="text-ink-muted text-sm">
          {t("duplicate.readingUnchanged")}
        </p>
      )}
      {selectedMatch ? (
        <DialogFooter className="mt-2">
          <Button
            type="submit"
            value="add"
            disabled={nothingToAdd}
            pending={flow.isPending}
          >
            {submitLabel}
          </Button>
          <Button variant="secondary" onClick={onSkip}>
            {t("duplicate.skip")}
          </Button>
        </DialogFooter>
      ) : (
        <CreateButtons pending={pending} />
      )}
    </form>
  );
}

/** What can be left as it is, folded away under a line saying what is set. */
function Details({
  genreId,
  onGenreChange,
  series,
  seriesPosition,
  seriesSuggestion,
  onSeriesChange,
  onSeriesPositionChange,
  format,
  onFormatChange,
}: {
  genreId: string;
  onGenreChange: (genreId: string) => void;
  series: SeriesChoice | null;
  seriesPosition: number | null;
  seriesSuggestion: BookPayload["seriesSuggestion"];
  onSeriesChange: (series: SeriesChoice | null) => void;
  onSeriesPositionChange: (position: number | null) => void;
  /** The new copy's format; null when no copy is added. */
  format: string | null;
  onFormatChange: (format: string) => void;
}) {
  const { t } = useTranslation("books");
  const genres = useSortedGenres();
  const { data: allSeries } = useQuery(seriesQuery);
  const seriesName =
    series &&
    ("name" in series
      ? series.name
      : allSeries?.find((known) => known.id === series.id)?.name);
  const chosenFormat = copyFormat(format ?? "");
  const summary = [
    genres.find((genre) => genre.id === genreId)?.label,
    seriesName &&
      (seriesPosition !== null
        ? `${seriesName} #${seriesPosition}`
        : seriesName),
    chosenFormat && t(`copies.formats.${chosenFormat}`),
  ].filter(Boolean);

  return (
    // A suggested series is there to be taken, so it is not folded away.
    <details
      open={Boolean(seriesSuggestion)}
      className="group border-border border-y"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden">
        <span className="font-semibold">{t("add.details")}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-ink-muted">
          <span className="truncate">
            {summary.length > 0 ? summary.join(" · ") : t("add.noneSet")}
          </span>
          <ChevronDown
            aria-hidden
            size={16}
            className="shrink-0 group-open:rotate-180"
          />
        </span>
      </summary>
      <div className="flex flex-col gap-4 pt-1 pb-4">
        <GenreSelect value={genreId} onChange={onGenreChange} />
        <SeriesField
          value={series}
          position={seriesPosition}
          suggestion={seriesSuggestion}
          onChange={onSeriesChange}
          onPositionChange={onSeriesPositionChange}
        />
        {format !== null && (
          <CopyFormatPills value={format} onChange={onFormatChange} />
        )}
      </div>
    </details>
  );
}

function OwnershipOrFile({
  file,
  onRemoveFile,
  flow,
  onOpenBook,
  withFormat = true,
  startsReading,
}: {
  withFormat?: boolean;
  startsReading?: boolean;
  file?: Staged;
  onRemoveFile: () => void;
  flow: AddBookFlow;
  onOpenBook: () => void;
}) {
  const { t } = useTranslation("books");
  const { t: tAudiobooks } = useTranslation("audiobooks");
  const bookErrorMessage = useBookErrorMessage();
  const format = useFormat();
  const otherBookId =
    flow.error instanceof ApiError && flow.error.code === "isbn_taken"
      ? String(flow.error.details.bookId)
      : undefined;

  return (
    <>
      {file ? (
        <p className="flex flex-wrap items-center gap-x-3 text-sm">
          {file.kind === "ebook"
            ? t("upload.withFile", {
                name: file.name,
                size: format.fileSize(file.size),
              })
            : tAudiobooks("add.withAudiobook", {
                name: file.candidate.title || file.name,
                length: format.length(file.duration),
              })}
          <button
            type="button"
            onClick={onRemoveFile}
            className="cursor-pointer text-accent underline hover:text-accent-hover"
          >
            {file.kind === "ebook"
              ? t("upload.removeFile")
              : tAudiobooks("add.leaveOut")}
          </button>
        </p>
      ) : (
        <OwnershipFieldset
          newPlace={flow.newPlace}
          value={flow.ownership}
          onChange={flow.setOwnership}
          startsReading={startsReading}
        />
      )}
      {startsReading && (
        <p className="text-ink-muted text-sm">{t("add.startsReading")}</p>
      )}
      {withFormat && !file && flow.ownership.kind === "library" && (
        <CopyFormatPills
          value={flow.ownership.format}
          onChange={(format) =>
            flow.setOwnership({ ...flow.ownership, format })
          }
        />
      )}
      {flow.personMissing && <FormError>{t("add.choosePerson")}</FormError>}
      <FormError>
        {flow.error ? bookErrorMessage(flow.error) : undefined}
        {otherBookId && (
          <>
            {" "}
            <Link
              to="/books/$bookId"
              params={{ bookId: otherBookId }}
              onClick={onOpenBook}
            >
              {t("edit.openOther")}
            </Link>
          </>
        )}
      </FormError>
    </>
  );
}

/** `pending` is what the button said that is adding the book now. */
function CreateButtons({ pending }: { pending?: Intent }) {
  const { t } = useTranslation("books");
  return (
    <DialogFooter className="mt-2">
      {/* "Add" stays first so that Enter still adds without going on. */}
      <Button
        type="submit"
        value="add"
        variant="secondary"
        pending={pending === "add"}
        blocked={pending !== undefined}
      >
        {t("add.submit")}
      </Button>
      <Button
        type="submit"
        value="next"
        pending={pending === "next"}
        blocked={pending !== undefined}
        className="order-first"
      >
        {t("add.submitNext")}
      </Button>
    </DialogFooter>
  );
}
