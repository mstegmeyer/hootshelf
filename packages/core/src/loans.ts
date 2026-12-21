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
