import { actionTimes, outrankedBy, todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
  type MyReading,
  myReadingQuery,
  refreshReading,
} from "./queries";
import { useConfirmFinished } from "./use-finish";

/** How long the keys rest before the place they led to is saved. */
const keysRest = 900;
/** Leaving the page would cancel a save without this. */
const lasting = { init: { keepalive: true } };

/** The place of a book while it is moved and saved. */
export function useMoves({
  book,
  inTime,
  place,
  placeText,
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
  onSaved: (place: number) => void;
  /** Another entry would stay the latest, so nothing was saved. */
  onOutranked: (place: Place) => void;
}) {
  const { t } = useTranslation("common");
  const queryClient = useQueryClient();
  const confirmFinished = useConfirmFinished();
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

  const given = {
    add: add.mutateAsync,
    remove: remove.mutateAsync,
    refresh: () => refreshReading(queryClient),
    saved: onSaved,
    finished: (state: MyReading) =>
      void confirmFinished({ book, before: { status: "reading" }, state }),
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
  const turn = useRef(0);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);

  const placeAt = (at: number): Place => (inTime ? { time: at } : { page: at });
  const hasFailed = saving.phase === "failed" && !saving.isUndoing;
  const shown = moving ?? saving.to ?? place;
  const standing = hasFailed ? place : (saving.to ?? place);

  const known = useRef<CurrentReading["entries"]>([]);
  const asked = useRef(Promise.resolve(known.current));
  /** Asks for the entries when a move begins, to have them when it ends. */
  const ask = () => {
    const { queryKey } = myReadingQuery(book.id);
    known.current = queryClient.getQueryData(queryKey)?.current?.entries ?? [];
    asked.current = saver
      .answered()
      .then(() => fetchMyReading(book.id, AbortSignal.timeout(4000)))
      .then(
        (state) => {
          known.current = state.current?.entries ?? [];
          return known.current;
        },
        () => known.current,
      );
  };

  const moveTo = (to: number) => {
    if (moved.current === null) ask();
    clearTimeout(rest.current);
    turn.current += 1;
    moved.current = to;
    setMoving(to);
    setIsMoving(true);
  };

  const settle = async (isLeaving = false) => {
    clearTimeout(rest.current);
    const to = moved.current;
    if (to === null) return;
    turn.current += 1;
    const own = turn.current;
    setIsMoving(false);
    const handOver = () => {
      moved.current = null;
      setMoving(null);
    };
    if (to === standing) {
      handOver();
      if (hasFailed) saver.forget();
      return;
    }
    const entries = isLeaving ? known.current : await asked.current;
    if (own !== turn.current) return;
    handOver();

    const date = todayIso();
    const replaced = saver.replaces();
    const outranking = outrankedBy(
      entries.filter((entry) => !replaced.includes(entry.id)),
      { date, page: inTime ? null : to, time: inTime ? to : null },
      book,
    );
    if (outranking) {
      if (!isLeaving) onOutranked(placeAt(to));
      return;
    }
    saver.save(
      { ...placeAt(to), id: randomId(), date },
      t("action.about", { word: book.title, about: placeText(to) }),
    );
  };
  const latest = useRef(settle);
  latest.current = settle;

  useEffect(() => {
    const onHide = () => void latest.current(true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      onHide();
      saver.leave();
    };
  }, [saver]);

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
    settle: () => void settle(),
    /** The same, unless another key follows. */
    settleSoon: () => {
      rest.current = setTimeout(() => void latest.current(), keysRest);
    },
    /** Gives up a move that could not be saved. */
    giveUp: () => {
      if (hasFailed) saver.forget();
    },
    isSaving:
      (saving.phase === "pressed" || saving.phase === "working") &&
      !saving.isUndoing,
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
