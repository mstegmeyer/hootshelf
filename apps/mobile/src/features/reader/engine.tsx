import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { PixelRatio, StyleSheet } from "react-native";
import {
  type Locator,
  ReadiumView,
  type ReadiumViewRef,
  type SearchPage,
} from "react-native-readium";
import { blend, edgeAt, highlightIdOf } from "../../data/highlights.ts";
import {
  mapContents,
  type PositionMark,
  positionAt,
  progressionAt,
  startTarget,
} from "../../data/pages.ts";
import {
  type Opening,
  openingReport,
  reopensAtPlace,
} from "../../data/restore.ts";
import { hitMarks } from "../../data/search-mark.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { arrivedAt, relaidOut, startAnchor } from "./anchor.ts";
import type { EngineProps, HitPage, Look, Target } from "./engine-types.ts";
import {
  onCenterTap,
  onPage,
  onSelection,
  onVisibleRange,
} from "./reader-support";

function parseLocator(json: string): Locator | null {
  try {
    return JSON.parse(json) as Locator;
  } catch {
    return null;
  }
}

// Readium takes a line height of 1–2 and margins of 0–4 around its own 1.
// Without a line height a page comes out near 1.4 on iOS and 1.5 on Android
// (measured), so both steps sit clearly above that.
const lineHeights = { wider: 1.75, widest: 2 } as const;
const pageMargins = { narrow: 0.5, wide: 2 } as const;

function preferencesFor(look: Look) {
  return {
    scroll: false,
    columnCount: look.columns === 2 ? ("2" as const) : ("1" as const),
    fontSize: look.textSize,
    theme: look.theme,
    backgroundColor: look.page,
    textColor: look.ink,
    ...(look.typeface === "literata" && { fontFamily: "Literata" }),
    ...(look.typeface === "system" && { fontFamily: "system-ui" }),
    // Readium applies a line height only with the publisher's styles off.
    ...(look.lineSpacing !== "book" && {
      publisherStyles: false,
      lineHeight: lineHeights[look.lineSpacing],
    }),
    ...(look.margins !== "book" && { pageMargins: pageMargins[look.margins] }),
  };
}

const rightToLeft = ["ar", "fa", "he", "ur", "yi"];

const noHits: HitPage = {
  hits: [],
  more: false,
  total: null,
  supported: false,
};

/**
 * A hit keeps its text: Readium goes to a locator with `text.highlight` by
 * looking the text up in the chapter (`readium.scrollToLocator`), and marks it
 * the same way. Its progression would not lead there: Readium Swift gives the
 * index of the hit's element among the chapter's elements, which runs ahead of
 * the text where short ones gather (a list of illustrations), and Readium
 * Kotlin the hit's share of the chapter's text, which leaves out pictures.
 */
function hitPage(page: SearchPage | undefined): HitPage {
  if (!page) return noHits;
  return {
    hits: page.results.map(({ locator, before, highlight, after }) => ({
      locator: JSON.stringify(locator),
      fraction: locator.locations?.totalProgression ?? null,
      chapter: locator.title ?? null,
      before: before ?? "",
      match: highlight ?? "",
      after: after ?? "",
    })),
    more: page.hasMore,
    // The wrapper reports the hits found so far (`iterator.resultCount`) until the last page.
    total: page.hasMore ? null : (page.totalCount ?? null),
    supported: page.isSupported,
  };
}

/**
 * An EPUB in Readium. The patch of `react-native-readium` leaves the page
 * without a position label, lets only the left and right edges turn pages,
 * sends middle taps and the visible range to `modules/reader-support`, adds
 * Literata, and gives the generated iOS view default props, without which React
 * Native 0.88 asserts in debug builds. For highlights it draws them behind the
 * text and keeps the system's selection actions beside the given ones, which
 * arrive through `modules/reader-support` with their place in the chapter.
 */
