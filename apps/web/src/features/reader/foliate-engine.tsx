import { type Chapter, findQuote, type Quote } from "@hootshelf/core";
import { type Ref, useEffect, useImperativeHandle, useRef } from "react";
import {
  bookRangeOf,
  buildReadiumLocator,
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
import { offsetsOf, rangeAt } from "./text-range";

export type ReaderPlace = {
  locator: string;
  start: number;
  end: number;
  progression: number;
  /** The chapter's file, its text and the part of it on the page. */
  href: string;
  text: string;
  from: number;
  to: number;
  /** How much of the chapter the page shows, 0 to 1. */
  size: number;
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
  goToFraction(fraction: number): void;
};

type FoliateSection = {
  id: string;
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
};

type FoliateViewElement = HTMLElement & {
  book?: {
    dir?: string;
    sections: FoliateSection[];
    toc?: FoliateTocItem[];
  };
  renderer?: FoliateRenderer;
  lastLocation?: {
    tocItem?: { label?: string; href?: string };
  };
  open(file: File): Promise<void>;
  close(): void;
  init(options: {
    lastLocation?: string;
    showTextStart?: boolean;
  }): Promise<void>;
  goTo(target: string | number | { fraction: number }): Promise<unknown>;
  goToFraction(fraction: number): Promise<void>;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
  getSectionFractions(): number[];
};

type RendererRelocateDetail = {
  reason?: string;
  index: number;
  fraction: number;
  size: number;
  range?: Range;
};

type LoadDetail = {
  doc: Document;
  index: number;
};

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
  onReady,
  onRelocate,
  onError,
}: {
  ref?: Ref<FoliateHandle>;
  url: string;
  start: { locator: string; fraction: number } | null;
  fallbackFraction: number | null;
  settings: ReaderSettings;
  /** True while a dialog or menu is open, so arrow keys do not turn pages behind it. */
  controlsBlocked: boolean;
  onReady: (info: { chapters: Chapter[] }) => void;
  onRelocate: (place: ReaderPlace) => void;
  onError: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<FoliateViewElement | null>(null);
  const openedRef = useRef(false);
  const askedFraction = useRef<number | null>(null);
  const fontFacesRef = useRef<string>("");
  const latest = useRef({
    settings,
    controlsBlocked,
    onReady,
    onRelocate,
    onError,
  });
  latest.current = {
    settings,
    controlsBlocked,
    onReady,
    onRelocate,
    onError,
  };

  // Capture initial start once per mount/url so live saves do not re-open the book.
  const initialStart = useRef({ start, fallbackFraction });

  useImperativeHandle(
    ref,
    () => ({
      goLeft: () => {
        void viewRef.current?.goLeft();
      },
      goRight: () => {
        void viewRef.current?.goRight();
      },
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
      goToFraction: (fraction: number) => {
        if (openedRef.current) void viewRef.current?.goToFraction(fraction);
        else askedFraction.current = fraction;
      },
    }),
    [],
  );

  // Update styles whenever reader appearance settings change.
  useEffect(() => {
    const view = viewRef.current;
    if (!view?.renderer?.setStyles) return;
    view.renderer.setStyles(readerCss(settings, fontFacesRef.current));
  }, [settings]);

  // Global keyboard navigation when focus is outside the EPUB iframe.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (latest.current.controlsBlocked) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const active = document.activeElement;
      if (active && ignoredFocusTags.has(active.tagName)) return;
      if (active?.closest("[role=dialog], [role=menu]")) return;
      const view = viewRef.current;
      if (!view) return;
      if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        void view.goLeft();
      } else if (event.key === "ArrowRight" || event.key === "PageDown") {
        event.preventDefault();
        void view.goRight();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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

        fontFacesRef.current = collectLiterataFontFaces();
        renderer.setAttribute("gap", "6%");
        renderer.setAttribute("max-inline-size", "720px");
        renderer.setAttribute("max-block-size", "1440px");
        renderer.setStyles?.(
          readerCss(latest.current.settings, fontFacesRef.current),
        );

        const sectionHrefs = book.sections.map((section) => section.id);
        const sectionFractions = view.getSectionFractions();
        const chapters = flattenToc(book.toc, sectionHrefs, sectionFractions);

        const onRendererRelocate = (event: Event) => {
          const detail = (event as CustomEvent<RendererRelocateDetail>).detail;
          if (!detail || typeof detail.index !== "number") return;
          const range = bookRangeOf(
            sectionFractions,
            detail.index,
            detail.fraction ?? 0,
            detail.size ?? 0,
          );
          const href = sectionHrefs[detail.index] ?? "";
          const title = view?.lastLocation?.tocItem?.label ?? null;
          const locator = buildReadiumLocator({
            href,
            title,
            progression: range.progression,
            totalProgression: range.start,
          });
          const shown = detail.range && offsetsOf(detail.range);
          latest.current.onRelocate({
            href,
            text: shown?.text ?? "",
            from: shown?.from ?? 0,
            to: shown?.to ?? 0,
            size: detail.size ?? 0,
            locator,
            start: range.start,
            end: range.end,
            progression: range.progression,
            // foliate-js calls it "anchor" when it only lays the pages out again.
            moved: openedRef.current && detail.reason !== "anchor",
          });
        };

        const onDocLoad = (event: Event) => {
          const { doc } = (event as CustomEvent<LoadDetail>).detail;
          if (!doc) return;
          doc.addEventListener("keydown", (keyEvent: KeyboardEvent) => {
            if (latest.current.controlsBlocked) return;
            if (keyEvent.metaKey || keyEvent.ctrlKey || keyEvent.altKey) return;
            if (keyEvent.key === "ArrowLeft" || keyEvent.key === "PageUp") {
              keyEvent.preventDefault();
              void view?.goLeft();
            } else if (
              keyEvent.key === "ArrowRight" ||
              keyEvent.key === "PageDown"
            ) {
              keyEvent.preventDefault();
              void view?.goRight();
            }
          });
          doc.addEventListener("click", (clickEvent: MouseEvent) => {
            if (latest.current.controlsBlocked) return;
            if (isInteractiveTarget(clickEvent.target)) return;
            const selection = doc.defaultView?.getSelection()?.toString();
            if (selection && selection.length > 0) return;
            const width = doc.defaultView?.innerWidth ?? 0;
            if (width <= 0) return;
            const ratio = clickEvent.clientX / width;
            if (ratio < 0.25) void view?.goLeft();
            else if (ratio > 0.75) void view?.goRight();
          });
        };

        // foliate-js would open the page with a way to send this tab elsewhere.
        const onExternalLink = (event: Event) => {
          event.preventDefault();
          const { href } = (event as CustomEvent<{ href: string }>).detail;
          window.open(href, "_blank", "noopener");
        };

        renderer.addEventListener("relocate", onRendererRelocate);
        view.addEventListener("load", onDocLoad);
        view.addEventListener("external-link", onExternalLink);

        latest.current.onReady({ chapters });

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
          await view.goToFraction(target.fraction);
        } else {
          await renderer.goTo({ index: 0 });
        }
        if (cancelled) return;
        openedRef.current = true;
        if (askedFraction.current !== null) {
          await view.goToFraction(askedFraction.current);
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
  }, [url]);

  return <div ref={hostRef} className="h-full w-full" />;
}
