import type { Clock } from "../action.ts";

type Timer = { run: () => void; due: number };

/** A real timer only runs once every promise that can go on has done so. */
const promisesFinished = () =>
  new Promise<void>((resolve) => setTimeout(resolve));

/** A clock for tests, which only moves when it is told to. */
export function fakeClock(): Clock & { advance(ms: number): Promise<void> } {
  let now = 0;
  const timers = new Set<Timer>();
  const nextBy = (end: number) =>
    [...timers]
      .filter((timer) => timer.due <= end)
      .sort((a, b) => a.due - b.due)[0];

  return {
    set(run, ms) {
      const timer = { run, due: now + ms };
      timers.add(timer);
      return timer;
    },
    clear(timer) {
      timers.delete(timer as Timer);
    },
    async advance(ms) {
      const end = now + ms;
      await promisesFinished();
      for (let timer = nextBy(end); timer; timer = nextBy(end)) {
        timers.delete(timer);
        now = timer.due;
        timer.run();
        await promisesFinished();
      }
      now = end;
    },
  };
}
