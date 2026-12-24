import { useImperativeHandle, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  outlineChapters,
  parsePdfPage,
  pdfFraction,
  pdfLocator,
  pdfPageAt,
  pdfRange,
  pdfStartPage,
} from "../../data/pdf-pages.ts";
import type { EngineProps, HitPage, Target } from "./engine-types.ts";
import { footerBottom } from "./footer-bottom.ts";
import { type PdfHitPage, PdfView, type PdfViewHandle } from "./pdf-view.tsx";

const noHits: HitPage = {
  hits: [],
  more: false,
  total: null,
  supported: false,
};

/** PDFKit searches a PDF's text, so the reader offers Search for one. */
export const pdfCanSearch = true;

export function PdfEngine(props: EngineProps) {
  const view = useRef<PdfViewHandle>(null);
  const insets = useSafeAreaInsets();
  const [startPage, setStartPage] = useState(-1);
  const pageCount = useRef(0);
  const shownFirst = useRef<number | null>(null);
  const jumping = useRef(false);
  // The latest callbacks, so that the handle is made once.
  const latest = useRef(props);
  latest.current = props;

  useImperativeHandle(props.ref, () => {
    const hitPage = (page: PdfHitPage): HitPage => ({
      hits: page.hits.map((hit) => ({
        locator: pdfLocator(hit.page),
        fraction: pdfFraction(hit.page, pageCount.current),
        chapter: null,
        before: hit.before,
        match: hit.match,
        after: hit.after,
      })),
      more: page.more,
      total: page.total,
      supported: page.supported,
    });
    const pageOf = (target: Target) => {
      if (pageCount.current === 0) return null;
      if ("fraction" in target) {
        return pdfPageAt(target.fraction, pageCount.current);
      }
      const locator = "locator" in target ? target.locator : target.href;
      return parsePdfPage(locator, pageCount.current);
    };
    return {
      goTo(target) {
        const page = pageOf(target);
        if (page === null || !view.current) return;
        void view.current.goToPage(page);
      },
      search: async (query) =>
        view.current ? hitPage(await view.current.search(query)) : noHits,
      searchMore: async () =>
        view.current ? hitPage(await view.current.searchMore()) : noHits,
      cancelSearch() {
        void view.current?.cancelSearch();
      },
    };
  }, []);

  // Hiding the status bar with the controls changes an iPad's top inset; 24 keeps the page from moving.
  const insetTop = Math.max(insets.top, 24);

  return (
    <PdfView
      ref={view}
      style={StyleSheet.absoluteFill}
      uri={props.uri}
      startPage={startPage}
      columns={props.look.columns}
      pageColor={props.look.page}
      insetTop={insetTop}
      insetBottom={footerBottom(insets.bottom) + 20}
      onLoad={({ nativeEvent }) => {
        pageCount.current = nativeEvent.pageCount;
        latest.current.onReady({
          chapters: outlineChapters(nativeEvent.outline, nativeEvent.pageCount),
          files: [],
          pages: nativeEvent.pageCount,
        });
        const start = latest.current.start;
        setStartPage(start ? pdfStartPage(start, nativeEvent.pageCount) : 0);
      }}
      onPageChange={({ nativeEvent: { first, last, link } }) => {
        latest.current.onVisibleRange(pdfRange(first, last, pageCount.current));
        if (link) {
          latest.current.onJumping();
          jumping.current = true;
        }
        // A jump inside the spread on screen is not an arrival: no way back is offered.
        if (first === shownFirst.current && !jumping.current) return;
        shownFirst.current = first;
        jumping.current = false;
        latest.current.onMove({
          locator: pdfLocator(first),
          href: pdfLocator(first),
          fraction: pdfFraction(first, pageCount.current),
        });
      }}
      onCenterTap={() => latest.current.onCenterTap()}
      onError={() => latest.current.onError()}
    />
  );
}
