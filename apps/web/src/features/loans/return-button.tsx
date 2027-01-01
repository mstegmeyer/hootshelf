import { todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, type ReactNode, useLayoutEffect } from "react";
import { useTranslation } from "react-i18next";
import { ActionButton } from "../../components/ui/action-button";
import { type Action, useAction } from "../../components/ui/use-action";
import { ApiError, api, unwrap } from "../../lib/api";
import { isNotFoundError } from "../../lib/query-client";
import { type Loan, refreshLoans } from "./queries";
import { offerTogether } from "./returned-together";
import { useLoanErrorMessage } from "./use-loan-error-message";

type Returned = { id: string; day: string };

/** Somebody else has changed the loan since, so there is nothing to undo. */
export class Overtaken extends Error {}

/** The loan or its copy is gone, or the copy is lent to somebody else. */
const isFinal = (error: Error) =>
  isNotFoundError(error) ||
  error instanceof Overtaken ||
  (error instanceof ApiError &&
    (error.code === "copy_lent" || error.code === "conflict"));

/**
 * Marks a loan returned, and takes that back while "Undo" is on offer. The
 * pages have the new state at once: `onReturned` is called before it comes, to
 * keep the button there, and `onOver` when nothing can be taken back any more.
 */
export function useReturn({
  loanId,
  book,
  direction,
  endedOn,
  onReturned,
  onOver,
}: {
  /**
   * Looked up only on the press: a copy does not name its loan. None when
   * somebody else has marked it returned meanwhile.
   */
  loanId: () => Promise<string | undefined>;
  /** The book's title. */
  book: string;
  direction: Loan["direction"];
  /** Asked on the press. Today, if left out. */
  endedOn?: () => string | undefined;
  onReturned: () => void;
  onOver?: () => void;
}) {
  const { t } = useTranslation("loans");
  const { t: tToday } = useTranslation("today");
  const queryClient = useQueryClient();
  const loanErrorMessage = useLoanErrorMessage();
  // The lists show what has become of the loan before the button goes.
  const onError = (error: Error) =>
    isFinal(error) ? refreshLoans(queryClient) : undefined;
  // Mutations, so that an expired session leads to the sign-in page. Without a
  // connection they fail at once, which the button can say.
  const giveBack = useMutation({
    networkMode: "always",
    onError,
    /** The loan if this has returned it, and not somebody else. */
    mutationFn: async (): Promise<Returned | undefined> => {
      const id = await loanId();
      if (!id) return undefined;
      const day = endedOn?.() ?? todayIso();
      const loan = await unwrap(
        api.loans[":id"].return.$post({
          param: { id },
          json: { endedOn: day },
        }),
      );
      // The server keeps the day of a loan that is returned already.
      return loan.endedOn === day ? { id, day } : undefined;
    },
  });
  const reopen = useMutation({
    networkMode: "always",
    onError,
    mutationFn: async ({ id, day }: Returned) => {
      // Returning what is returned already changes nothing and says on which
      // day it came back: another one is somebody else's return.
      const loan = await unwrap(
        api.loans[":id"].return.$post({
          param: { id },
          json: { endedOn: day },
        }),
      );
      if (loan.endedOn !== day) throw new Overtaken();
      return unwrap(
        api.loans[":id"].$patch({ param: { id }, json: { endedOn: null } }),
      );
    },
  });
  return useAction({
    run: async () => {
      const returned = await giveBack.mutateAsync();
      onReturned();
      void refreshLoans(queryClient);
      return returned;
    },
    canUndo: (returned) => returned !== undefined,
    undo: async (returned) => {
      if (returned) await reopen.mutateAsync(returned);
      await refreshLoans(queryClient);
    },
    settled: onOver,
    gone: (undo) => {
      const isLent = direction === "lent";
      const { all, undo: undoAll } = offerTogether({
        title: book,
        isLent,
        undo,
      });
      const count = all.length;
      const areLent = all.every(({ isLent }) => isLent);
      return {
        message:
          count > 1
            ? t(areLent ? "return.allBack" : "return.allReturned", { count })
            : t(isLent ? "return.back" : "return.givenBack", { title: book }),
        undo: undoAll,
      };
    },
    isFinal,
    errorMessage: (error) =>
      error instanceof Overtaken
        ? tToday("needs.changed")
        : isNotFoundError(error)
          ? t("loanGone")
          : loanErrorMessage(error),
  });
}

/** "It's back". Its place also needs an `ActionReason` for the `action`. */
export function ReturnButton({
  action,
  book,
  word,
  icon,
  size,
  className,
}: {
  action: Action;
  /** The book's title. */
  book: string;
  /** In place of "It's back", which is for a lent book. */
  word?: string;
  icon?: ReactNode;
  size?: ComponentProps<typeof ActionButton>["size"];
  className?: string;
}) {
  const { t } = useTranslation("loans");
  // A row outlives its button, which must not come back with an old failure.
  useLayoutEffect(() => action.leave, [action.leave]);
  return (
    <ActionButton
      action={action}
      icon={icon}
      words={{ idle: word ?? t("itsBack"), done: t("returned") }}
      about={book}
      variant="secondary"
      size={size}
      className={className}
    />
  );
}
