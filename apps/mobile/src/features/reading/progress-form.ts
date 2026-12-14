/** Whether a time logged in the progress sheet lies past the audiobook's end. */
export function beyondEnd(time: number | null, duration: number): boolean {
  return time !== null && time > duration;
}

/**
 * Whether the progress sheet's entry can be saved, by its Save button or the
 * keyboard's return key: a time within the book, or any page typed.
 */
export function canSaveProgress(
  entry:
    | { inTime: true; time: number | null; duration: number }
    | { inTime: false; page: string },
): boolean {
  if (entry.inTime) {
    return entry.time !== null && !beyondEnd(entry.time, entry.duration);
  }
  return entry.page !== "";
}
