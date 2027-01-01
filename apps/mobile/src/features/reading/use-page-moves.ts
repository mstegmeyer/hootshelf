import { actionTimes, clock, percent, toIsoDate } from "@hootshelf/core";
import { router, useFocusEffect } from "expo-router";
import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { PanResponder } from "react-native";
import {
  isAt,
  movePlace,
  type Place,
  undoMove,
} from "../../data/move-place.ts";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { moveAudiobook } from "../player/player-session.ts";
import { useSession } from "../session/session.ts";
import { announce, announceNow } from "../shell/announce.tsx";
import { feel } from "../shell/feel.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { saveChange } from "../sync/save-change.ts";
import { createTouchSense } from "./page-drag.ts";
import { createMoves, type Drawn, type PageMove } from "./page-moves.ts";
import { useReadingRefusal } from "./refusal.ts";
import { useFinish } from "./use-finish.ts";

const minute = 60_000;

export type MovableBook = {
  id: string;
  title: string;
  pageCount: number | null;
  duration: number | null;
};

/** The place reached in a book that is being read, and the ways to move it. */
export function usePageMoves({
  book,
  page,
  time,
  heard,
  timeOnly,
}: {
  book: MovableBook;
  page: number | null;
  time: number | null;
  /** How far the player is while it plays this book, else 0. */
  heard: number;
  /** There is nothing but the audiobook, and so no page to be on. */
  timeOnly: boolean;
}) {
  const { t } = useTranslation(["reading", "common"]);
  const refusalMessage = useReadingRefusal();
  const finish = useFinish();
  const userId = useSession().user?.id ?? "";
  const [barWidth, setBarWidth] = useState(0);

  const inTime = time !== null || (page === null && timeOnly);
  const reached = inTime ? Math.max(time ?? 0, heard) : (page ?? 0);
  const total = (inTime ? book.duration : book.pageCount) ?? 0;
  const placeText = (place: number | string) => {
    const at = typeof place === "number" && inTime ? clock(place) : place;
    if (inTime) {
      return total ? t("timeOf", { time: at, total: clock(total) }) : `${at}`;
    }
    return total ? t("pageOf", { page: at, total }) : t("page", { page: at });
  };

  const undo = (move: PageMove) => {
    const refused = saveChange((db, actor) =>
      undoMove(db, actor, { bookId: book.id, move }),
    );
    if (refused) {
      showSnackbar({ message: refusalMessage(refused), tone: "error" });
    } else {
      if ("time" in move.to) moveAudiobook(book.id, move.from);
      announce(t("common:action.undone"));
    }
  };

  const drawn: Drawn = {
    reached,
    inTime,
    edge: { total, grain: inTime ? minute : 1 },
    pageCount: book.pageCount,
    barWidth,
    beyondText: t("progress.beyondLastPage", { count: total }),
    save(to, last) {
      let move = null as PageMove | null;
      const refused = saveChange((db, actor) => {
        const date = toIsoDate(new Date());
        const input = { bookId: book.id, date, to, last };
        move = { ...movePlace(db, actor, input), from: reached };
      });
      if (!move) {
        const { pageCount, duration } = book;
        return {
          refused: refusalMessage(
            refused ?? "invalid",
            pageCount ?? undefined,
            duration,
          ),
        };
      }
      if ("time" in to) moveAudiobook(book.id, to.time);
      return { move };
    },
    finish() {
      const { refused } = finish(book, { status: "reading" });
      return refused && refusalMessage(refused);
    },
    undo,
    openSheet: (place?: Place) =>
      router.push({
        pathname: "/progress",
        params: { bookId: book.id, ...place },
      }),
    isStillAt(move) {
      const current = getMyReading(localDb, userId, book.id)?.current;
      return current?.status === "reading" && isAt(current, move.to);
    },
    tellGone: (move, takeBack) =>
      showSnackbar({
        message:
          "page" in move.to
            ? t("movedToast.page", { title: book.title, page: move.to.page })
            : t("movedToast.time", {
                title: book.title,
                time: clock(move.to.time),
              }),
        action: { label: t("common:action.undo"), onPress: takeBack },
        undoMs: actionTimes.undo,
      }),
    tick: () => feel("tick"),
  };

  const [moves] = useState(() => createMoves(drawn));
  useLayoutEffect(() => moves.drawn(drawn));
  useFocusEffect(moves.focus);
  useEffect(() => moves.leave, [moves]);
  const view = useSyncExternalStore(moves.subscribe, moves.view);

  const [{ panHandlers }] = useState(() => {
    const sense = createTouchSense();
    return PanResponder.create({
      // Asked with every finger that lands, whoever takes the touch then.
      onStartShouldSetPanResponderCapture: ({ nativeEvent }) => {
        if (nativeEvent.touches.length === 1) sense.land();
        return false;
      },
      // The page's scroll view would take a touch beside the open field, and
      // nothing within it could have that touch any more.
      onStartShouldSetPanResponder: () => moves.view().typed !== null,
      onMoveShouldSetPanResponder: (_event, gesture) =>
        sense.isSideways(gesture),
      onPanResponderTerminationRequest: () => !moves.view().held,
      onPanResponderGrant: () => {
        if (moves.view().typed === null) moves.grab();
      },
      onPanResponderMove: (_event, gesture) => {
        if (!moves.view().held && sense.isSideways(gesture)) moves.grab();
        moves.drag(gesture.dx);
      },
      onPanResponderRelease: (_event, gesture) => moves.letGo(gesture.dx),
      onPanResponderTerminate: moves.cancel,
    });
  });

  const { lastMove, moved, held, typed, problem } = view;
  const shown = moved ?? reached;
  const isChanging = moved !== null || typed !== null;
  return {
    inTime,
    total,
    shown,
    placeText,
    percent: total > 0 ? percent(shown, total) : null,
    held,
    typed,
    problem,
    // The sheet, or the same book beside the list, may have moved it since.
    canUndo:
      !isChanging && lastMove !== null && isAt({ page, time }, lastMove.to),
    moves,
    step(key: "ArrowLeft" | "ArrowRight") {
      const to = moves.step(key);
      // React Native lets TalkBack speak a changed value only if it is a number,
      // not if it is given in words. VoiceOver reads it by itself.
      if (process.env.EXPO_OS === "android") announceNow(placeText(to));
    },
    panHandlers,
    barWidth,
    setBarWidth,
  };
}
