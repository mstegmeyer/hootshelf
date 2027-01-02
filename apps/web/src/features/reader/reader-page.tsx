import {
  type Chapter,
  certainChapterAt,
  epubLocator,
  type HighlightColour,
  highlightColours,
  highlightTints,
  isAtEnd,
  isOnPage,
  markPlace,
  type PositionMark,
  pageAt,
  pageQuote,
  parseEpubPlace,
  percentAt,
  planSelection,
  type Quote,
  startFractionFromProgress,
  todayIso,
} from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  List,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Type,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { Segmented } from "../../components/ui/segmented";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { queryKeys } from "../../lib/query-keys";
import { EdgeColor } from "../../lib/room";
import { useErrorMessage } from "../../lib/use-error-message";
import { MarkList } from "../marks/mark-list";
import type { Mark } from "../marks/marks";
import { NoteField } from "../marks/note-field";
import { marksQuery } from "../marks/queries";
import { useMarkActions } from "../marks/use-mark-actions";
import { myReadingQuery, refreshReading } from "../reading/queries";
import { StartBar, useStartReading } from "../reading/start-bar";
import {
  entryIdFor,
  ignoreUnlessUnauthorized,
  shouldLogProgress,
} from "../reading/tracking";
import { useFinish } from "../reading/use-finish";
import type { BookHit } from "./book-search";
import { readerContentsId } from "./contents-id";
import {
  type Box,
  FoliateEngine,
  type FoliateHandle,
  isFindKey,
  type ReaderPlace,
  type Selected,
} from "./foliate-engine";
import { HighlightPopover } from "./highlight-popover";
import { PageSlider } from "./page-slider";
import { fileInfoQuery, positionQuery } from "./queries";
import { SearchPanel } from "./search-panel";
import {
  appDefaultReaderTheme,
  normalizeTextSize,
  parseReaderSettings,
  type ReaderSettings,
  type ReaderTheme,
  type ReaderTypeface,
  readerPalettes,
  readerThemes,
  readerTypefaces,
  settingsKey,
  textSizes,
} from "./settings";
import { sliderScale } from "./slider-scale";
import { useBookSearch } from "./use-book-search";
import { useFinishOffer } from "./use-finish-offer";

const saveDebounceMs = 600;
const progressDebounceMs = 1200;
/** Leaving the page would cancel a save without this, also one the timer has just sent. */
const lasting = { init: { keepalive: true } };

type Panel = "contents" | "appearance" | null;

/** Below this the search covers the page instead of standing beside it. */
const narrow = "(max-width: 767px)";
const noHits: BookHit[] = [];

/** A page as the reader can go back to it. */
type Spot = {
  href: string;
  quote: Quote;
  progression: number;
  start: number;
};

const colourKey = "reader.highlightColour";

/** The colour chosen last, which "Add note" takes. */
const lastColour = (): HighlightColour => {
  const stored = localStorage.getItem(colourKey);
  return highlightColours.find((colour) => colour === stored) ?? "yellow";
};

/** What floats over the page: the choices for a selection or a highlight. */
type Popover =
  | { kind: "selection"; selected: Selected }
  | { kind: "highlight"; id: string; box: Box; noting?: boolean }
  | { kind: "bookmark"; id: string };

const noQuote: Quote = { before: "", highlight: "", after: "" };

const spotOf = (place: ReaderPlace): Spot => ({
  href: place.href,
  quote: pageQuote(place.text, place.from, place.to)?.quote ?? noQuote,
  progression: place.progression,
  start: place.start,
});

const sameScreen = (
  a: Pick<Spot, "href" | "progression"> | null,
  b: Pick<Spot, "href" | "progression">,
) => a?.href === b.href && a.progression === b.progression;

