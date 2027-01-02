// How a change that did not arrive is told: what was tried, what was typed
// into it and why the server refused it.
import { clock, excerpt, formatPath } from "@hootshelf/core";
import type { TFunction } from "i18next";
import type { RefusedChange } from "../../data/queue-list.ts";
import type { useFormat } from "../../format.ts";

export function attempt(
  t: TFunction<["sync", "reading", "marks", "common"]>,
  day: (value: string) => string,
  change: RefusedChange,
): string {
  switch (change.kind) {
    case "markPut":
    case "markDelete": {
      if (change.passage !== null) {
        const passage = `"${excerpt(change.passage)}"`;
        return change.kind === "markPut"
          ? passage
          : `${t("marks:removeHighlight")} · ${passage}`;
      }
      const place =
        change.time !== null
          ? clock(change.time)
          : change.page !== null
            ? t("marks:page", { page: change.page })
            : "";
      return change.kind === "markPut"
        ? place
        : `${t("marks:remove")} · ${place}`;
    }
    case "status":
      return t(`notSent.attempts.${change.status}`, { date: day(change.date) });
    case "progress":
      return change.time === null
        ? t("notSent.attempts.progress", {
            page: change.page,
            date: day(change.date),
          })
        : `${t("reading:progress.time")} ${clock(change.time)} · ${day(change.date)}`;
    case "finish":
      return change.date === null
        ? t("notSent.attempts.finishUndated")
        : t("notSent.attempts.finish", { date: day(change.date) });
    case "reopen":
      return t("notSent.attempts.reopen");
    case "review":
      return t("notSent.attempts.review");
    case "lend":
    case "return":
      return t(`notSent.attempts.${change.kind}`, {
        name: change.contactName,
        date: day(change.date),
      });
    case "editLoan":
      return t("notSent.attempts.editLoan", { name: change.contactName });
    case "pageCount":
      return t("notSent.attempts.pageCount", { count: change.pageCount });
    case "remove":
      return change.count > 1
        ? t("notSent.attempts.removeWith", { count: change.count - 1 })
        : t("notSent.attempts.remove");
    case "goal":
      return t(
        change.removed
          ? "notSent.attempts.removeGoal"
          : "notSent.attempts.setGoal",
        { year: change.year },
      );
    case "removeProgress":
      return t("notSent.attempts.removeProgress", {
        date: day(change.date),
        place:
          change.time === null
            ? t("reading:page", { page: change.page })
            : clock(change.time),
      });
    case "moveCopy":
      return change.place
        ? t("notSent.attempts.moveCopy", { place: formatPath(change.place) })
        : t("notSent.attempts.clearPlace");
    case "wantPlace":
      return t("notSent.attempts.wantPlace");
  }
}

/** What was typed into the change and `attempt` does not say, with its label. */
export function typedDetails(
  t: TFunction<
    ["sync", "reading", "loans", "statistics", "marks", "library", "common"]
  >,
  format: ReturnType<typeof useFormat>,
  change: RefusedChange,
): { label: string; value: string | null }[] {
  const number = (value: number | null) =>
    value === null ? null : format.number(value);
  const day = (value: string | null) => value && format.day(value);
  switch (change.kind) {
    case "markPut":
      return [{ label: t("marks:note"), value: change.note }];
    case "progress":
    case "finish":
      return [
        {
          label: t("reading:progress.totalPages"),
          value: number(change.pageCount),
        },
      ];
    case "review":
      return [
        {
          label: t("reading:review.rating"),
          value:
            change.rating === null
              ? null
              : t("reading:review.stars", { rating: change.rating }),
        },
        { label: t("reading:review.note"), value: change.note },
        {
          label: t("reading:format.readAs"),
          value:
            change.format === undefined
              ? null
              : change.format === null
                ? t("statistics:byFormat.none")
                : t(`library:format.${change.format}`),
        },
      ];
    case "lend":
      return [
        { label: t("loans:edit.dueOn"), value: day(change.dueOn) },
        { label: t("loans:edit.note"), value: change.note },
      ];
    case "editLoan":
      return [
        { label: t("loans:edit.startedOn"), value: day(change.startedOn) },
        { label: t("loans:edit.endedOn"), value: day(change.endedOn) },
        { label: t("loans:edit.dueOn"), value: day(change.dueOn) },
        { label: t("loans:edit.note"), value: change.note },
      ];
    case "goal":
      return [
        {
          label: t("statistics:goal.booksLabel"),
          value: number(change.books),
        },
        {
          label: t("statistics:goal.pagesLabel"),
          value: number(change.pages),
        },
      ];
    default:
      return [];
  }
}

// The codes the server answers these requests with. Where one code has
// several causes, the kind of change tells which it was. `conflict` and
// `bad_request` stand for several rules on servers before 1.0.
export function reason(
  t: TFunction<["sync", "reading", "common"]>,
  change: RefusedChange,
  length: string,
) {
  const { code } = change.error;
  switch (code) {
    case "beyond_end":
      return t("reading:refused.beyondEnd", { total: length });
    case "beyond_last_page":
      return t(
        change.kind === "pageCount"
          ? "notSent.reasons.badRequest.pageCount"
          : "notSent.reasons.badRequest.pages",
      );
    case "day_in_future":
      return t("common:errors.dayInFuture");
    case "not_reading":
      return t("reading:refused.notReading");
    case "already_finished":
      return t("reading:refused.finished");
    case "not_finished":
      return t("reading:refused.notFinished");
    case "ends_before_start":
      return change.kind === "return" || change.kind === "editLoan"
        ? t("notSent.reasons.badRequest.returnDate")
        : t("reading:refused.endsBeforeStart");
    case "copy_lent":
      return change.kind === "remove"
        ? t("notSent.reasons.removeLent", { count: change.count })
        : t("notSent.reasons.copy_lent");
    case "due_before_start":
    case "reading_changed":
    case "conflict":
    case "demo_locked":
    case "depends_on_refused":
      return t(`notSent.reasons.${code}`);
    case "id_taken":
      return t("notSent.reasons.conflict");
    case "not_found":
      return t(
        change.kind === "lend" || change.kind === "moveCopy"
          ? "notSent.reasons.notFound.copy"
          : change.kind === "return" || change.kind === "editLoan"
            ? "notSent.reasons.notFound.loan"
            : "notSent.reasons.notFound.book",
      );
    case "bad_request":
      return t(
        change.kind === "progress"
          ? "notSent.reasons.badRequest.pages"
          : change.kind === "lend" || change.kind === "editLoan"
            ? "notSent.reasons.badRequest.person"
            : change.kind === "return"
              ? "notSent.reasons.badRequest.returnDate"
              : change.kind === "moveCopy"
                ? "notSent.reasons.badRequest.place"
                : "notSent.reasons.badRequest.other",
      );
    default:
      return t("notSent.reasons.other", { code });
  }
}
