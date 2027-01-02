import { actionTimes, todayIso, undoFinish } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useHeld } from "../../lib/held";
import { outlivesPage, whileHere } from "../../lib/page-left";
import { useErrorMessage } from "../../lib/use-error-message";
import type { BookDetail } from "../books/queries";
import {
  clearingKey,
  type Seen,
  useClearStatus,
  useDropClearing,
  useHoldClearing,
  useIsCleared,
} from "./clear-status";
import { awaitMoves } from "./open-moves";
import type { Entry } from "./place-saver";
import { type CurrentReading, myReadingQuery, refreshReading } from "./queries";
import { useFinish } from "./use-finish";

export const statuses = ["want", "reading", "read", "abandoned"] as const;
export type Status = (typeof statuses)[number];

/** The change that can still be taken back. */
type Offer = {
  before: Pick<CurrentReading, "status" | "startedOn"> | null;
  after: CurrentReading;
};

/**
 * Your status of a book, and everything that changes it. The page of the book
 * calls this once, as two of them would not know of each other's changes.
 */
export function useBookStatus(book: BookDetail) {
  const { t } = useTranslation("reading");
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { data, error, refetch } = useQuery(myReadingQuery(book.id));
  const current = data?.current ?? null;
  const param = { bookId: book.id };

  const clearStatus = useClearStatus();
  const holdClearing = useHoldClearing(book);
  const dropClearing = useDropClearing();
  const isCleared = useIsCleared()(current);
  // The one that was cleared is another one by now, or was set again.
  const isOutdated =
    useHeld().has(clearingKey(book.id)) && current !== null && !isCleared;
  useEffect(() => {
    if (isOutdated) dropClearing(book.id);
  }, [isOutdated, dropClearing, book.id]);
  const shown = isCleared ? null : current;
  /** The status button, which takes the focus of whatever goes. */
  const button = useRef<HTMLButtonElement>(null);

  /** Around the line and the place, which a clearing takes the place of. */
  const row = useRef<HTMLDivElement>(null);

  const putStatus = (status: Exclude<Status, "read">, ifCurrent?: Seen) =>
    unwrap(
      api.reading.books[":bookId"].$put(
        { param, json: { status, date: todayIso(), ifCurrent } },
        outlivesPage,
      ),
    );

  const putStartDate = (date: string | null) =>
    unwrap(
      api.reading.books[":bookId"]["start-date"].$put({
        param,
        json: { date },
      }),
    );

  /**
   * Turns the read-through that was seen into `status`, as if it had never
   * been the other one: `putStatus` alone could start a new one beside it.
   * For whoever clears a status and then picks another, and for an undo. One
   * `justFinished` keeps its review when it is only wanted from now on.
   */
  const correctStatus = async (
    { id, status: seen, startedOn }: Seen & Pick<CurrentReading, "startedOn">,
    status: Exclude<Status, "read">,
    { justFinished = false } = {},
  ) => {
    const isBeingRead: Seen = { id, status: "reading" };
    if (seen === "read") {
      const keepsReview = status !== "want" || justFinished;
      const reopened = await unwrap(
        api.reading.books[":bookId"].reopen.$post({
          param,
          json: {
            status: keepsReview ? "reading" : "want",
            ifCurrent: { id, status: seen },
          },
        }),
      );
      if (status === "reading") {
        return startedOn === null ? putStartDate(todayIso()) : reopened;
      }
      return keepsReview ? putStatus(status, isBeingRead) : reopened;
    }
    if (seen === "abandoned" && status === "want") {
      await putStatus("reading", { id, status: seen });
      const wanted = await putStatus(status, isBeingRead);
      // Being read in between gave it today's.
      return startedOn === null ? putStartDate(null) : wanted;
    }
    return putStatus(status, { id, status: seen });
  };

  const logPage = (entry: Entry) =>
    unwrap(
      api.reading.books[":bookId"].progress.$post(
        { param, json: entry },
        outlivesPage,
      ),
    );

  const [offer, setOffer] = useState<Offer | null>(null);
  // Only while the book still is as the change left it.
  const canUndo =
    offer !== null &&
    shown?.id === offer.after.id &&
    shown.status === offer.after.status;

  // A page saved since has its own "Undo", which is the one that counts.
  const isPassed =
    canUndo &&
    (shown.page !== offer.after.page || shown.time !== offer.after.time);
  useEffect(() => {
    if (isPassed) setOffer(null);
  }, [isPassed]);

  /** Takes a change back, if the status is still the one that it made. */
  const takeBack = async ({ before, after }: Offer) => {
    const plan = undoFinish(before);
    if (!plan) return;
    dropClearing(book.id);
    try {
      if (plan.kind === "reopen") {
        await correctStatus(after, plan.status);
        // Being read or not in between may have given it another start day.
        await putStartDate(before?.startedOn ?? null);
      } else await clearStatus(book.id, after);
    } catch (error) {
      toast({ message: errorMessage(error as Error), tone: "error" });
    }
    await refreshReading(queryClient);
  };

  // For a change whose answer comes after the page has gone.
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  /** Offers to take back giving up a book whose page is not there any more. */
  const offerUndoAbandon = (change: Offer) => {
    if (!undoFinish(change.before)) return;
    toast({
      message: t("abandonedToast.marked", { title: book.title }),
      undo: { ms: actionTimes.undo, onClick: () => void takeBack(change) },
    });
  };

  const change = useMutation({
    mutationFn: async ({
      status,
      cleared,
    }: {
      status: Exclude<Status, "read">;
      cleared: CurrentReading | null;
    }) => {
      const before = current;
      const last = await whileHere(awaitMoves(book.id));
      const seen = last?.state.current ?? cleared;
      let state = await (seen
        ? correctStatus(seen, status, { justFinished: last !== undefined })
        : putStatus(status));
      // The page went with the finish, but is where the reader has been.
      if (last) state = await logPage(last.entry);
      const after = state.current;
      if (!after || !undoFinish(before)) return;
      if (isHere.current) setOffer({ before, after });
      else if (status === "abandoned") offerUndoAbandon({ before, after });
    },
    onSuccess: () => refreshReading(queryClient),
    // Half of a correction may have been saved.
    onError: () => void refreshReading(queryClient),
  });
  const finish = useFinish();
  const undo = useMutation({ mutationFn: takeBack });
  const pending = change.isPending || finish.isPending || undo.isPending;

  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // A second change waits for nothing to be saving; the controls stay enabled
  // so that the keyboard focus stays on them.
  const choose = (status: Status) => {
    if (pending) return;
    // The clearing goes, unless it is being sent, which is waited for as well.
    if (isCleared && !dropClearing(book.id)) return;
    if (status === current?.status) return;
    setOffer(null);
    if (status === "read") {
      change.reset();
      finish.mutate({ book, before: current });
    } else {
      finish.reset();
      change.mutate({ status, cleared: isCleared ? current : null });
    }
  };

  return {
    data,
    error,
    refetch,
    current,
    shown,
    /** The status to show: the chosen one already while it is being saved. */
    status: change.isPending
      ? change.variables.status
      : finish.isPending
        ? ("read" as const)
        : shown?.status,
    isSaving: pending,
    isMenuOpen,
    setIsMenuOpen,
    failure: change.error ?? finish.error,
    button,
    row,
    choose,
    clear: () => {
      if (!shown || pending) return;
      setOffer(null);
      holdClearing(shown);
    },
    /** Takes the last change back, where that can be done. */
    undo: canUndo
      ? {
          key: `${offer.after.id}:${offer.after.status}`,
          isPending: undo.isPending,
          run: () => {
            if (pending) return;
            undo.mutate(offer, { onSettled: () => setOffer(null) });
          },
          end: () => setOffer(null),
        }
      : undefined,
  };
}

export type BookStatus = ReturnType<typeof useBookStatus>;
