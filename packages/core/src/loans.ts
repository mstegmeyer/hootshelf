/**
 * Whether a loan is overdue on the client's `today`: it is still open and its
 * due day lies before today. A loan due today is not overdue yet.
 */
export function isOverdue(
  loan: { dueOn: string | null; endedOn: string | null },
  today: string,
): boolean {
  return loan.endedOn === null && loan.dueOn !== null && loan.dueOn < today;
}

type LoanFields = {
  contact: { id: string } | { name: string };
  startedOn: string;
  endedOn: string | null;
  dueOn: string | null;
  note: string | null;
};

/**
 * What the person changed in the form of a loan. Only this is saved, so that
 * the rest stays as others have corrected it since the form opened.
 */
export function loanChanges(
  opened: LoanFields & { contact: { id: string } },
  form: LoanFields,
): Partial<LoanFields> {
  const samePerson =
    "id" in form.contact && form.contact.id === opened.contact.id;
  const note = form.note?.trim() || null;
  return {
    ...(!samePerson && { contact: form.contact }),
    ...(form.startedOn !== opened.startedOn && { startedOn: form.startedOn }),
    ...(form.endedOn !== opened.endedOn && { endedOn: form.endedOn }),
    ...(form.dueOn !== opened.dueOn && { dueOn: form.dueOn }),
    ...(note !== opened.note && { note }),
  };
}

/** A due day cannot lie before the loan began, so it moves along. */
export function sinceChange(
  loan: { dueOn: string | null },
  day: string,
): { startedOn: string; dueOn?: string } {
  return {
    startedOn: day,
    ...(loan.dueOn !== null && loan.dueOn < day && { dueOn: day }),
  };
}

/** The weeks offered where a due day is chosen. */
export const dueWeeks = [1, 2, 4] as const;

/** What "More time" offers besides a day of one's own. */
export const moreTimeSteps = [1, "month"] as const;

/**
 * The day "More time" counts from: today, or the day the loan is due if that is
 * later, which it must not move forward.
 */
export const moreTimeFrom = (today: string, dueOn: string | null): string =>
  dueOn !== null && dueOn > today ? dueOn : today;

/** The due day after so many more weeks, or a month. */
export function moreTime(
  today: string,
  dueOn: string | null,
  step: number | "month",
): string {
  const day = new Date(moreTimeFrom(today, dueOn));
  if (step === "month") {
    const dayOfMonth = day.getUTCDate();
    day.setUTCMonth(day.getUTCMonth() + 1);
    // January 31 would end up in March.
    if (day.getUTCDate() !== dayOfMonth) day.setUTCDate(0);
  } else {
    day.setUTCDate(day.getUTCDate() + step * 7);
  }
  return day.toISOString().slice(0, 10);
}
