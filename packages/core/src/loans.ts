import { daysBetween } from "./dates.ts";

/** After this many days a loan stands out as a long one. */
export const longLoanDays = 60;

/** Whether a loan that started on `startedOn` has run for `longLoanDays` or more by `today`. */
export function isLongLoan(startedOn: string, today: string): boolean {
  return daysBetween(startedOn, today) >= longLoanDays;
}
