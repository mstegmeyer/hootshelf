import { useSyncExternalStore } from "react";

/** Work that goes on while other pages are open. */
export type Activity = {
  id: string;
  kind: "transcript" | "import" | "upload";
  title: string;
  /** What arrived, once it has ended. */
  covers?: string[];
  /** From 0 to 1, or null while nobody knows. */
  share: number | null;
  /** How many more wait for it to end. */
  waiting: number;
  state: "running" | "done" | "failed";
  /** Says it in words of its own, in place of the kind's. */
  text?: { running: string; done: string };
  /** Stays when it is done, until what it asks for has happened. */
  stays?: boolean;
  /** Its end is said otherwise, and is not read out a second time. */
  quiet?: boolean;
  /** Why it failed. */
  reason?: string;
  /** Leads to it. */
  open: (() => void) | null;
};

const doneForMs = 60_000;

export function createActivities() {
  let all: readonly Activity[] = [];
  const listeners = new Set<() => void>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function change(next: readonly Activity[]) {
    all = next;
    for (const listener of listeners) listener();
  }

  function forgetTimer(id: string) {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }

  function remove(id: string) {
    forgetTimer(id);
    const left = all.filter((other) => other.id !== id);
    if (left.length < all.length) change(left);
  }

  return {
    set(activity: Activity) {
      const { id, state } = activity;
      forgetTimer(id);
      if (state === "done" && !activity.stays)
        timers.set(id, setTimeout(remove, doneForMs, id));
      change(
        all.some((other) => other.id === id)
          ? all.map((other) => (other.id === id ? activity : other))
          : [...all, activity],
      );
    },
    remove,
    get: () => all,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The app's one list. */
export const activities = createActivities();

export const useActivities = () =>
  useSyncExternalStore(activities.subscribe, activities.get);