export function ReaderPage() {
  const { t } = useTranslation(["reader", "common", "marks", "reading"]);
  const { fileId } = useParams({ from: "/_app/read/$fileId" });
  const { mark: openMark } = useSearch({ from: "/_app/read/$fileId" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const infoQuery = useQuery(fileInfoQuery(fileId));
  const posQuery = useQuery({
    ...positionQuery(fileId),
    staleTime: 0,
  });
  const bookId = infoQuery.data?.bookId;
  const readingQuery = useQuery({
    ...myReadingQuery(bookId ?? ""),
    enabled: Boolean(bookId),
    staleTime: 0,
  });

  useDocumentTitle(infoQuery.data?.title);

  const marks = useQuery({
    ...marksQuery(bookId ?? ""),
    enabled: Boolean(bookId),
  });
  const epubMarks = (marks.data ?? []).filter((m) => m.format === "epub");
  const [popover, setPopover] = useState<Popover | null>(null);
  const markActions = useMarkActions((mark) =>
    setPopover({ kind: "bookmark", id: mark.id }),
  );
  const toast = useToast();
  const [tab, setTab] = useState<"contents" | "bookmarks">("contents");
  const popoverRef = useRef<HTMLDivElement>(null);
  const [docked] = useState(
    () => window.matchMedia("(pointer: coarse)").matches,
  );

  const [settings, setSettings] = useState<ReaderSettings>(() =>
    parseReaderSettings(
      localStorage.getItem(settingsKey),
      appDefaultReaderTheme(),
    ),
  );
  const updateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => {
      const next: ReaderSettings = {
        ...prev,
        ...patch,
        textSize: normalizeTextSize(patch.textSize ?? prev.textSize),
      };
      try {
        localStorage.setItem(settingsKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota / private-mode errors.
      }
      return next;
    });
  }, []);

  const palette = readerPalettes[settings.theme];
  const paint = useMemo(
    () => ({
      tints: highlightTints[settings.theme],
      accent: readerPalettes[settings.theme].accent,
      ink: readerPalettes[settings.theme].ink,
      paper: readerPalettes[settings.theme].page,
      dark: readerPalettes[settings.theme].colorScheme === "dark",
    }),
    [settings.theme],
  );
  const highlights = useMemo(
    () =>
      (marks.data ?? []).flatMap((mark) => {
        const place =
          mark.kind === "highlight" && mark.found
            ? parseEpubPlace(mark.locator)
            : null;
        return place && mark.colour
          ? [
              {
                id: mark.id,
                href: place.href,
                quote: place.text,
                colour: mark.colour,
                noted: Boolean(mark.note),
              },
            ]
          : [];
      }),
    [marks.data],
  );
  const engineRef = useRef<FoliateHandle>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [files, setFiles] = useState<PositionMark[]>([]);
  const [place, setPlace] = useState<ReaderPlace | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const searchButton = useRef<HTMLButtonElement>(null);
  const find = useCallback(
    (query: string) => engineRef.current?.search(query) ?? null,
    [],
  );
  const { search, run, choose } = useBookSearch(find);
  // Where the search closes on choosing a hit, that hit stays marked until the
  // page is turned, as in the phone app.
  const [pinned, setPinned] = useState<BookHit | null>(null);
  const markedHits = useMemo(() => {
    if (searchOpen) return search?.hits ?? noHits;
    return pinned ? [pinned] : noHits;
  }, [searchOpen, search?.hits, pinned]);

  const opened = place !== null;
  const openSearch = useCallback(() => {
    if (!opened) return;
    setPopover(null);
    setPanel(null);
    setPinned(null);
    setSearchOpen(true);
    setFocusRequest((request) => request + 1);
  }, [opened]);
  const closeSearch = () => {
    setSearchOpen(false);
    searchButton.current?.focus();
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isFindKey(event)) return;
      event.preventDefault();
      openSearch();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openSearch]);

  const readingStatus = readingQuery.data?.current?.status;
  const pageCount = infoQuery.data?.pageCount ?? null;

  // Debounced position + progress persistence with flush on pagehide/unmount.
  const pendingPosition = useRef<{ locator: string; fraction: number } | null>(
    null,
  );
  const pendingPage = useRef<number | null>(null);
  const lastLoggedPage = useRef<number | null>(null);
  const positionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const progressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const latestMeta = useRef({ bookId, pageCount, readingStatus });
  latestMeta.current = { bookId, pageCount, readingStatus };

  const flushPosition = useCallback(() => {
    clearTimeout(positionTimer.current);
    positionTimer.current = undefined;
    const toSave = pendingPosition.current;
    if (!toSave) return;
    pendingPosition.current = null;
    void unwrap(
      api.reading.positions[":fileId"].$put(
        {
          param: { fileId },
          json: {
            locator: toSave.locator,
            fraction: toSave.fraction,
            reachedAt: Date.now(),
          },
        },
        lasting,
      ),
    )
      .then((saved) => {
        queryClient.setQueryData(queryKeys.reading.position(fileId), saved);
      })
      .catch(ignoreUnlessUnauthorized);
  }, [fileId, queryClient]);

  const flushProgress = useCallback(
    (leaving = false) => {
      clearTimeout(progressTimer.current);
      progressTimer.current = undefined;
      const { bookId: currentBookId, readingStatus: status } =
        latestMeta.current;
      const page = pendingPage.current;
      if (
        !currentBookId ||
        !shouldLogProgress(status, page, lastLoggedPage.current) ||
        page === null
      ) {
        return;
      }
      pendingPage.current = null;
      lastLoggedPage.current = page;
      const today = todayIso();
      const id = entryIdFor(localStorage, "readerEntry", currentBookId, today);
      void unwrap(
        api.reading.books[":bookId"].progress.$post(
          {
            param: { bookId: currentBookId },
            json: { date: today, page, id, automatic: true },
          },
          lasting,
        ),
      )
        .then(() => {
          if (!leaving) return refreshReading(queryClient);
        })
        .catch(ignoreUnlessUnauthorized);
    },
    [queryClient],
  );

  useEffect(() => {
    const onHide = () => {
      flushPosition();
      flushProgress(true);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      flushPosition();
      flushProgress(true);
    };
  }, [flushPosition, flushProgress]);

  // Where "Back to page" leads after a jump, until the next page turn.
  const [back, setBack] = useState<Spot | null>(null);
  const landed = useRef<ReaderPlace | null>(null);
  const shownPlace = useRef<ReaderPlace | null>(null);
  // A jump logs no progress until a page turn.
  const jumping = useRef(false);
  const jumps = useRef(0);
  // Where the jumps under way started, so a second one leads back there too.
  const origin = useRef<Spot | null>(null);
  // What the slider was set to, which the screen it landed on may begin before.
  const [aim, setAim] = useState<number | null>(null);

  const handleRelocate = useCallback(
    (next: ReaderPlace) => {
      setPlace(next);
      shownPlace.current = next;
      if (next.moved) setPopover(null);
      if (
        next.moved &&
        landed.current !== null &&
        !sameScreen(landed.current, next)
      ) {
        landed.current = null;
        setBack(null);
        setAim(null);
        setPinned(null);
      }
      if (!next.moved) return;

      pendingPosition.current = {
        locator: next.locator,
        fraction: next.start,
      };
      clearTimeout(positionTimer.current);
      positionTimer.current = setTimeout(flushPosition, saveDebounceMs);

      if (jumping.current || sameScreen(landed.current, next)) return;

      const { pageCount: count, readingStatus: status } = latestMeta.current;
      if (status === "reading" && count !== null && count > 0) {
        const page = pageAt(next.start, count);
        if (shouldLogProgress(status, page, lastLoggedPage.current)) {
          pendingPage.current = page;
          clearTimeout(progressTimer.current);
          progressTimer.current = setTimeout(
            () => flushProgress(false),
            progressDebounceMs,
          );
        }
      }
    },
    [flushPosition, flushProgress],
  );

  const jump = useCallback(
    async (go: (engine: FoliateHandle) => Promise<void>) => {
      const engine = engineRef.current;
      if (!engine || !place) return;
      const from = origin.current ?? back ?? spotOf(place);
      const mine = ++jumps.current;
      origin.current = from;
      jumping.current = true;
      landed.current = null;
      setAim(null);
      setPinned(null);
      try {
        await go(engine);
      } finally {
        if (mine === jumps.current) {
          jumping.current = false;
          origin.current = null;
        }
      }
      if (mine !== jumps.current) return;
      landed.current = shownPlace.current;
      // Nothing to lead back to from the page it would lead to.
      setBack(sameScreen(shownPlace.current, from) ? null : from);
    },
    [place, back],
  );

  const jumpToMark = useCallback(
    (mark: Mark) => {
      const at = markPlace(mark);
      if (at?.format !== "epub") return;
      void jump((engine) =>
        engine.goToPlace(at.href, at.text, at.locations.progression),
      );
    },
    [jump],
  );

  const returnToSpot = async () => {
    if (!back) return;
    landed.current = null;
    setBack(null);
    setAim(null);
    setPinned(null);
    jumping.current = true;
    try {
      await engineRef.current?.goToPlace(
        back.href,
        back.quote,
        back.progression,
      );
    } finally {
      jumping.current = false;
    }
  };

  // Held here and not in the button, which is gone before the start has succeeded.
  const start = useStartReading(bookId ?? "");
  const startsAgain = readingStatus === "read" || readingStatus === "abandoned";
  const pressedStart = useRef(false);
  const contentsButton = useRef<HTMLButtonElement>(null);
  const bookmarkButton = useRef<HTMLButtonElement>(null);
  const bookmarkCard = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (startsAgain || !pressedStart.current) return;
    pressedStart.current = false;
    // The pressed button has gone with the focus.
    if (document.activeElement === document.body) {
      contentsButton.current?.focus();
    }
  }, [startsAgain]);
  const startAgain = () => {
    pressedStart.current = true;
    const finished = readingStatus === "read";
    start.mutate(undefined, {
      onSuccess: () => {
        if (finished) void jump((engine) => engine.goToFraction(0));
      },
    });
  };

  const current = readingQuery.data?.current;
  const offer = useFinishOffer(
    bookId,
    current ?? null,
    place !== null && isAtEnd(place),
  );
  const finish = useFinish();
  const errorMessage = useErrorMessage();
  const finishBook = (title: string) => {
    if (!bookId || !current) return;
    // Finishing logs the last page itself.
    clearTimeout(progressTimer.current);
    pendingPage.current = null;
    flushPosition();
    finish.mutate(
      { book: { id: bookId, title }, before: current },
      {
        onError: (error) =>
          toast({ message: errorMessage(error), tone: "error" }),
      },
    );
  };

  const chooseHit = (hit: BookHit) => {
    choose(hit);
    setPopover(null);
    const covering = window.matchMedia(narrow).matches;
    if (covering) closeSearch();
    void jump((engine) => engine.goToHit(hit));
    if (covering) setPinned(hit);
  };

  const slideTo = (value: number) => {
    const { fractionOf } = sliderScale(pageCount);
    void jump((engine) => engine.goToFraction(fractionOf(value)));
    setAim(value);
  };

  // A bookmark chosen on the book's page: the reader opens where reading was
  // and goes there, which leaves the way back.
  const marked = marks.data?.find((mark) => mark.id === openMark);
  const jumpedTo = useRef<string | null>(null);
  useEffect(() => {
    // The jump turns the page before the address has lost the mark.
    if (!marked || !place || jumpedTo.current === marked.id) return;
    jumpedTo.current = marked.id;
    jumpToMark(marked);
    void navigate({
      to: "/read/$fileId",
      params: { fileId },
      search: {},
      replace: true,
    });
  }, [marked, place, jumpToMark, navigate, fileId]);

  const goBack = () => {
    flushPosition();
    flushProgress(true);
    if (bookId) {
      void navigate({ to: "/books/$bookId", params: { bookId } });
    } else {
      void navigate({ to: "/library" });
    }
  };

  if (infoQuery.isError && !infoQuery.data) {
    const notFound =
      infoQuery.error instanceof ApiError && infoQuery.error.status === 404;
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ground p-6 text-ink">
        {notFound ? (
          <p className="text-base">{t("cannotOpen")}</p>
        ) : (
          <QueryError
            error={infoQuery.error}
            onRetry={() => void infoQuery.refetch()}
          />
        )}
        <Button variant="secondary" onClick={goBack}>
          {t("back")}
        </Button>
      </div>
    );
  }

  const info = infoQuery.data;
  // Without a stored place the book opens at the page last logged instead, so
  // then the reading status has to have loaded too.
  const needsReading = posQuery.data === null;
  const placeError =
    posQuery.data === undefined
      ? posQuery.error
      : needsReading && readingQuery.data === undefined
        ? readingQuery.error
        : null;
  // Known from before is not enough: the person may have read on elsewhere since.
  const readyToOpen = Boolean(
    info &&
      readingQuery.isFetched &&
      posQuery.isFetchedAfterMount &&
      posQuery.data !== undefined &&
      (!needsReading ||
        (readingQuery.isFetchedAfterMount && readingQuery.data !== undefined)),
  );

  if (info?.isProtected) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center"
        style={{ backgroundColor: palette.page, color: palette.ink }}
      >
        <EdgeColor color={palette.page} />
        <p className="max-w-md text-base">{t("protected")}</p>
        <Button variant="secondary" onClick={goBack}>
          {t("back")}
        </Button>
      </div>
    );
  }

  if (
    engineFailed ||
    (info && (info.format !== "epub" || info.missing || !info.url))
  ) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center"
        style={{ backgroundColor: palette.page, color: palette.ink }}
      >
        <EdgeColor color={palette.page} />
        <p className="max-w-md text-base">{t("cannotOpen")}</p>
        <Button variant="secondary" onClick={goBack}>
          {t("back")}
        </Button>
      </div>
    );
  }

  if (info && placeError) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ground p-6 text-ink">
        <QueryError
          error={placeError}
          onRetry={() => {
            void posQuery.refetch();
            void readingQuery.refetch();
          }}
        />
        <Button variant="secondary" onClick={goBack}>
          {t("back")}
        </Button>
      </div>
    );
  }

  const savedPosition = posQuery.data
    ? { locator: posQuery.data.locator, fraction: posQuery.data.fraction }
    : null;
  const fallbackFraction = savedPosition
    ? null
    : startFractionFromProgress(
        readingQuery.data?.current?.page ?? null,
        pageCount,
      );

  const activeChapterIndex = place?.chapter ?? null;
  const activeChapter =
    activeChapterIndex !== null ? chapters[activeChapterIndex] : null;

  const bookmarked =
    place &&
    epubMarks.find((mark) => mark.kind === "bookmark" && isOnPage(mark, place));

  const toggleBookmark = () => {
    if (!place || !bookId) return;
    if (bookmarked) return markActions.remove(bookmarked);
    const { href, text, from, to, share, progression } = place;
    const passage = pageQuote(text, from, to);
    markActions.add({
      bookId,
      format: "epub",
      locator: epubLocator(files, {
        href,
        title: certainChapterAt(chapters, place.start),
        ...(passage
          ? { share: passage.start / text.length, quote: passage.quote }
          : { share, progression, quote: noQuote }),
      }),
      time: null,
      duration: null,
    });
  };

  const onSelect = (selected: Selected | null) => {
    setPopover((shown) =>
      selected
        ? { kind: "selection", selected }
        : shown?.kind === "selection"
          ? null
          : shown,
    );
  };

  /** Saves the selection in a colour, then opens the note when asked. */
  const highlightSelection = (
    selected: Selected,
    colour: HighlightColour,
    withNote: boolean,
  ) => {
    setPopover(null);
    engineRef.current?.clearSelection();
    if (!place || !bookId) return;
    const plan = planSelection(epubMarks, selected, colour, {
      chapter: selected.chapter,
      files,
    });
    if (!plan) return;
    if (plan.kind === "tooLong") {
      toast({
        message: t(
          plan.what === "notes" ? "marks:notesTooLong" : "marks:tooLong",
        ),
      });
      return;
    }
    const writeNote = (id: string) =>
      setPopover({ kind: "highlight", id, box: selected.box, noting: true });
    if (plan.kind === "same") {
      if (withNote) writeNote(plan.mark.id);
      else if (plan.mark.colour !== colour) {
        void markActions.recolour({ ...plan.mark, colour });
      }
      return;
    }
    const added = markActions.highlight(
      {
        bookId,
        colour: plan.colour,
        note: plan.note,
        locator: plan.locator,
      },
      plan.replaced,
    );
    if (withNote) writeNote(added.id);
  };

  const tapped =
    popover?.kind === "highlight"
      ? epubMarks.find((mark) => mark.id === popover.id)
      : undefined;

  const bookmarkNoted =
    popover?.kind === "bookmark"
      ? epubMarks.find((mark) => mark.id === popover.id)
      : undefined;

  const chooseColour = (colour: HighlightColour) => {
    try {
      localStorage.setItem(colourKey, colour);
    } catch {
      // Ignore storage quota / private-mode errors.
    }
    if (popover?.kind === "selection") {
      highlightSelection(popover.selected, colour, false);
    } else if (tapped) {
      void markActions.recolour({ ...tapped, colour });
    }
  };

  const focusPopover = () => {
    const first = popoverRef.current?.querySelector("button");
    if (popover?.kind !== "selection" || !first) return false;
    first.focus();
    return true;
  };

  const progressLabel =
    place === null
      ? ""
      : pageCount !== null && pageCount > 0
        ? t("pageLine", {
            page: pageAt(place.start, pageCount),
            count: pageCount,
          })
        : t("percent", { percent: percentAt(place.start) });

  return (
    <div
      className="flex h-dvh flex-col overflow-hidden select-none"
      style={{ backgroundColor: palette.page, color: palette.ink }}
    >
      <EdgeColor color={palette.surface} />
      {/* Top bar */}
      <header
        className="flex h-13 shrink-0 items-center justify-between gap-2 border-b px-3 md:px-5"
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.border,
          color: palette.ink,
        }}
      >
        <button
          type="button"
          onClick={goBack}
          aria-label={t("back")}
          className="flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 font-medium text-sm transition-opacity hover:opacity-75"
        >
          <ChevronLeft aria-hidden size={20} />
          <span className="max-sm:hidden">{t("back")}</span>
        </button>

        <h1 className="min-w-0 truncate text-center font-serif font-semibold text-base">
          {info?.title ?? ""}
        </h1>

        <div className="flex shrink-0 items-center gap-1">
          <button
            ref={bookmarkButton}
            type="button"
            onClick={toggleBookmark}
            disabled={!place || !marks.data}
            aria-pressed={Boolean(bookmarked)}
            aria-label={
              bookmarked ? t("marks:removeBookmark") : t("marks:bookmarkPage")
            }
            title={
              bookmarked ? t("marks:removeBookmark") : t("marks:bookmarkPage")
            }
            className="flex size-9 cursor-pointer items-center justify-center rounded-lg transition-opacity hover:opacity-75"
          >
            <Bookmark
              aria-hidden
              size={20}
              fill={bookmarked ? "currentColor" : "none"}
            />
          </button>
          <button
            ref={contentsButton}
            id={readerContentsId}
            type="button"
            onClick={() => {
              setPopover(null);
              setPanel("contents");
            }}
            aria-label={t("contents")}
            title={t("contents")}
            className="flex size-9 cursor-pointer items-center justify-center rounded-lg transition-opacity hover:opacity-75"
          >
            <List aria-hidden size={20} />
          </button>
          <button
            ref={searchButton}
            type="button"
            onClick={() => (searchOpen ? closeSearch() : openSearch())}
            disabled={!place}
            aria-expanded={searchOpen}
            aria-label={t("search")}
            title={t("search")}
            className="flex size-9 cursor-pointer items-center justify-center rounded-lg transition-opacity hover:opacity-75"
          >
            <Search aria-hidden size={20} />
          </button>
          <button
            type="button"
            onClick={() => setPanel("appearance")}
            aria-label={t("look")}
            title={t("look")}
            className="flex size-9 cursor-pointer items-center justify-center rounded-lg transition-opacity hover:opacity-75"
          >
            <Type aria-hidden size={20} />
          </button>
          {bookId && startsAgain && (
            <Button
              variant="ghost"
              size="small"
              pending={start.isPending}
              onClick={startAgain}
              title={
                readingStatus === "read"
                  ? t("readAgain")
                  : t("reading:abandoned.pickUp")
              }
              className="max-sm:px-2"
              style={{ color: palette.ink }}
            >
              <RotateCcw aria-hidden size={18} />
              <span className="max-sm:sr-only">
                {readingStatus === "read"
                  ? t("readAgain")
                  : t("reading:abandoned.pickUp")}
              </span>
            </Button>
          )}
        </div>
      </header>

      {/* Main reading viewport with clickable left/right page edges */}
      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <button
            type="button"
            aria-label={t("previousPage")}
            onClick={() => engineRef.current?.goLeft()}
            className="group absolute inset-y-0 left-0 z-10 flex w-10 cursor-pointer items-center justify-center bg-transparent opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100 md:w-14"
            style={{ color: palette.muted }}
          >
            <ChevronLeft aria-hidden size={24} />
          </button>

          <div className="h-full w-full px-2 py-2 md:px-14 md:py-4">
            {readyToOpen && info?.url && (
              <FoliateEngine
                ref={engineRef}
                url={info.url}
                start={savedPosition}
                fallbackFraction={fallbackFraction}
                settings={settings}
                controlsBlocked={panel !== null}
                highlights={highlights}
                paint={paint}
                hits={markedHits}
                chosenHit={pinned ?? search?.chosen ?? null}
                onFind={openSearch}
                onReady={(book) => {
                  setChapters(book.chapters);
                  setFiles(book.files);
                }}
                onSelect={onSelect}
                onHighlight={(id, box) =>
                  setPopover({ kind: "highlight", id, box })
                }
                onDismiss={() => setPopover(null)}
                onTab={focusPopover}
                onRelocate={handleRelocate}
                onError={() => setEngineFailed(true)}
              />
            )}
          </div>

          <button
            type="button"
            aria-label={t("nextPage")}
            onClick={() => engineRef.current?.goRight()}
            className="group absolute inset-y-0 right-0 z-10 flex w-10 cursor-pointer items-center justify-center bg-transparent opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100 md:w-14"
            style={{ color: palette.muted }}
          >
            <ChevronRight aria-hidden size={24} />
          </button>

          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-col items-center gap-2">
            {back && (
              <button
                type="button"
                onClick={() => void returnToSpot()}
                className="pointer-events-auto h-9 cursor-pointer whitespace-nowrap rounded-full border px-4 font-medium text-sm shadow-lg"
                style={{
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  color: palette.ink,
                }}
              >
                {pageCount !== null && pageCount > 0
                  ? t("backToPage", { page: pageAt(back.start, pageCount) })
                  : t("backToPercent", { percent: percentAt(back.start) })}
              </button>
            )}
            {bookmarkNoted && (
              <div
                ref={bookmarkCard}
                role="dialog"
                aria-label={t("marks:note")}
                className="pointer-events-auto w-full max-w-[26rem] rounded-2xl border p-3 shadow-lg"
                style={{
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  color: palette.ink,
                  colorScheme: palette.colorScheme,
                }}
              >
                <NoteField
                  key={bookmarkNoted.id}
                  mark={bookmarkNoted}
                  onSave={markActions.saveNote}
                  palette={palette}
                  startOpen
                  onClose={() => {
                    // Not when the field was left for something else.
                    if (
                      bookmarkCard.current?.contains(document.activeElement)
                    ) {
                      bookmarkButton.current?.focus();
                    }
                    setPopover(null);
                  }}
                />
              </div>
            )}
            {bookId && (
              <StartBar
                bookId={bookId}
                question={t("askReading")}
                confirmLabel={t("yesTrack")}
                dismissLabel={t("justLooking")}
                palette={palette}
                className="pointer-events-auto"
              />
            )}
          </div>
        </div>
        {searchOpen && (
          <SearchPanel
            search={search}
            pageCount={pageCount}
            palette={palette}
            focusRequest={focusRequest}
            onSearch={(query) => void run(query)}
            onChoose={chooseHit}
            onClose={closeSearch}
          />
        )}
      </div>

      {/* Footer */}
      <footer
        // As high with the offer as without, so the page is not laid out anew.
        className="flex h-10 shrink-0 items-center justify-between gap-4 border-t px-4 text-xs md:px-6 touch:h-12"
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.border,
          color: palette.muted,
        }}
      >
        {/* In the slider's place, so that no text of the last page is covered. */}
        {/* Always there: a live region is announced only when its text changes. */}
        <div
          className={
            offer.shown
              ? "@container flex min-w-0 flex-1 items-center gap-2"
              : "contents"
          }
          style={{ color: palette.ink }}
        >
          <p
            role="status"
            className={
              offer.shown
                ? "min-w-0 font-semibold leading-tight @max-[20rem]:sr-only"
                : "sr-only"
            }
          >
            {offer.shown && t("lastPage")}
          </p>
          {offer.shown && (
            <>
              <Button
                size="small"
                className="h-8 min-h-0 shrink-0 text-xs touch:min-h-[44px] touch:text-xs"
                style={{
                  backgroundColor: palette.accent,
                  color: palette.page,
                }}
                pending={finish.isPending}
                onClick={() => finishBook(info?.title ?? "")}
              >
                {t("finishBook")}
              </Button>
              <button
                type="button"
                onClick={() => {
                  offer.dismiss();
                  contentsButton.current?.focus();
                }}
                aria-label={t("close")}
                title={t("close")}
                className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:opacity-75 touch:min-h-[44px] touch:min-w-[44px]"
              >
                <X aria-hidden size={18} />
              </button>
            </>
          )}
        </div>
        <span
          className={cn(
            "min-w-0 max-w-1/3 shrink-0 truncate",
            offer.shown && "hidden",
          )}
        >
          {activeChapter?.title ?? ""}
        </span>
        {place && !offer.shown && (
          <PageSlider
            value={aim ?? sliderScale(pageCount).valueAt(place.start)}
            pageCount={pageCount}
            chapters={chapters}
            chapter={activeChapter?.title}
            title={info?.title ?? ""}
            palette={palette}
            onJump={slideTo}
          />
        )}
        <span
          className={cn(
            "ml-auto shrink-0 tabular-nums",
            offer.shown && "max-sm:sr-only",
          )}
          data-testid="reader-progress"
        >
          {progressLabel}
        </span>
      </footer>

      {popover?.kind === "selection" && (
        <HighlightPopover
          ref={popoverRef}
          box={popover.selected.box}
          theme={settings.theme}
          docked={docked}
          noted={false}
          onColour={chooseColour}
          onNote={() =>
            highlightSelection(popover.selected, lastColour(), true)
          }
          onClose={() => {
            setPopover(null);
            engineRef.current?.clearSelection();
          }}
        />
      )}
      {popover?.kind === "highlight" && tapped?.colour && (
        <HighlightPopover
          box={popover.box}
          theme={settings.theme}
          docked={docked}
          colour={tapped.colour}
          noted={Boolean(tapped.note)}
          shared={tapped.shared}
          onColour={chooseColour}
          note={
            <NoteField
              key={tapped.id}
              mark={tapped}
              onSave={markActions.saveNote}
              palette={palette}
              startOpen={popover.noting}
            />
          }
          onShare={(shared) => void markActions.share(tapped, shared)}
          onRemove={() => {
            setPopover(null);
            markActions.remove(tapped);
            contentsButton.current?.focus();
          }}
          onClose={() => setPopover(null)}
        />
      )}

      {/* Table of contents dialog */}
      <Dialog
        open={panel === "contents"}
        onOpenChange={(open) => !open && setPanel(null)}
      >
        <DialogContent
          title={t("contents")}
          className="max-h-[80dvh] flex flex-col"
        >
          <Segmented
            kind="switch"
            label={t("contents")}
            items={[
              { value: "contents", label: t("contents") },
              { value: "bookmarks", label: t("marks:saved") },
            ]}
            value={tab}
            onChange={setTab}
            className="flex shrink-0"
            itemClassName="flex-1"
          />
          {tab === "bookmarks" ? (
            <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
              {marks.isError && !marks.data ? (
                <QueryError
                  error={marks.error}
                  onRetry={() => void marks.refetch()}
                />
              ) : epubMarks.length === 0 ? (
                <div className="flex flex-col gap-1 py-4 text-center">
                  <p className="font-semibold text-sm">{t("marks:empty")}</p>
                  <p className="text-ink-muted text-sm">
                    {t("marks:emptyReading")}
                  </p>
                </div>
              ) : (
                <MarkList
                  marks={epubMarks}
                  pageCount={pageCount}
                  onJump={(mark) => () => {
                    jumpToMark(mark);
                    setPanel(null);
                  }}
                  onSaveNote={markActions.saveNote}
                  onColour={(mark) => void markActions.recolour(mark)}
                  onShare={(mark, shared) =>
                    void markActions.share(mark, shared)
                  }
                  onRemove={markActions.remove}
                />
              )}
            </div>
          ) : chapters.length === 0 ? (
            <p className="text-ink-muted text-sm">{t("noContents")}</p>
          ) : (
            <nav
              aria-label={t("contents")}
              className="-mx-2 flex flex-1 flex-col overflow-y-auto"
            >
              {chapters.map((chapter, index) => {
                const isCurrent = index === activeChapterIndex;
                return (
                  <button
                    // TOC entries are static per opened book and may share an href.
                    // biome-ignore lint/suspicious/noArrayIndexKey: static TOC
                    key={`${chapter.href}-${index}`}
                    type="button"
                    onClick={() => {
                      void jump((engine) => engine.goToHref(chapter.href));
                      setPanel(null);
                    }}
                    style={{ paddingLeft: `${12 + chapter.depth * 16}px` }}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-lg py-2.5 pr-3 text-left text-sm transition-colors hover:bg-raised",
                      isCurrent ? "font-semibold text-accent" : "text-ink",
                    )}
                  >
                    <span className="min-w-0 truncate">{chapter.title}</span>
                    {chapter.fraction !== null && pageCount !== null && (
                      <span className="shrink-0 text-ink-muted text-xs tabular-nums">
                        {pageAt(chapter.fraction, pageCount)}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}
        </DialogContent>
      </Dialog>

      {/* Appearance dialog */}
      <Dialog
        open={panel === "appearance"}
        onOpenChange={(open) => !open && setPanel(null)}
      >
        <DialogContent title={t("look")}>
          <div className="flex flex-col gap-5">
            {/* Font size */}
            <div className="flex flex-col gap-2">
              <span className="font-medium text-ink-muted text-xs uppercase tracking-wider">
                {t("textSize")}
              </span>
              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="secondary"
                  aria-label={t("smallerText")}
                  disabled={settings.textSize <= textSizes.min}
                  onClick={() =>
                    updateSettings({
                      textSize: settings.textSize - textSizes.step,
                    })
                  }
                  className="h-10 flex-1"
                >
                  <Minus aria-hidden size={16} />
                </Button>
                <span className="w-14 text-center font-medium text-sm tabular-nums">
                  {Math.round(settings.textSize * 100)}%
                </span>
                <Button
                  variant="secondary"
                  aria-label={t("largerText")}
                  disabled={settings.textSize >= textSizes.max}
                  onClick={() =>
                    updateSettings({
                      textSize: settings.textSize + textSizes.step,
                    })
                  }
                  className="h-10 flex-1"
                >
                  <Plus aria-hidden size={16} />
                </Button>
              </div>
            </div>

            {/* Theme */}
            <div className="flex flex-col gap-2">
              <span className="font-medium text-ink-muted text-xs uppercase tracking-wider">
                {t("theme")}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {readerThemes.map((theme: ReaderTheme) => {
                  const swatch = readerPalettes[theme];
                  const active = settings.theme === theme;
                  return (
                    <button
                      key={theme}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateSettings({ theme })}
                      style={{
                        backgroundColor: swatch.page,
                        color: swatch.ink,
                        borderColor: active ? swatch.accent : swatch.border,
                      }}
                      className={cn(
                        "flex h-11 cursor-pointer items-center justify-center rounded-lg border-2 font-medium text-sm transition-colors",
                      )}
                    >
                      {t(`themes.${theme}`)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Typeface */}
            <div className="flex flex-col gap-2">
              <span className="font-medium text-ink-muted text-xs uppercase tracking-wider">
                {t("typeface")}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {readerTypefaces.map((typeface: ReaderTypeface) => {
                  const active = settings.typeface === typeface;
                  return (
                    <button
                      key={typeface}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateSettings({ typeface })}
                      className={cn(
                        "flex h-10 cursor-pointer items-center justify-center rounded-lg border px-2 text-sm transition-colors",
                        active
                          ? "border-accent bg-accent-tint font-semibold text-accent"
                          : "border-border bg-surface text-ink hover:bg-raised",
                      )}
                    >
                      {t(`typefaces.${typeface}`)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
