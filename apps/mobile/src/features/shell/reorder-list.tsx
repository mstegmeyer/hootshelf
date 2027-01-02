import type { Beside } from "@hootshelf/core";
import type { TFunction } from "i18next";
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
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
  type ViewProps,
} from "react-native";
import Animated, {
  cancelAnimation,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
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
import { whenInterrupted } from "./while-active.ts";

/** As wide and as high as the "…" button beside it. */
const handleSize = 44;
/** A frame that took longer, in milliseconds, scrolls no further. */
const longestFrame = 50;
/** How long a new view may take to draw a row with its cover, in milliseconds. */
const drawnAfter = 80;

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

/**
 * The held row is drawn a second time, above the page: in the page's contents
 * it would tremble while they scroll, as no frame is sure to have both moves.
 */
type Lifted = {
  /** How far down the page it is. */
  top: SharedValue<number>;
  /** 0 as it lies in the list, 1 raised from it. */
  lift: SharedValue<number>;
  /** 1 while it is seen instead of the list's own row, which is seen at 0. */
  shown: SharedValue<number>;
};

/** Once it is drawn, it takes the place of the list's own row and rises. */
function raise({ lift, shown }: Lifted) {
  "worklet";
  shown.value = withDelay(
    drawnAfter,
    withTiming(1, { duration: 0 }),
    ReduceMotion.Never,
  );
  lift.value = withDelay(
    drawnAfter,
    withSpring(1, buttonSpring),
    ReduceMotion.Never,
  );
}

/** Once it lies on the list's own row, the two change places in one frame. */
function land({ top, lift, shown }: Lifted, to: number, landed: () => void) {
  "worklet";
  const arrived = (finished?: boolean) => {
    "worklet";
    if (!finished || top.value !== to || lift.value !== 0) return;
    shown.value = 0;
    scheduleOnRN(landed);
  };
  // One that was let go before it was seen stays unseen.
  cancelAnimation(shown);
  top.value = withSpring(to, buttonSpring, arrived);
  lift.value = withSpring(0, buttonSpring, arrived);
}

/**
 * A list whose rows are put into another order: by the handle, which
 * `renderRow` puts at the row's right end, or with the moves it gets for a "…"
 * menu and for a screen reader. Belongs in a `ReorderScroll`, where other things
 * may stand above and below it.
 *
 * Every row is `rowHeight` high, and only those near the screen are drawn. Each
 * keeps its view wherever it goes, and with it a screen reader's focus: a held
 * one too, which is not seen while the page shows it above the others.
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
  /** The row that shows above the page: the held one, until it has landed. */
  const [lifted, setLifted] = useState<{ id: string } | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [seen, setSeen] = useState({ top: 0, height: windowHeight });

  // A touch and the page's events find here what is true by then. The functions
  // below read nothing else, so that those of the first render stay good.
  const now = { ids, byId, rowHeight, onMoved, renderRow, page, still, t };
  const latest = useRef(now);
  latest.current = now;
  const list = useRef<ViewInstance>(null);
  /** How far down the page's contents the list begins. */
  const listTop = useRef(0);
  const drag = useRef<
    | (Drag & {
        id: string;
        at: number;
        /** The part of the page that no bar covers. */
        page: { top: number; bottom: number };
        time: number;
        frame: number;
      })
    | null
  >(null);
  /** How far the page is scrolled while a row is held and until it has landed. */
  const offset = useRef(0);
  const flight = {
    top: useSharedValue(0),
    lift: useSharedValue(0),
    shown: useSharedValue(0),
  };

  /**
   * Tells at once which part of the page no bar covers, and where in the
   * window the page begins.
   */
  const measurePage = (
    tell: (
      visible: { top: number; bottom: number },
      page: { x: number; y: number },
    ) => void,
  ) => {
    const { view, visible } = latest.current.page;
    view.current?.measureInWindow((x, y, _width, height) =>
      tell(
        {
          top: Math.max(0, visible.top - y),
          bottom: Math.min(height, visible.bottom - y),
        },
        { x, y },
      ),
    );
  };

  const take = (pageY: number, locationY: number) => {
    const { ids, byId, rowHeight, renderRow, page, t } = latest.current;
    const from = Math.floor(locationY / rowHeight);
    const id = ids[from];
    const item = id === undefined ? undefined : byId.get(id);
    if (id === undefined || item === undefined) return;
    measurePage((visible, pageAt) =>
      list.current?.measureInWindow((x, y, width) => {
        const top = y - pageAt.y;
        const time = performance.now();
        drag.current = {
          ids,
          id,
          from,
          at: from,
          start: pageY - pageAt.y,
          dy: 0,
          listTop: top,
          scrolled: 0,
          page: visible,
          time,
          frame: requestAnimationFrame(scrollAtEdge),
        };
        offset.current = listTop.current - top;
        flight.top.value = top + from * rowHeight;
        flight.lift.value = 0;
        flight.shown.value = 0;
        setLifted({ id });
        setHeld({ ids, id, at: from });
        page.setLifted(
          <LiftedRow
            key={time}
            left={x - pageAt.x}
            width={width}
            height={rowHeight}
            flight={flight}
          >
            {renderRow(
              item,
              <Handle />,
              movesOf({ id, slot: from, count: ids.length, move, t }),
            )}
          </LiftedRow>,
        );
      }),
    );
  };

  /** Puts the held row under the finger, and lets the others make room. */
  const follow = () => {
    const row = drag.current;
    if (!row) return;
    const { ids, rowHeight } = latest.current;
    const { top, at } = heldAt(row, ids, rowHeight);
    flight.top.value = top;
    if (at === row.at) return;
    row.at = at;
    feel("tick");
    setHeld({ ids: row.ids, id: row.id, at });
  };

  const scrollAtEdge = (now: number) => {
    const row = drag.current;
    if (!row) return;
    row.frame = requestAnimationFrame(scrollAtEdge);
    const passed = Math.max(0, Math.min(now - row.time, longestFrame));
    row.time = now;
    const { rowHeight, page } = latest.current;
    let step = edgeStep(row, row.page, rowHeight, passed);
    if (process.env.EXPO_OS === "android") {
      // Its page stops at its end, whatever it is told.
      const { height, contentHeight } = page.place;
      const left = contentHeight - height - offset.current;
      step = Math.min(step, Math.max(0, left));
    }
    if (step === 0) return;
    row.scrolled += step;
    offset.current += step;
    page.view.current?.scrollTo({ y: offset.current, animated: false });
    follow();
  };

  const end = () => {
    if (!drag.current) return;
    cancelAnimationFrame(drag.current.frame);
    drag.current = null;
    setHeld(null);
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
        follow();
      },
      onPanResponderRelease: drop,
      // The system took the touch: the row goes back.
      onPanResponderTerminate: end,
    }),
  ).current;

  // The row goes back, as where the system takes the touch.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `end` is good from any render
  useEffect(() => whenInterrupted(end), []);

  const lost = held !== null && !(draggable && ids.includes(held.id));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `end` is good from any render
  useEffect(() => {
    if (lost) end();
  }, [lost]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the list goes
  useEffect(
    () => () => {
      end();
      latest.current.page.setLifted(null);
    },
    [],
  );

  /** Null while the row is held, -1 once it has gone. */
  const landsAt = lifted && !held ? ids.indexOf(lifted.id) : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `flight` has the same values in any render
  useLayoutEffect(() => {
    if (!lifted) return;
    if (landsAt === null) {
      scheduleOnUI(raise, flight);
      return;
    }
    const landed = () => {
      // Another row may be held by now.
      if (drag.current) return;
      setLifted(null);
      latest.current.page.setLifted(null);
    };
    if (landsAt < 0) {
      landed();
      return;
    }
    const to = listTop.current + landsAt * rowHeight - offset.current;
    scheduleOnUI(land, flight, to, landed);
  }, [lifted, landsAt, rowHeight]);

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
    measurePage((visible) => {
      const { page, rowHeight, still } = latest.current;
      const top = listTop.current + at * rowHeight - page.place.offset;
      const by = intoView({ top, bottom: top + rowHeight }, visible);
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

  const order = (held && orderHeld(held, ids)) ?? ids;
  const near = rowsInView({ ...seen, rowHeight, count: order.length });
  const drawn = order
    .map((id, slot) => ({ id, slot, item: byId.get(id) }))
    .filter(
      ({ id, slot }) =>
        (slot >= near.first && slot <= near.last) ||
        // The one under the focus, and one on its way.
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
                shown={id === lifted?.id ? flight.shown : null}
                movable={draggable}
                renderRow={renderRow}
                move={move}
              />
            ),
        )}
      </View>
      {draggable && (
        // One for all rows, and not in them: the touch goes on whatever becomes
        // of a row.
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

function movesOf({
  id,
  slot,
  count,
  move,
  t,
}: {
  id: string;
  slot: number;
  count: number;
  move: (id: string, by: Move, focused: boolean) => void;
  t: TFunction<"common">;
}): RowMoves {
  const moves = (
    [
      { name: "earlier", label: t("order.earlier") },
      { name: "later", label: t("order.later") },
      { name: "toTop", label: t("order.toTop") },
    ] as const
  ).filter(({ name }) => targetOf(name, slot, count) !== null);
  return {
    accessibility: {
      accessibilityActions: moves,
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
  };
}

const noMoves: RowMoves = { accessibility: {}, menu: [] };

// Draws again only what has moved: dragging changes the list at every place.
const Row = memo(MovingRow) as typeof MovingRow;

function MovingRow<T>({
  id,
  item,
  slot,
  count,
  height,
  shown,
  movable,
  renderRow,
  move,
}: {
  id: string;
  item: T;
  slot: number;
  count: number;
  height: number;
  /** `Lifted.shown` while the page shows this row, null for all others. */
  shown: SharedValue<number> | null;
  movable: boolean;
  renderRow: RenderRow<T>;
  move: (id: string, by: Move, focused: boolean) => void;
}) {
  const { t } = useTranslation("common");
  const still = useReducedMotion();
  const top = useSharedValue(slot * height);

  useLayoutEffect(() => {
    const to = slot * height;
    top.value = still || shown ? to : withSpring(to, buttonSpring);
  }, [slot, height, still, shown, top]);

  // `top` and no transform: TalkBack goes through the rows by their layout.
  const placed = useAnimatedStyle(() => ({
    top: top.value,
    opacity: shown ? 1 - shown.value : 1,
  }));

  return (
    <Animated.View style={[fixed.row, { height }, placed]}>
      {renderRow(
        item,
        movable ? <Handle /> : null,
        movable ? movesOf({ id, slot, count, move, t }) : noMoves,
      )}
    </Animated.View>
  );
}

/** The held row, which the page shows above its contents. */
function LiftedRow({
  left,
  width,
  height,
  flight,
  children,
}: {
  left: number;
  width: number;
  height: number;
  flight: Lifted;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const still = useReducedMotion();
  const { top, lift, shown } = flight;

  const placed = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [
      { translateY: top.value },
      { scale: still ? 1 : 1 + 0.03 * lift.value },
    ],
  }));
  const raised = useAnimatedStyle(() => ({ opacity: lift.value }));

  return (
    <Animated.View style={[fixed.lifted, { left, width, height }, placed]}>
      <Animated.View style={[styles.raised, card, raised]} />
      {children}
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
  lifted: { position: "absolute", top: 0 },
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
