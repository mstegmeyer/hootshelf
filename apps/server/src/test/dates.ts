const pad = (n: number) => String(n).padStart(2, "0");

/** Today in the test machine's calendar, as a client would send it. */
export function clientToday(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
