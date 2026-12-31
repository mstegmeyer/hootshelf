import { actionTimes, outrankedBy, todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { randomId } from "../../lib/random-id";
import { useErrorMessage } from "../../lib/use-error-message";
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

/** How long the keys rest before the place they led to is saved. */
const keysRest = 900;
/** Leaving the page would cancel a save without this. */
const lasting = { init: { keepalive: true } };

type Entries = CurrentReading["entries"];

/** The place of a book while it is moved and saved. */
export function useMoves({
  book,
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
  inTime: boolean;
  place: number;
  placeText: (place: number) => string;
  /** A place typed but not confirmed, which is saved when the page is left. */
  typed: number | null;
  onSaved: (place: number) => void;
  /** Another entry would stay the latest, so nothing was saved. */
  onOutranked: (place: Place) => void;
}) {
  const bookId = book.id;
  const { t } = useTranslation(["common", "reading"]);
  const queryClient = useQueryClient();
  const confirmFinished = useConfirmFinished();
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();

  // Mutations, so that an expired session leads to the sign-in page. Offline
  // they fail at once instead of waiting, and the button offers to try again.
  const add = useMutation({
    networkMode: "always",
    mutationFn: (entry: Entry) =>
      unwrap(
        api.reading.books[":bookId"].progress.$post(
          { param: { bookId: book.id }, json: entry },
          lasting,
        ),
      ),
  });
  const remove = useMutation({
    networkMode: "always",
    mutationFn: async (id: string) => {
      try {
        await unwrap(
          api.reading.books[":bookId"].progress[":id"].$delete(
            { param: { bookId: book.id, id } },
            lasting,
          ),
        );
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
    },
  });

  const isHere = useRef(false);
  const outranked = (entry: Entry) => {
    // Another move has begun since, and is what counts now.
    if (moved.current !== null) return;
    const { location, resolvedLocation } = router.state;
    // The page stays for a moment while the next one loads.
    const isLeaving = location.pathname !== resolvedLocation?.pathname;
    if (isHere.current && !isLeaving) return onOutranked(entry);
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
    add: add.mutateAsync,
    remove: remove.mutateAsync,
    refresh: () => refreshReading(queryClient),
    saved: onSaved,
    finished: (state: MyReading) =>
      void confirmFinished({ book, before: { status: "reading" }, state }),
    outranked,
    toast,
    errorMessage,
    retryLabel: t("errors.retry"),
  };
  const [saver] = useState(() => createPlaceSaver<MyReading>(given));
  saver.update(given);
  const saving = useSyncExternalStore(saver.subscribe, saver.view);

  const [moving, setMoving] = useState<number | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  // Beside the state, for the events that come before the next render.
  const moved = useRef<number | null>(null);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);

  const placeAt = (at: number): Place => (inTime ? { time: at } : { page: at });
  const isUnderWay = saving.phase === "pressed" || saving.phase === "working";
  const isSaving = isUnderWay && !saving.isUndoing;
  const hasFailed = saving.phase === "failed" && !saving.isUndoing;
  const shown = moving ?? saving.to ?? place;
  const standing = hasFailed ? place : (saving.to ?? place);

  /** Whether a place is on its way already, or was refused. */
  const isPending = (to: number) => to === saving.to && (isSaving || hasFailed);

  const known = useRef<Entries>([]);
  const asked = useRef<Promise<Entries | null>>(Promise.resolve(null));
  /** Asks for the entries when a move begins, to have them when it ends. */
  const ask = () => {
    const { queryKey } = myReadingQuery(book.id);
    const cached = queryClient.getQueryData(queryKey)?.current?.entries;
    known.current = cached ?? known.current;
    asked.current = saver
      .answered()
      .then(() => fetchMyReading(book.id, AbortSignal.timeout(4000)))
      .then(
        (state) => {
          known.current = state.current?.entries ?? [];
          return known.current;
        },
        () => null,
      );
  };

  /** What can be compared with without an answer from the server. */
  const atHand = (date: string, replaced: string[]) => {
    const isExplained =
      replaced.length > 0 ||
      known.current.some(
        (entry) => (inTime ? entry.time : entry.page) === place,
      );
    // The place shown may be from today, and further than the new one.
    const today = { id: "", date, page: null, time: null, ...placeAt(place) };
    return isExplained ? known.current : [...known.current, today];
  };

  const moveTo = (to: number) => {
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
      { ...placeAt(to), id: randomId(), date },
      {
        gone: t("action.about", { word: book.title, about: placeText(to) }),
        isOutranked: async (replaced, isHurried) => {
          const entries =
            (!isHurried && (await answer)) || atHand(date, replaced);
          const others = entries.filter(({ id }) => !replaced.includes(id));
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
      void saver
        .answered()
        .then(() => window.removeEventListener("pagehide", onHide));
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
