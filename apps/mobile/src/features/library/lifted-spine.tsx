import { useFocusEffect } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
import {
  type RefObject,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type NativeTouchEvent,
  PanResponder,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Room, ShelfCopy } from "../../data/shelves.ts";
import { feel } from "../shell/feel.ts";
import { edgeSpeed } from "../shell/reorder.ts";
import { useHasSideBar } from "../shell/side-space.tsx";
import { whenInterrupted } from "../shell/while-active.ts";
import {
  glideAt,
  type Heard,
  heldAfter,
  scrolledTo,
  settleAt,
  stillStands,
  targetAt,
} from "./lift.ts";
import { SpineFace } from "./spine.tsx";

/** How far the finger goes before a lifted spine follows it. */
const slop = 8;
/** Longer than this between two frames and the page would jump. */
const longestFrame = 50;

/** How far a page can be scrolled. */
const mostOf = (
  page: { height: number; contentHeight: number },
  below: number,
) => page.contentHeight - page.height + below;

type Lifted = { copy: ShelfCopy; from: string };
type Point = { x: number; y: number };
/** `id` is the touch's, as other fingers may come and go. */
export type Finger = Point & { id: NativeTouchEvent["identifier"] };

/**
 * Lifts a spine held in a row and puts it on the shelf where it is let go. It
 * is drawn above the page, or its row would cut it off. Without having moved
 * it, letting go asks for the place instead.
 */
