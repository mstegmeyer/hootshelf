const dayMs = 24 * 60 * 60 * 1000;

const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / dayMs);
}

export function shiftDate(date: string, days: number): string {
  return new Date(utc(date) + days * dayMs).toISOString().slice(0, 10);
}
