import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { StyleSheet } from "react-native";
import {
  type Locator,
  ReadiumView,
  type ReadiumViewRef,
} from "react-native-readium";
import {
  outlineChapters,
  parsePdfPage,
  pdfFraction,
  pdfLocator,
  pdfPageAt,
  pdfRange,
  pdfStartPage,
  readiumOutline,
} from "../../data/pdf-pages.ts";
import type { EngineProps, HitPage, Target } from "./engine-types.ts";
import { onCenterTap } from "./reader-support";

const noSearch: HitPage = {
  hits: [],
  more: false,
  total: null,
  supported: false,
};

/** Readium's PDF navigator has no text search, so the reader hides Search for a PDF here. */
export const pdfCanSearch = false;

// One page at a time, swiping sideways, as on iOS.
const preferences = { scrollAxis: "horizontal", fit: "width" } as const;

/** Readium's PDF navigator, which has no text search, on a PDF's pages; the page is the locator, as on iOS. */
export function PdfEngine(props: EngineProps) {
  const view = useRef<ReadiumViewRef>(null);
  // One locator per page, the first page first.
  const positions = useRef<Locator[]>([]);
  // The page of the saved place while the view has not arrived there yet.
  const arriving = useRef<number | null>(null);
  // The latest callbacks, so that the subscriptions are made once.
  const latest = useRef(props);
  latest.current = props;
  const [file] = useState(() => {
    const page = props.start
      ? parsePdfPage(props.start.locator, Number.MAX_SAFE_INTEGER)
      : null;
    // Opened at the place, because a goTo before the document has loaded is
    // dropped. Readium's PDF navigator reads only the position of that place,
    // the page index plus one since the 3.4.0 that the patch brings (3.3.0 was
    // one page ahead and never reported the last page).
    const initialLocation = page
      ? {
          href: "publication.pdf",
          type: "application/pdf",
          locations: { position: page + 1 },
        }
      : undefined;
    return { url: props.uri, ...(initialLocation && { initialLocation }) };
  });

  useEffect(() => {
    const taps = onCenterTap(() => latest.current.onCenterTap());
    return () => taps.remove();
  }, []);

  const goToPage = useCallback((page: number) => {
    const position = positions.current[page];
    if (position) view.current?.goTo(position);
  }, []);

  useImperativeHandle(props.ref, () => {
    const pageOf = (target: Target) => {
      const count = positions.current.length;
      if (count === 0) return null;
      if ("fraction" in target) return pdfPageAt(target.fraction, count);
      const locator = "locator" in target ? target.locator : target.href;
      return parsePdfPage(locator, count);
    };
    return {
      goTo(target) {
        const page = pageOf(target);
        if (page !== null) goToPage(page);
      },
      search: async () => noSearch,
      searchMore: async () => noSearch,
      cancelSearch() {},
    };
  }, [goToPage]);

  return (
    <ReadiumView
      ref={view}
      style={StyleSheet.absoluteFill}
      file={file}
      preferences={preferences}
      onPublicationReady={(publication) => {
        positions.current = publication.positions;
        const count = publication.positions.length;
        latest.current.onReady({
          chapters: outlineChapters(
            readiumOutline(publication.tableOfContents),
            count,
          ),
          files: [],
          pages: count,
        });
        const start = latest.current.start;
        const page = start ? pdfStartPage(start, count) : 0;
        if (page === 0) return;
        arriving.current = page;
        latest.current.onRestoring();
      }}
      onLocationChange={(locator) => {
        const count = positions.current.length;
        const position = locator.locations?.position;
        if (position === undefined || position < 1 || position > count) return;
        const page = position - 1;
        if (arriving.current !== null && page !== arriving.current) {
          // The saved place was not one the view could open at; the document is loaded now.
          goToPage(arriving.current);
          return;
        }
        arriving.current = null;
        latest.current.onVisibleRange(pdfRange(page, page, count));
        latest.current.onMove({
          locator: pdfLocator(page),
          href: pdfLocator(page),
          fraction: pdfFraction(page, count),
        });
      }}
      onPublicationError={() => latest.current.onError()}
    />
  );
}
