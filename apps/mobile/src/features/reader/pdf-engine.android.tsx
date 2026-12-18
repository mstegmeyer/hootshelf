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
  pageOfReadiumPosition,
  parsePdfPage,
  pdfFraction,
  pdfLocator,
  pdfPageAt,
  pdfRange,
  pdfStartPage,
  readiumOutline,
  readiumPositionOfPage,
} from "../../data/pdf-pages.ts";
import type { EngineProps, HitPage, Target } from "./engine-types.ts";
import { onCenterTap } from "./reader-support";

const noSearch: HitPage = {
  hits: [],
  more: false,
  total: null,
  supported: false,
};

// One page at a time, swiping sideways, as on iOS.
const preferences = { scrollAxis: "horizontal", fit: "width" } as const;

/** Readium's PDF navigator, which has no text search, on a PDF's pages; the page is the locator, as on iOS. */
export function PdfEngine(props: EngineProps) {
  const view = useRef<ReadiumViewRef>(null);
  const pageCount = useRef(0);
  // Any of the publication's locators, as the model for one that goes to a page.
  const model = useRef<Locator | null>(null);
  // The page of the saved place while the view has not arrived there yet.
  const arriving = useRef<number | null>(null);
  // The latest callbacks, so that the subscriptions are made once.
  const latest = useRef(props);
  latest.current = props;
  const [file] = useState(() => ({ url: props.uri }));

  useEffect(() => {
    const taps = onCenterTap(() => latest.current.onCenterTap());
    return () => taps.remove();
  }, []);

  const goToPage = useCallback((page: number) => {
    if (!model.current) return;
    const position = readiumPositionOfPage(page);
    const progression = (position - 1) / pageCount.current;
    view.current?.goTo({
      ...model.current,
      locations: { position, progression, totalProgression: progression },
    });
  }, []);

  useImperativeHandle(props.ref, () => {
    const pageOf = (target: Target) => {
      const count = pageCount.current;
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
        const count = publication.positions.length;
        pageCount.current = count;
        model.current = publication.positions[0] ?? null;
        latest.current.onReady({
          chapters: outlineChapters(
            readiumOutline(publication.tableOfContents),
            count,
          ),
          pages: count,
        });
        const start = latest.current.start;
        const page = start ? pdfStartPage(start, count) : 0;
        if (page === 0) return;
        arriving.current = page;
        latest.current.onRestoring();
        goToPage(page);
      }}
      onLocationChange={(locator) => {
        const count = pageCount.current;
        const position = locator.locations?.position;
        if (count === 0 || position === undefined) return;
        const page = pageOfReadiumPosition(position, count);
        if (page === null) return;
        if (arriving.current !== null && page !== arriving.current) return;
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
