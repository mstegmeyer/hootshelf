import {
  actionTimes,
  finishesBook,
  outrankedBy,
  todayIso,
} from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { useHeldDeletions } from "../../lib/held";
import { outlivesPage } from "../../lib/page-left";
import { randomId } from "../../lib/random-id";
import { useErrorMessage } from "../../lib/use-error-message";
import { pageNow } from "../finish/page-now";
import { listMoves } from "./open-moves";
import { createPlaceSaver, type Entry, type Place } from "./place-saver";
import {
  type CurrentReading,
  fetchMyReading,
  isBeingRead,
  type MyReading,
  myReadingQuery,
  refreshReading,
} from "./queries";
import { useConfirmFinished } from "./use-finish";
import { entryKeys, useSendRemoved } from "./use-logged";

/** How long the keys rest before the place they led to is saved. */
const keysRest = 900;

/**
 * With a limit, as the status waits for these. A slow server may have to start
 * its disks first.
 */
const request = () => ({
  init: { ...outlivesPage.init, signal: AbortSignal.timeout(20_000) },
});

/** Refused for now: signed out, too slow, or too many requests. */
const refusedForNow = [401, 408, 429];

type Entries = CurrentReading["entries"];

/** The place of a book while it is moved and saved. */
export function useMoves({
  book,
  readingId,
  inTime,
  place,
  placeText,
  typed,
  onSaved,
  onOutranked,
}: {
  book: {
    id: string;
    title: string;
    pageCount: number | null;
    duration: number | null;
  };
  /** The read-through that the places belong to, whatever became of it. */
  readingId: string;
  inTime: boolean;
  place: number;
  placeText: (place: number) => string;
  /** A place typed but not confirmed, which is saved when the page is left. */
  typed: number | null;
  onSaved: (place: number) => void;
  /**
   * Another entry would stay the latest, so nothing was saved. When the page
   * is being left, a message says so.
   */
  onOutranked: (place: Place, isLeaving: boolean) => void;
}) {
  const bookId = book.id;
  const { t } = useTranslation(["common", "reading"]);
  const queryClient = useQueryClient();
  const confirmFinished = useConfirmFinished();
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const sendRemoved = useSendRemoved();
  const held = useHeldDeletions();
  const isRemoved = (entryId: string) =>
    held.keys().has(entryKeys(bookId, entryId)[0]);

  // Mutations, so that an expired session leads to the sign-in page. Offline
  // they fail at once instead of waiting, and the button offers to try again.
  const add = useMutation({
    networkMode: "always",
    mutationFn: async (sent: { entry: Entry; hurried: Promise<void> }) => {
      const { entry, hurried } = sent;
      const isLast =
        "page" in entry && finishesBook(entry.page, book.pageCount);
      if (isLast) await Promise.race([sendRemoved(book.id), hurried]);
      const state = await unwrap(
        api.reading.books[":bookId"].progress.$post(
          { param: { bookId: book.id }, json: entry },
          request(),
        ),
      );
      // Another tab may have finished it, which an entry before that does not.
      return isLast && state.current?.status === "read" ? state : null;
    },
  });
  const remove = useMutation({
    networkMode: "always",
    mutationFn: async (id: string) => {
      try {
        await unwrap(
          api.reading.books[":bookId"].progress[":id"].$delete(
            { param: { bookId: book.id, id } },
            request(),
          ),
        );
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
    },
  });

  const isHere = useRef(false);
  const movedOn = useRef<ReturnType<typeof pageNow>>(undefined);
  const outranked = (entry: Entry) => {
    // Another move has begun since, and is what counts now.
    if (moved.current !== null) return;
    const { location, resolvedLocation } = router.state;
    // The page stays for a moment while the next one loads.
    const isLeaving =
      !isHere.current || location.pathname !== resolvedLocation?.pathname;
    onOutranked(entry, isLeaving);
    if (!isLeaving) return;
    toast({
      message: t("reading:notSavedToast.message", {
        title: book.title,
        place: placeText("page" in entry ? entry.page : entry.time),
      }),
      actions: [
        {
          label: t("reading:notSavedToast.openBook"),
          onClick: () =>
            void router.navigate({
              to: "/books/$bookId",
              params: { bookId: book.id },
            }),
        },
      ],
    });
  };

  const given = {
    add: (entry: Entry, hurried: Promise<void>) =>
      add.mutateAsync({ entry, hurried }),
    remove: remove.mutateAsync,
    refresh: () => refreshReading(queryClient),
    saved: onSaved,
    finished: (state: MyReading) =>
      confirmFinished({
        book,
        before: { status: "reading" },
        state,
        // Where the move was made: a page saved on the way out opens nothing.
        at: movedOn.current ?? pageNow(),
      }),
    outranked,
    toast,
    errorMessage,
    isFinal: (error: Error) =>
      error instanceof ApiError &&
      error.status < 500 &&
      !refusedForNow.includes(error.status),
    retryLabel: t("errors.retry"),
  };
  const [saver] = useState(() => createPlaceSaver<MyReading>(given));
  saver.update(given);
  const saving = useSyncExternalStore(saver.subscribe, saver.view);
  const { entryId } = saving;
  const isTakenOut = useSyncExternalStore(
    held.subscribe,
    () => entryId !== null && isRemoved(entryId),
  );
  // The removal has an undo of its own, which brings the entry back. With two
  // of them, and with a next move that replaces it, that one could be lost.
  useEffect(() => {
    if (isTakenOut) saver.keep();
  }, [isTakenOut, saver]);

  const [moving, setMoving] = useState<number | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  // Beside the state, for the events that come before the next render.
  const moved = useRef<number | null>(null);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);

  const placeAt = (at: number): Place => (inTime ? { time: at } : { page: at });
  const hasFailed = saving.phase === "failed" && !saving.isUndoing;
  const shown = moving ?? saving.to ?? place;
  const standing = hasFailed ? place : (saving.to ?? place);

  /**
   * Whether a place is on its way already, or was refused. Asks the saver, as a
   * status just pressed may have sent it since the last render.
   */
  const isPending = (to: number) => {
    const { to: last, phase, isUndoing } = saver.view();
    const isOpen = ["pressed", "working", "failed"].includes(phase);
    return to === last && isOpen && !isUndoing;
  };

  const known = useRef<Entries>([]);
  const asked = useRef(Promise.resolve(known.current));
  /** Asks for the entries when a move begins, to have them when it ends. */
  const ask = () => {
    const { queryKey } = myReadingQuery(book.id);
    // Beside those of a read-through that has ended elsewhere, or of the next
    // one, it has nothing to count for.
    const entriesIn = (state?: MyReading) =>
      state?.current?.id === readingId && state.current.status === "reading"
        ? state.current.entries
        : undefined;
    known.current =
      entriesIn(queryClient.getQueryData(queryKey)) ?? known.current;
    asked.current = saver
      .answered()
      .then(() => fetchMyReading(book.id, AbortSignal.timeout(4000)))
      .then(
        (state) => {
          known.current = entriesIn(state) ?? [];
          return known.current;
        },
        // Not a guess: a place that would not count does no harm on the
        // server, while refusing one that would count loses it.
        () => known.current,
      );
  };

  const moveTo = (to: number) => {
    movedOn.current = pageNow();
    if (moved.current === null) ask();
    clearTimeout(rest.current);
    moved.current = to;
    setMoving(to);
    setIsMoving(true);
  };

  const settle = () => {
    clearTimeout(rest.current);
    const to = moved.current;
    if (to === null) return;
    moved.current = null;
    setMoving(null);
    setIsMoving(false);
    if (hasFailed && to === saving.to) return saver.press();
    if (to === standing) {
      if (hasFailed) saver.forget();
      return;
    }

    const date = todayIso();
    const answer = asked.current;
    saver.save(
      { ...placeAt(to), id: randomId(), date, readingId },
      {
        gone: t("action.about", { word: book.title, about: placeText(to) }),
        isOutranked: async (replaced, isHurried) => {
          const entries = isHurried ? known.current : await answer;
          const others = entries.filter(
            ({ id }) => !replaced.includes(id) && !isRemoved(id),
          );
          const entry = { page: null, time: null, ...placeAt(to), date };
          return outrankedBy(others, entry, book) !== undefined;
        },
      },
    );
  };

  const settleAll = () => {
    if (moved.current === null && typed !== null) {
      if (typed !== standing && !isPending(typed)) moveTo(typed);
    }
    settle();
  };
  const latest = useRef({ settle, settleAll });
  latest.current = { settle, settleAll };

  useEffect(() => {
    isHere.current = true;
    const onHide = () => {
      if (isHere.current) latest.current.settleAll();
      saver.hurry();
    };
    window.addEventListener("pagehide", onHide);
    const unlist = listMoves({
      bookId,
      giveUp: saver.giveUp,
      arrive: (options) => {
        if (isHere.current) latest.current.settleAll();
        return saver.arrive(options);
      },
    });
    return () => {
      isHere.current = false;
      if (isBeingRead(queryClient, bookId)) {
        latest.current.settleAll();
        saver.leave();
      } else {
        clearTimeout(rest.current);
        saver.drop();
      }
      // What is still on its way may have to hurry yet.
      void saver.answered().then(() => {
        window.removeEventListener("pagehide", onHide);
        // The undo may still be on offer in a message.
        setTimeout(unlist, actionTimes.undo);
      });
    };
  }, [saver, queryClient, bookId]);

  return {
    /** The place to show, also one not saved yet. */
    shown,
    /** The place as it is saved, or on its way to be. */
    standing,
    placeAt,
    isMoving,
    moveTo,
    /** The place of a move that has not been handed on, ahead of the render. */
    moved: () => moved.current,
    /** Saves the place moved to, if it is another one. */
    settle,
    /** The same, unless another key follows. */
    settleSoon: () => {
      rest.current = setTimeout(() => latest.current.settle(), keysRest);
    },
    /** Gives up a move that could not be saved. */
    giveUp: () => {
      if (hasFailed) saver.forget();
    },
    isPending,
    tryAgain: () => {
      if (hasFailed) saver.press();
    },
    isUndoing: saving.isUndoing,
    /** Whether the button beside the place has something to say. */
    isSaid:
      saving.phase !== "idle" &&
      (saving.phase !== "pressed" || saving.isPressed),
    action: {
      phase: saving.phase,
      error: saving.error,
      press: saver.press,
      leave: saver.leave,
      undoMs: actionTimes.undo,
    },
  };
}
