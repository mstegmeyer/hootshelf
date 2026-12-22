import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet } from "react-native";
import {
  type Locator,
  ReadiumView,
  type ReadiumViewRef,
  type SearchPage,
} from "react-native-readium";
import {
  mapContents,
  type PositionMark,
  positionAt,
  progressionAt,
  startTarget,
} from "../../data/pages.ts";
import { reopensAtPlace } from "../../data/restore.ts";
import { hitMarks } from "../../data/search-mark.ts";
import { arrivedAt, relaidOut, startAnchor } from "./anchor.ts";
import type { EngineProps, HitPage, Look, Target } from "./engine-types.ts";
import { onCenterTap, onVisibleRange } from "./reader-support";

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
 * Native 0.88 asserts in debug builds.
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
  // Bumped to mount the view again, see reopensAtPlace.
  const [mounts, setMounts] = useState(0);
  const reopened = useRef(false);
  const preferences = useMemo(() => preferencesFor(props.look), [props.look]);
  const decorations = useMemo(
    () => hitMarks(props.hit ? parseLocator(props.hit) : null, props.look.mark),
    [props.hit, props.look.mark],
  );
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
    return () => {
      taps.remove();
      ranges.remove();
    };
  }, []);

  const goTo = useCallback((target: Target) => {
    if ("locator" in target) {
      const locator = parseLocator(target.locator);
      if (locator) view.current?.goTo(locator);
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
      view.current?.goTo({ href: target.href, type: "application/xhtml+xml" });
    }
  }, []);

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

  // Without `selectionActions`, which would replace the platform's own selection
  // menu (with Look Up on iOS).
  return (
    <ReadiumView
      key={mounts}
      ref={view}
      style={StyleSheet.absoluteFill}
      file={file}
      preferences={preferences}
      decorations={decorations}
      onPublicationReady={(publication) => {
        positions.current = publication.positions;
        marks.current = publication.positions.map((position) => ({
          href: position.href,
          fraction: position.locations?.totalProgression ?? 0,
        }));
        latest.current.onReady({
          chapters: mapContents(publication.tableOfContents, marks.current),
          pages: null,
        });
        if (reopened.current) {
          // The reopened view's first location ends the jump begun before it.
          latest.current.onRestoring();
          return;
        }
        const opening = latest.current.start;
        if (!opening) return;
        const target = startTarget(
          {
            href: parseLocator(opening.locator)?.href ?? null,
            fraction: opening.fraction,
          },
          marks.current,
        );
        if (target === "locator") return;
        const progression = progressionAt(marks.current, opening.fraction);
        // Android: Readium Kotlin reports no more locations after an unknown
        // initial href, so the book is opened again at the place instead of
        // going there (iOS does).
        const reopenAt = positions.current[target];
        if (
          reopenAt &&
          reopensAtPlace(process.env.EXPO_OS, target, reopened.current)
        ) {
          reopened.current = true;
          latest.current.onRestoring();
          setFile({
            url: props.uri,
            initialLocation: {
              ...reopenAt,
              locations: { ...reopenAt.locations, progression },
            },
          });
          setMounts((count) => count + 1);
          return;
        }
        // The book opens at its start anyway, and a goTo to where it already
        // is posts no location event to end the jump.
        if (target === 0 && progression === 0) return;
        const position = positions.current[target];
        if (!position) return;
        latest.current.onRestoring();
        view.current?.goTo({
          ...position,
          locations: { ...position.locations, progression },
        });
      }}
      onLocationChange={(locator) => {
        const arrival = arrivedAt(anchor.current, locator, Date.now());
        anchor.current = arrival.anchor;
        if (arrival.returnTo) {
          latest.current.onReturning();
          view.current?.goTo(arrival.returnTo);
          return;
        }
        const fraction = locator.locations?.totalProgression;
        if (fraction === undefined) return;
        latest.current.onMove({
          locator: JSON.stringify(locator),
          href: locator.href,
          fraction,
        });
      }}
      onPublicationError={() => latest.current.onError()}
    />
  );
}
