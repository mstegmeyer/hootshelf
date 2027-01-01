export type ListeningChart = {
  unit: "hours" | "minutes";
  values: number[];
};

const minute = 60_000;
const hour = 60 * minute;

/**
 * The "listened per month" chart for the milliseconds listened in each month:
 * nothing when no month has a full minute, full minutes, as the words beside the
 * chart say them, while the biggest month stays under two hours, hours in
 * tenths otherwise.
 */
export function listeningChart(timePerMonth: number[]): ListeningChart | null {
  const minutes = timePerMonth.map((ms) => Math.floor(ms / minute));
  if (minutes.every((value) => value === 0)) return null;
  if (Math.max(...timePerMonth) < 2 * hour) {
    return { unit: "minutes", values: minutes };
  }
  return {
    unit: "hours",
    values: timePerMonth.map((ms) => Math.round(ms / (hour / 10)) / 10),
  };
}