export function ReaderEngine(props: EngineProps) {
  const view = useRef<ReadiumViewRef>(null);
  const positions = useRef<Locator[]>([]);
  const marks = useRef<PositionMark[]>([]);
  // The latest callbacks, so that the subscriptions are made once.
  const latest = useRef(props);
  latest.current = props;

  // Once per mount: a new object may reopen the book.
  const [file, setFile] = useState(() => {
    const initialLocation = props.start
      ? parseLocator(props.start.locator)
      : null;
    return { url: props.uri, ...(initialLocation && { initialLocation }) };
  });
  const opening = useRef<Opening | null>(
    file.initialLocation
      ? { at: file.initialLocation, startShown: false }
      : null,
  );
  // Bumped to mount the view again, see reopensAtPlace.
  const [mounts, setMounts] = useState(0);
  // The view in charge: what a replaced one still reports is dropped.
  const current = useRef(0);
  const reopened = useRef(false);
  const preferences = useMemo(() => preferencesFor(props.look), [props.look]);
  const drawn = props.highlights?.decorations;
  const decorations = useMemo(
    () => [
      ...(drawn ?? []),
      ...hitMarks(
        props.hit ? parseLocator(props.hit) : null,
        // The patch draws decorations opaque, so the mark is mixed here.
        blend(props.look.mark, props.look.page, 0.3),
      ),
    ],
    [drawn, props.hit, props.look.mark, props.look.page],
  );
  // Once per mount: Readium takes the menu's entries when the book opens.
  const [selectionActions] = useState(() => props.highlights?.actions ?? []);
  const width = usePaneWidth();
  const leftToRight = useRef(true);
  const anchor = useRef(startAnchor<Locator>());
  const { textSize, typeface, lineSpacing, margins, columns } = props.look;
  const layout = `${textSize}|${typeface}|${lineSpacing}|${margins}|${columns}`;
  const shownLayout = useRef(layout);

  useEffect(() => {
    if (shownLayout.current === layout) return;
    shownLayout.current = layout;
    // Readium Swift keeps its scroll offset through a relayout, which is other
    // text; Readium Kotlin goes back to its place itself.
    if (process.env.EXPO_OS !== "ios") return;
    anchor.current = relaidOut(anchor.current, Date.now());
  }, [layout]);

  useEffect(() => {
    const taps = onCenterTap(() => latest.current.onCenterTap());
    const ranges = onVisibleRange((range) =>
      latest.current.onVisibleRange(range),
    );
    const pages = onPage((page) => latest.current.onPage?.(page));
    const selections = onSelection((selection) =>
      latest.current.highlights?.onSelection(selection),
    );
    return () => {
      selections.remove();
      pages.remove();
      taps.remove();
      ranges.remove();
    };
  }, []);

  // A jump into another file can land elsewhere in it (Readium Kotlin at its
  // end when going back, Readium Swift now and then), so once that file shows
  // the reader goes there again. No event follows where it already was right.
  const shown = useRef<string | null>(null);
  const landing = useRef<{
    target: Locator;
    held?: ReturnType<typeof setTimeout>;
  } | null>(null);
  const forgetLanding = useCallback(() => {
    clearTimeout(landing.current?.held);
    landing.current = null;
  }, []);
  useEffect(() => forgetLanding, [forgetLanding]);

  const report = (locator: Locator) => {
    const fraction = locator.locations?.totalProgression;
    if (fraction === undefined) return;
    latest.current.onMove({
      locator: JSON.stringify(locator),
      href: locator.href,
      fraction,
    });
  };

  const goTo = useCallback(
    (target: Target) => {
      forgetLanding();
      // Where the person goes now is not the opening's arrival.
      opening.current = null;
      if ("locator" in target) {
        const locator = parseLocator(target.locator);
        if (locator) {
          if (locator.href !== shown.current) {
            landing.current = { target: locator };
          }
          view.current?.goTo(locator);
        }
      } else if ("fraction" in target) {
        const position =
          positions.current[positionAt(marks.current, target.fraction)];
        const place = position && {
          ...position,
          locations: {
            ...position.locations,
            progression: progressionAt(marks.current, target.fraction),
          },
        };
        if (place) view.current?.goTo(place);
      } else {
        view.current?.goTo({
          href: target.href,
          type: "application/xhtml+xml",
        });
      }
    },
    [forgetLanding],
  );

  useImperativeHandle(
    props.ref,
    () => ({
      goTo,
      search: async (query) => hitPage(await view.current?.search(query)),
      searchMore: async () =>
        hitPage(await view.current?.loadMoreSearchResults()),
      cancelSearch: () => view.current?.cancelSearch(),
    }),
    [goTo],
  );

  return (
    <ReadiumView
      key={mounts}
      ref={view}
      style={StyleSheet.absoluteFill}
      file={file}
      preferences={preferences}
      decorations={decorations}
      selectionActions={selectionActions}
      onDecorationActivated={({ decoration, group, point }) => {
        if (!group.startsWith("highlight")) return;
        // Android reports pixels.
        const scale = process.env.EXPO_OS === "android" ? PixelRatio.get() : 1;
        // A tap on a highlight near an edge turns the page, as beside it.
        const edge = point && edgeAt(point.x / scale, width);
        if (!edge) {
          latest.current.highlights?.onTap(highlightIdOf(decoration.id));
        } else if ((edge === "right") === leftToRight.current) {
          view.current?.goForward();
        } else {
          view.current?.goBackward();
        }
      }}
      onPublicationReady={(publication) => {
        const language = publication.metadata.language?.[0]?.slice(0, 2);
        leftToRight.current = !rightToLeft.includes(language ?? "");
        positions.current = publication.positions;
        marks.current = publication.positions.map((position) => ({
          href: position.href,
          fraction: position.locations?.totalProgression ?? 0,
        }));
        latest.current.onReady({
          chapters: mapContents(publication.tableOfContents, marks.current),
          pages: null,
        });
        const start = latest.current.start;
        if (reopened.current || !start) return;
        const target = startTarget(
          {
            href: parseLocator(start.locator)?.href ?? null,
            fraction: start.fraction,
          },
          marks.current,
        );
        if (target === "locator") return;
        const position = positions.current[target];
        if (!position || !reopensAtPlace(target, reopened.current)) return;
        reopened.current = true;
        latest.current.onStartingOver();
        current.current += 1;
        const initialLocation = {
          ...position,
          locations: {
            ...position.locations,
            progression: progressionAt(marks.current, start.fraction),
          },
        };
        opening.current = { at: initialLocation, startShown: false };
        setFile({ url: props.uri, initialLocation });
        setMounts(current.current);
      }}
      onLocationChange={(locator) => {
        if (mounts !== current.current) return;
        const opened = openingReport(opening.current, locator);
        opening.current = opened.opening;
        if (opened.replacesStart) latest.current.onStartingOver();
        const arrival = arrivedAt(anchor.current, locator, Date.now());
        anchor.current = arrival.anchor;
        if (arrival.returnTo) {
          latest.current.onReturning();
          view.current?.goTo(arrival.returnTo);
          return;
        }
        shown.current = locator.href;
        const jump = landing.current;
        if (jump && jump.target.href === locator.href) {
          if (!jump.held) {
            jump.held = setTimeout(() => {
              landing.current = null;
              report(locator);
            }, 1000);
            latest.current.onLandingAgain?.();
            view.current?.goTo(jump.target);
            return;
          }
          forgetLanding();
        }
        report(locator);
      }}
      onPublicationError={() => latest.current.onError()}
    />
  );
}
