import {
  type Chapter,
  fileMarks,
  findQuote,
  type PositionMark,
  positionAt,
  progressionAt,
  type Quote,
} from "@hootshelf/core";
import {
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import {
  type BookHit,
  type SearchedSection,
  searchSections,
} from "./book-search";
import { withoutConnectionHints } from "./connection-hints";
import {
  drawHighlights,
  type HighlightPaint,
  highlightOf,
  type Overlayer,
  type ShownHighlight,
} from "./highlight-layer";
import {
  bookRangeOf,
  buildReadiumLocator,
  chapterIndexOf,
  type FoliateTocItem,
  flattenToc,
  normalizeHref,
  resolveStartLocation,
} from "./locator";
import {
  collectLiterataFontFaces,
  type ReaderSettings,
  readerCss,
} from "./settings";
import { characterAt, offsetsOf, rangeAt } from "./text-range";

export type ReaderPlace = {
  locator: string;
  start: number;
  end: number;
  /** The share of the chapter's screens before the page. */
  progression: number;
  /** The share of the chapter's text before the page. */
  share: number;
  /** The chapter's file, its text and the part of it on the page. */
  href: string;
  text: string;
  from: number;
  to: number;
  /** How much of the chapter the page shows, 0 to 1. */
  size: number;
  /** Index of the contents entry the page is in, null before the first. */
  chapter: number | null;
  /** False when opening and when the pages are only laid out again, such as for a new window size. */
  moved: boolean;
};

export type FoliateHandle = {
  goLeft(): void;
  goRight(): void;
  goToHref(href: string): Promise<void>;
  /** Goes to the passage in the chapter, or, when it has no text, to `progression` in it. */
  goToPlace(href: string, quote: Quote, progression: number): Promise<void>;
  /** Asked for while the book is still loading, it goes there once it is open. */
  goToFraction(fraction: number): Promise<void>;
  /** Null until the book is open. */
  search(query: string): AsyncGenerator<BookHit[]> | null;
  goToHit(hit: BookHit): Promise<void>;
  clearSelection(): void;
};

/** Where something is in the window. */
export type Box = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

/** Selected text: the chapter's `textContent` and where in it. */
export type Selected = {
  href: string;
  text: string;
  start: number;
  end: number;
  box: Box;
  /** The title of the contents entry it starts in. */
  chapter: string | undefined;
};

type FoliateSection = SearchedSection & {
  linear?: string;
  size?: number;
};

type FoliateRenderer = HTMLElement & {
  setStyles?(css: string): void;
  goTo(target: {
    index: number;
    anchor?: number | ((doc: Document) => unknown);
  }): Promise<void>;
  prev(distance?: number): Promise<void>;
  next(distance?: number): Promise<void>;
  destroy?(): void;
  getContents(): { doc: Document; index: number; overlayer?: Overlayer }[];
};

type FoliateViewElement = HTMLElement & {
  book?: {
    dir?: string;
    sections: FoliateSection[];
    toc?: FoliateTocItem[];
    /** Announces each file of the book with "data" before the browser gets it. */
    transformTarget?: EventTarget;
  };
  renderer?: FoliateRenderer;
  lastLocation?: {
    tocItem?: FoliateTocItem | null;
  };
  getProgressOf(index: number, range: Range): { tocItem?: { label?: string } };
  open(file: File): Promise<void>;
  close(): void;
  init(options: {
    lastLocation?: string;
    showTextStart?: boolean;
  }): Promise<void>;
  goTo(target: string | number | { fraction: number }): Promise<unknown>;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
};

type RendererRelocateDetail = {
  reason?: string;
  index: number;
  fraction: number;
  size: number;
  range?: Range;
};

type FileDetail = {
  data: string | Blob | Promise<string | Blob>;
  type: string | null;
};

type LoadDetail = {
  doc: Document;
  index: number;
};

const selectionSettlesMs = 300;

const filesOf = (sections: readonly FoliateSection[]) =>
  fileMarks(
    sections.map(({ id, linear, size }) => ({
      href: id,
      size: linear === "no" ? 0 : (size ?? 0),
    })),
  );

async function goToFraction(view: FoliateViewElement, fraction: number) {
  const files = filesOf(view.book?.sections ?? []);
  const share = progressionAt(files, fraction);
  await view.renderer?.goTo({
    index: fraction > 0 ? positionAt(files, fraction) : 0,
    anchor: (doc) => (share > 0 && characterAt(doc, share)) || share,
  });
}

/** A range in the chapter's frame, as it lies in the window. */
function boxOf(range: Range): Box {
  const frame = range.startContainer.ownerDocument?.defaultView?.frameElement;
  const at = frame?.getBoundingClientRect();
  const { top, bottom, left, right } = range.getBoundingClientRect();
  const x = at?.left ?? 0;
  const y = at?.top ?? 0;
  return {
    top: top + y,
    bottom: bottom + y,
    left: left + x,
    right: right + x,
  };
}

export const isFindKey = (event: KeyboardEvent) =>
  (event.ctrlKey || event.metaKey) &&
  !event.altKey &&
  !event.shiftKey &&
  event.key.toLowerCase() === "f";

const ignoredFocusTags = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      "a[href], button, input, select, textarea, summary, video, audio",
    ),
  );
}