export function useLift({
  rooms,
  list,
  covered,
  onDrop,
  onAsk,
}: {
  rooms: Room[];
  list: RefObject<{
    scrollToOffset: (to: { offset: number; animated: boolean }) => void;
  } | null>;
  /** How far from the window's bottom the bars reach. */
  covered: number;
  onDrop: (lifted: Lifted, to: string) => void;
  onAsk: (lifted: Lifted) => void;
}) {
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const headerHeight = use(HeaderHeightContext) ?? 0;
  const windowHeight = useWindowDimensions().height;
  // iOS scrolls that much beyond the contents, for the bar below them.
  const insets = useSafeAreaInsets();
  const below = process.env.EXPO_OS === "ios" ? insets.bottom : 0;
  const still = useReducedMotion();
  const hasSideBar = useHasSideBar();
  const at = { x: useSharedValue(0), y: useSharedValue(0) };
  const root = useRef<ViewInstance>(null);
  const [shelves] = useState(() => new Map<string, ViewInstance>());
  const page = useRef({
    offset: null as number | null,
    height: 0,
    contentHeight: 0,
  });

  // What the touch and the frames find is what is true by then.
  const now = {
    list,
    covered,
    headerHeight,
    windowHeight,
    below,
    statusBar: insets.top,
    still,
    hasSideBar,
    onDrop,
    onAsk,
  };
  const latest = useRef(now);
  latest.current = now;

  const drag = useRef<{
    lifted: Lifted;
    id: Finger["id"];
    start: Point;
    finger: Point;
    origin: Point;
    width: number;
    moving: boolean;
    /** Its finger has gone while another still rests on the page. */
    letGo: boolean;
    target: string | null;
    /** How far the page was scrolled as the spine was lifted, and is now. */
    began: number;
    offset: number;
    time: number;
    frame: number;
  } | null>(null);

  const visible = () => {
    const { headerHeight, windowHeight, covered } = latest.current;
    return { top: headerHeight, bottom: windowHeight - covered };
  };

  /** Where the finger is now over, measured afresh as the page may have moved. */
  const aim = () => {
    const row = drag.current;
    if (!row?.moving) return;
    const found: { locationId: string; top: number; height: number }[] = [];
    for (const [locationId, view] of shelves) {
      // Answers at once.
      view.measureInWindow((_x, top, _width, height) =>
        found.push({ locationId, top, height }),
      );
    }
    const { top, bottom } = visible();
    const { y } = row.finger;
    const next =
      y < top || y > bottom
        ? null
        : targetAt(row.finger, found, {
            left: row.origin.x,
            width: row.width,
          });
    if (next === row.target) return;
    row.target = next;
    if (next !== null) feel("tick");
    setTarget(next);
  };

  // iOS has the page begin below the title bar until it is scrolled.
  const restingOffset = () =>
    process.env.EXPO_OS === "ios" ? -latest.current.headerHeight : 0;

  const scrollAtEdge = (time: number) => {
    const row = drag.current;
    if (!row) return;
    row.frame = requestAnimationFrame(scrollAtEdge);
    const passed = Math.max(0, Math.min(time - row.time, longestFrame));
    row.time = time;
    if (!row.moving) return;
    const { top, bottom } = visible();
    const speed = edgeSpeed(row.finger.y - top, bottom - top);
    if (speed !== 0) {
      const next = scrolledTo(row.offset, (speed * passed) / 1000, {
        rest: restingOffset(),
        most: mostOf(page.current, latest.current.below),
      });
      if (next !== row.offset) {
        row.offset = next;
        latest.current.list.current?.scrollToOffset({
          offset: next,
          animated: false,
        });
      }
    }
    aim();
  };

  /**
   * Every way a drag ends comes through here: the spine goes, the lists scroll
   * again and the page stops going along. It goes back unless `then` says more.
   * Only refs and setters, so it is good from any render.
   */
  const end = useCallback((then: "ask" | "drop" | "back" = "back") => {
    const row = drag.current;
    if (!row) return;
    cancelAnimationFrame(row.frame);
    drag.current = null;
    // iOS unfolds or folds a large title only after a scroll by finger.
    const { list, headerHeight, below, statusBar, still, hasSideBar } =
      latest.current;
    const most = mostOf(page.current, below);
    const rest = -headerHeight;
    const settled = settleAt(row, { rest, statusBar });
    const glide = hasSideBar && glideAt(row, { rest, most });
    if (settled !== null && process.env.EXPO_OS === "ios") {
      list.current?.scrollToOffset({ offset: settled, animated: !still });
    } else if (glide) {
      list.current?.scrollToOffset({ offset: glide.from, animated: false });
      list.current?.scrollToOffset({ offset: glide.to, animated: true });
    }
    setLifted(null);
    setTarget(null);
    if (then === "ask") latest.current.onAsk(row.lifted);
    if (then === "drop" && row.target) {
      latest.current.onDrop(row.lifted, row.target);
    }
  }, []);

  const hear = useCallback(
    (heard: Heard, event?: GestureResponderEvent) => {
      const row = drag.current;
      if (!row) return;
      const ids = (touches: readonly NativeTouchEvent[] = []) =>
        touches.map(({ identifier }) => identifier);
      const next = heldAfter({ ...row, from: row.lifted.from }, heard, {
        changed: ids(event?.nativeEvent.changedTouches),
        touches: ids(event?.nativeEvent.touches),
      });
      if (next === "letGo") {
        row.letGo = true;
        cancelAnimationFrame(row.frame);
      } else if (next) {
        end(next);
      }
    },
    [end],
  );

  // The page left, or gone.
  useFocusEffect(useCallback(() => () => end(), [end]));

  useEffect(() => whenInterrupted(end), [end]);

  const place = (finger: Point, origin: Point) => {
    at.x.value = finger.x - origin.x;
    at.y.value = finger.y - origin.y;
  };

  const gone = lifted !== null && !stillStands(rooms, lifted);
  useEffect(() => {
    // A sync took it away or elsewhere while it was held.
    if (gone) end();
  }, [gone, end]);

  const take = (what: Lifted, { id, ...finger }: Finger) => {
    end();
    root.current?.measureInWindow((x, y, width) => {
      const origin = { x, y };
      const began = page.current.offset ?? restingOffset();
      drag.current = {
        lifted: what,
        id,
        width,
        start: finger,
        finger,
        origin,
        moving: false,
        letGo: false,
        target: null,
        began,
        offset: began,
        time: performance.now(),
        frame: requestAnimationFrame(scrollAtEdge),
      };
      place(finger, origin);
      feel("press");
      setLifted(what);
    });
  };

  /** Where the finger that lifted the spine is, if the event tells. */
  const lifting = ({ nativeEvent }: GestureResponderEvent) =>
    nativeEvent.touches.find(
      ({ identifier }) => identifier === drag.current?.id,
    );

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (event) => {
        const row = drag.current;
        const touch = lifting(event);
        return (
          !!row &&
          !!touch &&
          Math.hypot(touch.pageX - row.start.x, touch.pageY - row.start.y) >
            slop
        );
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        if (drag.current) drag.current.moving = true;
      },
      onPanResponderMove: (event) => {
        const row = drag.current;
        const touch = lifting(event);
        // A new finger may get the number of the one that has gone.
        if (!row || row.letGo || !touch) return;
        row.finger = { x: touch.pageX, y: touch.pageY };
        place(row.finger, row.origin);
        aim();
      },
      onPanResponderEnd: (event) => hear("responderEnd", event),
      onPanResponderRelease: (event) => hear("responderRelease", event),
      onPanResponderTerminate: (event) => hear("responderTerminate", event),
    }),
  ).current;

  const follow = useAnimatedStyle(() => ({
    transform: [{ translateX: at.x.get() }, { translateY: at.y.get() }],
  }));

  return {
    lifted,
    target,
    take,
    /** For a spine whose row goes away while it is lifted. */
    rowGone: (copyId: string) => {
      if (drag.current?.lifted.copy.copyId === copyId) hear("rowGone");
    },
    /** For the view around the page. */
    page: {
      ref: root,
      ...pan.panHandlers,
      // Not `onPressOut`, which a call or the app switcher sets off too.
      onTouchEnd: (event: GestureResponderEvent) => hear("touchEnd", event),
      onTouchCancel: (event: GestureResponderEvent) =>
        hear("touchCancel", event),
      onTouchStartCapture: (event: GestureResponderEvent) =>
        hear("touchStart", event),
    },
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      page.current.offset = nativeEvent.contentOffset.y;
    },
    /** For the list, whose ends the page goes along to. */
    list: {
      // Or iOS would not scroll on to what the title bar and the tab bar cover.
      scrollToOverflowEnabled: true,
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        page.current.height = nativeEvent.layout.height;
      },
      onContentSizeChange: (_width: number, height: number) => {
        page.current.contentHeight = height;
      },
    },
    /** Each shelf says which view it is, to be found under the finger. */
    keep: (locationId: string) => (view: ViewInstance | null) => {
      if (view) shelves.set(locationId, view);
      return () => {
        shelves.delete(locationId);
      };
    },
    above: lifted && (
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.above}
      >
        <Animated.View style={[styles.spine, follow]}>
          <SpineFace book={lifted.copy.book} />
        </Animated.View>
      </View>
    ),
  };
}

const styles = StyleSheet.create({
  above: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  // Centred on the finger, whatever its size.
  spine: {
    position: "absolute",
    width: 0,
    height: 0,
    alignItems: "center",
    justifyContent: "center",
  },
});
