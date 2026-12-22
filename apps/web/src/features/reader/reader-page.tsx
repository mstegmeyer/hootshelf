import {
  type Chapter,
  chapterAtFraction,
  pageAt,
  percentAt,
  startFractionFromProgress,
  todayIso,
} from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  List,
  Minus,
  Plus,
  Type,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { ApiError, api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  ignoreUnlessUnauthorized,
  lookingKey,
  lookingState,
  stillLooking,
} from "../audiobooks/tracking";
import { myReadingQuery, refreshReading } from "../reading/queries";
import {
  FoliateEngine,
  type FoliateHandle,
  type ReaderPlace,
} from "./foliate-engine";
import { fileInfoQuery, positionQuery } from "./queries";
import { ReadQuestion, type ReadQuestionKind } from "./read-question";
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
import { readerEntryIdFor, shouldLogPageProgress } from "./tracking";

const saveDebounceMs = 600;
const progressDebounceMs = 1200;
const lasting = { init: { keepalive: true } };

const questionFor = {
  read: "again",
  abandoned: "pickUp",
} as const;

type Panel = "contents" | "appearance" | null;

export function ReaderPage() {
  const { t } = useTranslation(["reader", "common"]);
  const { fileId } = useParams({ from: "/_app/read/$fileId" });
  const { fromStart } = useSearch({ from: "/_app/read/$fileId" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();

  // Read once and dropped from the address: a reload must reopen at the place
  // reached, not at the beginning again.
  const openedFromStart = useRef(fromStart).current;
  useEffect(() => {
    if (!fromStart) return;
    void navigate({
      to: "/read/$fileId",
      params: { fileId },
      search: {},
      replace: true,
    });
  }, [fromStart, fileId, navigate]);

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
  const engineRef = useRef<FoliateHandle>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [place, setPlace] = useState<ReaderPlace | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);

  // Reading-question prompt if someone opened `/read/$fileId` directly.
  const [question, setQuestion] = useState<ReadQuestionKind | null>(null);
  const [questionPending, setQuestionPending] = useState(false);
  const [questionError, setQuestionError] = useState<Error>();
  const askedRef = useRef(false);
  const seenRef = useRef<{ id: string; status: string } | null>(null);

  const readingStatus = readingQuery.data?.current?.status;
  const pageCount = infoQuery.data?.pageCount ?? null;

  useEffect(() => {
    if (!bookId || !readingQuery.isSuccess || askedRef.current) return;
    askedRef.current = true;
    const current = readingQuery.data.current;
    seenRef.current = current
      ? { id: current.id, status: current.status }
      : null;
    if (
      current?.status === "reading" ||
      stillLooking(localStorage.getItem(lookingKey(bookId)), seenRef.current)
    ) {
      return;
    }
    setQuestion(
      current?.status === "read" || current?.status === "abandoned"
        ? questionFor[current.status]
        : "start",
    );
  }, [bookId, readingQuery.isSuccess, readingQuery.data]);

  const answerQuestion = async (choice: "start" | "looking") => {
    if (!bookId) return;
    setQuestionPending(true);
    setQuestionError(undefined);
    try {
      if (choice === "start") {
        await unwrap(
          api.reading.books[":bookId"].$put({
            param: { bookId },
            json: { status: "reading", date: todayIso() },
          }),
        );
        await refreshReading(queryClient);
        if (question === "again") {
          engineRef.current?.goToFraction(0);
        }
      } else {
        localStorage.setItem(lookingKey(bookId), lookingState(seenRef.current));
      }
      setQuestion(null);
    } catch (caught) {
      setQuestionError(
        caught instanceof Error ? caught : new Error(String(caught)),
      );
    } finally {
      setQuestionPending(false);
    }
  };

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

  const flushPosition = useCallback(
    (keepalive = false) => {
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
          keepalive ? lasting : undefined,
        ),
      )
        .then((saved) => {
          queryClient.setQueryData(queryKeys.reading.position(fileId), saved);
        })
        .catch(ignoreUnlessUnauthorized);
    },
    [fileId, queryClient],
  );

  const flushProgress = useCallback(
    (keepalive = false) => {
      clearTimeout(progressTimer.current);
      progressTimer.current = undefined;
      const { bookId: currentBookId, readingStatus: status } =
        latestMeta.current;
      const page = pendingPage.current;
      if (
        !currentBookId ||
        !shouldLogPageProgress(status, page, lastLoggedPage.current) ||
        page === null
      ) {
        return;
      }
      pendingPage.current = null;
      lastLoggedPage.current = page;
      const today = todayIso();
      const id = readerEntryIdFor(localStorage, currentBookId, today);
      void unwrap(
        api.reading.books[":bookId"].progress.$post(
          {
            param: { bookId: currentBookId },
            json: { date: today, page, id, automatic: true },
          },
          keepalive ? lasting : undefined,
        ),
      )
        .then(() => {
          if (!keepalive) return refreshReading(queryClient);
        })
        .catch(ignoreUnlessUnauthorized);
    },
    [queryClient],
  );

  useEffect(() => {
    const onHide = () => {
      flushPosition(true);
      flushProgress(true);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      flushPosition(true);
      flushProgress(true);
    };
  }, [flushPosition, flushProgress]);

  const handleRelocate = useCallback(
    (next: ReaderPlace) => {
      setPlace(next);
      if (!next.moved) return;

      pendingPosition.current = {
        locator: next.locator,
        fraction: next.start,
      };
      clearTimeout(positionTimer.current);
      positionTimer.current = setTimeout(
        () => flushPosition(false),
        saveDebounceMs,
      );

      const { pageCount: count, readingStatus: status } = latestMeta.current;
      if (status === "reading" && count !== null && count > 0) {
        const page = pageAt(next.start, count);
        if (shouldLogPageProgress(status, page, lastLoggedPage.current)) {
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

  const goBack = () => {
    flushPosition(true);
    flushProgress(true);
    if (bookId) {
      void navigate({ to: "/books/$bookId", params: { bookId } });
    } else {
      void navigate({ to: "/library" });
    }
  };

  if (infoQuery.isError) {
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
  const needsReading = !openedFromStart && posQuery.data === null;
  const placeError = openedFromStart
    ? null
    : posQuery.data === undefined
      ? posQuery.error
      : needsReading && readingQuery.data === undefined
        ? readingQuery.error
        : null;
  const readyToOpen = Boolean(
    info &&
      readingQuery.isFetched &&
      (openedFromStart ||
        (posQuery.data !== undefined &&
          (!needsReading || readingQuery.data !== undefined))),
  );

  if (info?.isProtected) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center"
        style={{ backgroundColor: palette.page, color: palette.ink }}
      >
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

  const savedPosition =
    !openedFromStart && posQuery.data
      ? { locator: posQuery.data.locator, fraction: posQuery.data.fraction }
      : null;
  const fallbackFraction =
    !openedFromStart && !savedPosition
      ? startFractionFromProgress(
          readingQuery.data?.current?.page ?? null,
          pageCount,
        )
      : null;

  const activeChapterIndex =
    place !== null ? chapterAtFraction(chapters, place.start) : null;
  const activeChapter =
    activeChapterIndex !== null ? chapters[activeChapterIndex] : null;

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
            type="button"
            onClick={() => setPanel("contents")}
            aria-label={t("contents")}
            title={t("contents")}
            className="flex size-9 cursor-pointer items-center justify-center rounded-lg transition-opacity hover:opacity-75"
          >
            <List aria-hidden size={20} />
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
        </div>
      </header>

      {/* Main reading viewport with clickable left/right page edges */}
      <div className="relative min-h-0 flex-1">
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
              controlsBlocked={panel !== null || question !== null}
              onReady={({ chapters: toc }) => setChapters(toc)}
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
      </div>

      {/* Footer */}
      <footer
        className="flex h-10 shrink-0 items-center justify-between gap-4 border-t px-4 text-xs md:px-6"
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.border,
          color: palette.muted,
        }}
      >
        <span className="min-w-0 truncate">{activeChapter?.title ?? ""}</span>
        <span className="shrink-0 tabular-nums" data-testid="reader-progress">
          {progressLabel}
        </span>
      </footer>

      {/* Table of contents dialog */}
      <Dialog
        open={panel === "contents"}
        onOpenChange={(open) => !open && setPanel(null)}
      >
        <DialogContent
          title={t("contents")}
          className="max-h-[80dvh] flex flex-col"
        >
          {chapters.length === 0 ? (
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
                      engineRef.current?.goToHref(chapter.href);
                      setPanel(null);
                    }}
                    style={{ paddingLeft: `${12 + chapter.depth * 16}px` }}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-lg py-2.5 pr-3 text-left text-sm transition-colors hover:bg-sidebar",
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
                          : "border-border bg-surface text-ink hover:bg-sidebar",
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

      <ReadQuestion
        question={question}
        error={questionError ? errorMessage(questionError) : undefined}
        pending={questionPending}
        onAnswer={(choice) => void answerQuestion(choice)}
        onCancel={() => setQuestion(null)}
      />
    </div>
  );
}