/**
 * Renders an EPUB inside `foliate-js`'s `<foliate-view>` custom element,
 * translating between `foliate-js` positions and Readium locator JSON.
 */
export function FoliateEngine({
  ref,
  url,
  start,
  fallbackFraction,
  settings,
  controlsBlocked,
  highlights,
  paint,
  hits,
  chosenHit,
  onFind,
  onReady,
  onRelocate,
  onSelect,
  onHighlight,
  onDismiss,
  onTab,
  onError,
}: {
  ref?: Ref<FoliateHandle>;
  url: string;
  start: { locator: string; fraction: number } | null;
  fallbackFraction: number | null;
  settings: ReaderSettings;
  /** True while a dialog or menu is open, so arrow keys do not turn pages behind it. */
  controlsBlocked: boolean;
  highlights: readonly ShownHighlight[];
  paint: HighlightPaint;
  /** The search hits to mark, none while the search is closed. */
  hits: readonly BookHit[];
  chosenHit: BookHit | null;
  /** Ctrl+F or Cmd+F pressed inside the book. */
  onFind: () => void;
  onReady: (info: { chapters: Chapter[]; files: PositionMark[] }) => void;
  onRelocate: (place: ReaderPlace) => void;
  /** Text got selected, or with null is no longer. */
  onSelect: (selected: Selected | null) => void;
  onHighlight: (id: string, box: Box) => void;
  /** A click or Escape that closes what floats over the page. */
  onDismiss: () => void;
  /** True when Tab is taken to move elsewhere. */
  onTab: () => boolean;
  onError: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<FoliateViewElement | null>(null);
  const openedRef = useRef(false);
  // Before the saved place is shown, a turn would lead away from it for good.
  const turn = useCallback((side: "goLeft" | "goRight") => {
    if (openedRef.current) void viewRef.current?.[side]();
  }, []);
  const askedFraction = useRef<number | null>(null);
  const fontFacesRef = useRef<string>("");
  const given = {
    settings,
    controlsBlocked,
    highlights,
    paint,
    hits,
    chosenHit,
    onFind,
    onReady,
    onRelocate,
    onSelect,
    onHighlight,
    onDismiss,
    onTab,
    onError,
  };
  const latest = useRef(given);
  latest.current = given;
  const sections = useRef<string[]>([]);

  const draw = useRef(() => {
    for (const content of viewRef.current?.renderer?.getContents() ?? []) {
      const { doc, index, overlayer } = content;
      const href = normalizeHref(sections.current[index] ?? "");
      if (!overlayer) continue;
      drawHighlights(
        doc,
        overlayer,
        latest.current.highlights.filter(
          (highlight) => normalizeHref(highlight.href) === href,
        ),
        latest.current.paint,
        latest.current.hits
          .filter((hit) => hit.index === index)
          .map((hit) => ({
            from: hit.from,
            to: hit.to,
            chosen: hit === latest.current.chosenHit,
          })),
      );
    }
  }).current;

  // Capture initial start once per mount/url so live saves do not re-open the book.
  const initialStart = useRef({ start, fallbackFraction });

  useImperativeHandle(
    ref,
    () => ({
      goLeft: () => turn("goLeft"),
      goRight: () => turn("goRight"),
      goToHref: async (href: string) => {
        await viewRef.current?.goTo(href);
      },
      goToPlace: async (href: string, quote: Quote, progression: number) => {
        const view = viewRef.current;
        const index = view?.book?.sections.findIndex(
          (section) => normalizeHref(section.id) === normalizeHref(href),
        );
        if (index === undefined || index === -1) return;
        await view?.renderer?.goTo({
          index,
          anchor: (doc) => {
            const at = findQuote(doc.body.textContent ?? "", quote);
            return (at && rangeAt(doc, at.start, at.end)) ?? progression;
          },
        });
      },
      goToFraction: async (fraction: number) => {
        const view = viewRef.current;
        if (view && openedRef.current) await goToFraction(view, fraction);
        else askedFraction.current = fraction;
      },
      search: (query: string) => {
        const view = viewRef.current;
        if (!view?.book || !openedRef.current) return null;
        const { sections } = view.book;
        return searchSections(
          sections,
          filesOf(sections),
          query,
          (index, range) =>
            view.getProgressOf(index, range).tocItem?.label?.trim() || null,
        );
      },
      goToHit: async ({ index, from, to, share }: BookHit) => {
        await viewRef.current?.renderer?.goTo({
          index,
          anchor: (doc) => rangeAt(doc, from, to) ?? share,
        });
      },
      clearSelection: () => {
        for (const { doc } of viewRef.current?.renderer?.getContents() ?? []) {
          doc.getSelection()?.removeAllRanges();
        }
      },
    }),
    [turn],
  );

  // Update styles whenever reader appearance settings change.
  useEffect(() => {
    const view = viewRef.current;
    if (!view?.renderer?.setStyles) return;
    view.renderer.setStyles(readerCss(settings, fontFacesRef.current));
  }, [settings]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: draw reads them from `latest`
  useEffect(draw, [highlights, paint, hits, chosenHit]);

  // Global keyboard navigation when focus is outside the EPUB iframe.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (latest.current.controlsBlocked) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const active = document.activeElement;
      if (active && ignoredFocusTags.has(active.tagName)) return;
      if (active?.closest("[role=dialog], [role=menu]")) return;
      if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        turn("goLeft");
      } else if (event.key === "ArrowRight" || event.key === "PageDown") {
        event.preventDefault();
        turn("goRight");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [turn]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    const controller = new AbortController();
    let view: FoliateViewElement | null = null;

    const mount = async () => {
      try {
        await import("foliate-js/view.js");
        const response = await fetch(url, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        if (cancelled) return;

        const file = new File([blob], "book.epub", {
          type: "application/epub+zip",
        });
        view = document.createElement("foliate-view") as FoliateViewElement;
        view.style.display = "block";
        view.style.width = "100%";
        view.style.height = "100%";
        host.innerHTML = "";
        host.appendChild(view);
        viewRef.current = view;

        await view.open(file);
        if (cancelled) return;

        const renderer = view.renderer;
        const book = view.book;
        if (!renderer || !book) throw new Error("Reader failed to initialize");

        book.transformTarget?.addEventListener("data", (event) => {
          const { detail } = event as CustomEvent<FileDetail>;
          const { type } = detail;
          detail.data = Promise.resolve(detail.data).then((data) =>
            withoutConnectionHints(data, type ?? ""),
          );
        });

        fontFacesRef.current = collectLiterataFontFaces();
        renderer.setAttribute("gap", "6%");
        renderer.setAttribute("max-inline-size", "720px");
        renderer.setAttribute("max-block-size", "1440px");
        renderer.setStyles?.(
          readerCss(latest.current.settings, fontFacesRef.current),
        );

        const sectionHrefs = book.sections.map((section) => section.id);
        sections.current = sectionHrefs;
        const files = filesOf(book.sections);
        const chapters = flattenToc(book.toc, files);

        const onRendererRelocate = (event: Event) => {
          const detail = (event as CustomEvent<RendererRelocateDetail>).detail;
          if (!detail || typeof detail.index !== "number") return;
          const href = sectionHrefs[detail.index] ?? "";
          const shown = detail.range ? offsetsOf(detail.range) : null;
          const range = bookRangeOf(files, href, shown, {
            progression: detail.fraction ?? 0,
            size: detail.size ?? 0,
          });
          const entry = view?.lastLocation?.tocItem;
          const locator = buildReadiumLocator({
            href,
            title: entry?.label,
            progression: range.progression,
            totalProgression: range.start,
          });
          latest.current.onRelocate({
            href,
            text: shown?.text ?? "",
            from: shown?.from ?? 0,
            to: shown?.to ?? 0,
            size: detail.size ?? 0,
            chapter: chapterIndexOf(chapters, entry),
            locator,
            start: range.start,
            end: range.end,
            progression: range.progression,
            share: range.share,
            // foliate-js calls it "anchor" when it only lays the pages out again.
            moved: openedRef.current && detail.reason !== "anchor",
          });
        };

        const onDocLoad = (event: Event) => {
          const { doc, index } = (event as CustomEvent<LoadDetail>).detail;
          if (!doc) return;

          let pressed = false;
          let settling: ReturnType<typeof setTimeout> | undefined;
          const reportSelection = () => {
            const selection = doc.getSelection();
            const range =
              selection && !selection.isCollapsed && selection.rangeCount > 0
                ? selection.getRangeAt(0)
                : null;
            const at = range && offsetsOf(range);
            latest.current.onSelect(
              range && at?.text.slice(at.from, at.to).trim()
                ? {
                    href: sectionHrefs[index] ?? "",
                    text: at.text,
                    start: at.from,
                    end: at.to,
                    box: boxOf(range),
                    chapter:
                      view
                        ?.getProgressOf(index, range)
                        .tocItem?.label?.trim() || undefined,
                  }
                : null,
            );
          };
          const selectionSoon = (ms: number) => {
            clearTimeout(settling);
            settling = setTimeout(reportSelection, ms);
          };
          doc.addEventListener("pointerdown", () => {
            pressed = true;
          });
          doc.addEventListener("pointerup", () => {
            pressed = false;
            selectionSoon(0);
          });
          doc.addEventListener("pointercancel", () => {
            pressed = false;
          });
          doc.addEventListener("selectionchange", () => {
            if (!pressed) selectionSoon(selectionSettlesMs);
          });

          doc.addEventListener("keydown", (keyEvent: KeyboardEvent) => {
            if (isFindKey(keyEvent)) {
              keyEvent.preventDefault();
              latest.current.onFind();
              return;
            }
            if (latest.current.controlsBlocked) return;
            if (keyEvent.key === "Escape") latest.current.onDismiss();
            if (keyEvent.key === "Tab" && latest.current.onTab()) {
              keyEvent.preventDefault();
            }
            // Shift and the arrows select text.
            if (keyEvent.shiftKey) return;
            if (keyEvent.metaKey || keyEvent.ctrlKey || keyEvent.altKey) return;
            if (keyEvent.key === "ArrowLeft" || keyEvent.key === "PageUp") {
              keyEvent.preventDefault();
              turn("goLeft");
            } else if (
              keyEvent.key === "ArrowRight" ||
              keyEvent.key === "PageDown"
            ) {
              keyEvent.preventDefault();
              turn("goRight");
            }
          });
          doc.addEventListener("click", (clickEvent: MouseEvent) => {
            if (latest.current.controlsBlocked) return;
            if (isInteractiveTarget(clickEvent.target)) return;
            const selection = doc.defaultView?.getSelection()?.toString();
            if (selection && selection.length > 0) return;
            // The frame is as wide as the whole chapter and scrolled inside
            // the reader, so the click is placed in what is shown.
            const frame = doc.defaultView?.frameElement;
            const shown = host.getBoundingClientRect();
            if (!frame || shown.width <= 0) return;
            const x = frame.getBoundingClientRect().left + clickEvent.clientX;
            const ratio = (x - shown.left) / shown.width;
            // At the edges the page turns, also over a highlight.
            if (ratio < 0.25 || ratio > 0.75) {
              latest.current.onDismiss();
              turn(ratio < 0.25 ? "goLeft" : "goRight");
              return;
            }
            const overlayer = view?.renderer
              ?.getContents()
              .find((content) => content.doc === doc)?.overlayer;
            const [key, range] =
              overlayer?.hitTest({
                x: clickEvent.clientX,
                y: clickEvent.clientY,
              }) ?? [];
            const id = highlightOf(key);
            if (id && range) latest.current.onHighlight(id, boxOf(range));
            else latest.current.onDismiss();
          });
        };

        // foliate-js would open the page with a way to send this tab elsewhere.
        const onExternalLink = (event: Event) => {
          event.preventDefault();
          const { href } = (event as CustomEvent<{ href: string }>).detail;
          window.open(href, "_blank", "noopener");
        };

        renderer.addEventListener("relocate", onRendererRelocate);
        // The layer is attached just after this event.
        view.addEventListener("create-overlay", () => queueMicrotask(draw));
        view.addEventListener("load", onDocLoad);
        view.addEventListener("external-link", onExternalLink);

        latest.current.onReady({ chapters, files });

        const target = resolveStartLocation(
          initialStart.current.start,
          initialStart.current.fallbackFraction,
          sectionHrefs,
        );
        if (target.kind === "section") {
          await renderer.goTo({
            index: target.index,
            anchor: target.progression,
          });
        } else if (target.kind === "href") {
          await view.goTo(target.href);
        } else if (target.kind === "fraction") {
          await goToFraction(view, target.fraction);
        } else {
          await renderer.goTo({ index: 0 });
        }
        if (cancelled) return;
        openedRef.current = true;
        if (askedFraction.current !== null) {
          await goToFraction(view, askedFraction.current);
          askedFraction.current = null;
        }
      } catch (caught) {
        if (cancelled || controller.signal.aborted) return;
        console.error("Failed to open EPUB", caught);
        latest.current.onError();
      }
    };

    void mount();

    return () => {
      cancelled = true;
      controller.abort();
      openedRef.current = false;
      if (view) {
        try {
          view.close();
        } catch {
          // Ignore cleanup errors if the view never finished opening.
        }
        view.remove();
      }
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [url, draw, turn]);

  return <div ref={hostRef} className="h-full w-full" />;
}
