import { actionTimes, todayIso } from "@hootshelf/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { controlBeside } from "../../components/ui/held-row";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { type Loan, refreshLoans } from "./queries";
import { Overtaken } from "./return-button";

export const moreTimeWeeks = [1, 2, 4] as const;
export type MoreTimeWeeks = (typeof moreTimeWeeks)[number];

/** A loan that was just given more time, as it was and with its new day. */
export type Given = { loan: Loan; dueOn: string };

/** So many weeks from today, not from the old due day. */
export function weeksFromToday(weeks: MoreTimeWeeks) {
  const day = new Date();
  day.setDate(day.getDate() + weeks * 7);
  return todayIso(day);
}

const patchDue = (id: string, dueOn: string | null) =>
  unwrap(api.loans[":id"].$patch({ param: { id }, json: { dueOn } }));

/** As the server has it now, and none once it is returned or deleted. */
const fetchOpen = async ({ id, direction, book }: Loan) =>
  (
    await unwrap(
      api.loans[direction].$get({ query: { bookId: book.id, limit: "100" } }),
    )
  ).items.find((loan) => loan.id === id);

/**
 * "More time" and its undo, which is on offer for a moment. `open` are the
 * loans as the page knows them: what is no longer as it was left is dropped.
 */
export function useMoreTime(open: Loan[] | undefined) {
  const { t } = useTranslation("today");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [offers, setOffers] = useState<Given[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const running = timers.current;
    return () => {
      for (const timer of running.values()) clearTimeout(timer);
    };
  }, []);

  const [busy, setBusy] = useState<string[]>([]);
  // Told apart from `busy`, which the second of two quick presses does not see.
  const sending = useRef(new Set<string>());
  const oneAtATime = async (id: string, send: () => Promise<void>) => {
    if (sending.current.has(id)) return;
    sending.current.add(id);
    setBusy([...sending.current]);
    try {
      await send();
    } finally {
      sending.current.delete(id);
      setBusy([...sending.current]);
    }
  };

  /**
   * Ends an offer. A focus in its row goes to what takes the row's place, or
   * beside it when the row goes.
   */
  const drop = (id: string) => {
    clearTimeout(timers.current.get(id));
    const rowOf = () => document.querySelector(`[data-loan-row="${id}"]`);
    const row = rowOf();
    const hadFocus = row?.contains(document.activeElement);
    const beside = row && hadFocus ? controlBeside(row) : undefined;
    flushSync(() =>
      setOffers((all) => all.filter(({ loan }) => loan.id !== id)),
    );
    if (!hadFocus) return;
    const next = rowOf()?.querySelector<HTMLElement>("[data-loan] button");
    (next ?? beside)?.focus({ preventScroll: true });
  };
  const fail = (error: unknown) =>
    toast({
      message:
        error instanceof Overtaken
          ? t("needs.changed")
          : errorMessage(error as Error),
      tone: "error",
    });

  const give = (loan: Loan, weeks: MoreTimeWeeks) =>
    oneAtATime(loan.id, async () => {
      const dueOn = weeksFromToday(weeks);
      try {
        await patchDue(loan.id, dueOn);
      } catch (error) {
        fail(error);
        return;
      }
      setOffers((all) => [...all, { loan, dueOn }]);
      timers.current.set(loan.id, setTimeout(drop, actionTimes.undo, loan.id));
      void refreshLoans(queryClient);
    });

  const undo = ({ loan, dueOn }: Given) =>
    oneAtATime(loan.id, async () => {
      clearTimeout(timers.current.get(loan.id));
      try {
        if ((await fetchOpen(loan))?.dueOn !== dueOn) throw new Overtaken();
        await patchDue(loan.id, loan.dueOn);
      } catch (error) {
        fail(error);
        // The offer stays for another press: nothing says it cannot work.
        if (!(error instanceof Overtaken)) return;
      }
      await refreshLoans(queryClient);
      drop(loan.id);
    });

  const given = offers.filter(({ loan, dueOn }) => {
    const now = open?.find(({ id }) => id === loan.id);
    // The old day is what the list says until it has been fetched again.
    return !open || now?.dueOn === dueOn || now?.dueOn === loan.dueOn;
  });
  return { given, give, undo, isBusy: (id: string) => busy.includes(id) };
}
