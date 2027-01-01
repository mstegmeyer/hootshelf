import type { Beside } from "@hootshelf/core";
import {
  memo,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  PanResponder,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
  type ViewProps,
} from "react-native";
import Animated, {
  type AnimatedRef,
  type SharedValue,
  scrollTo,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import type { MenuAction } from "./action-menu";
import { announce } from "./announce.tsx";
import { useCard } from "./card.ts";
import { feel } from "./feel.ts";
import { buttonSpring } from "./form-controls.tsx";
import {
  besideOf,
  type Drag,
  dropBeside,
  edgeStep,
  type Held,
  heldAt,
  intoView,
  type Move,
  orderHeld,
  rowsInView,
  targetOf,
} from "./reorder.ts";
import { useReorderPage } from "./reorder-scroll.tsx";
import { PlatformSymbol } from "./symbol.tsx";
import { TouchHold } from "./touch-hold";

/** As wide and as high as the "…" button beside it. */
const handleSize = 44;
/** A frame that took longer, in milliseconds, scrolls no further. */
const longestFrame = 50;

/** A row's moves for those who do not drag it; empty where nothing moves. */
export type RowMoves = {
  /** For the part of the row that a screen reader reads as the row. */
  accessibility: Pick<
    ViewProps,
    "accessibilityActions" | "onAccessibilityAction"
  >;
  /** For the row's "…" menu. */
  menu: MenuAction[];
};

type RenderRow<T> = (item: T, handle: ReactNode, moves: RowMoves) => ReactNode;

/** Both in one frame, or the held row would tremble while the page goes along. */
function goAlong(
  page: AnimatedRef<ScrollViewInstance>,
  offset: number | null,
  top: SharedValue<number>,
  to: number,
) {
  "worklet";
  if (offset !== null) scrollTo(page, 0, offset, false);
  top.value = to;
}

/**
 * A list whose rows are put into another order: by the handle, which
 * `renderRow` puts at the row's right end, or with the moves it gets for a "…"
 * menu and for a screen reader. Belongs in a `ReorderScroll`, where other things
 * may stand above and below it.
 *
 * Every row is `rowHeight` high, and only those near the screen are drawn. Each
 * keeps its view wherever it goes, and with it a screen reader's focus.
 *
 * `onMoved` makes the move at once, so that `items` have the new order when
 * it returns, and lets the hand feel it. An order that arrives while a row is
 * held waits for the drop.
 */
export function ReorderList<T>({
  items,
  keyOf,
  rowHeight,
  renderRow,
  onMoved,
  movable,
}: {
  items: readonly T[];
  keyOf: (item: T) => string;
  rowHeight: number;
  renderRow: RenderRow<T>;
  onMoved: (item: T, beside: Beside) => void;
  movable: boolean;
}) {
  const { t } = useTranslation("common");
  const page = useReorderPage();
  const windowHeight = useWindowDimensions().height;
  const still = useReducedMotion();
  const ids = items.map(keyOf);
  const byId = new Map(items.map((item, index) => [ids[index] ?? "", item]));
  const draggable = movable && items.length > 1;

  const [held, setHeld] = useState<Held | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [seen, setSeen] = useState({ top: 0, height: windowHeight });

  // A touch and the page's events find here what is true by then. The functions
  // below read nothing else, so that those of the first render stay good.
  const latest = useRef({ ids, byId, rowHeight, onMoved, page, still, t });
  latest.current = { ids, byId, rowHeight, onMoved, page, still, t };
  const list = useRef<ViewInstance>(null);
  /** How far down the page's contents the list begins. */
  const listTop = useRef(0);
  const tops = useRef(new Map<string, SharedValue<number>>());
  const drag = useRef<
    | (Drag & {
        id: string;
        at: number;
        /** The page's place when the finger landed. */
        offset: number;
        /** Where the page shows; null until it is measured. */
        page: { top: number; bottom: number } | null;
        time: number;
        frame: number;
      })
    | null
  >(null);

  /** Tells where the page shows in the window, below and above the bars. */
  const measurePage = (
    tell: (visible: { top: number; bottom: number }, pageTop: number) => void,
  ) => {
    const { view, visible } = latest.current.page;
    view.current?.measureInWindow((_x, y, _width, height) =>
      tell(
        {
          top: Math.max(y, visible.top),
          bottom: Math.min(y + height, visible.bottom),
        },
        y,
      ),
    );
  };

  const take = (pageY: number, locationY: number) => {
    const { ids, rowHeight, page } = latest.current;
    const from = Math.floor(locationY / rowHeight);
    const id = ids[from];
    if (id === undefined) return;
    const taken = {
      ids,
      id,
      from,
      at: from,
      start: pageY,
      dy: 0,
      listTop: pageY - locationY,
      scrolled: 0,
      offset: page.place.offset,
      page: null,
      time: performance.now(),
      frame: requestAnimationFrame(scrollAtEdge),
    };
    drag.current = taken;
    measurePage((visible) => Object.assign(taken, { page: visible }));
    page.setDragging(true);
    setDragged(id);
    setHeld({ ids, id, at: from });
  };

  /** Puts the held row under the finger, and lets the others make room. */
  const follow = (scrolls: boolean) => {
    const row = drag.current;
    const top = row && tops.current.get(row.id);
    if (!row || !top) return;
    const { ids, rowHeight, page } = latest.current;
    const now = heldAt(row, ids, rowHeight);
    const offset = scrolls ? row.offset + row.scrolled : null;
    scheduleOnUI(goAlong, page.view, offset, top, now.top);
    if (now.at === row.at) return;
    row.at = now.at;
    feel("tick");
    setHeld({ ids: row.ids, id: row.id, at: now.at });
  };

  const scrollAtEdge = (now: number) => {
    const row = drag.current;
    if (!row) return;
    row.frame = requestAnimationFrame(scrollAtEdge);
    const passed = Math.max(0, Math.min(now - row.time, longestFrame));
    row.time = now;
    if (!row.page) return;
    const { rowHeight, page } = latest.current;
    let step = edgeStep(row, row.page, rowHeight, passed);
    if (process.env.EXPO_OS === "android") {
      // Its page stops at its end, whatever it is told, and the row would not.
      const { height, contentHeight } = page.place;
      const left = contentHeight - height - row.offset - row.scrolled;
      step = Math.min(step, Math.max(0, left));
    }
    if (step === 0) return;
    row.scrolled += step;
    follow(true);
  };

  const end = () => {
    if (!drag.current) return;
    cancelAnimationFrame(drag.current.frame);
    drag.current = null;
    setHeld(null);
    latest.current.page.setDragging(false);
  };

  const drop = () => {
    const row = drag.current;
    if (!row) return;
    const { ids, byId, onMoved } = latest.current;
    const beside = dropBeside(row, ids);
    const item = byId.get(row.id);
    // Before the end, or the rows would set off for the places they had.
    if (beside && item !== undefined) onMoved(item, beside);
    end();
  };

  const grip = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) =>
        take(nativeEvent.pageY, nativeEvent.locationY),
      onPanResponderMove: (_event, { dy }) => {
        if (!drag.current) return;
        drag.current.dy = dy;
        follow(false);
      },
      onPanResponderRelease: drop,
      // The system took the touch: the row goes back.
      onPanResponderTerminate: end,
    }),
  ).current;

  const lost = held !== null && !(draggable && ids.includes(held.id));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `end` is good from any render
  useEffect(() => {
    if (lost) end();
  }, [lost]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the list goes
  useEffect(() => end, []);

  const look = () => {
    const { page, rowHeight, ids } = latest.current;
    setSeen((before) => {
      const now = {
        top: listTop.current - page.place.offset,
        height: page.place.height || before.height,
      };
      const [drawn, wanted] = [before, now].map((from) =>
        rowsInView({ ...from, rowHeight, count: ids.length }),
      );
      return drawn?.first === wanted?.first && drawn?.last === wanted?.last
        ? before
        : now;
    });
  };
  const measureList = () => {
    const contents = latest.current.page.view.current?.getInnerViewRef();
    if (!contents) return;
    list.current?.measureLayout(contents, (_left, top) => {
      listTop.current = top;
      look();
    });
  };
  const { listeners, place } = page;
  // biome-ignore lint/correctness/useExhaustiveDependencies: both functions are good from any render
  useEffect(() => {
    let { contentHeight } = place;
    const listener = () => {
      // What stands above the list may have another height.
      if (contentHeight !== place.contentHeight) measureList();
      contentHeight = place.contentHeight;
      look();
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [listeners, place]);

  /** Scrolls to a row that left the screen with a screen reader's focus. */
  const show = (at: number) =>
    measurePage((visible, pageTop) => {
      const { page, rowHeight, still } = latest.current;
      const top = pageTop + listTop.current - page.place.offset;
      const by = intoView(
        { top: top + at * rowHeight, bottom: top + (at + 1) * rowHeight },
        visible,
      );
      if (by === 0) return;
      const y = page.place.offset + by;
      page.view.current?.scrollTo({ y, animated: !still });
    });

  const [move] = useState(() => (id: string, by: Move, focused: boolean) => {
    const { ids, byId, onMoved, t } = latest.current;
    // Worked out only now: the order may have changed while the menu was open.
    const from = ids.indexOf(id);
    const to = targetOf(by, from, ids.length);
    const beside = to === null ? null : besideOf(ids, from, to);
    const item = byId.get(id);
    if (drag.current || to === null || !beside || item === undefined) return;
    setMoved(id);
    onMoved(item, beside);
    announce(t("order.place", { place: to + 1, total: ids.length }));
    if (focused) show(to);
  });
  const [register] = useState(() => (id: string, top: SharedValue<number>) => {
    tops.current.set(id, top);
    return () => {
      tops.current.delete(id);
    };
  });

  const order = (held && orderHeld(held, ids)) ?? ids;
  const near = rowsInView({ ...seen, rowHeight, count: order.length });
  const drawn = order
    .map((id, slot) => ({ id, slot, item: byId.get(id) }))
    .filter(
      ({ id, slot }) =>
        (slot >= near.first && slot <= near.last) ||
        // The one under the finger or the focus, and one on its way.
        id === dragged ||
        id === moved,
    )
    // Not in the list's order: a view that changes its place among the others
    // is taken out for a moment, and the focus with it.
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  return (
    <View
      ref={list}
      onLayout={measureList}
      style={{ height: order.length * rowHeight }}
    >
      <View collapsable={false} style={StyleSheet.absoluteFill}>
        {drawn.map(
          ({ id, slot, item }) =>
            item !== undefined && (
              <Row
                key={id}
                id={id}
                item={item}
                slot={slot}
                count={order.length}
                height={rowHeight}
                held={held?.id === id}
                above={dragged === id}
                movable={draggable}
                renderRow={renderRow}
                move={move}
                register={register}
              />
            ),
        )}
      </View>
      {draggable && (
        // One for all rows, and not in them: a row that comes above the others
        // is taken out for a moment too, and would lose the touch on it.
        <TouchHold
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={fixed.handles}
          {...grip.panHandlers}
        />
      )}
    </View>
  );
}

// Draws again only what has moved: dragging changes the list at every place.
const Row = memo(MovingRow) as typeof MovingRow;

function MovingRow<T>({
  id,
  item,
  slot,
  count,
  height,
  held,
  above,
  movable,
  renderRow,
  move,
  register,
}: {
  id: string;
  item: T;
  slot: number;
  count: number;
  height: number;
  /** The finger leads it. */
  held: boolean;
  /** Dragged last, and so on its way over the others. */
  above: boolean;
  movable: boolean;
  renderRow: RenderRow<T>;
  move: (id: string, by: Move, focused: boolean) => void;
  register: (id: string, top: SharedValue<number>) => () => void;
}) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("common");
  const still = useReducedMotion();
  const top = useSharedValue(slot * height);
  const lifted = useSharedValue(0);

  useLayoutEffect(() => register(id, top), [register, id, top]);
  useLayoutEffect(() => {
    if (held) return;
    const to = slot * height;
    top.value = still ? to : withSpring(to, buttonSpring);
  }, [held, slot, height, still, top]);
  useLayoutEffect(() => {
    lifted.value = withSpring(held ? 1 : 0, buttonSpring);
  }, [held, lifted]);

  // `top` and no transform: TalkBack goes through the rows by their layout.
  const placed = useAnimatedStyle(() => ({
    top: top.value,
    transform: [{ scale: still ? 1 : 1 + 0.03 * lifted.value }],
  }));
  const raised = useAnimatedStyle(() => ({ opacity: lifted.value }));

  const moves = (
    [
      { name: "earlier", label: t("order.earlier") },
      { name: "later", label: t("order.later") },
      { name: "toTop", label: t("order.toTop") },
    ] as const
  ).filter(({ name }) => movable && targetOf(name, slot, count) !== null);

  return (
    <Animated.View
      style={[fixed.row, { height }, above && fixed.above, placed]}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.raised, card, raised]}
      />
      {renderRow(item, movable ? <Handle /> : null, {
        accessibility: {
          accessibilityActions: moves.map(({ name, label }) => ({
            name,
            label,
          })),
          onAccessibilityAction: ({ nativeEvent }) => {
            const { actionName } = nativeEvent;
            const chosen = moves.find(({ name }) => name === actionName);
            if (chosen) move(id, chosen.name, true);
          },
        },
        menu: moves.map(({ name, label }) => ({
          label,
          onPress: () => move(id, name, false),
        })),
      })}
    </Animated.View>
  );
}

/** Only what is seen of it: the list itself takes the touches. */
function Handle() {
  const colors = useColors();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={fixed.handle}
    >
      <PlatformSymbol
        name="line.3.horizontal"
        size={18}
        color={colors.inkMuted}
        contain
      />
    </View>
  );
}

const fixed = StyleSheet.create({
  handles: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: handleSize,
  },
  handle: {
    width: handleSize,
    height: handleSize,
    alignItems: "center",
    justifyContent: "center",
  },
  row: { position: "absolute", left: 0, right: 0 },
  above: { zIndex: 1 },
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    raised: {
      ...StyleSheet.absoluteFill,
      // Its round corners would cut into a cover at the row's edge.
      left: -8,
      right: -8,
      boxShadow: `0 4px 16px ${colors.shadow}2e`,
    },
  }),
);
