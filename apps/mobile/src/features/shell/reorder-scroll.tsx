import { HeaderHeightContext } from "expo-router/react-navigation";
import {
  createContext,
  type ReactNode,
  type Ref,
  type RefObject,
  use,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

/** What a `ReorderList` knows of the page around it. */
type Page = {
  view: RefObject<ScrollViewInstance | null>;
  /** As of now, and told to the listeners when it changes. */
  place: { offset: number; height: number; contentHeight: number };
  listeners: Set<() => void>;
  /** The part of the window in which the page shows, with no bars over it. */
  visible: { top: number; bottom: number };
  /** Shows the held row above the contents, which scroll by under it. */
  setLifted: (row: ReactNode) => void;
};

const PageContext = createContext<Page | null>(null);

export function useReorderPage(): Page {
  const page = use(PageContext);
  if (!page) throw new Error("A ReorderList belongs in a ReorderScroll");
  return page;
}

/**
 * The scroll view of a page with a `ReorderList` in it, which goes along when
 * a row is dragged to its edge, and refreshes when pulled down.
 */
export function ReorderScroll({
  ref,
  refreshing,
  onRefresh,
  coveredBelow,
  onScroll,
  onLayout,
  onContentSizeChange,
  children,
  ...props
}: Omit<ScrollViewProps, "refreshControl"> & {
  ref?: Ref<ScrollViewInstance | null>;
  refreshing: boolean;
  onRefresh: () => void;
  /** How far from the window's bottom the bars reach. */
  coveredBelow: number;
}) {
  const view = useRef<ScrollViewInstance>(null);
  useImperativeHandle(ref, () => view.current as ScrollViewInstance, []);
  const [place] = useState({ offset: 0, height: 0, contentHeight: 0 });
  const [listeners] = useState(() => new Set<() => void>());
  const [lifted, setLifted] = useState<ReactNode>(null);
  const top = use(HeaderHeightContext) ?? 0;
  const bottom = useWindowDimensions().height - coveredBelow;

  const changed = (now: Partial<Page["place"]>) => {
    Object.assign(place, now);
    for (const listener of listeners) listener();
  };

  return (
    <PageContext
      value={{ view, place, listeners, visible: { top, bottom }, setLifted }}
    >
      <View style={styles.page}>
        <ScrollView
          scrollEventThrottle={16}
          {...props}
          // Or iOS would not scroll on to the rows that the title bar and the
          // tab bar cover at either end of the page.
          scrollToOverflowEnabled
          ref={view}
          onScroll={(event) => {
            onScroll?.(event);
            changed({ offset: event.nativeEvent.contentOffset.y });
          }}
          onLayout={(event) => {
            onLayout?.(event);
            changed({ height: event.nativeEvent.layout.height });
          }}
          onContentSizeChange={(width, height) => {
            onContentSizeChange?.(width, height);
            changed({ contentHeight: height });
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              // On Android it takes a drag down for itself, whoever holds the touch.
              enabled={lifted === null}
            />
          }
        >
          {children}
        </ScrollView>
        {lifted !== null && (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.above}
          >
            {lifted}
          </View>
        )}
      </View>
    </PageContext>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  above: { ...StyleSheet.absoluteFill, overflow: "hidden" },
});
